const mongoose = require("mongoose");
const Analito = require("../models/analito");
const Equipo = require("../models/equipo");
const Departamento = require("../models/departamento");
const { validarEntornoCCI_V2 } = require("../config/entornoCCI_V2");

function errorServicio(status, mensaje) {
    return Object.assign(new Error(mensaje), { status });
}
function verificarEntorno() {
    let base;
    try { base = validarEntornoCCI_V2(); }
    catch { throw errorServicio(503, "Entorno CCI V2 no disponible."); }
    if (mongoose.connection.readyState !== 1 || mongoose.connection.name !== base) {
        throw errorServicio(503, "Base de datos CCI V2 no disponible.");
    }
}
function validarId(id) {
    if (typeof id !== "string" || !/^[a-f0-9]{24}$/i.test(id)) throw errorServicio(400, "Identificador invalido.");
}
function validarResponsable(uid) {
    if (typeof uid !== "string" || !uid.trim()) throw errorServicio(401, "Usuario no autenticado.");
    return uid.trim();
}
// aceptar exclusivamente campos editables y tipos explicitos
function validarDatos(datos, nuevo = false) {
    const obligatorios = ["departamentoId", "equipoId", "nombre", "codigo", "unidadMedida", "nivelesControl", "medicionesPorNivel"];
    const permitidos = [...obligatorios, "metodo", "descripcion", "orden"];
    if (!datos || typeof datos !== "object" || Array.isArray(datos)) throw errorServicio(400, "Datos invalidos.");
    const claves = Object.keys(datos);
    if (!claves.length || claves.some(c => !permitidos.includes(c))) throw errorServicio(400, "Campos no permitidos o vacios.");
    if (nuevo && obligatorios.some(c => !Object.hasOwn(datos, c))) throw errorServicio(400, "Faltan campos obligatorios.");
    const campos = {};
    for (const campo of claves) {
        const valor = datos[campo];
        if (campo === "nivelesControl") {
            if (!Array.isArray(valor) || valor.length < 1 || valor.length > 3 || Array.from(valor).some(n => !n || typeof n !== "object" || Array.isArray(n) || Object.keys(n).length !== 2 || !["Nivel 1", "Nivel 2", "Nivel 3"].includes(n.nivelControl) || !["bajo", "normal", "alto"].includes(n.tipoNivel)) || new Set(valor.map(n => n.nivelControl)).size !== valor.length) throw errorServicio(400, "Niveles de control invalidos.");
            campos[campo] = valor.map(n => ({ nivelControl: n.nivelControl, tipoNivel: n.tipoNivel }));
        } else if (campo === "medicionesPorNivel") {
            if (![1, 2].includes(valor)) throw errorServicio(400, "Cantidad de mediciones invalida.");
            campos[campo] = valor;
        } else if (campo === "orden") {
            if (!Number.isSafeInteger(valor) || valor < 0) throw errorServicio(400, "Orden invalido.");
            campos[campo] = valor;
        } else {
            if (typeof valor !== "string") throw errorServicio(400, "Campo invalido: " + campo);
            campos[campo] = valor.trim();
            if (obligatorios.includes(campo) && !campos[campo]) throw errorServicio(400, "Campo obligatorio: " + campo);
            if (["departamentoId", "equipoId"].includes(campo)) validarId(campos[campo]);
        }
    }
    return campos;
}
async function verificarRelacion(departamentoId, equipoId) {
    const departamento = await Departamento.findById(departamentoId).select("activo").lean();
    if (!departamento) throw errorServicio(404, "Departamento no encontrado.");
    if (!departamento.activo) throw errorServicio(409, "Departamento inactivo.");
    const equipo = await Equipo.findById(equipoId).select("activo departamentoId").lean();
    if (!equipo) throw errorServicio(404, "Equipo no encontrado.");
    if (!equipo.activo) throw errorServicio(409, "Equipo inactivo.");
    if (String(equipo.departamentoId).toLowerCase() !== String(departamentoId).toLowerCase()) throw errorServicio(409, "El equipo no pertenece al departamento.");
}
function traducirError(error) {
    if (error.code === 11000) return errorServicio(409, "El codigo del analito ya existe.");
    if (["ValidationError", "CastError", "StrictModeError"].includes(error.name)) return errorServicio(400, "Datos del analito invalidos.");
    return error;
}
async function registrarAnalito(datos, uid) {
    verificarEntorno();
    const responsable = validarResponsable(uid);
    const campos = validarDatos(datos, true);
    await verificarRelacion(campos.departamentoId, campos.equipoId);
    try { return await Analito.create({ ...campos, activo: true, creadoPor: responsable }); }
    catch (error) { throw traducirError(error); }
}
async function listarAnalitos({ departamentoId, equipoId, incluirInactivos = false } = {}) {
    verificarEntorno();
    if (typeof incluirInactivos !== "boolean") throw errorServicio(400, "Filtro invalido.");
    const filtro = incluirInactivos ? {} : { activo: true };
    for (const [campo, valor] of Object.entries({ departamentoId, equipoId })) {
        if (valor !== undefined) { validarId(valor); filtro[campo] = valor; }
    }
    return Analito.find(filtro).sort({ orden: 1, nombre: 1, codigo: 1, _id: 1 }).lean();
}
async function consultarAnalito(id) {
    verificarEntorno();
    validarId(id);
    const analito = await Analito.findById(id).lean();
    if (!analito) throw errorServicio(404, "Analito no encontrado.");
    return analito;
}
// comparar niveles sin depender del orden de captura
function firmaNiveles(niveles) {
    return JSON.stringify(Array.from(niveles, n => ({
        nivelControl: n.nivelControl,
        tipoNivel: n.tipoNivel
    })).sort((a, b) => a.nivelControl.localeCompare(b.nivelControl)));
}
async function actualizarAnalito(id, datos, uid) {
    verificarEntorno();
    validarId(id);
    const responsable = validarResponsable(uid);
    const campos = validarDatos(datos);
    const anterior = await consultarAnalito(id);
    // preservar la identidad de la configuracion; crear otra para cambiar equipo o departamento
    for (const campo of ["departamentoId", "equipoId", "codigo"]) {
        if (Object.hasOwn(campos, campo)) {
            const normalizar = v => String(v).toUpperCase();
            if (normalizar(campos[campo]) !== normalizar(anterior[campo])) throw errorServicio(409, "La identidad del analito no se puede modificar.");
            delete campos[campo];
        }
    }
    await verificarRelacion(anterior.departamentoId, anterior.equipoId);
    try {
        // verificar la version almacenada antes de modificar la configuracion
        const version = anterior.versionConfiguracion;
        if (!Number.isSafeInteger(version) || version < 1) {
            throw errorServicio(409, "La configuracion requiere revision de version.");
        }
        const cambio = ["unidadMedida", "metodo", "medicionesPorNivel"].some(
            campo => Object.hasOwn(campos, campo) && campos[campo] !== anterior[campo]
        ) || (Object.hasOwn(campos, "nivelesControl") &&
            firmaNiveles(campos.nivelesControl) !== firmaNiveles(anterior.nivelesControl));
        if (cambio && !Number.isSafeInteger(version + 1)) {
            throw errorServicio(409, "Se alcanzo el limite de versiones.");
        }
        // impedir actualizaciones basadas en una version estadistica anterior
        const filtro = { _id: id, departamentoId: anterior.departamentoId,
            equipoId: anterior.equipoId, versionConfiguracion: version };
        const cambios = { ...campos, actualizadoPor: responsable,
            versionConfiguracion: cambio ? version + 1 : version };
        const analito = await Analito.findOneAndUpdate(filtro,
            { $set: cambios }, { returnDocument: 'after', runValidators: true });
        if (!analito) throw errorServicio(409, "El analito cambio durante la operacion.");
        return analito;
    } catch (error) { throw traducirError(error); }
}
async function cambiarEstadoAnalito(id, activo, uid) {
    verificarEntorno();
    validarId(id);
    const responsable = validarResponsable(uid);
    if (typeof activo !== "boolean") throw errorServicio(400, "Estado invalido.");
    const anterior = await consultarAnalito(id);
    if (activo) await verificarRelacion(anterior.departamentoId, anterior.equipoId);
    const analito = await Analito.findOneAndUpdate({ _id: id, departamentoId: anterior.departamentoId, equipoId: anterior.equipoId }, { $set: { activo, actualizadoPor: responsable } }, { returnDocument: 'after', runValidators: true });
    if (!analito) throw errorServicio(409, "El analito cambio durante la operacion.");
    return analito;
}
module.exports = { registrarAnalito, listarAnalitos, consultarAnalito, actualizarAnalito, cambiarEstadoAnalito };
