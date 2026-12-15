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

// coordinar ciclos independientes dentro de la transaccion del llamador
async function prepararCiclosDianaPorNivel({ analitoId, controles, uid, session, sinDeDiana = false } = {}) {
    const base = validarEntornoCCI_V2();
    if (mongoose.connection.readyState !== 1 || mongoose.connection.name !== base) throw error('Base CCI V2 no disponible.', 503);
    if (!session || !session.inTransaction() || session.client !== mongoose.connection.getClient()) throw error('Se requiere una transaccion activa de la base CCI V2.', 500);
    if (typeof uid !== 'string' || !uid.trim() || uid.trim().length > 128) throw error('Usuario invalido.', 401);
    if (typeof analitoId !== 'string' || !/^[a-f0-9]{24}$/i.test(analitoId)) throw error('Analito invalido.');
    const analito = await Analito.findById(analitoId).session(session).lean();
    if (!analito || analito.activo !== true) throw error('Analito no disponible.', 409);
    const niveles = ["Nivel 1", "Nivel 2", "Nivel 3"];
    if (!niveles.length || niveles.length > 3 || new Set(niveles).size !== niveles.length) throw error('Configuracion de niveles invalida.', 409);
    if (!Array.isArray(controles) || controles.length < 1 || controles.length > 3) throw error('Se requiere entre uno y tres controles.');
    const entradas = new Map();
    for (const control of controles) {
        if (!control || typeof control !== 'object' || Array.isArray(control) || Object.keys(control).some(k => !['nivelControl','loteControl','parametrosDiana'].includes(k))) throw error('Control invalido.');
        const { nivelControl, loteControl, parametrosDiana } = control;
        if (!niveles.includes(nivelControl) || entradas.has(nivelControl)) throw error('Nivel duplicado o no configurado.');
        if (typeof loteControl !== 'string' || !loteControl.trim() || loteControl.trim().length > 100) throw error('Lote invalido.');
        if (parametrosDiana != null && validarDatosDiana(parametrosDiana).nivelControl !== nivelControl) throw error('Nivel DIANA incompatible.');
        entradas.set(nivelControl, control);
    }
    const resultados = [];
    for (const nivelControl of entradas.keys()) {
        const control = entradas.get(nivelControl);
        const resultado = await obtenerOCrearCicloEstadistico({ datos: { departamentoId: String(analito.departamentoId), analitoId: String(analito._id), equipoId: String(analito.equipoId), nivelControl, loteControl: control.loteControl.trim(), versionConfiguracion: analito.versionConfiguracion }, uid, session });
        const cicloId = String(resultado.ciclo._id);
        let parametroDiana;
        if (resultado.cicloCreado) {
            if (control.parametrosDiana == null) throw error('Se requieren valores DIANA del nuevo ciclo.', 409);
            parametroDiana = await registrarParametrosDiana({ cicloId, datos: control.parametrosDiana, uid, session, sinDeDiana });
        } else {
            if (control.parametrosDiana != null && !sinDeDiana) throw error('No se permite sustituir parametros vigentes.', 409);
            parametroDiana = await obtenerParametrosDiana({ cicloId, nivelControl, session });
            if (sinDeDiana && control.parametrosDiana != null) {
                const recibido = validarDatosDiana(control.parametrosDiana);
                if (['minimo','media','maximo'].some(k => recibido[k] !== parametroDiana[k]) || recibido.fechaCaducidad.getTime() !== parametroDiana.fechaCaducidad.getTime()) throw error('Los parametros DIANA vigentes no se pueden modificar.', 409);
            }
        }
        resultados.push({ nivelControl, ...resultado, parametroDiana });
    }
    return { niveles: resultados };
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
module.exports = { prepararCicloDiana, prepararCicloDianaTransaccional, prepararCiclosDianaPorNivel };