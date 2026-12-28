const mongoose = require('mongoose');
const RegistroDiario = require('../models/registroDiario');
const EventoMaterial = require('../models/eventoMaterial');
const { finalizarLoteEnSesion } = require('./ciclosEstadisticos.service');
const CorridaControl = require('../models/corridaControl');
const { validarEntornoCCI_V2 } = require('../config/entornoCCI_V2');
const { obtenerFechaLaboratorio } = require('../utils/fechasLaboratorio');
const error = (status, mensaje) => Object.assign(new Error(mensaje), { status });

// recuperar exclusivamente el material del nivel solicitado
async function recuperarMaterialParaFinalizacion({ jornadaId, analitoId, nivelControl, material, uid, session }) {
    if (typeof uid !== 'string' || !uid.trim() || uid.trim().length > 128) throw error(401, 'Usuario no autenticado.');
    if (![jornadaId, analitoId].every(v => typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v))) throw error(400, 'Identificador invalido.');
    if (!['Nivel 1','Nivel 2','Nivel 3'].includes(nivelControl) || !['control','calibrador','reactivo'].includes(material)) throw error(400, 'Material o nivel invalido.');
    const base = validarEntornoCCI_V2();
    if (mongoose.connection.readyState !== 1 || mongoose.connection.name !== base) throw error(503, 'Base de datos no disponible.');
    if (!session?.inTransaction()) throw error(500, 'Transaccion activa requerida.');
    const jornada = await RegistroDiario.findById(jornadaId).session(session).lean();
    const fila = jornada?.analitos.find(f => String(f.analitoId) === analitoId.toLowerCase());
    if (!fila || jornada.estado !== 'abierto' || !['pendiente','registrado'].includes(fila.estado) || jornada.fechaRegistro.toISOString().slice(0,10) !== obtenerFechaLaboratorio()) throw error(409, 'Captura no disponible.');
    if (!fila.nivelesControl.some(n => n.nivelControl === nivelControl)) throw error(400, 'Nivel no configurado.');
    const identidad = { departamentoId: jornada.departamentoId, analitoId: fila.analitoId, equipoId: fila.equipoId };
    if(fila.estado==='registrado'){
        const analito=await require('../models/analito').findById(fila.analitoId).session(session).lean();
        if(!analito?.activo||String(analito.departamentoId)!==String(jornada.departamentoId)||String(analito.equipoId)!==String(fila.equipoId)||analito.versionConfiguracion!==fila.versionConfiguracion||!fila.corridaId)
            throw error(409,'Configuracion registrada no vigente.');
    }
    // La jornada usa medianoche UTC; la corrida usa mediodia UTC.
    // Para una fila registrada, solo admitir su propia corrida dentro de ese dia.
    const finDia=new Date(jornada.fechaRegistro.getTime()+86400000);
    const origen=fila.estado==='registrado'
        ?{_id:fila.corridaId,registroDiarioId:jornada._id,fechaCorrida:{$gte:jornada.fechaRegistro,$lt:finDia}}
        :{fechaCorrida:{$lt:jornada.fechaRegistro}};
    const corrida = await CorridaControl.findOne({ ...identidad, versionConfiguracion: fila.versionConfiguracion, ...origen, 'controles.nivelControl': nivelControl }).sort({ fechaCorrida: -1, createdAt: -1, _id: -1 }).session(session).lean();
    const datos = corrida?.materialesPorNivel?.find(m => m.control.nivelControl === nivelControl)?.[material];
    const control = corrida?.controles?.find(c => c.nivelControl === nivelControl);
    if (!datos || !control) throw error(409, 'No existen materiales completos para el nivel solicitado.');
    return { identidad, estadoFila:fila.estado, nivelControl, material, anterior: { [material]: datos }, corridaId: corrida._id, cicloId: control.cicloEstadisticoId, uid: uid.trim() };
}
// registrar la finalizacion y serializar operaciones sobre la jornada
async function finalizarMaterialEnSesion({ jornadaId, analitoId, nivelControl, material, tipo, uid, session }) {
    if (!['vial', 'lote'].includes(tipo)) throw error(400, 'Tipo de finalizacion invalido.');
    const contexto = await recuperarMaterialParaFinalizacion({ jornadaId, analitoId, nivelControl, material, uid, session });
    const bloqueo = await RegistroDiario.updateOne({ _id: jornadaId, estado: 'abierto', analitos: { $elemMatch: { analitoId, estado: contexto.estadoFila } } }, { $inc: { __v: 1 } }, { session });
    if (bloqueo.matchedCount !== 1) throw error(409, 'Captura no disponible.');
    const filtro = { ...contexto.identidad, nivelControl, material, corridaOrigenId: contexto.corridaId };
    const finalizado = await EventoMaterial.findOne({ ...filtro, tipo: 'lote' }).session(session).lean();
    if (finalizado) throw error(409, 'El lote ya fue finalizado y requiere sustitucion.');
    if (tipo === 'lote') {
        if (!contexto.cicloId) throw error(409, 'No existe ciclo asociado.');
        await finalizarLoteEnSesion({ jornadaId: jornadaId.toLowerCase(), analitoId: analitoId.toLowerCase(), cicloId: String(contexto.cicloId), uid: contexto.uid, session, material, permitirCierrePrevio: true, permitirFilaRegistrada: contexto.estadoFila==='registrado' });
    }
    const evento = new EventoMaterial({ ...filtro, tipo, anterior: contexto.anterior, ...(tipo === 'vial' ? { nuevo: contexto.anterior } : {}), fechaEvento: new Date(), registradoPor: contexto.uid });
    await evento.save({ session });
    return evento.toObject();
}

// administrar la transaccion completa
async function finalizarMaterial(datos) {
    const base = validarEntornoCCI_V2();
    if (mongoose.connection.readyState !== 1 || mongoose.connection.name !== base) throw error(503, 'Base de datos no disponible.');
    const session = await mongoose.startSession();
    try {
        let resultado;
        await session.withTransaction(async () => { resultado = await finalizarMaterialEnSesion({ ...datos, session }); });
        return resultado;
    } finally { await session.endSession(); }
}
module.exports = { recuperarMaterialParaFinalizacion, finalizarMaterialEnSesion, finalizarMaterial };
