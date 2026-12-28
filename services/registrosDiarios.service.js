const mongoose = require('mongoose');
const RegistroDiario = require('../models/registroDiario');
const Departamento = require('../models/departamento');
const Equipo = require('../models/equipo');
const Analito = require('../models/analito');
const { validarEntornoCCI_V2 } = require('../config/entornoCCI_V2');
const { obtenerFechaLaboratorio, validarFechaCalendario } = require('../utils/fechasLaboratorio');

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
function responsable(uid) {
    if (typeof uid !== 'string' || !uid.trim() || uid.trim().length > 128) throw errorServicio(401, 'Usuario no autenticado.');
    return uid.trim();
}
// la fecha de la jornada se almacena a medianoche utc como etiqueta de calendario
function fechaJornada(fecha) {
    if (!validarFechaCalendario(fecha)) throw errorServicio(400, 'Fecha invalida.');
    return new Date(`${fecha}T00:00:00.000Z`);
}
function traducirError(error) {
    if (error.code === 11000 || error.name === 'VersionError' || error.code === 112) return errorServicio(409, 'Conflicto de registro diario. Consulte nuevamente.');
    if (['ValidationError','CastError','StrictModeError'].includes(error.name)) return errorServicio(400, 'Datos del registro diario invalidos.');
    return error;
}
async function abrirRegistroDiario(departamentoId, uid) {
    verificarEntorno();
    validarId(departamentoId);
    uid = responsable(uid);
    const fechaRegistro = fechaJornada(obtenerFechaLaboratorio());
    const session = await mongoose.startSession();
    try {
        return await session.withTransaction(async () => {
            const existente = await RegistroDiario.findOne({ departamentoId, fechaRegistro }).session(session);
            if (existente && existente.estado !== 'abierto') return existente.toObject();
            const departamento = await Departamento.findById(departamentoId).session(session).lean();
            if (!departamento) throw errorServicio(404, 'Departamento no encontrado.');
            if (!departamento.activo) throw errorServicio(409, 'Departamento inactivo.');
            const analitos = await Analito.find({ departamentoId, activo: true }).sort({ orden: 1, nombre: 1, _id: 1 }).session(session).lean();
            const registradas = (existente?.analitos || []).filter(a => a.estado === 'registrado');
            const idsRegistrados = new Set(registradas.map(a => String(a.analitoId)));
            const pendientes = analitos.filter(a => !idsRegistrados.has(String(a._id)));
            if (!existente && !pendientes.length) throw errorServicio(409, 'No hay analitos activos.');
            const equipos = await Equipo.find({ _id: { $in: pendientes.map(a => a.equipoId) }, departamentoId, activo: true }).session(session).lean();
            const mapa = new Map(equipos.map(e => [String(e._id), e]));
            const filas = pendientes.map(a => {
                const e = mapa.get(String(a.equipoId));
                if (!e) throw errorServicio(409, 'Existe un analito activo con equipo inactivo o incompatible.');
                // conservar la version vigente al abrir la jornada
                if (!Number.isSafeInteger(a.versionConfiguracion) || a.versionConfiguracion < 1) {
                    throw errorServicio(409, 'Existe un analito con version de configuracion invalida.');
                }
                return { versionConfiguracion: a.versionConfiguracion, analitoId: a._id, equipoId: e._id, nombre: a.nombre, codigo: a.codigo, unidadMedida: a.unidadMedida, metodo: a.metodo || '', nivelesControl: a.nivelesControl.map(n => ({ nivelControl: n.nivelControl, tipoNivel: n.tipoNivel })), medicionesPorNivel: a.medicionesPorNivel, equipo: { nombre: e.nombre, codigo: e.codigo, numeroSerie: e.numeroSerie, modelo: e.modelo, marca: e.marca, ubicacion: e.ubicacion } };
            });
            if (existente) {
                // sincronizar pendientes sin modificar las filas registradas
                const porId = new Map(filas.map(f => [String(f.analitoId), f]));
                const actualizadas = [];
                for (const anterior of existente.analitos) {
                    if (anterior.estado === 'registrado') actualizadas.push(anterior.toObject());
                    else if (porId.has(String(anterior.analitoId))) {
                        const nueva=porId.get(String(anterior.analitoId));
                        if(anterior.preparacionMateriales && String(anterior.equipoId)===String(nueva.equipoId) &&
                            anterior.versionConfiguracion===nueva.versionConfiguracion) {
                            nueva.preparacionMateriales=anterior.preparacionMateriales.toObject();
                        }
                        actualizadas.push(nueva);
                        porId.delete(String(anterior.analitoId));
                    }
                }
                actualizadas.push(...porId.values());
                const antes = JSON.stringify(existente.analitos.map(f => f.toObject()));
                existente.analitos = actualizadas;
                if (antes === JSON.stringify(existente.analitos.map(f => f.toObject()))) return existente.toObject();
                existente.actualizadoPor = uid;
                await existente.save({ session });
                return existente.toObject();
            }
            const registro = new RegistroDiario({ departamentoId, nombreDepartamento: departamento.nombre, fechaRegistro, analitos: filas, creadoPor: uid });
            await registro.save({ session });
            return registro.toObject();
        });
    } catch (error) { throw traducirError(error); }
    finally { await session.endSession(); }
}
async function consultarRegistroDiario(departamentoId, fecha) {
    verificarEntorno();
    validarId(departamentoId);
    const registro = await RegistroDiario.findOne({ departamentoId, fechaRegistro: fechaJornada(fecha) }).lean();
    if (!registro) throw errorServicio(404, 'Registro diario no encontrado.');
    return registro;
}
async function cerrarRegistroDiario(id, uid) {
    verificarEntorno();
    validarId(id);
    uid = responsable(uid);
    try {
        const registro = await RegistroDiario.findById(id);
        if (!registro) throw errorServicio(404, 'Registro diario no encontrado.');
        if (registro.estado !== 'abierto') throw errorServicio(409, 'Registro diario cerrado.');
        if (!registro.analitos.some(a => a.estado === 'registrado')) throw errorServicio(409, 'No hay corridas registradas.');
        registro.estado = 'cerrado';
        registro.cerradoPor = uid;
        registro.actualizadoPor = uid;
        registro.fechaCierre = new Date();
        await registro.save();
        return registro.toObject();
    } catch (error) { throw traducirError(error); }
}
module.exports = { abrirRegistroDiario, consultarRegistroDiario, cerrarRegistroDiario };