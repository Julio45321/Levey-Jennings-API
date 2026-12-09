const mongoose = require("mongoose");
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
    if (typeof id !== "string" || !/^[a-f0-9]{24}$/i.test(id)) {
        throw errorServicio(400, "Identificador invalido.");
    }
}

function validarResponsable(uid) {
    if (typeof uid !== "string" || !uid.trim()) {
        throw errorServicio(401, "Usuario no autenticado.");
    }
    return uid.trim();
}

// aceptar solamente campos editables
function validarDatos(datos, nuevo = false) {
    const obligatorios = ["departamentoId", "nombre", "codigo", "numeroSerie", "modelo", "marca", "ubicacion"];
    const permitidos = [...obligatorios, "descripcion"];
    if (!datos || typeof datos !== "object" || Array.isArray(datos)) {
        throw errorServicio(400, "Datos invalidos.");
    }
    const claves = Object.keys(datos);
    if (!claves.length || claves.some(c => !permitidos.includes(c))) {
        throw errorServicio(400, "Campos no permitidos o vacios.");
    }
    const campos = {};
    for (const campo of claves) {
        if (typeof datos[campo] !== "string") {
            throw errorServicio(400, "Campo invalido: " + campo);
        }
        campos[campo] = datos[campo].trim();
        if (campo !== "descripcion" && !campos[campo]) {
            throw errorServicio(400, "Campo obligatorio: " + campo);
        }
    }
    if (nuevo && obligatorios.some(c => !campos[c])) {
        throw errorServicio(400, "Faltan campos obligatorios.");
    }
    if (campos.departamentoId !== undefined) validarId(campos.departamentoId);
    return campos;
}

async function verificarDepartamento(id) {
    const departamento = await Departamento.findById(id).select("activo").lean();
    if (!departamento) throw errorServicio(404, "Departamento no encontrado.");
    if (!departamento.activo) throw errorServicio(409, "Departamento inactivo.");
}

function traducirError(error) {
    if (error.code === 11000) return errorServicio(409, "El codigo del equipo ya existe.");
    if (error.name === "ValidationError" || error.name === "CastError") {
        return errorServicio(400, "Datos del equipo invalidos.");
    }
    return error;
}

async function registrarEquipo(datos, uid) {
    verificarEntorno();
    const responsable = validarResponsable(uid);
    const campos = validarDatos(datos, true);
    await verificarDepartamento(campos.departamentoId);
    try {
        return await Equipo.create({ ...campos, activo: true, creadoPor: responsable });
    } catch (error) { throw traducirError(error); }
}

async function listarEquipos({ departamentoId, incluirInactivos = false } = {}) {
    verificarEntorno();
    if (typeof incluirInactivos !== "boolean") throw errorServicio(400, "Filtro invalido.");
    const filtro = incluirInactivos ? {} : { activo: true };
    if (departamentoId !== undefined) {
        validarId(departamentoId);
        filtro.departamentoId = departamentoId;
    }
    return Equipo.find(filtro).sort({ nombre: 1, codigo: 1, _id: 1 }).lean();
}

async function consultarEquipo(id) {
    verificarEntorno();
    validarId(id);
    const equipo = await Equipo.findById(id).lean();
    if (!equipo) throw errorServicio(404, "Equipo no encontrado.");
    return equipo;
}

async function actualizarEquipo(id, datos, uid) {
    verificarEntorno();
    validarId(id);
    const responsable = validarResponsable(uid);
    const campos = validarDatos(datos);
    if (campos.departamentoId !== undefined) await verificarDepartamento(campos.departamentoId);
    try {
        const equipo = await Equipo.findByIdAndUpdate(id, {
            $set: { ...campos, actualizadoPor: responsable }
        }, { returnDocument: 'after', runValidators: true });
        if (!equipo) throw errorServicio(404, "Equipo no encontrado.");
        return equipo;
    } catch (error) { throw traducirError(error); }
}

async function cambiarEstadoEquipo(id, activo, uid) {
    verificarEntorno();
    validarId(id);
    const responsable = validarResponsable(uid);
    if (typeof activo !== "boolean") throw errorServicio(400, "Estado invalido.");
    const anterior = await consultarEquipo(id);
    if (activo) await verificarDepartamento(anterior.departamentoId);
    const equipo = await Equipo.findOneAndUpdate({ _id: id, departamentoId: anterior.departamentoId }, {
        $set: { activo, actualizadoPor: responsable }
    }, { returnDocument: 'after', runValidators: true });
    if (!equipo) throw errorServicio(409, "El equipo cambio durante la operacion.");
    return equipo;
}

module.exports = { registrarEquipo, listarEquipos, consultarEquipo, actualizarEquipo, cambiarEstadoEquipo };
