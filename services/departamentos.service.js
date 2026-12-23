const mongoose = require("mongoose");
const { validarEntornoCCI_V2 } = require("../config/entornoCCI_V2");
const Departamento = require("../models/departamento");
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
    if (typeof uid !== "string" || !uid.trim()) {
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
    const permitidos = ["nombre", "codigo", "descripcion", "orden"];
    if (nuevo) permitidos.push("ubicacionId");
    const claves = Object.keys(datos);
    if (!claves.length || claves.some(c => !permitidos.includes(c))) {
        throw errorServicio(400, "Campos no permitidos o vacios.");
    }
    const resultado = {};
    for (const campo of claves) {
        const valor = datos[campo];
        if (campo === "orden") {
            if (!Number.isSafeInteger(valor) || valor < 0) {
                throw errorServicio(400, "Orden invalido.");
            }
            resultado[campo] = valor;
        } else {
            if (typeof valor !== "string") {
                throw errorServicio(400, "Campo de texto invalido: " + campo);
            }
            resultado[campo] = valor.trim();
        }
    }
    if (nuevo) validarId(resultado.ubicacionId);
    if (nuevo && (!resultado.nombre || !resultado.codigo)) {
        throw errorServicio(400, "Nombre y codigo obligatorios.");
    }
    return resultado;
}

function traducirError(error) {
    if (error.code === 11000) {
        return errorServicio(409, "El nombre o codigo ya existe.");
    }
    if (error.name === "ValidationError") {
        return errorServicio(400, "Datos del departamento invalidos.");
    }
    return error;
}

async function registrarDepartamento(datos, uid) {
    verificarEntorno();
    const responsable = validarResponsable(uid);
    const campos = validarDatos(datos, true);
    if (!await Ubicacion.exists({ _id: campos.ubicacionId, activo: true })) {
        throw errorServicio(404, "Ubicacion activa no encontrada.");
    }
    try {
        return await Departamento.create({
            ...campos,
            activo: true,
            creadoPor: responsable
        });
    } catch (error) {
        throw traducirError(error);
    }
}

async function listarDepartamentos(incluirInactivos = false) {
    verificarEntorno();
    if (typeof incluirInactivos !== "boolean") {
        throw errorServicio(400, "Filtro de estado invalido.");
    }
    return Departamento.find(incluirInactivos ? {} : { activo: true })
        .sort({ orden: 1, nombre: 1, _id: 1 })
        .collation({ locale: "es", strength: 2 })
        .lean();
}

async function consultarDepartamento(id) {
    verificarEntorno();
    validarId(id);
    const departamento = await Departamento.findById(id).lean();
    if (!departamento) {
        throw errorServicio(404, "Departamento no encontrado.");
    }
    return departamento;
}

async function actualizarDepartamento(id, datos, uid) {
    verificarEntorno();
    validarId(id);
    const responsable = validarResponsable(uid);
    const campos = validarDatos(datos);
    try {
        const departamento = await Departamento.findByIdAndUpdate(id, {
            $set: { ...campos, actualizadoPor: responsable }
        }, { returnDocument: 'after', runValidators: true });
        if (!departamento) {
            throw errorServicio(404, "Departamento no encontrado.");
        }
        return departamento;
    } catch (error) {
        throw traducirError(error);
    }
}

async function cambiarEstadoDepartamento(id, activo, uid) {
    verificarEntorno();
    validarId(id);
    const responsable = validarResponsable(uid);
    if (typeof activo !== "boolean") {
        throw errorServicio(400, "Estado invalido.");
    }
    const departamento = await Departamento.findByIdAndUpdate(id, {
        $set: { activo, actualizadoPor: responsable }
    }, { returnDocument: 'after', runValidators: true });
    if (!departamento) {
        throw errorServicio(404, "Departamento no encontrado.");
    }
    return departamento;
}

module.exports = {
    registrarDepartamento,
    listarDepartamentos,
    consultarDepartamento,
    actualizarDepartamento,
    cambiarEstadoDepartamento
};
