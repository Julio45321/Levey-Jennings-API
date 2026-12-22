'use strict';
const { obtenerModelosCCE_V2 } = require('../models/cceV2');
const c = require('./comunesFlujoCCE_V2');
const comparar = new Intl.Collator('es', { sensitivity: 'accent' });
const collation = { locale: 'es', strength: 2 };
function validarDatos(body, editar) {
    c.claves(body, ['codigo', 'matriz', 'fechaRecepcion', 'observaciones', 'procedimientosIds', ...(editar ? ['motivo'] : [])]);
    const codigo = c.texto(body.codigo, 100), matriz = c.texto(body.matriz, 150);
    const fechaRecepcion = c.fechaCalendario(body.fechaRecepcion);
    if (fechaRecepcion > c.hoyLaboratorio()) throw c.error(400, 'La recepcion no puede estar en el futuro.');
    if (!Array.isArray(body.procedimientosIds) || !body.procedimientosIds.length || body.procedimientosIds.length > 200)
        throw c.error(400, 'Seleccione de 1 a 200 procedimientos.');
    const procedimientosIds = body.procedimientosIds.map(c.id);
    if (new Set(procedimientosIds).size !== procedimientosIds.length) throw c.error(400, 'Procedimientos repetidos.');
    const observaciones = body.observaciones == null || body.observaciones === '' ? null : c.texto(body.observaciones, 2000);
    return { codigo, matriz, fechaRecepcion, procedimientosIds, observaciones, ...(editar ? { motivo: c.texto(body.motivo, 1000) } : {}) };
}
async function plan(M, ses, ronda, matriz, ids) {
    // Bloquea los procedimientos seleccionados durante el registro para evitar retiros concurrentes.
    const filtro = { _id: { $in: ids }, activo: true, 'identidadCCI.ubicacionId': ronda.ubicacionId };
    const res = await M.ProcedimientoCCE_V2.updateMany(filtro, { $inc: { __v: 1 } }, { session: ses, timestamps: false });
    if (res.matchedCount !== ids.length) throw c.error(409, 'Procedimientos inexistentes, inactivos o de otro laboratorio.');
    const ps = await M.ProcedimientoCCE_V2.find(filtro).session(ses).lean();
    const porId = new Map(ps.map(p => [String(p._id), p]));
    const resultado = ids.map(id => {
        const p = porId.get(id);
        if (!p || comparar.compare(p.matriz, matriz) !== 0) throw c.error(409, 'La matriz del procedimiento no coincide con la muestra.');
        return { procedimientoId: p._id, familiaProcedimientoId: p.familiaId, procedimientoVersion: p.version,
            analito: p.identidadCCI.analito, equipo: p.identidadCCI.equipo, metodologia: p.metodologia,
            tipoResultado: p.tipoResultado, unidadMedida: p.unidadMedida };
    });
    if (new Set(resultado.map(p => String(p.familiaProcedimientoId))).size !== ids.length) throw c.error(409, 'Familias de procedimiento repetidas.');
    return resultado;
}
function fechaValida(r, d) {
    if (d < r.fechaApertura) throw c.error(400, 'Recepcion anterior a apertura de la ronda.');
}
async function crear(rondaId, body, usuario) {
    c.id(rondaId); c.uid(usuario);
    const d = validarDatos(body, false);
    return c.transaccion(async (M, ses) => {
        const r = await c.bloquearRondaAbierta(M, ses, rondaId);
        fechaValida(r, d.fechaRecepcion);
        const procedimientosPrevistos = await plan(M, ses, r, d.matriz, d.procedimientosIds);
        const [m] = await M.MuestraCCE_V2.create([{ rondaId, codigo: d.codigo, matriz: d.matriz, fechaRecepcion: d.fechaRecepcion,
            observaciones: d.observaciones, procedimientosPrevistos, creadoPor: usuario, estado: 'activa' }], { session: ses });
        await c.auditar(M, ses, 'muestra', m, 'alta_muestra', usuario, 'Muestra ' + m.codigo + ' con ' + procedimientosPrevistos.length + ' procedimientos previstos.');
        return m.toObject();
    });
}
async function consultar(id) {
    const m = await obtenerModelosCCE_V2().MuestraCCE_V2.findById(c.id(id)).lean();
    if (!m) throw c.error(404, 'Muestra no encontrada.');
    return m;
}
async function listar(rondaId, query = {}) {
    c.id(rondaId);
    const { pagina, limite } = c.paginacion(query, ['estado']);
    if (!(await obtenerModelosCCE_V2().RondaCCE_V2.exists({ _id: rondaId }))) throw c.error(404, 'Ronda no encontrada.');
    const f = { rondaId };
    if (query.estado !== undefined) {
        if (!['activa', 'anulada'].includes(query.estado)) throw c.error(400, 'Estado invalido.');
        f.estado = query.estado;
    }
    const M = obtenerModelosCCE_V2().MuestraCCE_V2;
    const [registros, total] = await Promise.all([M.find(f).collation(collation).sort({ codigo: 1, _id: 1 }).skip((pagina - 1) * limite).limit(limite).lean(), M.countDocuments(f)]);
    return { registros, total, pagina, limite };
}
// Bloqueo compartido con la futura captura: primero ronda, luego muestra.
async function bloquearMuestraActiva(M, ses, muestraId) {
    const previa = await M.MuestraCCE_V2.findById(muestraId).session(ses);
    if (!previa) throw c.error(404, 'Muestra no encontrada.');
    const ronda = await c.bloquearRondaAbierta(M, ses, previa.rondaId);
    const muestra = await M.MuestraCCE_V2.findOneAndUpdate({ _id: muestraId, rondaId: ronda._id, estado: 'activa' }, { $inc: { __v: 1 } },
        { session: ses, returnDocument: 'after', timestamps: false });
    if (!muestra) throw c.error(409, 'La muestra se encuentra anulada.');
    return { ronda, muestra };
}
async function sinResultados(M, ses, m) {
    if (await M.ResultadoCCE_V2.exists({ muestraId: m._id }).session(ses)) throw c.error(409, 'No se modifica ni anula una muestra con resultados.');
}
async function editar(id, body, usuario) {
    c.id(id); c.uid(usuario); const d = validarDatos(body, true);
    return c.transaccion(async (M, ses) => {
        const { ronda, muestra: m } = await bloquearMuestraActiva(M, ses, id);
        await sinResultados(M, ses, m);
        fechaValida(ronda, d.fechaRecepcion);
        const nuevo = await plan(M, ses, ronda, d.matriz, d.procedimientosIds);
        const anteriorIds = m.procedimientosPrevistos.map(p => String(p.procedimientoId));
        const cambioPlan = JSON.stringify(anteriorIds) !== JSON.stringify(d.procedimientosIds);
        const anterior = { codigo: m.codigo, matriz: m.matriz, fechaRecepcion: c.dia(m.fechaRecepcion) }, obsAnterior = m.observaciones;
        m.codigo = d.codigo; m.matriz = d.matriz; m.fechaRecepcion = d.fechaRecepcion; m.observaciones = d.observaciones; m.procedimientosPrevistos = nuevo;
        await m.save({ session: ses });
        await c.auditar(M, ses, 'muestra', m, 'edicion_muestra', usuario, JSON.stringify({
            motivo: d.motivo, anterior, nuevo: { codigo: d.codigo, matriz: d.matriz, fechaRecepcion: c.dia(d.fechaRecepcion) }, cambioPlan, cambioObservaciones: obsAnterior !== d.observaciones
        }));
        // Auditoria completa de identidades, en fragmentos acotados al esquema de auditoria existente.
        if (cambioPlan) {
            for (const [accion, ids] of [['plan_muestra_anterior', anteriorIds], ['plan_muestra_nuevo', d.procedimientosIds]]) {
                for (let i = 0; i < ids.length; i += 75) await c.auditar(M, ses, 'muestra', m, accion, usuario, JSON.stringify({ parte: i / 75 + 1, procedimientosIds: ids.slice(i, i + 75) }));
            }
        }
        if (obsAnterior !== d.observaciones) {
            await c.auditar(M, ses, 'muestra', m, 'observacion_muestra_anterior', usuario, JSON.stringify({ observaciones: obsAnterior }));
            await c.auditar(M, ses, 'muestra', m, 'observacion_muestra_nueva', usuario, JSON.stringify({ observaciones: d.observaciones }));
        }
        return m.toObject();
    });
}
async function anular(id, body, usuario) {
    c.id(id); c.uid(usuario); const motivo = c.decision(body);
    return c.transaccion(async (M, ses) => {
        const { muestra: m } = await bloquearMuestraActiva(M, ses, id);
        await sinResultados(M, ses, m);
        m.estado = 'anulada'; m.anuladoPor = usuario; m.motivoAnulacion = motivo; m.fechaAnulacion = new Date();
        await m.save({ session: ses });
        await c.auditar(M, ses, 'muestra', m, 'anulacion_muestra', usuario, motivo);
        return m.toObject();
    });
}
module.exports = { crear, consultar, listar, editar, anular, bloquearMuestraActiva };
