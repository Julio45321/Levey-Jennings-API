'use strict';
const { obtenerModelosCCE_V2 } = require('../models/cceV2');
const { consultaCCI } = require('./consultaCCI_CCE_V2.service');
const c = require('./comunesFlujoCCE_V2');
const collation = { locale: 'es', strength: 2 };
function crearServicioRondas(consulta = consultaCCI) {
    async function crear(body, usuario, auth) {
        c.uid(usuario);
        c.claves(body, ['programaId', 'ubicacionId', 'codigo', 'periodo', 'fechaApertura', 'fechaLimiteEnvio']);
        const programaId = c.id(body.programaId), ubicacionId = c.id(body.ubicacionId);
        const codigo = c.texto(body.codigo, 100), periodo = c.texto(body.periodo, 100);
        const fechaApertura = c.fechaCalendario(body.fechaApertura), fechaLimiteEnvio = c.fechaCalendario(body.fechaLimiteEnvio);
        if (fechaLimiteEnvio < fechaApertura) throw c.error(400, 'Fecha limite anterior a apertura.');
        const ubicaciones = await consulta.ubicaciones(auth);
        const ubicacion = ubicaciones.find(u => u._id === ubicacionId && u.activo);
        if (!ubicacion) throw c.error(409, 'Laboratorio CCI no disponible.');
        return c.transaccion(async (M, ses) => {
            const inicial = await M.ProgramaCCE_V2.findOne({ _id: programaId, activo: true }).session(ses);
            if (!inicial) throw c.error(409, 'Programa no disponible.');
            // Bloquear primero proveedor y luego programa, igual que altas y reactivaciones.
            const proveedor = await M.ProveedorCCE_V2.findOneAndUpdate({ _id: inicial.proveedorId, activo: true }, { $inc: { __v: 1 } },
                { session: ses, returnDocument: 'after', timestamps: false });
            if (!proveedor) throw c.error(409, 'Proveedor no disponible.');
            const programa = await M.ProgramaCCE_V2.findOneAndUpdate({ _id: programaId, proveedorId: proveedor._id, activo: true }, { $inc: { __v: 1 } },
                { session: ses, returnDocument: 'after', timestamps: false });
            if (!programa) throw c.error(409, 'Programa no disponible.');
            const [r] = await M.RondaCCE_V2.create([{ programaId, ubicacionId, codigo, periodo, fechaApertura, fechaLimiteEnvio,
                nombreProveedor: proveedor.nombre, nombrePrograma: programa.nombre, nombreLaboratorio: ubicacion.nombre,
                estado: 'abierta', creadoPor: usuario }], { session: ses });
            await c.auditar(M, ses, 'ronda', r, 'apertura_ronda', usuario, 'Apertura de ronda ' + codigo + ', periodo ' + periodo);
            return r.toObject();
        });
    }
    async function consultar(identificador) {
        const r = await obtenerModelosCCE_V2().RondaCCE_V2.findById(c.id(identificador)).lean();
        if (!r) throw c.error(404, 'Ronda no encontrada.');
        return r;
    }
    async function listar(query = {}) {
        const { pagina, limite } = c.paginacion(query, ['programaId', 'ubicacionId', 'periodo', 'estado']);
        const filtro = {};
        for (const k of ['programaId', 'ubicacionId']) if (query[k] !== undefined) filtro[k] = c.id(query[k]);
        if (query.periodo !== undefined) filtro.periodo = c.texto(query.periodo, 100);
        if (query.estado !== undefined) {
            if (!['abierta', 'cerrada', 'cancelada'].includes(query.estado)) throw c.error(400, 'Estado invalido.');
            filtro.estado = query.estado;
        }
        const R = obtenerModelosCCE_V2().RondaCCE_V2;
        const [registros, total] = await Promise.all([
            R.find(filtro).collation(collation).sort({ fechaApertura: -1, _id: -1 }).skip((pagina - 1) * limite).limit(limite).lean(),
            R.countDocuments(filtro).collation(collation)
        ]);
        return { registros, total, pagina, limite };
    }
    async function cambiarPlazo(identificador, body, usuario) {
        c.id(identificador); c.uid(usuario);
        c.claves(body, ['fechaLimiteEnvio', 'motivo']);
        const fecha = c.fechaCalendario(body.fechaLimiteEnvio), motivo = c.texto(body.motivo, 1000);
        return c.transaccion(async (M, ses) => {
            const r = await c.bloquearRondaAbierta(M, ses, identificador);
            if (fecha < r.fechaApertura) throw c.error(400, 'Fecha limite anterior a apertura.');
            if (fecha.getTime() === r.fechaLimiteEnvio.getTime()) return r.toObject();
            // No alterar el plazo original una vez capturado un resultado.
            const muestras = await M.MuestraCCE_V2.find({ rondaId: r._id }).select('_id').session(ses).lean();
            if (muestras.length && await M.ResultadoCCE_V2.exists({ muestraId: { $in: muestras.map(m => m._id) } }).session(ses))
                throw c.error(409, 'No se modifica el plazo despues de capturar resultados.');
            const anterior = c.dia(r.fechaLimiteEnvio);
            r.fechaLimiteEnvio = fecha; await r.save({ session: ses });
            await c.auditar(M, ses, 'ronda', r, 'cambio_plazo_ronda', usuario, JSON.stringify({ anterior, nuevo: c.dia(fecha), motivo }));
            return r.toObject();
        });
    }
    async function cancelar(identificador, body, usuario) {
        c.id(identificador); c.uid(usuario); const motivo = c.decision(body);
        return c.transaccion(async (M, ses) => {
            const r = await c.bloquearRondaAbierta(M, ses, identificador);
            if (await M.MuestraCCE_V2.exists({ rondaId: r._id }).session(ses))
                throw c.error(409, 'No se cancela una ronda con muestras registradas.');
            r.estado = 'cancelada'; await r.save({ session: ses });
            await c.auditar(M, ses, 'ronda', r, 'cancelacion_ronda', usuario, motivo);
            return r.toObject();
        });
    }
    // El cierre se incorpora tras las pruebas de resultados, informe y revision del bloque 2.
    return Object.freeze({ crear, consultar, listar, cambiarPlazo, cancelar });
}
module.exports = { crearServicioRondas, rondas: crearServicioRondas() };
