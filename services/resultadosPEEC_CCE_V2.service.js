'use strict';
const Decimal = require('decimal.js');
const { obtenerModelosCCE_V2 } = require('../models/cceV2');
const { consultaCCI } = require('./consultaCCI_CCE_V2.service');
const { bloquearMuestraActiva } = require('./muestrasPEEC_CCE_V2.service');
const c = require('./comunesFlujoCCE_V2');
const patron = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;
function valorNumerico(v) {
    // Preferir el texto del instrumento o formulario. Los numeros JSON se aceptan sin ceros de formato.
    if (!['number', 'string'].includes(typeof v)) throw c.error(400, 'Valor numerico requerido.');
    const original = String(v).trim();
    if (!original.length || original.length > 80 || !patron.test(original)) throw c.error(400, 'Use formato decimal con punto, sin separadores de miles.');
    const valor = Number(original);
    if (!Number.isFinite(valor)) throw c.error(400, 'Valor fuera del rango numerico.');
    // Rechazar desbordamiento, subdesbordamiento o redondeo decimal silencioso.
    if (!new Decimal(original).eq(new Decimal(String(valor)))) throw c.error(400, 'Precision numerica no representable. Revise el valor informado.');
    return { valorReportado: valor, valorReportadoOriginal: original };
}
function contenido(body, tipo, editar) {
    c.claves(body, ['fechaProcesamiento', 'valorReportado', 'resultadoReportado', 'observaciones', ...(editar ? ['motivo'] : ['procedimientoId'])]);
    const fechaProcesamiento = c.fechaCalendario(body.fechaProcesamiento);
    if (fechaProcesamiento > c.hoyLaboratorio()) throw c.error(400, 'El procesamiento no puede estar en el futuro.');
    const observaciones = body.observaciones == null || body.observaciones === '' ? null : c.texto(body.observaciones, 2000);
    const general = { fechaProcesamiento, observaciones, ...(editar ? { motivo: c.texto(body.motivo, 1000) } : {}) };
    if (tipo === 'cuantitativo') {
        if (body.resultadoReportado != null) throw c.error(400, 'No aplica un resultado cualitativo.');
        return { ...general, ...valorNumerico(body.valorReportado), resultadoReportado: null };
    }
    if (tipo !== 'cualitativo' || body.valorReportado != null) throw c.error(400, 'Tipo de resultado incompatible.');
    return { ...general, valorReportado: null, valorReportadoOriginal: null, resultadoReportado: c.texto(body.resultadoReportado, 200) };
}
function fechaLocal(instante) {
    const zona = process.env.ZONA_HORARIA_LABORATORIO || 'America/Mexico_City';
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instante).map(x => [x.type, x.value]));
    return c.fechaCalendario(p.year + '-' + p.month + '-' + p.day);
}
function compararOrigen(p, actual) {
    const ks = ['ubicacionId', 'departamentoId', 'equipoId', 'analitoId', 'numeroSerie', 'metodoCCI', 'unidadCCI', 'versionConfiguracionCCI'];
    return ks.every(k => String(p.identidadCCI[k] ?? '') === String(actual[k] ?? ''));
}
function verificarPlan(m, r, p) {
    if (!p || !p.activo || String(p.identidadCCI.ubicacionId) !== String(r.ubicacionId)) throw c.error(409, 'Procedimiento no disponible para esta ronda.');
    const previsto = (m.procedimientosPrevistos || []).find(x => String(x.procedimientoId) === String(p._id));
    if (!previsto || String(previsto.familiaProcedimientoId) !== String(p.familiaId) ||
        previsto.procedimientoVersion !== p.version || previsto.tipoResultado !== p.tipoResultado ||
        previsto.unidadMedida !== p.unidadMedida || previsto.metodologia !== p.metodologia)
        throw c.error(409, 'El procedimiento no coincide con el plan de la muestra.');
    if (new Intl.Collator('es', { sensitivity: 'accent' }).compare(m.matriz, p.matriz) !== 0) throw c.error(409, 'Matriz incompatible.');
}
function verificarFecha(m, p, fechaProcesamiento) {
    if (fechaProcesamiento < m.fechaRecepcion) throw c.error(400, 'Procesamiento anterior a recepcion.');
    // Vigencia del procedimiento es un instante real; comparar su dia en la zona del laboratorio.
    if (fechaProcesamiento < fechaLocal(p.fechaInicioVigencia)) throw c.error(409, 'Procesamiento anterior a vigencia del procedimiento.');
}
function foto(x) {
    return { fechaProcesamiento: c.dia(x.fechaProcesamiento), valorReportado: x.valorReportado,
        valorReportadoOriginal: x.valorReportadoOriginal ?? null, resultadoReportado: x.resultadoReportado };
}
async function bloquearProcedimiento(M, ses, id) {
    const p = await M.ProcedimientoCCE_V2.findOneAndUpdate({ _id: id, activo: true }, { $inc: { __v: 1 } }, { session: ses, returnDocument: 'after', timestamps: false });
    if (!p) throw c.error(409, 'Procedimiento no activo.');
    return p;
}
function crearServicioResultados(consulta = consultaCCI) {
    async function origenPrevio(muestraId, procedimientoId, auth) {
        const M = obtenerModelosCCE_V2();
        const m = await M.MuestraCCE_V2.findById(muestraId).lean();
        if (!m) throw c.error(404, 'Muestra no encontrada.');
        if (m.estado !== 'activa' || !(m.procedimientosPrevistos || []).some(x => String(x.procedimientoId) === procedimientoId)) throw c.error(409, 'Procedimiento no previsto o muestra anulada.');
        const p = await M.ProcedimientoCCE_V2.findOne({ _id: procedimientoId, activo: true }).lean();
        if (!p) throw c.error(409, 'Procedimiento no disponible.');
        const actual = await consulta.identidad(String(p.identidadCCI.analitoId), auth);
        if (!compararOrigen(p, actual)) throw c.error(409, 'Configuracion CCI incompatible; revise el procedimiento antes de capturar.');
        return actual;
    }
    async function crear(muestraId, body, usuario, auth) {
        c.id(muestraId); c.uid(usuario);
        c.claves(body, ['procedimientoId', 'fechaProcesamiento', 'valorReportado', 'resultadoReportado', 'observaciones']);
        const procedimientoId = c.id(body.procedimientoId);
        const actual = await origenPrevio(muestraId, procedimientoId, auth);
        return c.transaccion(async (M, ses) => {
            const { ronda, muestra } = await bloquearMuestraActiva(M, ses, muestraId);
            const p = await bloquearProcedimiento(M, ses, procedimientoId);
            verificarPlan(muestra, ronda, p);
            if (!compararOrigen(p, actual)) throw c.error(409, 'Configuracion CCI incompatible.');
            const d = contenido(body, p.tipoResultado, false);
            verificarFecha(muestra, p, d.fechaProcesamiento);
            const [r] = await M.ResultadoCCE_V2.create([{ muestraId, procedimientoId, familiaProcedimientoId: p.familiaId,
                procedimientoVersion: p.version, tipoResultado: p.tipoResultado, unidadMedida: p.unidadMedida,
                ...d, estado: 'capturado', creadoPor: usuario }], { session: ses });
            await c.auditar(M, ses, 'resultado', r, 'captura_resultado', usuario, JSON.stringify(foto(r)));
            if (r.observaciones) await c.auditar(M, ses, 'resultado', r, 'observacion_resultado_inicial', usuario, r.observaciones);
            return r.toObject();
        });
    }
    async function consultar(identificador) {
        const r = await obtenerModelosCCE_V2().ResultadoCCE_V2.findById(c.id(identificador)).lean();
        if (!r) throw c.error(404, 'Resultado no encontrado.');
        return r;
    }
    async function editar(identificador, body, usuario, auth) {
        c.id(identificador); c.uid(usuario);
        c.claves(body, ['fechaProcesamiento', 'valorReportado', 'resultadoReportado', 'observaciones', 'motivo']);
        const previo = await consultar(identificador);
        if (previo.estado !== 'capturado') throw c.error(409, 'Solo se modifican resultados antes del envio.');
        const actual = await origenPrevio(String(previo.muestraId), String(previo.procedimientoId), auth);
        return c.transaccion(async (M, ses) => {
            const { ronda, muestra } = await bloquearMuestraActiva(M, ses, previo.muestraId);
            const r = await M.ResultadoCCE_V2.findOne({ _id: identificador, muestraId: muestra._id, estado: 'capturado' }).session(ses);
            if (!r) throw c.error(409, 'Resultado no disponible para edicion.');
            const p = await bloquearProcedimiento(M, ses, r.procedimientoId);
            verificarPlan(muestra, ronda, p);
            if (!compararOrigen(p, actual) || r.procedimientoVersion !== p.version || String(r.familiaProcedimientoId) !== String(p.familiaId) ||
                r.tipoResultado !== p.tipoResultado || r.unidadMedida !== p.unidadMedida)
                throw c.error(409, 'Configuracion CCI o resultado incompatible.');
            const d = contenido(body, r.tipoResultado, true);
            verificarFecha(muestra, p, d.fechaProcesamiento);
            const anterior = foto(r), obs = r.observaciones;
            for (const k of ['fechaProcesamiento', 'valorReportado', 'valorReportadoOriginal', 'resultadoReportado', 'observaciones']) r[k] = d[k];
            await r.save({ session: ses });
            await c.auditar(M, ses, 'resultado', r, 'correccion_resultado', usuario, JSON.stringify({ motivo: d.motivo, anterior, nuevo: foto(r) }));
            if (obs !== r.observaciones) {
                await c.auditar(M, ses, 'resultado', r, 'observacion_resultado_anterior', usuario, obs ?? '(sin observacion)');
                await c.auditar(M, ses, 'resultado', r, 'observacion_resultado_nueva', usuario, r.observaciones ?? '(sin observacion)');
            }
            return r.toObject();
        });
    }
    async function progreso(muestraId) {
        c.id(muestraId);
        const M = obtenerModelosCCE_V2(), m = await M.MuestraCCE_V2.findById(muestraId).lean();
        if (!m) throw c.error(404, 'Muestra no encontrada.');
        const resultados = await M.ResultadoCCE_V2.find({ muestraId }).lean();
        const mapa = new Map(resultados.map(r => [String(r.procedimientoId), r]));
        const previstos = (m.procedimientosPrevistos || []).map(p => ({ ...p, resultado: mapa.get(String(p.procedimientoId)) ?? null }));
        const idPrevistos = new Set(previstos.map(p => String(p.procedimientoId)));
        const fueraPlan = resultados.filter(r => !idPrevistos.has(String(r.procedimientoId)));
        const capturados = previstos.filter(p => p.resultado).length;
        return { muestraId, estadoMuestra: m.estado, previstos: previstos.length, capturados, pendientes: previstos.length - capturados,
            registros: previstos, resultadosFueraPlan: fueraPlan, requiereRevision: m.estado === 'activa' && (!previstos.length || fueraPlan.length > 0) };
    }
    return Object.freeze({ crear, consultar, editar, progreso });
}
module.exports = { crearServicioResultados, resultados: crearServicioResultados(), valorNumerico };
