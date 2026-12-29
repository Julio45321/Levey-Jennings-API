'use strict';
const { obtenerConexionCCE_V2 } = require('../config/databaseCCE_V2');
const { obtenerModelosCCE_V2 } = require('../models/cceV2');
const { obtenerModeloETaCCE_V2, tiposFuente } = require('../models/cceV2/especificacionETa');
const estados = ['propuesta', 'autorizada', 'sustituida', 'retirada', 'descartada'];
const error = (status, mensaje) => Object.assign(new Error(mensaje), { status, esErrorCCE: true });
const plano = x => x && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype;
function id(v) { if (typeof v !== 'string' || !/^[0-9a-f]{24}$/i.test(v)) throw error(400, 'Identificador invalido.'); return v; }
function texto(v, max) {
    if (typeof v !== 'string' || !v.trim() || v.trim().length > max || /[\u0000-\u001f\u007f]/.test(v)) throw error(400, 'Texto invalido.');
    return v.trim();
}
function uid(v) { const x = texto(v, 128); if (x !== v || /\s/.test(x)) throw error(400, 'Usuario invalido.'); return x; }
function claves(obj, permitidas) {
    if (!plano(obj) || Object.keys(obj).some(k => !permitidas.includes(k))) throw error(400, 'Campos no permitidos.');
}
function numero(v) {
    if (v === undefined || v === null) return null;
    if (typeof v !== 'number' || !Number.isFinite(v)) throw error(400, 'Limite numerico invalido.');
    return v;
}
function validarContenido(body, incluirId) {
    claves(body, ['fuente', 'criterio', 'justificacion', 'tramos', ...(incluirId ? ['procedimientoId'] : [])]);
    claves(body.fuente, ['tipo', 'nombre', 'version', 'referencia']);
    if (!tiposFuente.includes(body.fuente.tipo)) throw error(400, 'Tipo de fuente invalido.');
    if (!Array.isArray(body.tramos) || !body.tramos.length || body.tramos.length > 30) throw error(400, 'Debe incluir entre 1 y 30 tramos.');
    return {
        ...(incluirId ? { procedimientoId: id(body.procedimientoId) } : {}),
        fuente: { tipo: body.fuente.tipo, nombre: texto(body.fuente.nombre, 200), version: texto(body.fuente.version, 150), referencia: texto(body.fuente.referencia, 1000) },
        criterio: texto(body.criterio, 2000), justificacion: texto(body.justificacion, 2000),
        tramos: body.tramos.map(t => {
            claves(t, ['minimoIncluido', 'maximoExcluido', 'tipo', 'porcentaje', 'valorAbsoluto', 'seleccion']);
            if (!['porcentual', 'absoluto', 'combinado'].includes(t.tipo)) throw error(400, 'Tipo de limite invalido.');
            if (![undefined, null, 'mayor', 'menor'].includes(t.seleccion)) throw error(400, 'Seleccion invalida.');
            return { minimoIncluido: numero(t.minimoIncluido), maximoExcluido: numero(t.maximoExcluido), tipo: t.tipo,
                porcentaje: numero(t.porcentaje), valorAbsoluto: numero(t.valorAbsoluto), seleccion: t.seleccion ?? null };
        })
    };
}
function decision(body) {
    claves(body, ['confirmar', 'motivo']);
    if (body.confirmar !== true) throw error(400, 'Confirme expresamente la decision.');
    return texto(body.motivo, 1000);
}
async function tx(fn) {
    const cn = obtenerConexionCCE_V2();
    const ses = await cn.startSession();
    try {
        let r;
        await ses.withTransaction(async () => { r = await fn(obtenerModelosCCE_V2(), obtenerModeloETaCCE_V2(), ses); });
        return r;
    } catch (e) {
        if (e.esErrorCCE) throw e;
        if (e.code === 11000) throw error(409, 'Especificacion en conflicto.');
        if (['ValidationError', 'CastError', 'StrictModeError'].includes(e.name)) throw error(400, 'Especificacion invalida.');
        throw e;
    } finally { await ses.endSession(); }
}
async function bloquear(M, ses, procedimientoId, activo) {
    const p = await M.ProcedimientoCCE_V2.findOneAndUpdate(
        { _id: procedimientoId, tipoResultado: 'cuantitativo', ...(activo ? { activo: true } : {}) },
        { $inc: { __v: 1 } }, { session: ses, returnDocument: 'after', timestamps: false });
    if (!p) throw error(409, 'Se requiere un procedimiento cuantitativo compatible.');
    return p;
}
async function audit(M, ses, doc, accion, usuario, detalle) {
    await M.AuditoriaCCE_V2.create([{ entidad: 'especificacion', entidadId: doc._id, accion, usuarioUid: usuario, detalle }], { session: ses });
}
async function buscar(E, ses, identificador) {
    const d = await E.findById(identificador).session(ses);
    if (!d) throw error(404, 'Especificacion no encontrada.');
    return d;
}
async function crear(body, usuario) {
    uid(usuario); const contenido = validarContenido(body, true);
    return tx(async (M, E, ses) => {
        const p = await bloquear(M, ses, contenido.procedimientoId, true);
        if (await E.exists({ procedimientoId: p._id, estado: 'propuesta' }).session(ses)) throw error(409, 'Ya hay una propuesta pendiente.');
        const previa = await E.findOne({ procedimientoId: p._id }).sort({ version: -1 }).session(ses);
        const [d] = await E.create([{ ...contenido, procedimientoVersion: p.version, unidadMedida: p.unidadMedida,
            version: previa ? previa.version + 1 : 1, anteriorId: previa ? previa._id : null, creadoPor: usuario, estado: 'propuesta' }], { session: ses });
        await audit(M, ses, d, 'propuesta_eta', usuario, 'Nueva version ' + d.version + ' de ETa.');
        return d.toObject();
    });
}
async function editar(identificador, body, usuario) {
    id(identificador); uid(usuario); const contenido = validarContenido(body, false);
    return tx(async (M, E, ses) => {
        const d = await buscar(E, ses, identificador);
        await bloquear(M, ses, d.procedimientoId, true);
        if (d.estado !== 'propuesta') throw error(409, 'Solo se modifican propuestas.');
        for (const [k, v] of Object.entries(contenido)) d[k] = v;
        await d.save({ session: ses });
        await audit(M, ses, d, 'edicion_propuesta_eta', usuario, 'Actualizacion de fuente, criterio, justificacion y tramos de una propuesta.');
        return d.toObject();
    });
}
async function autorizar(identificador, body, usuario) {
    id(identificador); uid(usuario); const motivo = decision(body);
    return tx(async (M, E, ses) => {
        const d = await buscar(E, ses, identificador);
        const p = await bloquear(M, ses, d.procedimientoId, true);
        if (d.estado !== 'propuesta') throw error(409, 'Solo se autoriza una propuesta.');
        if (p.version !== d.procedimientoVersion || p.unidadMedida !== d.unidadMedida) throw error(409, 'Procedimiento incompatible.');
        if (await E.exists({ procedimientoId: d.procedimientoId, estado: 'autorizada' }).session(ses)) throw error(409, 'Retire primero la especificacion vigente.');
        d.estado = 'autorizada'; d.autorizadoPor = usuario; d.motivoAutorizacion = motivo; d.fechaInicioVigencia = new Date();
        await d.save({ session: ses });
        await audit(M, ses, d, 'autorizacion_eta', usuario, motivo);
        return d.toObject();
    });
}
async function cerrar(identificador, body, usuario, estado) {
    id(identificador); uid(usuario); const motivo = decision(body);
    return tx(async (M, E, ses) => {
        const d = await buscar(E, ses, identificador);
        await bloquear(M, ses, d.procedimientoId, false);
        if (d.estado !== (estado === 'descartada' ? 'propuesta' : 'autorizada')) throw error(409, 'Estado incompatible con la decision.');
        const ahora = new Date();
        if (estado === 'retirada' && ahora <= d.fechaInicioVigencia) throw error(409, 'Fecha de cierre no valida.');
        d.estado = estado; d.cerradoPor = usuario; d.motivoCierre = motivo; d.fechaCierre = ahora;
        if (estado === 'retirada') d.fechaFinVigencia = ahora;
        await d.save({ session: ses });
        await audit(M, ses, d, estado === 'retirada' ? 'retiro_eta' : 'descarte_eta', usuario, motivo);
        return d.toObject();
    });
}
async function consultar(identificador) {
    id(identificador); const d = await obtenerModeloETaCCE_V2().findById(identificador).lean();
    if (!d) throw error(404, 'Especificacion no encontrada.');
    return d;
}
async function listar(query = {}) {
    if (!query || typeof query !== 'object' || Array.isArray(query) || Object.keys(query).some(k => !['procedimientoId', 'estado', 'pagina', 'limite'].includes(k))) throw error(400, 'Filtros invalidos.');
    const filtro = {};
    if (query.procedimientoId !== undefined) filtro.procedimientoId = id(query.procedimientoId);
    if (query.estado !== undefined) { if (!estados.includes(query.estado)) throw error(400, 'Estado invalido.'); filtro.estado = query.estado; }
    const entero = (x, def, max) => {
        if (x === undefined) return def;
        if (typeof x !== 'string' || !/^[1-9][0-9]*$/.test(x) || !Number.isSafeInteger(Number(x)) || Number(x) > max) throw error(400, 'Paginacion invalida.');
        return Number(x);
    };
    const pagina = entero(query.pagina, 1, 10000), limite = entero(query.limite, 50, 100), E = obtenerModeloETaCCE_V2();
    const [registros, total] = await Promise.all([E.find(filtro).sort({ createdAt: -1, _id: -1 }).skip((pagina - 1) * limite).limit(limite).lean(), E.countDocuments(filtro)]);
    return { registros, total, pagina, limite };
}
// Consulta de la version autorizada y vigente. Si el procedimiento ya no esta activo, no devuelve una meta operativa.
async function vigente(procedimientoId) {
    id(procedimientoId);
    if (!(await obtenerModelosCCE_V2().ProcedimientoCCE_V2.exists({ _id: procedimientoId, activo: true, tipoResultado: 'cuantitativo' }))) throw error(404, 'Procedimiento no disponible.');
    const d = await obtenerModeloETaCCE_V2().findOne({ procedimientoId, estado: 'autorizada', fechaInicioVigencia: { $lte: new Date() } }).lean();
    if (!d) throw error(404, 'No hay ETa vigente.');
    return d;
}

// Alta o sustitución explícita del ETa porcentual uniforme. No cambia los criterios
// complejos ni propuestas anteriores. El bloqueo y la auditoría son los mismos del CCE.
async function guardarVersionSimple(body, usuario, auth) {
    uid(usuario);
    claves(body, ['procedimientoId', 'procedimientoVersion', 'vigenteId', 'ultimaId',
        'porcentaje', 'fuente', 'motivo', 'confirmar']);
    if (body.confirmar !== true || !Number.isSafeInteger(body.procedimientoVersion) ||
        body.procedimientoVersion < 1 || !(typeof body.porcentaje === 'number' &&
        Number.isFinite(body.porcentaje) && body.porcentaje > 0)) throw error(400, 'Confirme el porcentaje y el procedimiento.');
    const vigenteId = body.vigenteId === null ? null : id(body.vigenteId);
    const ultimaId = body.ultimaId === null ? null : id(body.ultimaId);
    const motivo = texto(body.motivo, 1000);
    const contenido = validarContenido({
        procedimientoId: body.procedimientoId, fuente: body.fuente,
        criterio: 'ETa porcentual uniforme, aplicabilidad a niveles confirmada por el usuario.',
        justificacion: motivo,
        tramos: [{ tipo: 'porcentual', porcentaje: body.porcentaje }]
    }, true);
    const compat = await require('./procedimientosCCI_CCE_V2.service').procedimientos.compatibilidad(contenido.procedimientoId, auth);
    if (compat?.compatible !== true) throw error(409, 'El procedimiento ya no es compatible con CCI.');
    return tx(async (M, E, ses) => {
        const p = await bloquear(M, ses, contenido.procedimientoId, true);
        if (p.version !== body.procedimientoVersion) throw error(409, 'La version del procedimiento cambio.');
        if (await E.exists({ procedimientoId: p._id, estado: 'propuesta' }).session(ses))
            throw error(409, 'Hay una propuesta pendiente. Resuelvala en la configuracion anterior.');
        const anterior = await E.findOne({ procedimientoId: p._id }).sort({ version: -1 }).session(ses);
        const actual = await E.findOne({ procedimientoId: p._id, estado: 'autorizada' }).session(ses);
        if ((anterior ? String(anterior._id) : null) !== ultimaId ||
            (actual ? String(actual._id) : null) !== vigenteId)
            throw error(409, 'La especificacion cambio. Consulte nuevamente antes de guardar.');
        const ahora = new Date();
        if (!Number.isSafeInteger((anterior?.version ?? 0) + 1)) throw error(409, 'Version no disponible.');
        if (actual) {
            const t = actual.tramos?.[0];
            if (actual.procedimientoVersion !== p.version || actual.unidadMedida !== p.unidadMedida ||
                actual.tramos.length !== 1 || t?.tipo !== 'porcentual' || t.minimoIncluido != null ||
                t.maximoExcluido != null || t.valorAbsoluto != null || t.seleccion != null ||
                !(t.porcentaje > 0) || !(ahora > actual.fechaInicioVigencia))
                throw error(409, 'ETa complejo o vigencia incompatible. Use la configuracion anterior.');
            actual.estado = 'sustituida';
            actual.cerradoPor = usuario; actual.motivoCierre = motivo;
            actual.fechaCierre = ahora; actual.fechaFinVigencia = ahora;
            await actual.save({ session: ses });
            await audit(M, ses, actual, 'sustitucion_eta', usuario, motivo);
        }
        const [d] = await E.create([{ ...contenido, procedimientoVersion: p.version, unidadMedida: p.unidadMedida,
            version: (anterior?.version ?? 0) + 1, anteriorId: anterior?._id ?? null,
            creadoPor: usuario, estado: 'autorizada', autorizadoPor: usuario,
            motivoAutorizacion: motivo, fechaInicioVigencia: ahora }], { session: ses });
        await audit(M, ses, d, 'autorizacion_eta', usuario, motivo);
        return d.toObject();
    });
}
module.exports = { guardarVersionSimple, crear, editar, autorizar, retirar: (i, b, u) => cerrar(i, b, u, 'retirada'), descartar: (i, b, u) => cerrar(i, b, u, 'descartada'), consultar, listar, vigente };
