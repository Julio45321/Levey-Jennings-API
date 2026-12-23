const mongoose = require("mongoose");
const { validarEntornoCCI_V2 } = require("../config/entornoCCI_V2");
const Ubicacion = require("../models/ubicacion");

function errorServicio(status, mensaje) {
    return Object.assign(new Error(mensaje), { status });
}

function verificarEntorno() {
    let base;
    try { base = validarEntornoCCI_V2(); }
    catch { throw errorServicio(503, "Entorno CCI V2 no disponible."); }
    if (mongoose.connection.readyState !== 1 ||
        mongoose.connection.name !== base) {
        throw errorServicio(503, "Base de datos CCI V2 no disponible.");
    }
}

function validarResponsable(uid) {
    if (typeof uid !== "string" || !uid.trim() || uid.trim().length > 128) {
        throw errorServicio(401, "Usuario no autenticado.");
    }
    return uid.trim();
}

function validarId(id) {
    if (typeof id !== "string" || !/^[a-f0-9]{24}$/i.test(id)) {
        throw errorServicio(400, "Identificador invalido.");
    }
}

// aceptar exclusivamente los campos editables
function validarDatos(datos, nuevo = false) {
    if (!datos || typeof datos !== "object" || Array.isArray(datos)) {
        throw errorServicio(400, "Datos invalidos.");
    }
    if (Object.keys(datos).length !== 1 || typeof datos.nombre !== "string" || datos.nombre.trim().length < 2 || datos.nombre.trim().length > 100) {
        throw errorServicio(400, "Nombre de ubicacion invalido.");
    }
    const resultado = { nombre: datos.nombre.trim() };
    return resultado;
}

function traducirError(error) {
    if (error.code === 11000) {
        return errorServicio(409, "El nombre ya existe.");
    }
    if (error.name === "ValidationError") {
        return errorServicio(400, "Datos del ubicacion invalidos.");
    }
    return error;
}

async function registrarUbicacion(datos, uid) {
    verificarEntorno();
    const responsable = validarResponsable(uid);
    const campos = validarDatos(datos, true);
    try {
        return await Ubicacion.create({
            ...campos,
            activo: true,
            creadoPor: responsable
        });
    } catch (error) {
        throw traducirError(error);
    }
}

async function listarUbicaciones(incluirInactivos = false) {
    verificarEntorno();
    if (typeof incluirInactivos !== "boolean") {
        throw errorServicio(400, "Filtro de estado invalido.");
    }
    return Ubicacion.find(incluirInactivos ? {} : { activo: true })
        .sort({ nombre: 1, _id: 1 })
        .collation({ locale: "es", strength: 2 })
        .lean();
}

async function consultarUbicacion(id) {
    verificarEntorno();
    validarId(id);
    const ubicacion = await Ubicacion.findById(id).lean();
    if (!ubicacion) {
        throw errorServicio(404, "Ubicacion no encontrado.");
    }
    return ubicacion;
}

async function actualizarUbicacion(id, datos, uid) {
    verificarEntorno();
    validarId(id);
    const responsable = validarResponsable(uid);
    const campos = validarDatos(datos);
    try {
        const ubicacion = await Ubicacion.findByIdAndUpdate(id, {
            $set: { ...campos, actualizadoPor: responsable }
        }, { returnDocument: 'after', runValidators: true });
        if (!ubicacion) {
            throw errorServicio(404, "Ubicacion no encontrado.");
        }
        return ubicacion;
    } catch (error) {
        throw traducirError(error);
    }
}

async function cambiarEstadoUbicacion(id, activo, uid) {
    verificarEntorno();
    validarId(id);
    const responsable = validarResponsable(uid);
    if (typeof activo !== "boolean") {
        throw errorServicio(400, "Estado invalido.");
    }
    const ubicacion = await Ubicacion.findByIdAndUpdate(id, {
        $set: { activo, actualizadoPor: responsable }
    }, { returnDocument: 'after', runValidators: true });
    if (!ubicacion) {
        throw errorServicio(404, "Ubicacion no encontrado.");
    }
    return ubicacion;
}

module.exports = {
    registrarUbicacion,
    listarUbicaciones,
    consultarUbicacion,
    actualizarUbicacion,
    cambiarEstadoUbicacion
};
