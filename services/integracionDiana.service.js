const mongoose = require('mongoose');
const Analito = require('../models/analito');
const { validarEntornoCCI_V2 } = require('../config/entornoCCI_V2');
const { obtenerOCrearCicloEstadistico } = require('./ciclosEstadisticos.service');
const { validarDatosDiana, registrarParametrosDiana, obtenerParametrosDiana } = require('./parametrosDiana.service');
const error = (mensaje, status = 400) => Object.assign(new Error(mensaje), { status });

// coordinar el ciclo y diana dentro de la transaccion del llamador
async function prepararCicloDiana({ analitoId, loteControl, parametrosDiana = [], uid, session } = {}) {
    const base = validarEntornoCCI_V2();
    if (mongoose.connection.readyState !== 1 || mongoose.connection.name !== base) throw error('Base CCI V2 no disponible.', 503);
    if (!session || !session.inTransaction()) throw error('Se requiere una transaccion activa.', 500);
    if (typeof uid !== 'string' || !uid.trim() || uid.trim().length > 128) throw error('Usuario invalido.', 401);
    if (typeof analitoId !== 'string' || !/^[a-f0-9]{24}$/i.test(analitoId)) throw error('Analito invalido.');
    if (typeof loteControl !== 'string' || !loteControl.trim() || loteControl.trim().length > 100) throw error('Lote invalido.');
    if (!Array.isArray(parametrosDiana)) throw error('Parametros DIANA invalidos.');
    const analito = await Analito.findById(analitoId).session(session).lean();
    if (!analito || analito.activo !== true) throw error('Analito no disponible.', 409);
    const niveles = analito.nivelesControl.map(n => n.nivelControl);
    if (!niveles.length || niveles.length > 3 || new Set(niveles).size !== niveles.length) throw error('Configuracion de niveles invalida.', 409);
    const entradas = new Map();
    for (const datos of parametrosDiana) {
        const p = validarDatosDiana(datos);
        if (!niveles.includes(p.nivelControl) || entradas.has(p.nivelControl)) throw error('Nivel DIANA duplicado o no configurado.');
        entradas.set(p.nivelControl, datos);
    }
    const resultado = await obtenerOCrearCicloEstadistico({ datos: { departamentoId: String(analito.departamentoId), analitoId: String(analito._id), equipoId: String(analito.equipoId), loteControl: loteControl.trim(), versionConfiguracion: analito.versionConfiguracion }, uid, session });
    const cicloId = String(resultado.ciclo._id);
    const parametros = [];
    if (resultado.cicloCreado) {
        if (entradas.size !== niveles.length) throw error('Se requieren valores DIANA de todos los niveles.', 409);
        for (const nivel of niveles) parametros.push(await registrarParametrosDiana({ cicloId, datos: entradas.get(nivel), uid, session }));
    } else {
        if (entradas.size) throw error('No se permite sustituir parametros vigentes.', 409);
        for (const nivelControl of niveles) parametros.push(await obtenerParametrosDiana({ cicloId, nivelControl, session }));
    }
    return { ...resultado, parametrosDiana: parametros };
}

// confirmar solo si todas las operaciones terminan correctamente
async function prepararCicloDianaTransaccional(datos = {}) {
    const base = validarEntornoCCI_V2();
    if (mongoose.connection.readyState !== 1 || mongoose.connection.name !== base) throw error('Base CCI V2 no disponible.', 503);
    const session = await mongoose.startSession();
    try {
        return await session.withTransaction(() => prepararCicloDiana({ ...datos, session }));
    } finally {
        await session.endSession();
    }
}
module.exports = { prepararCicloDiana, prepararCicloDianaTransaccional };
