'use strict';
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const { cargarEntornoCCE_V2, BASE_CCE_V2 } = require('../config/entornoCCE_V2');
const db = require('../config/databaseCCE_V2');
const { obtenerModelosCCE_V2 } = require('../models/cceV2');
const { proveedores, programas } = require('../services/catalogosPEEC_CCE_V2.service');
const { crearServicioRondas } = require('../services/rondasPEEC_CCE_V2.service');
const muestras = require('../services/muestrasPEEC_CCE_V2.service');
const { crearServicioResultados } = require('../services/resultadosPEEC_CCE_V2.service');
const E = require('../services/enviosPEEC_CCE_V2.service');
const c = require('../services/comunesFlujoCCE_V2');
const oid = () => new mongoose.Types.ObjectId();
const no = (f, status) => assert.rejects(f, e => e.esErrorCCE && e.status === status);
async function main() {
    if (process.argv.slice(2).join(' ') !== '--datos-ficticios') throw new Error('Se requiere --datos-ficticios.');
    const marca = randomUUID(), usuario = 'prueba-envios-' + marca, ubicacion = String(oid());
    const mapa = new Map();
    const R = crearServicioRondas({ ubicaciones: async () => [{ _id: ubicacion, nombre: 'Laboratorio ficticio', activo: true }] });
    const S = crearServicioResultados({ identidad: async id => { const x = mapa.get(id); if (!x) throw c.error(404, 'No encontrado.'); return { ...x }; } });
    let M, permitido = false, server;
    try {
        cargarEntornoCCE_V2(); const cn = await db.conectarDBCCE_V2(); assert.equal(cn.name, BASE_CCE_V2);
        M = obtenerModelosCCE_V2(); assert.ok(M.ResultadoCCE_V2.schema.path('loteEnvioId'), 'Falta integrar modelo de envio.');
        for (const n of ['ProveedorCCE_V2', 'ProgramaCCE_V2', 'RondaCCE_V2', 'MuestraCCE_V2', 'ProcedimientoCCE_V2', 'ResultadoCCE_V2'])
            assert.equal(await M[n].countDocuments({ creadoPor: usuario }), 0);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({ usuarioUid: usuario }), 0);
        permitido = true;
        const hoy = c.hoyLaboratorio(), desplazado = n => new Date(hoy.getTime() + n * 86400000);
        const inicio = desplazado(-4), recepcion = desplazado(-3), proceso = desplazado(-2), plazo = desplazado(-1);
        const v = await proveedores.crear({ nombre: 'Proveedor ficticio', codigo: 'FICTICIO-' + marca }, usuario);
        const g = await programas.crear({ proveedorId: String(v._id), nombre: 'Programa ficticio', codigo: 'FICTICIO-' + marca }, usuario);
        const r = await R.crear({ programaId: String(g._id), ubicacionId: ubicacion, codigo: 'RONDA-' + marca, periodo: 'PRUEBA',
            fechaApertura: c.dia(inicio), fechaLimiteEnvio: c.dia(plazo) }, usuario, 'ficticio');
        const rid = String(r._id);
        async function procedimiento() {
            const p = await M.ProcedimientoCCE_V2.create({ identidadCCI: { ubicacionId: ubicacion, departamentoId: oid(), equipoId: oid(), analitoId: oid(), versionConfiguracionCCI: 1,
                laboratorio: 'Ficticio', departamento: 'Ficticio', equipo: 'Ficticio', analito: 'Ficticio', numeroSerie: marca, metodoCCI: 'Ficticio', unidadCCI: 'unidad ficticia' },
                familiaId: oid(), version: 1, metodologia: 'Ficticio', matriz: 'Suero ficticio', tipoResultado: 'cuantitativo',
                unidadMedida: 'unidad ficticia', fechaInicioVigencia: inicio, creadoPor: usuario });
            mapa.set(String(p.identidadCCI.analitoId), p.identidadCCI.toObject()); return p;
        }
        const p1 = await procedimiento(), p2 = await procedimiento();
        const m = await muestras.crear(rid, { codigo: 'FICTICIO-' + marca, matriz: 'Suero ficticio', fechaRecepcion: c.dia(recepcion), procedimientosIds: [String(p1._id), String(p2._id)] }, usuario);
        const mid = String(m._id);
        const cap = p => ({ procedimientoId: String(p._id), fechaProcesamiento: c.dia(proceso), valorReportado: '100.00' });
        const q1 = await S.crear(mid, cap(p1), usuario, 'ficticio'), q1id = String(q1._id);
        const completo = { modo: 'completo', fechaEnvio: c.dia(plazo), confirmar: true };
        const parcial = { modo: 'parcial', resultadoIds: [q1id], fechaEnvio: c.dia(plazo), referenciaEnvio: 'FOLIO-FICTICIO', confirmar: true };
        await no(() => E.registrar(rid, completo, usuario), 409);
        await no(() => E.registrar(rid, { ...parcial, confirmar: false }, usuario), 400);
        await no(() => E.registrar(rid, { ...parcial, resultadoIds: [q1id, q1id] }, usuario), 400);
        await no(() => E.registrar(rid, { ...parcial, resultadoIds: [String(oid())] }, usuario), 409);
        await no(() => E.registrar(rid, { ...parcial, fechaEnvio: c.dia(recepcion) }, usuario), 400);
        await no(() => E.registrar(rid, { ...parcial, fechaEnvio: c.dia(desplazado(1)) }, usuario), 400);
        await no(() => E.registrar(rid, { ...parcial, motivoEnvioTardio: 'No aplica' }, usuario), 400);
        const e1 = await E.registrar(rid, parcial, usuario);
        assert.equal(e1.total, 1); assert.equal(e1.fueraPlazo, false);
        const enviado = await S.consultar(q1id);
        assert.equal(enviado.estado, 'enviado'); assert.equal(enviado.valorReportadoOriginal, '100.00');
        assert.equal(enviado.enviadoPor, usuario); assert.equal(c.dia(enviado.fechaLimiteEnvioRegistro), c.dia(plazo));
        assert.equal(String(enviado.loteEnvioId), String(e1.loteEnvioId));
        await no(() => E.registrar(rid, parcial, usuario), 409);
        await no(() => S.editar(q1id, { fechaProcesamiento: c.dia(proceso), valorReportado: '98', motivo: 'No permitido' }, usuario, 'ficticio'), 409);
        console.log('CORRECTO: envio parcial, confirmacion, fechas, folio y bloqueo de cambios');
        const q2 = await S.crear(mid, cap(p2), usuario, 'ficticio'), q2id = String(q2._id);
        await no(() => E.registrar(rid, { ...parcial, resultadoIds: [q1id, q2id] }, usuario), 409);
        assert.equal((await S.consultar(q2id)).estado, 'capturado');
        await no(() => E.registrar(rid, { ...completo, fechaEnvio: c.dia(hoy) }, usuario), 400);
        const e2 = await E.registrar(rid, { ...completo, fechaEnvio: c.dia(hoy), motivoEnvioTardio: 'Motivo ficticio' }, usuario);
        assert.equal(e2.total, 1); assert.equal(e2.fueraPlazo, true); assert.notEqual(String(e2.loteEnvioId), String(e1.loteEnvioId));
        assert.equal((await S.consultar(q2id)).motivoEnvioTardio, 'Motivo ficticio');
        await no(() => E.registrar(rid, completo, usuario), 409);
        const historial = await E.listar(rid); assert.equal(historial.total, 2); assert.equal(historial.resultadosSinLote, 0);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({ usuarioUid: usuario, accion: { $in: ['envio_resultado', 'envio_parcial', 'envio_completo'] } }), 4);
        console.log('CORRECTO: envio completo, retraso justificado, atomicidad, historial y 4 eventos de auditoria');
        const app = require('../serverCCE_V2').crearAppCCE_V2();
        server = await new Promise((resolve, reject) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); s.once('error', reject); });
        const url = 'http://127.0.0.1:' + server.address().port + '/api/cce/v2/envios/ronda/' + rid;
        for (const opt of [{}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }]) {
            const res = await fetch(url, opt); assert.equal(res.status, 401); await res.json();
        }
        console.log('CORRECTO: rutas de envios protegidas sin token');
    } finally {
        try {
            if (server) await new Promise((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
            if (permitido) {
                for (const n of ['ResultadoCCE_V2', 'MuestraCCE_V2', 'RondaCCE_V2', 'ProcedimientoCCE_V2', 'ProgramaCCE_V2', 'ProveedorCCE_V2']) {
                    await M[n].deleteMany({ creadoPor: usuario }); assert.equal(await M[n].countDocuments({ creadoPor: usuario }), 0);
                }
                await M.AuditoriaCCE_V2.deleteMany({ usuarioUid: usuario }); assert.equal(await M.AuditoriaCCE_V2.countDocuments({ usuarioUid: usuario }), 0);
                console.log('LIMPIEZA FICTICIA VERIFICADA.');
            }
        } finally { await db.cerrarDBCCE_V2(); }
    }
    console.log('PRUEBAS DE ENVIOS APROBADAS. Sin transmitir resultados ni escribir en CCI.');
}
main().catch(e => { console.error('PRUEBA DE ENVIOS NO COMPLETADA:', e.name, 'codigo:', typeof e.code === 'number' ? e.code : 'no disponible'); if (e.name === 'AssertionError' || e.esErrorCCE) console.error(e.message); process.exitCode = 1; });
