'use strict';
const { obtenerConexionCCE_V2 } = require('../config/databaseCCE_V2');
const { obtenerModelosCCE_V2 } = require('../models/cceV2');
function error(status, mensaje) { return Object.assign(new Error(mensaje), { status, esErrorCCE: true }); }
const collation = { locale: 'es', strength: 2 };
const camposProveedor = { codigo: 100, nombre: 200, contacto: 200, correo: 254, sitioWeb: 500 };
const camposPrograma = { codigo: 100, nombre: 200, descripcion: 2000 };
const opcionales = new Set(['contacto', 'correo', 'sitioWeb', 'descripcion']);
function validarId(valor) {
    if (typeof valor !== 'string' || !/^[a-f0-9]{24}$/i.test(valor)) throw error(400, 'Identificador invalido.');
    return valor;
}
function actorValido(uid) {
    if (typeof uid !== 'string' || !uid || uid.length > 128 || /\s/.test(uid)) throw error(400, 'Usuario invalido.');
    return uid;
}
function plano(obj) { return obj && typeof obj === 'object' && Object.getPrototypeOf(obj) === Object.prototype; }
function texto(campo, valor, max) {
    if (valor === null && opcionales.has(campo)) return null;
    if (typeof valor !== 'string') throw error(400, 'Campo invalido: ' + campo);
    const v = valor.trim();
    if (!v && opcionales.has(campo)) return null;
    if (!v || v.length > max || /[\u0000-\u001f\u007f]/.test(v)) throw error(400, 'Campo invalido: ' + campo);
    if (campo === 'correo' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw error(400, 'Correo invalido.');
    if (campo === 'sitioWeb') {
        let u; try { u = new URL(v); } catch { throw error(400, 'URL invalida.'); }
        if (!['https:', 'http:'].includes(u.protocol) || !u.hostname || u.username || u.password) throw error(400, 'URL invalida.');
    }
    return v;
}
function validarDatos(body, tipo, crear) {
    if (!plano(body)) throw error(400, 'Datos invalidos.');
    const campos = tipo === 'proveedor' ? camposProveedor : camposPrograma;
    const resultado = {};
    for (const [k, v] of Object.entries(body)) {
        if (tipo === 'programa' && crear && k === 'proveedorId') { resultado[k] = validarId(v); continue; }
        if (!Object.hasOwn(campos, k) || (!crear && k === 'codigo')) throw error(400, 'Campo no permitido: ' + k);
        resultado[k] = texto(k, v, campos[k]);
    }
    if (crear && (!resultado.codigo || !resultado.nombre || (tipo === 'programa' && !resultado.proveedorId))) throw error(400, 'Faltan campos obligatorios.');
    if (!Object.keys(resultado).length) throw error(400, 'No hay cambios.');
    return resultado;
}
function activoValido(body) {
    if (!plano(body) || Object.keys(body).length !== 1 || typeof body.activo !== 'boolean') throw error(400, 'Indique activo como booleano.');
    return body.activo;
}
function filtros(query, tipo) {
    if (!query || typeof query !== 'object' || Array.isArray(query)) throw error(400, 'Filtros invalidos.');
    const permitidos = ['incluirInactivos', 'pagina', 'limite', ...(tipo === 'programa' ? ['proveedorId'] : [])];
    for (const k of Object.keys(query)) if (!permitidos.includes(k)) throw error(400, 'Filtro no permitido: ' + k);
    if (query.incluirInactivos !== undefined && !['true', 'false'].includes(query.incluirInactivos)) throw error(400, 'Filtro de estado invalido.');
    const entero = (valor, def, max) => {
        if (valor === undefined) return def;
        if (typeof valor !== 'string' || !/^[1-9][0-9]*$/.test(valor) || !Number.isSafeInteger(Number(valor)) || Number(valor) > max) throw error(400, 'Paginacion invalida.');
        return Number(valor);
    };
    const filtro = query.incluirInactivos === 'true' ? {} : { activo: true };
    if (query.proveedorId !== undefined) filtro.proveedorId = validarId(query.proveedorId);
    return { filtro, pagina: entero(query.pagina, 1, 10000), limite: entero(query.limite, 50, 100) };
}
function traducir(e) {
    if (e.esErrorCCE) return e;
    if (e.code === 11000) return error(409, 'Ya existe un registro con ese codigo.');
    if (['ValidationError', 'CastError', 'StrictModeError'].includes(e.name)) return error(400, 'Datos invalidos.');
    return e;
}
async function transaccion(work) {
    const cn = obtenerConexionCCE_V2();
    const session = await cn.startSession();
    try {
        let out;
        await session.withTransaction(async () => { out = await work(obtenerModelosCCE_V2(), session); });
        return out;
    } catch (e) { throw traducir(e); }
    finally { await session.endSession(); }
}
async function auditar(M, session, entidad, doc, accion, uid, detalle) {
    await M.AuditoriaCCE_V2.create([{ entidad, entidadId: doc._id, accion, usuarioUid: uid, detalle }], { session });
}
function modelo(M, tipo) { return tipo === 'proveedor' ? M.ProveedorCCE_V2 : M.ProgramaCCE_V2; }
async function consultar(tipo, id) {
    validarId(id);
    const doc = await modelo(obtenerModelosCCE_V2(), tipo).findById(id).lean();
    if (!doc) throw error(404, 'Registro no encontrado.');
    return doc;
}
async function listar(tipo, query = {}) {
    const { filtro, pagina, limite } = filtros(query, tipo);
    const Model = modelo(obtenerModelosCCE_V2(), tipo);
    const [registros, total] = await Promise.all([
        Model.find(filtro).collation(collation).sort({ nombre: 1, _id: 1 }).skip((pagina - 1) * limite).limit(limite).lean(),
        Model.countDocuments(filtro)
    ]);
    return { registros, total, pagina, limite };
}
// Bloquear el documento padre con una escritura dentro de la transaccion.
// Evita una alta/activacion de programa simultanea con la desactivacion del proveedor.
async function bloquearProveedor(M, session, id, exigirActivo) {
    const proveedor = await M.ProveedorCCE_V2.findOneAndUpdate(
        { _id: id, ...(exigirActivo ? { activo: true } : {}) }, { $inc: { __v: 1 } },
        { session, returnDocument: 'after', timestamps: false });
    if (!proveedor) throw error(409, 'Proveedor inexistente o inactivo.');
    return proveedor;
}
async function crear(tipo, body, uid) {
    actorValido(uid); const datos = validarDatos(body, tipo, true);
    return transaccion(async (M, session) => {
        if (tipo === 'programa') await bloquearProveedor(M, session, datos.proveedorId, true);
        const [doc] = await modelo(M, tipo).create([{ ...datos, creadoPor: uid, activo: true }], { session });
        await auditar(M, session, tipo, doc, 'alta', uid, 'Alta de ' + tipo + ': ' + doc.codigo);
        return doc.toObject();
    });
}
async function editar(tipo, id, body, uid) {
    validarId(id); actorValido(uid); const datos = validarDatos(body, tipo, false);
    return transaccion(async (M, session) => {
        const doc = await modelo(M, tipo).findById(id).session(session);
        if (!doc) throw error(404, 'Registro no encontrado.');
        const cambios = Object.keys(datos).filter(k => doc[k] !== datos[k]);
        if (!cambios.length) return doc.toObject();
        const detalle = JSON.stringify(cambios.map(campo => ({ campo, anterior: doc[campo] ?? null, nuevo: datos[campo] })));
        // El modelo de auditoria tiene limite de 4000. Si se supera, no hay edicion parcial.
        if (detalle.length > 4000) throw error(400, 'Edite menos campos por solicitud.');
        for (const k of cambios) doc[k] = datos[k];
        await doc.save({ session });
        await auditar(M, session, tipo, doc, 'edicion', uid, detalle);
        return doc.toObject();
    });
}
async function cambiarEstado(tipo, id, body, uid) {
    validarId(id); actorValido(uid); const activo = activoValido(body);
    return transaccion(async (M, session) => {
        const doc = tipo === 'proveedor' ? await M.ProveedorCCE_V2.findById(id).session(session) : await M.ProgramaCCE_V2.findById(id).session(session);
        if (!doc) throw error(404, 'Registro no encontrado.');
        if (doc.activo === activo) return doc.toObject();
        if (tipo === 'programa' && activo) await bloquearProveedor(M, session, doc.proveedorId, true);
        if (tipo === 'proveedor') {
            await bloquearProveedor(M, session, doc._id, false);
            if (!activo && await M.ProgramaCCE_V2.exists({ proveedorId: doc._id, activo: true }).session(session))
                throw error(409, 'Desactive primero los programas activos de este proveedor.');
            // Volver a leer la version incrementada antes de guardar.
            await M.ProveedorCCE_V2.updateOne({ _id: doc._id }, { $set: { activo } }, { session, runValidators: true });
        } else {
            doc.activo = activo; await doc.save({ session });
        }
        const actualizado = await modelo(M, tipo).findById(id).session(session);
        await auditar(M, session, tipo, actualizado, activo ? 'reactivacion' : 'desactivacion', uid, 'Estado cambiado a ' + String(activo));
        return actualizado.toObject();
    });
}
function para(tipo) {
    return Object.freeze({
        crear: (body, uid) => crear(tipo, body, uid),
        listar: query => listar(tipo, query),
        consultar: id => consultar(tipo, id),
        editar: (id, body, uid) => editar(tipo, id, body, uid),
        cambiarEstado: (id, body, uid) => cambiarEstado(tipo, id, body, uid)
    });
}
module.exports = { proveedores: para('proveedor'), programas: para('programa') };
