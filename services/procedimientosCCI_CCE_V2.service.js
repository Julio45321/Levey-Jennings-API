'use strict';
const mongoose = require('mongoose');
const { obtenerConexionCCE_V2 } = require('../config/databaseCCE_V2');
const { obtenerModelosCCE_V2 } = require('../models/cceV2');
const { consultaCCI } = require('./consultaCCI_CCE_V2.service');
const error = (status, mensaje) => Object.assign(new Error(mensaje), { status, esErrorCCE: true });
const id = v => { if (typeof v !== 'string' || !/^[a-f0-9]{24}$/i.test(v)) throw error(400, 'Identificador invalido.'); return v; };
const plano = x => x && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype;
function texto(v, max) {
    if (typeof v !== 'string' || !v.trim() || v.trim().length > max || /[\u0000-\u001f\u007f]/.test(v)) throw error(400, 'Texto invalido.');
    return v.trim();
}
function uid(v) { if (texto(v, 128) !== v || /\s/.test(v)) throw error(400, 'Usuario invalido.'); return v; }
async function tx(fn) {
    const cn = obtenerConexionCCE_V2(); const session = await cn.startSession();
    try {
        let r; await session.withTransaction(async () => { r = await fn(obtenerModelosCCE_V2(), session); });
        return r;
    } catch (e) {
        if (e.esErrorCCE) throw e;
        if (e.code === 11000) throw error(409, 'Procedimiento en conflicto.');
        if (['ValidationError', 'CastError', 'StrictModeError'].includes(e.name)) throw error(400, 'Procedimiento invalido.');
        throw e;
    } finally { await session.endSession(); }
}
async function audit(M, ses, p, accion, usuario, detalle) {
    await M.AuditoriaCCE_V2.create([{ entidad: 'procedimiento', entidadId: p._id, accion, usuarioUid: usuario, detalle }], { session: ses });
}
const collation = { locale: 'es', strength: 2 };
function crearServicioProcedimientosCCI(consulta = consultaCCI) {
    async function crear(body, usuario, auth) {
        uid(usuario);
        if (!plano(body) || Object.keys(body).some(k => !['analitoId', 'matriz', 'tipoResultado', 'metodologia'].includes(k))) throw error(400, 'Campos no permitidos.');
        const analitoId = id(body.analitoId), matriz = texto(body.matriz, 150);
        if (!['cuantitativo', 'cualitativo'].includes(body.tipoResultado)) throw error(400, 'Tipo de resultado invalido.');
        const identidadCCI = await consulta.identidad(analitoId, auth);
        const propuestaMetodo = body.metodologia == null ? null : texto(body.metodologia, 200);
        if (identidadCCI.metodoCCI && propuestaMetodo && propuestaMetodo !== identidadCCI.metodoCCI) throw error(409, 'El metodo debe coincidir con CCI.');
        const metodologia = identidadCCI.metodoCCI || propuestaMetodo;
        if (!metodologia) throw error(400, 'Indique la metodologia que falta en CCI.');
        return tx(async (M, session) => {
            const P = M.ProcedimientoCCE_V2;
            const filtro = { 'identidadCCI.analitoId': identidadCCI.analitoId, matriz };
            const anterior = await P.findOne(filtro).collation(collation).sort({ version: -1 }).session(session);
            if (anterior?.activo) throw error(409, 'Ya existe un procedimiento activo para el analito y matriz.');
            const inicio = new Date();
            if (anterior?.fechaFinVigencia && inicio < anterior.fechaFinVigencia) throw error(409, 'Vigencia incompatible.');
            const [p] = await P.create([{
                identidadCCI, familiaId: anterior ? anterior.familiaId : new mongoose.Types.ObjectId(),
                version: anterior ? anterior.version + 1 : 1, versionAnteriorId: anterior?._id ?? null,
                metodologia, matriz, tipoResultado: body.tipoResultado, unidadMedida: body.tipoResultado === 'cuantitativo' ? identidadCCI.unidadCCI : null,
                fechaInicioVigencia: inicio, activo: true, creadoPor: usuario
            }], { session });
            await audit(M, session, p, 'alta_procedimiento_cci', usuario, 'Captura de identidad CCI; version ' + p.version);
            return p.toObject();
        });
    }
    async function consultar(identificador) {
        id(identificador); const p = await obtenerModelosCCE_V2().ProcedimientoCCE_V2.findById(identificador).lean();
        if (!p) throw error(404, 'Procedimiento no encontrado.');
        return p;
    }
    async function retirar(identificador, body, usuario) {
        id(identificador); uid(usuario);
        if (!plano(body) || Object.keys(body).some(k => !['confirmar', 'motivo'].includes(k)) || body.confirmar !== true) throw error(400, 'Confirme expresamente el retiro.');
        const motivo = texto(body.motivo, 1000);
        return tx(async (M, ses) => {
            const p = await M.ProcedimientoCCE_V2.findById(identificador).session(ses);
            if (!p) throw error(404, 'Procedimiento no encontrado.');
            if (!p.activo) throw error(409, 'Procedimiento ya retirado.');
            const fechaFin = new Date();
            if (fechaFin <= p.fechaInicioVigencia) throw error(409, 'Vigencia incompatible.');
            p.activo = false; p.fechaFinVigencia = fechaFin;
            await p.save({ session: ses });
            await audit(M, ses, p, 'retiro_procedimiento_cci', usuario, motivo);
            return p.toObject();
        });
    }
    async function listar(query = {}) {
        if (!query || typeof query !== 'object' || Array.isArray(query) || Object.keys(query).some(k => !['analitoId', 'incluirInactivos', 'pagina', 'limite'].includes(k))) throw error(400, 'Filtros invalidos.');
        if (query.incluirInactivos !== undefined && !['true', 'false'].includes(query.incluirInactivos)) throw error(400, 'Estado invalido.');
        const f = query.incluirInactivos === 'true' ? {} : { activo: true };
        if (query.analitoId !== undefined) f['identidadCCI.analitoId'] = id(query.analitoId);
        const entero = (x, def, max) => {
            if (x === undefined) return def;
            if (typeof x !== 'string' || !/^[1-9][0-9]*$/.test(x) || !Number.isSafeInteger(Number(x)) || Number(x) > max) throw error(400, 'Paginacion invalida.');
            return Number(x);
        };
        const pagina = entero(query.pagina, 1, 10000), limite = entero(query.limite, 50, 100);
        const P = obtenerModelosCCE_V2().ProcedimientoCCE_V2;
        const [registros, total] = await Promise.all([P.find(f).sort({ createdAt: -1, _id: -1 }).skip((pagina - 1) * limite).limit(limite).lean(), P.countDocuments(f)]);
        return { registros, total, pagina, limite };
    }
    async function compatibilidad(identificador, auth) {
        const p = await consultar(identificador);
        if (!p.activo) return { compatible: false, cambios: ['procedimiento_inactivo'] };
        const vigente = await consulta.identidad(String(p.identidadCCI.analitoId), auth);
        const campos = ['ubicacionId', 'departamentoId', 'equipoId', 'analitoId', 'numeroSerie', 'metodoCCI', 'unidadCCI', 'versionConfiguracionCCI'];
        const cambios = campos.filter(k => String(vigente[k] ?? '') !== String(p.identidadCCI[k] ?? ''));
        return { compatible: cambios.length === 0, cambios };
    }
    return Object.freeze({ crear, consultar, retirar, listar, compatibilidad });
}
module.exports = { crearServicioProcedimientosCCI, procedimientos: crearServicioProcedimientosCCI() };
