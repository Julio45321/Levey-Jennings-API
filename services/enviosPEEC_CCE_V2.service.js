'use strict';
const mongoose = require('mongoose');
const { obtenerModelosCCE_V2 } = require('../models/cceV2');
const c = require('./comunesFlujoCCE_V2');
function opt(v, max) { return v == null || v === '' ? null : c.texto(v, max); }
function datos(body) {
    c.claves(body, ['modo', 'resultadoIds', 'fechaEnvio', 'referenciaEnvio', 'motivoEnvioTardio', 'confirmar']);
    if (body.confirmar !== true) throw c.error(400, 'Confirme expresamente el envio ya realizado.');
    if (!['completo', 'parcial'].includes(body.modo)) throw c.error(400, 'Modo de envio invalido.');
    const fechaEnvio = c.fechaCalendario(body.fechaEnvio);
    if (fechaEnvio > c.hoyLaboratorio()) throw c.error(400, 'El envio no puede estar en el futuro.');
    let resultadoIds = null;
    if (body.modo === 'parcial') {
        if (!Array.isArray(body.resultadoIds) || !body.resultadoIds.length || body.resultadoIds.length > 500) throw c.error(400, 'Seleccione de 1 a 500 resultados.');
        resultadoIds = body.resultadoIds.map(c.id);
        if (new Set(resultadoIds).size !== resultadoIds.length) throw c.error(400, 'Resultados repetidos.');
    } else if (body.resultadoIds !== undefined) throw c.error(400, 'El envio completo no requiere seleccionar resultados.');
    return { modo: body.modo, resultadoIds, fechaEnvio, referenciaEnvio: opt(body.referenciaEnvio, 200), motivoEnvioTardio: opt(body.motivoEnvioTardio, 1000) };
}
function resultadoPrevisto(m, r) {
    if (!m || m.estado !== 'activa') return false;
    return (m.procedimientosPrevistos || []).some(p => String(p.procedimientoId) === String(r.procedimientoId) &&
        String(p.familiaProcedimientoId) === String(r.familiaProcedimientoId) && p.procedimientoVersion === r.procedimientoVersion &&
        p.tipoResultado === r.tipoResultado && p.unidadMedida === r.unidadMedida);
}
async function registrar(rondaId, body, usuario) {
    c.id(rondaId); c.uid(usuario); const d = datos(body);
    return c.transaccion(async (M, ses) => {
        const ronda = await c.bloquearRondaAbierta(M, ses, rondaId);
        const muestras = await M.MuestraCCE_V2.find({ rondaId }).session(ses).lean();
        const activas = muestras.filter(m => m.estado === 'activa');
        if (!activas.length) throw c.error(409, 'La ronda no contiene muestras activas.');
        const porMuestra = new Map(muestras.map(m => [String(m._id), m]));
        const resultados = await M.ResultadoCCE_V2.find({ muestraId: { $in: muestras.map(m => m._id) } }).session(ses);
        if (resultados.some(r => !resultadoPrevisto(porMuestra.get(String(r.muestraId)), r))) throw c.error(409, 'Existen resultados fuera del plan de la ronda; requieren revision.');
        let seleccionados;
        if (d.modo === 'completo') {
            // Un envio completo exige que cada muestra activa tenga plan y todos sus previstos capturados.
            const capturados = new Set(resultados.map(r => String(r.muestraId) + ':' + String(r.procedimientoId)));
            if (activas.some(m => !m.procedimientosPrevistos?.length || m.procedimientosPrevistos.some(p => !capturados.has(String(m._id) + ':' + String(p.procedimientoId)))))
                throw c.error(409, 'Faltan resultados de procedimientos previstos. Use envio parcial si corresponde.');
            seleccionados = resultados.filter(r => r.estado === 'capturado');
        } else {
            const mapa = new Map(resultados.map(r => [String(r._id), r]));
            seleccionados = d.resultadoIds.map(id => mapa.get(id));
            if (seleccionados.some(r => !r || r.estado !== 'capturado')) throw c.error(409, 'Seleccione exclusivamente resultados capturados de esta ronda.');
        }
        if (!seleccionados.length) throw c.error(409, 'No hay resultados pendientes de envio.');
        if (seleccionados.length > 500) throw c.error(400, 'El lote de envio admite hasta 500 resultados; registre envios parciales.');
        if (seleccionados.some(r => d.fechaEnvio < r.fechaProcesamiento)) throw c.error(400, 'El envio no puede preceder al procesamiento.');
        const fueraPlazo = d.fechaEnvio > ronda.fechaLimiteEnvio;
        if (fueraPlazo && !d.motivoEnvioTardio) throw c.error(400, 'Justifique el envio fuera de plazo.');
        if (!fueraPlazo && d.motivoEnvioTardio) throw c.error(400, 'El motivo fuera de plazo no aplica.');
        // El bloqueo de ronda serializa los cambios de muestras, resultados, fechas y envios.
        const loteEnvioId = new mongoose.Types.ObjectId();
        for (const r of seleccionados) {
            r.estado = 'enviado'; r.fechaEnvio = d.fechaEnvio; r.loteEnvioId = loteEnvioId; r.enviadoPor = usuario;
            r.referenciaEnvio = d.referenciaEnvio; r.fechaLimiteEnvioRegistro = ronda.fechaLimiteEnvio; r.fueraPlazo = fueraPlazo; r.motivoEnvioTardio = d.motivoEnvioTardio;
            await r.save({ session: ses });
            await c.auditar(M, ses, 'resultado', r, 'envio_resultado', usuario, JSON.stringify({
                loteEnvioId: String(loteEnvioId), fechaEnvio: c.dia(d.fechaEnvio), fueraPlazo, referencia: d.referenciaEnvio
            }));
        }
        await c.auditar(M, ses, 'ronda', ronda, 'envio_' + d.modo, usuario, JSON.stringify({
            loteEnvioId: String(loteEnvioId), cantidad: seleccionados.length, fechaEnvio: c.dia(d.fechaEnvio), plazo: c.dia(ronda.fechaLimiteEnvio),
            fueraPlazo, referencia: d.referenciaEnvio, motivoEnvioTardio: d.motivoEnvioTardio
        }));
        return { loteEnvioId, rondaId, fechaEnvio: d.fechaEnvio, fechaLimiteEnvio: ronda.fechaLimiteEnvio, fueraPlazo,
            total: seleccionados.length, resultadoIds: seleccionados.map(r => r._id), modo: d.modo };
    });
}
async function listar(rondaId) {
    c.id(rondaId);
    const M = obtenerModelosCCE_V2();
    if (!(await M.RondaCCE_V2.exists({ _id: rondaId }))) throw c.error(404, 'Ronda no encontrada.');
    const muestras = await M.MuestraCCE_V2.find({ rondaId }).select('_id').lean();
    const rs = await M.ResultadoCCE_V2.find({ muestraId: { $in: muestras.map(m => m._id) }, estado: { $in: ['enviado','informe_recibido','revisado'] } })
        .select('loteEnvioId fechaEnvio enviadoPor referenciaEnvio fechaLimiteEnvioRegistro fueraPlazo motivoEnvioTardio').lean();
    const lotes = new Map(); let sinLote = 0;
    for (const r of rs) {
        if (!r.loteEnvioId) { sinLote++; continue; }
        const k = String(r.loteEnvioId);
        if (!lotes.has(k)) lotes.set(k, { loteEnvioId: k, fechaEnvio: r.fechaEnvio, enviadoPor: r.enviadoPor,
            referenciaEnvio: r.referenciaEnvio, fechaLimiteEnvio: r.fechaLimiteEnvioRegistro, fueraPlazo: r.fueraPlazo,
            motivoEnvioTardio: r.motivoEnvioTardio, resultadoIds: [] });
        lotes.get(k).resultadoIds.push(r._id);
    }
    const registros = [...lotes.values()].map(l => ({ ...l, total: l.resultadoIds.length })).sort((a,b) => b.fechaEnvio - a.fechaEnvio || b.loteEnvioId.localeCompare(a.loteEnvioId));
    return { registros, total: registros.length, resultadosSinLote: sinLote };
}
module.exports = { registrar, listar };
