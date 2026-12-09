const mongoose = require('mongoose');
const Reactivo = require('../models/reactivo');
const Analito = require('../models/analito');
const Equipo = require('../models/equipo');
const Departamento = require('../models/departamento');
const { validarEntornoCCI_V2 } = require('../config/entornoCCI_V2');
const { obtenerFechaLaboratorio, validarFechaCalendario, normalizarFechaLaboratorio } = require('../utils/fechasLaboratorio');

function errorServicio(status, mensaje) {
    return Object.assign(new Error(mensaje), { status });
}
function verificarEntorno() {
    let base;
    try { base = validarEntornoCCI_V2(); }
    catch { throw errorServicio(503, 'Entorno CCI V2 no disponible.'); }
    if (mongoose.connection.readyState !== 1 || mongoose.connection.name !== base) throw errorServicio(503, 'Base de datos CCI V2 no disponible.');
}
function validarId(id) {
    if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)) throw errorServicio(400, 'Identificador invalido.');
}
function validarResponsable(uid) {
    if (typeof uid !== 'string' || !uid.trim()) throw errorServicio(401, 'Usuario no autenticado.');
    return uid.trim();
}
function validarDatos(datos, nuevo) {
    const obligatorios = ['analitoId', 'nombre', 'codigoReactivo', 'fechaCaducidad'];
    const permitidos = nuevo ? [...obligatorios, 'fabricante', 'fechaApertura', 'observaciones'] : ['observaciones'];
    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) throw errorServicio(400, 'Datos invalidos.');
    const claves = Object.keys(datos);
    if (!claves.length || claves.some(c => !permitidos.includes(c))) throw errorServicio(400, 'Campos no permitidos.');
    if (nuevo && obligatorios.some(c => !Object.hasOwn(datos, c))) throw errorServicio(400, 'Faltan campos obligatorios.');
    const campos = {};
    for (const campo of claves) {
        const valor = datos[campo];
        if (campo === 'fechaApertura' && valor === null) { campos[campo] = null; continue; }
        if (['fechaCaducidad', 'fechaApertura'].includes(campo)) {
            if (!validarFechaCalendario(valor)) throw errorServicio(400, 'Fecha invalida: ' + campo);
            if (campo === 'fechaApertura' && valor > obtenerFechaLaboratorio()) throw errorServicio(400, 'La apertura no puede ser futura.');
            campos[campo] = normalizarFechaLaboratorio(valor);
        } else {
            if (typeof valor !== 'string') throw errorServicio(400, 'Campo invalido: ' + campo);
            campos[campo] = valor.trim();
            if (obligatorios.includes(campo) && !campos[campo]) throw errorServicio(400, 'Campo obligatorio: ' + campo);
        }
    }
    if (nuevo) validarId(campos.analitoId);
    return campos;
}
async function verificarRelacion(id) {
    const analito = await Analito.findById(id).lean();
    if (!analito) throw errorServicio(404, 'Analito no encontrado.');
    if (!analito.activo) throw errorServicio(409, 'Analito inactivo.');
    const departamento = await Departamento.findById(analito.departamentoId).lean();
    const equipo = await Equipo.findById(analito.equipoId).lean();
    if (!departamento || !equipo || !departamento.activo || !equipo.activo || String(equipo.departamentoId) !== String(analito.departamentoId)) throw errorServicio(409, 'Relacion de catalogos no disponible.');
}
function traducirError(error) {
    if (error.code === 11000) return errorServicio(409, 'El codigo ya existe para este analito.');
    if (['ValidationError', 'CastError', 'StrictModeError'].includes(error.name)) return errorServicio(400, 'Datos del reactivo invalidos.');
    return error;
}
async function registrarReactivo(datos, uid) {
    verificarEntorno();
    const responsable = validarResponsable(uid);
    const campos = validarDatos(datos, true);
    await verificarRelacion(campos.analitoId);
    try { return await Reactivo.create({ ...campos, activo: false, creadoPor: responsable }); }
    catch (error) { throw traducirError(error); }
}
async function listarReactivos({ analitoId, incluirInactivos = false } = {}) {
    verificarEntorno();
    if (typeof incluirInactivos !== 'boolean') throw errorServicio(400, 'Filtro invalido.');
    const filtro = incluirInactivos ? {} : { activo: true };
    if (analitoId !== undefined) { validarId(analitoId); filtro.analitoId = analitoId; }
    return Reactivo.find(filtro).sort({ nombre: 1, fechaCaducidad: 1, _id: 1 }).lean();
}
async function consultarReactivo(id) {
    verificarEntorno();
    validarId(id);
    const reactivo = await Reactivo.findById(id).lean();
    if (!reactivo) throw errorServicio(404, 'Reactivo no encontrado.');
    return reactivo;
}
async function actualizarReactivo(id, datos, uid) {
    verificarEntorno();
    validarId(id);
    const responsable = validarResponsable(uid);
    const campos = validarDatos(datos, false);
    try {
        const reactivo = await Reactivo.findByIdAndUpdate(id, { $set: { ...campos, actualizadoPor: responsable } }, { returnDocument: 'after', runValidators: true });
        if (!reactivo) throw errorServicio(404, 'Reactivo no encontrado.');
        return reactivo;
    } catch (error) { throw traducirError(error); }
}
async function cambiarEstadoReactivo(id, activo, uid) {
    verificarEntorno();
    validarId(id);
    const responsable = validarResponsable(uid);
    if (typeof activo !== 'boolean') throw errorServicio(400, 'Estado invalido.');
    const anterior = await consultarReactivo(id);
    if (anterior.activo === activo) throw errorServicio(409, 'El reactivo ya tiene ese estado.');
    const ahora = new Date();
    const cambios = { activo, actualizadoPor: responsable };
    if (activo) {
        if (anterior.fechaActivacion || anterior.fechaDesactivacion) throw errorServicio(409, 'No se permite reactivar un reactivo retirado.');
        await verificarRelacion(anterior.analitoId);
        // criterio provisional conservador: no activar el dia de caducidad
        if (new Date(anterior.fechaCaducidad).toISOString().slice(0, 10) <= obtenerFechaLaboratorio(ahora)) throw errorServicio(409, 'Reactivo caducado o con caducidad hoy.');
        cambios.fechaActivacion = ahora;
    } else {
        if (!anterior.fechaActivacion || ahora < new Date(anterior.fechaActivacion)) throw errorServicio(409, 'Fecha de activacion invalida.');
        cambios.fechaDesactivacion = ahora;
    }
    // validar el documento completo antes de aplicar la transicion condicional
    const candidato = new Reactivo({ ...anterior, ...cambios });
    try {
        await candidato.validate();
        const reactivo = await Reactivo.findOneAndUpdate({ _id: id, activo: anterior.activo, fechaActivacion: anterior.fechaActivacion, fechaDesactivacion: anterior.fechaDesactivacion }, { $set: cambios }, { returnDocument: 'after', runValidators: true });
        if (!reactivo) throw errorServicio(409, 'El reactivo cambio durante la operacion.');
        return reactivo;
    } catch (error) { throw traducirError(error); }
}
module.exports = { registrarReactivo, listarReactivos, consultarReactivo, actualizarReactivo, cambiarEstadoReactivo };
