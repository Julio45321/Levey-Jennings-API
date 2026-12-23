const mongoose = require('mongoose');
const RegistroDiario = require('../models/registroDiario');
const Departamento = require('../models/departamento');
const Equipo = require('../models/equipo');
const Analito = require('../models/analito');
const CatalogoCalibrador = require('../models/catalogoCalibrador');
const UsoCalibrador = require('../models/usoCalibrador');
const { validarEntornoCCI_V2, BASE_CCI_REAL } = require('../config/entornoCCI_V2');

function errorServicio(status, mensaje) {
    return Object.assign(new Error(mensaje), { status });
}

function verificarEntorno() {
    let base;
    try {
        base = validarEntornoCCI_V2();
    } catch {
        throw errorServicio(503, 'Entorno CCI V2 no disponible.');
    }
    if (mongoose.connection.readyState !== 1 || mongoose.connection.name !== base) {
        throw errorServicio(503, 'Base de datos CCI V2 no disponible.');
    }
}

function validarId(id, campo = 'Identificador') {
    if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)) {
        throw errorServicio(400, `${campo} invalido.`);
    }
}

function validarUid(uid) {
    if (typeof uid !== 'string' || !uid.trim() || uid.trim().length > 128) {
        throw errorServicio(401, 'Usuario no autenticado.');
    }
    return uid.trim();
}

function fechaUTC(fecha) {
    if (typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
        throw errorServicio(400, 'Fecha invalida.');
    }
    const valor = new Date(`${fecha}T00:00:00.000Z`);
    if (!Number.isFinite(valor.getTime()) || valor.toISOString().slice(0, 10) !== fecha) {
        throw errorServicio(400, 'Fecha invalida.');
    }
    return valor;
}

function traducirError(error) {
    if (error.code === 11000 || error.code === 112 || error.name === 'VersionError') {
        return errorServicio(409, 'Conflicto al guardar el uso del calibrador.');
    }
    if (['ValidationError', 'CastError', 'StrictModeError'].includes(error.name)) {
        return errorServicio(400, 'Datos de calibrador invalidos.');
    }
    return error;
}

async function listarCalibradores(departamentoId) {
    verificarEntorno();
    validarId(departamentoId, 'Departamento');
    const departamento = await Departamento.findOne({ _id: departamentoId, activo: true }).lean();
    if (!departamento) throw errorServicio(404, 'Departamento no encontrado o inactivo.');
    return CatalogoCalibrador.find({ departamentoId, activo: true })
        .collation({ locale: 'es', strength: 2 })
        .sort({ nombre: 1, _id: 1 })
        .lean();
}

async function crearCalibrador({ departamentoId, nombre }, uid) {
    verificarEntorno();
    validarId(departamentoId, 'Departamento');
    uid = validarUid(uid);
    if (typeof nombre !== 'string' || nombre.trim().length < 2 || nombre.trim().length > 150) {
        throw errorServicio(400, 'El nombre del calibrador debe tener entre 2 y 150 caracteres.');
    }

    const departamento = await Departamento.findOne({ _id: departamentoId, activo: true }).lean();
    if (!departamento) throw errorServicio(404, 'Departamento no encontrado o inactivo.');

    try {
        // Reactivar el mismo documento para no duplicar el nombre ni perder su identidad.
        const recuperado = await CatalogoCalibrador.findOneAndUpdate(
            { departamentoId, nombre: nombre.trim(), activo: false },
            { $set: { activo: true, actualizadoPor: uid } },
            { new: true, runValidators: true, collation: { locale: 'es', strength: 2 } }
        ).lean();
        if (recuperado) return recuperado;
        const calibrador = await CatalogoCalibrador.create({
            departamentoId,
            nombre: nombre.trim(),
            creadoPor: uid
        });
        return calibrador.toObject();
    } catch (error) {
        throw traducirError(error);
    }
}

// Retiro lógico: no se modifican ni eliminan los usos históricos.
async function desactivarCalibrador({ departamentoId, calibradorId }, uid) {
    verificarEntorno();
    validarId(departamentoId, 'Departamento');
    validarId(calibradorId, 'Calibrador');
    uid = validarUid(uid);
    const departamento = await Departamento.findOne({ _id: departamentoId, activo: true }).lean();
    if (!departamento) throw errorServicio(404, 'Departamento no encontrado o inactivo.');
    try {
        const filtro = { _id: calibradorId, departamentoId };
        const retirado = await CatalogoCalibrador.findOneAndUpdate(
            { ...filtro, activo: true },
            { $set: { activo: false, actualizadoPor: uid } },
            { new: true, runValidators: true }
        ).lean();
        if (retirado) return retirado;
        const existente = await CatalogoCalibrador.findOne({ ...filtro, activo: false }).lean();
        if (existente) return existente;
        throw errorServicio(404, 'Calibrador no encontrado en este departamento.');
    } catch (error) {
        throw traducirError(error);
    }
}

async function registrarUsoCalibrador({
    registroDiarioId,
    departamentoId,
    analitoId,
    equipoId,
    fechaUso,
    calibradorIds
}, uid) {
    verificarEntorno();
    validarId(registroDiarioId, 'Jornada');
    validarId(departamentoId, 'Departamento');
    validarId(analitoId, 'Analito');
    validarId(equipoId, 'Equipo');
    uid = validarUid(uid);

    const fecha = fechaUTC(fechaUso);
    if (mongoose.connection.name === BASE_CCI_REAL &&
        fechaUso !== require('../utils/fechasLaboratorio').obtenerFechaLaboratorio(new Date())) {
        throw errorServicio(409, 'En el entorno real solo se registra el uso de calibrador de la jornada actual.');
    }
    if (!Array.isArray(calibradorIds) || calibradorIds.length < 1 || calibradorIds.length > 20) {
        throw errorServicio(400, 'Selecciona entre uno y veinte calibradores.');
    }
    if (calibradorIds.some(id => typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)) ||
        new Set(calibradorIds).size !== calibradorIds.length) {
        throw errorServicio(400, 'La selección de calibradores no es válida.');
    }

    const session = await mongoose.startSession();
    try {
        let resultado;
        await session.withTransaction(async () => {
           // ejecutar las consultas secuencialmente dentro de la transaccion
const registro = await RegistroDiario.findById(registroDiarioId).session(session);

const departamento = await Departamento.findOne({
    _id: departamentoId,
    activo: true
}).session(session).lean();

const equipo = await Equipo.findOne({
    _id: equipoId,
    departamentoId,
    activo: true
}).session(session).lean();

const analito = await Analito.findOne({
    _id: analitoId,
    departamentoId,
    equipoId,
    activo: true
}).session(session).lean();

const calibradores = await CatalogoCalibrador.find({
    _id: { $in: calibradorIds },
    departamentoId,
    activo: true
}).session(session).lean();
            if (!registro) throw errorServicio(404, 'Jornada no encontrada.');
            if (registro.estado !== 'abierto') throw errorServicio(409, 'La jornada está cerrada.');
            if (String(registro.departamentoId) !== departamentoId) {
                throw errorServicio(409, 'La jornada no pertenece al departamento indicado.');
            }
            if (!departamento || !equipo || !analito) {
                throw errorServicio(409, 'Departamento, equipo o analito inactivo o incompatible.');
            }
            const fila = registro.analitos.find(a => String(a.analitoId) === analitoId);
            if (!fila || String(fila.equipoId) !== equipoId) {
                throw errorServicio(409, 'El analito y el equipo no corresponden a la jornada.');
            }
            if (registro.fechaRegistro.getTime() !== fecha.getTime()) {
                throw errorServicio(409, 'La fecha de uso debe coincidir con la fecha de la jornada.');
            }
            if (calibradores.length !== calibradorIds.length) {
                throw errorServicio(409, 'Uno o más calibradores no existen, están inactivos o pertenecen a otro departamento.');
            }

            const existentes = await UsoCalibrador.findOne({
                registroDiarioId,
                analitoId,
                equipoId,
                fechaUso: fecha
            }).session(session);

            if (existentes) {
                throw errorServicio(409, 'Ya existe un registro de uso de calibrador para este analito en esta jornada.');
            }

            const uso = new UsoCalibrador({
                registroDiarioId,
                departamentoId,
                analitoId,
                equipoId,
                fechaUso: fecha,
                calibradores: calibradores.map(c => ({
                    calibradorId: c._id,
                    nombre: c.nombre
                })),
                responsableUid: uid
            });
            await uso.save({ session });
            resultado = uso.toObject();
        });
        return resultado;
    } catch (error) {
        throw traducirError(error);
    } finally {
        await session.endSession();
    }
}

async function listarUsosCalibrador({ departamentoId, analitoId, equipoId, desde, hasta }) {
    verificarEntorno();
    validarId(departamentoId, 'Departamento');
    validarId(analitoId, 'Analito');
    validarId(equipoId, 'Equipo');

    const filtro = { departamentoId, analitoId, equipoId };
    if (desde || hasta) {
        filtro.fechaUso = {};
        if (desde) filtro.fechaUso.$gte = fechaUTC(desde);
        if (hasta) filtro.fechaUso.$lte = fechaUTC(hasta);
        if (desde && hasta && filtro.fechaUso.$gte > filtro.fechaUso.$lte) {
            throw errorServicio(400, 'El rango de fechas es invalido.');
        }
    }

    return UsoCalibrador.find(filtro).sort({ fechaUso: 1, _id: 1 }).lean();
}

module.exports = {
    listarCalibradores,
    crearCalibrador,
    desactivarCalibrador,
    registrarUsoCalibrador,
    listarUsosCalibrador
};
