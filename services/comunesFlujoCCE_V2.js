'use strict';
const { obtenerConexionCCE_V2 } = require('../config/databaseCCE_V2');
const { obtenerModelosCCE_V2 } = require('../models/cceV2');
const error = (status, mensaje) => Object.assign(new Error(mensaje), { status, esErrorCCE: true });
function id(v) {
    if (typeof v !== 'string' || !/^[a-f0-9]{24}$/i.test(v)) throw error(400, 'Identificador invalido.');
    return v.toLowerCase();
}
function texto(v, max) {
    if (typeof v !== 'string' || !v.trim() || v.trim().length > max || /[\u0000-\u001f\u007f]/.test(v)) throw error(400, 'Texto invalido.');
    return v.trim();
}
function uid(v) {
    if (texto(v, 128) !== v || /\s/.test(v)) throw error(400, 'Usuario invalido.');
    return v;
}
function claves(body, permitidas) {
    if (!body || typeof body !== 'object' || Object.getPrototypeOf(body) !== Object.prototype || Object.keys(body).some(k => !permitidas.includes(k)))
        throw error(400, 'Campos no permitidos.');
}
// Fecha de calendario, no una hora local ni un instante clinico. Leer siempre el componente YYYY-MM-DD en UTC.
function fechaCalendario(v) {
    if (typeof v !== 'string' || !/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(v)) throw error(400, 'Fecha requerida en formato AAAA-MM-DD.');
    const f = new Date(v + 'T00:00:00.000Z');
    if (!Number.isFinite(f.getTime()) || f.toISOString().slice(0, 10) !== v) throw error(400, 'Fecha de calendario invalida.');
    return f;
}
function dia(f) { return f.toISOString().slice(0, 10); }
function hoyLaboratorio() {
    const zona = process.env.ZONA_HORARIA_LABORATORIO || 'America/Mexico_City';
    const partes = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' })
        .formatToParts(new Date()).map(x => [x.type, x.value]));
    return fechaCalendario(partes.year + '-' + partes.month + '-' + partes.day);
}
function decision(body) {
    claves(body, ['confirmar', 'motivo']);
    if (body.confirmar !== true) throw error(400, 'Confirme expresamente la decision.');
    return texto(body.motivo, 1000);
}
function paginacion(query, permitidas) {
    if (!query || typeof query !== 'object' || Array.isArray(query) || Object.keys(query).some(k => !['pagina', 'limite', ...permitidas].includes(k)))
        throw error(400, 'Filtros invalidos.');
    const entero = (v, def, max) => {
        if (v === undefined) return def;
        if (typeof v !== 'string' || !/^[1-9][0-9]*$/.test(v) || !Number.isSafeInteger(Number(v)) || Number(v) > max) throw error(400, 'Paginacion invalida.');
        return Number(v);
    };
    return { pagina: entero(query.pagina, 1, 10000), limite: entero(query.limite, 50, 100) };
}
async function transaccion(work) {
    const cn = obtenerConexionCCE_V2(), ses = await cn.startSession();
    try {
        let out;
        await ses.withTransaction(async () => { out = await work(obtenerModelosCCE_V2(), ses); });
        return out;
    } catch (e) {
        if (e.esErrorCCE) throw e;
        if (e.code === 11000) throw error(409, 'Registro duplicado.');
        if (['ValidationError', 'CastError', 'StrictModeError'].includes(e.name)) throw error(400, 'Datos invalidos.');
        throw e;
    } finally { await ses.endSession(); }
}
async function auditar(M, ses, entidad, doc, accion, usuario, detalle) {
    await M.AuditoriaCCE_V2.create([{ entidad, entidadId: doc._id, accion, usuarioUid: usuario, detalle }], { session: ses });
}
// Todas las futuras escrituras de muestras/resultados de una ronda deben adquirir este mismo bloqueo.
async function bloquearRondaAbierta(M, ses, rondaId) {
    const r = await M.RondaCCE_V2.findOneAndUpdate({ _id: rondaId, estado: 'abierta' }, { $inc: { __v: 1 } },
        { session: ses, returnDocument: 'after', timestamps: false });
    if (!r) {
        if (!(await M.RondaCCE_V2.exists({ _id: rondaId }).session(ses))) throw error(404, 'Ronda no encontrada.');
        throw error(409, 'La ronda no esta abierta.');
    }
    return r;
}
module.exports = { error, id, texto, uid, claves, fechaCalendario, dia, hoyLaboratorio, decision, paginacion, transaccion, auditar, bloquearRondaAbierta };
