'use strict';
const { obtenerModelosCompletosCCE_V2 } = require('../models/cceV2/registroCompleto');
const { valorNumerico } = require('./resultadosPEEC_CCE_V2.service');
const c = require('./comunesFlujoCCE_V2');
const numericos = ['valorAsignado', 'desviacionEstandarPEEC', 'puntajeZProveedor'];
const camposProveedor = [...numericos, 'resultadoEsperado', 'clasificacionProveedor', 'criterioProveedor'];
const opt = (v, max) => v == null || v === '' ? null : c.texto(v, max);
function datos(body, correccion) {
    c.claves(body, ['codigo','fechaRecepcion','filas','origen','referenciaDocumento','observaciones','confirmar', ...(correccion ? ['motivoCorreccion'] : [])]);
    if (body.confirmar !== true) throw c.error(400, 'Confirme expresamente la recepcion del informe.');
    const codigo = c.texto(body.codigo, 100);
    const fechaRecepcion = c.fechaCalendario(body.fechaRecepcion);
    if (fechaRecepcion > c.hoyLaboratorio()) throw c.error(400, 'La recepcion no puede estar en el futuro.');
    if (!['captura_manual','transcripcion_pdf','transcripcion_excel'].includes(body.origen)) throw c.error(400, 'Origen invalido.');
    const referenciaDocumento = opt(body.referenciaDocumento, 500);
    if (body.origen !== 'captura_manual' && !referenciaDocumento) throw c.error(400, 'Identifique el documento original.');
    if (!Array.isArray(body.filas) || body.filas.length < 1 || body.filas.length > 500) throw c.error(400, 'Seleccione de 1 a 500 resultados.');
    const filas = body.filas.map(f => {
        c.claves(f, ['resultadoId', 'unidadMedida', ...camposProveedor]);
        return { ...f, resultadoId: c.id(f.resultadoId) };
    });
    if (new Set(filas.map(f => f.resultadoId)).size !== filas.length) throw c.error(400, 'Resultados repetidos.');
    return { codigo, fechaRecepcion, filas, origen: body.origen, referenciaDocumento,
        observaciones: opt(body.observaciones, 5000), motivoCorreccion: correccion ? c.texto(body.motivoCorreccion, 1000) : null };
}
function normalizarFila(f, r) {
    const fila = { resultadoId: f.resultadoId, tipoResultado: r.tipoResultado, unidadMedida: r.unidadMedida,
        resultadoEsperado: opt(f.resultadoEsperado, 200), clasificacionProveedor: opt(f.clasificacionProveedor, 200),
        criterioProveedor: opt(f.criterioProveedor, 2000) };
    if (r.tipoResultado === 'cuantitativo') {
        if (c.texto(f.unidadMedida, 80) !== r.unidadMedida) throw c.error(400, 'La unidad informada debe coincidir con la unidad enviada; no se convierten unidades.');
        if (fila.resultadoEsperado !== null) throw c.error(400, 'Resultado cualitativo no aplicable.');
    } else if (r.tipoResultado === 'cualitativo') {
        if (f.unidadMedida != null) throw c.error(400, 'Unidad no aplicable a cualitativo.');
    } else throw c.error(409, 'Tipo de resultado incompatible.');
    for (const k of numericos) {
        if (f[k] == null || f[k] === '') {
            fila[k] = null; fila[k + 'Original'] = null;
        } else {
            if (r.tipoResultado !== 'cuantitativo') throw c.error(400, 'Dato numerico no aplicable a cualitativo.');
            const n = valorNumerico(f[k]);
            if (k === 'desviacionEstandarPEEC' && n.valorReportado <= 0) throw c.error(400, 'La DE del proveedor debe ser positiva si se informa.');
            fila[k] = n.valorReportado; fila[k + 'Original'] = n.valorReportadoOriginal;
        }
    }
    return fila;
}
function previsto(m, r) {
    return m && m.estado === 'activa' && m.procedimientosPrevistos.some(p =>
        String(p.procedimientoId) === String(r.procedimientoId) && String(p.familiaProcedimientoId) === String(r.familiaProcedimientoId) &&
        p.procedimientoVersion === r.procedimientoVersion && p.tipoResultado === r.tipoResultado && p.unidadMedida === r.unidadMedida);
}
async function guardar(rondaId, anteriorId, body, usuario) {
    c.id(rondaId); c.uid(usuario);
    if (anteriorId !== null) c.id(anteriorId);
    const d = datos(body, anteriorId !== null);
    return c.transaccion(async (M, ses) => {
        await c.bloquearRondaAbierta(M, ses, rondaId);
        const C = obtenerModelosCompletosCCE_V2(), I = C.InformeCCE_V2;
        const previo = await I.findOne({ rondaId, codigo: d.codigo }).collation({locale:'es',strength:2}).sort({version:-1}).session(ses);
        if (anteriorId === null && previo) throw c.error(409, 'El codigo ya existe. Registre una nueva version si corresponde.');
        if (anteriorId !== null && (!previo || String(previo._id) !== anteriorId || d.codigo !== previo.codigo))
            throw c.error(409, 'Seleccione la version vigente y conserve el codigo original.');
        const ids = d.filas.map(f => f.resultadoId);
        if (previo && (previo.resultadosIds.length !== ids.length || previo.resultadosIds.some(x => !ids.includes(String(x)))))
            throw c.error(409, 'La correccion debe contener todos y solo los resultados del informe anterior.');
        if (previo && d.fechaRecepcion < previo.fechaRecepcion) throw c.error(400, 'La correccion no puede preceder a la recepcion anterior.');
        const ms = await M.MuestraCCE_V2.find({ rondaId }).session(ses).lean();
        const mapaM = new Map(ms.map(m => [String(m._id),m]));
        const rs = await M.ResultadoCCE_V2.find({ _id: { $in: ids }, muestraId: { $in: ms.map(m => m._id) } }).session(ses);
        if (rs.length !== ids.length || rs.some(r => !previsto(mapaM.get(String(r.muestraId)),r)))
            throw c.error(409, 'Resultados ajenos a la ronda o fuera de su plan.');
        if (rs.some(r => !r.loteEnvioId || !r.fechaEnvio || (previo
            ? r.estado !== 'informe_recibido' || String(r.informeId) !== anteriorId || r.informeVersion !== previo.version
            : r.estado !== 'enviado' || r.informeId)))
            throw c.error(409, 'Los resultados deben estar enviados y sin informe, o pertenecer a la version vigente sin revisar.');
        if (rs.some(r => d.fechaRecepcion < r.fechaEnvio)) throw c.error(400, 'La recepcion no puede preceder al envio.');
        if (await C.EvaluacionCCE_V2.exists({ resultadoId: { $in: ids } }).session(ses))
            throw c.error(409, 'Existe una evaluacion asociada. Se requiere revision tecnica antes de sustituir el informe.');
        const mapaR = new Map(rs.map(r => [String(r._id),r]));
        const filas = d.filas.map(f => normalizarFila(f,mapaR.get(f.resultadoId)));
        const version = previo ? previo.version + 1 : 1;
        const [informe] = await I.create([{ rondaId, codigo: d.codigo, version, anteriorId: previo?._id || null,
            fechaRecepcion: d.fechaRecepcion, resultadosIds: ids, filas, origen: d.origen, referenciaDocumento: d.referenciaDocumento,
            observaciones: d.observaciones, motivoCorreccion: d.motivoCorreccion, creadoPor: usuario }], {session:ses});
        for (const f of filas) {
            const r = mapaR.get(f.resultadoId);
            for (const k of camposProveedor) r[k] = f[k];
            r.informeId = informe._id; r.informeVersion = version;
            r.fechaRecepcionInforme = d.fechaRecepcion; r.estado = 'informe_recibido';
            await r.save({session:ses});
            await c.auditar(M,ses,'resultado',r,previo?'informe_resultado_corregido':'informe_resultado_recibido',usuario,
                JSON.stringify({ informeId:String(informe._id), version, anteriorId, fechaRecepcion:c.dia(d.fechaRecepcion) }));
        }
        await c.auditar(M,ses,'informe',informe,previo?'informe_corregido':'informe_recibido',usuario,
            JSON.stringify({ rondaId, codigo:d.codigo, version, anteriorId, total:filas.length, motivo:d.motivoCorreccion }));
        return informe.toObject();
    });
}
const registrar = (rondaId,body,usuario) => guardar(rondaId,null,body,usuario);
const corregir = (rondaId,anteriorId,body,usuario) => guardar(rondaId,c.id(anteriorId),body,usuario);
async function listar(rondaId,query={}) {
    c.id(rondaId); const {pagina,limite} = c.paginacion(query,[]);
    const C = obtenerModelosCompletosCCE_V2();
    if (!(await C.RondaCCE_V2.exists({_id:rondaId}))) throw c.error(404,'Ronda no encontrada.');
    const filtro = {rondaId};
    const registros = await C.InformeCCE_V2.find(filtro).select('-filas').sort({createdAt:-1,_id:-1}).skip((pagina-1)*limite).limit(limite).lean();
    return { registros, total:await C.InformeCCE_V2.countDocuments(filtro), pagina, limite };
}
async function consultar(informeId) {
    c.id(informeId);
    const r = await obtenerModelosCompletosCCE_V2().InformeCCE_V2.findById(informeId).lean();
    if (!r) throw c.error(404,'Informe no encontrado.');
    return r;
}
module.exports = { registrar, corregir, listar, consultar, normalizarFila };
