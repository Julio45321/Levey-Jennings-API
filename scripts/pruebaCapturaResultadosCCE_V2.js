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
const { crearServicioResultados, valorNumerico } = require('../services/resultadosPEEC_CCE_V2.service');
const c = require('../services/comunesFlujoCCE_V2');
const oid = () => new mongoose.Types.ObjectId();
const no = (f, status) => assert.rejects(f, e => e.esErrorCCE && e.status === status);
function offline() {
    assert.deepEqual(valorNumerico('100.00'), { valorReportado: 100, valorReportadoOriginal: '100.00' });
    assert.deepEqual(valorNumerico('-0.250'), { valorReportado: -0.25, valorReportadoOriginal: '-0.250' });
    assert.deepEqual(valorNumerico('0.00'), { valorReportado: 0, valorReportadoOriginal: '0.00' });
    assert.equal(valorNumerico('1.20e-3').valorReportado, 0.0012);
    for (const v of [null, '', '1,23', '1e999', '1e-999', '9007199254740993', Infinity, '12 mg/dL'])
        assert.throws(() => valorNumerico(v), e => e.status === 400);
    console.log('CORRECTO: valor original, negativos, cero, notacion decimal y rechazo de precision no representable');
    console.log('PRUEBA NUMERICA APROBADA. Sin conexion a MongoDB.');
}
async function integracion() {
    const marca = randomUUID(), usuario = 'prueba-resultados-' + marca, ubicacion = String(oid());
    const mapa = new Map();
    const R = crearServicioRondas({ ubicaciones: async () => [{ _id: ubicacion, nombre: 'Laboratorio ficticio', activo: true }] });
    const S = crearServicioResultados({ identidad: async id => {
        const x = mapa.get(id); if (!x) throw c.error(404, 'Analito ficticio no encontrado.'); return { ...x };
    } });
    let M, permitido = false, server;
    try {
        cargarEntornoCCE_V2(); const cn = await db.conectarDBCCE_V2();
        assert.equal(cn.name, BASE_CCE_V2); M = obtenerModelosCCE_V2();
        assert.ok(M.ResultadoCCE_V2.schema.path('valorReportadoOriginal'), 'Falta integrar modelo.');
        for (const n of ['ProveedorCCE_V2', 'ProgramaCCE_V2', 'RondaCCE_V2', 'MuestraCCE_V2', 'ProcedimientoCCE_V2', 'ResultadoCCE_V2'])
            assert.equal(await M[n].countDocuments({ creadoPor: usuario }), 0);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({ usuarioUid: usuario }), 0);
        permitido = true;
        const hoy = c.hoyLaboratorio(), inicio = new Date(hoy.getTime() - 2 * 86400000), fin = new Date(hoy.getTime() + 2 * 86400000);
        const v = await proveedores.crear({ nombre: 'Proveedor ficticio', codigo: 'FICTICIO-' + marca }, usuario);
        const g = await programas.crear({ proveedorId: String(v._id), nombre: 'Programa ficticio', codigo: 'FICTICIO-' + marca }, usuario);
        const r = await R.crear({ programaId: String(g._id), ubicacionId: ubicacion, codigo: 'RONDA-' + marca, periodo: 'PRUEBA',
            fechaApertura: c.dia(inicio), fechaLimiteEnvio: c.dia(fin) }, usuario, 'ficticio');
        async function procedimiento(cualitativo = false) {
            const p = await M.ProcedimientoCCE_V2.create({ identidadCCI: { ubicacionId: ubicacion, departamentoId: oid(), equipoId: oid(), analitoId: oid(), versionConfiguracionCCI: 1,
                laboratorio: 'Ficticio', departamento: 'Ficticio', equipo: 'Ficticio', analito: 'Ficticio', numeroSerie: marca, metodoCCI: 'Ficticio', unidadCCI: 'unidad ficticia' },
                familiaId: oid(), version: 1, metodologia: 'Ficticio', matriz: 'Suero ficticio', tipoResultado: cualitativo ? 'cualitativo' : 'cuantitativo',
                unidadMedida: cualitativo ? null : 'unidad ficticia', fechaInicioVigencia: inicio, creadoPor: usuario });
            mapa.set(String(p.identidadCCI.analitoId), p.identidadCCI.toObject());
            return p;
        }
        const p1 = await procedimiento(), p2 = await procedimiento(true), p3 = await procedimiento();
        const m = await muestras.crear(String(r._id), { codigo: 'FICTICIO-' + marca, matriz: 'Suero ficticio', fechaRecepcion: c.dia(hoy), procedimientosIds: [String(p1._id), String(p2._id)] }, usuario);
        const mid = String(m._id), b = { procedimientoId: String(p1._id), fechaProcesamiento: c.dia(hoy), valorReportado: '100.00' };
        assert.equal((await S.progreso(mid)).pendientes, 2);
        await no(() => S.crear(mid, { ...b, procedimientoId: String(p3._id) }, usuario, 'ficticio'), 409);
        await no(() => S.crear(mid, { ...b, unidadMedida: 'Alterada' }, usuario, 'ficticio'), 400);
        await no(() => S.crear(mid, { ...b, resultadoReportado: 'Positivo' }, usuario, 'ficticio'), 400);
        await no(() => S.crear(mid, { ...b, fechaProcesamiento: c.dia(inicio) }, usuario, 'ficticio'), 400);
        await no(() => S.crear(mid, { ...b, fechaProcesamiento: c.dia(fin) }, usuario, 'ficticio'), 400);
        const origen = mapa.get(String(p1.identidadCCI.analitoId)); origen.versionConfiguracionCCI = 2;
        await no(() => S.crear(mid, b, usuario, 'ficticio'), 409);
        origen.versionConfiguracionCCI = 1;
        const q = await S.crear(mid, b, usuario, 'ficticio'), qid = String(q._id);
        assert.equal(q.valorReportado, 100); assert.equal(q.valorReportadoOriginal, '100.00');
        assert.equal(q.unidadMedida, p1.unidadMedida); assert.equal(q.estado, 'capturado'); assert.equal(q.valorAsignado, null);
        await no(() => S.crear(mid, b, usuario, 'ficticio'), 409);
        assert.equal((await S.progreso(mid)).pendientes, 1);
        console.log('CORRECTO: captura cuantitativa original, unidad derivada, fechas, duplicados y compatibilidad CCI');
        const edit = await S.editar(qid, { fechaProcesamiento: c.dia(hoy), valorReportado: '99.50', observaciones: 'Correccion ficticia', motivo: 'Prueba de correccion' }, usuario, 'ficticio');
        assert.equal(edit.valorReportado, 99.5); assert.equal(edit.valorReportadoOriginal, '99.50');
        await no(() => S.editar(qid, { fechaProcesamiento: c.dia(hoy), valorReportado: '98', valorAsignado: 100, motivo: 'No permitido' }, usuario, 'ficticio'), 400);
        const cual = { procedimientoId: String(p2._id), fechaProcesamiento: c.dia(hoy), resultadoReportado: 'No detectado' };
        await no(() => S.crear(mid, { ...cual, valorReportado: '0' }, usuario, 'ficticio'), 400);
        const cualitativo = await S.crear(mid, cual, usuario, 'ficticio');
        assert.equal(cualitativo.resultadoReportado, 'No detectado'); assert.equal(cualitativo.valorReportado, null);
        const progreso = await S.progreso(mid); assert.equal(progreso.previstos, 2); assert.equal(progreso.capturados, 2); assert.equal(progreso.pendientes, 0);
        assert.equal(progreso.resultadosFueraPlan.length, 0);
        console.log('CORRECTO: correccion auditada, captura cualitativa y progreso por muestra');
        // Fixture de envio del proximo punto: verifica que el servicio de captura no modifique resultados enviados.
        const enviado = await M.ResultadoCCE_V2.findById(qid); enviado.estado = 'enviado'; enviado.fechaEnvio = hoy; await enviado.save();
        await no(() => S.editar(qid, { fechaProcesamiento: c.dia(hoy), valorReportado: '98', motivo: 'No permitido' }, usuario, 'ficticio'), 409);
        const eventos = await M.AuditoriaCCE_V2.find({ usuarioUid: usuario, entidad: 'resultado' }).lean();
        assert.equal(eventos.length, 5);
        const corregido = eventos.find(e => e.accion === 'correccion_resultado');
        assert.equal(JSON.parse(corregido.detalle).anterior.valorReportadoOriginal, '100.00');
        console.log('CORRECTO: bloqueo despues del envio y 5 eventos de auditoria de captura');
        const app = require('../serverCCE_V2').crearAppCCE_V2();
        server = await new Promise((resolve, reject) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); s.once('error', reject); });
        const url = 'http://127.0.0.1:' + server.address().port + '/api/cce/v2/resultados/muestra/' + mid;
        for (const opt of [{}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }]) {
            const re = await fetch(url, opt); assert.equal(re.status, 401); await re.json();
        }
        console.log('CORRECTO: rutas de resultados protegidas sin token');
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
    console.log('PRUEBAS DE CAPTURA APROBADAS. Sin escrituras en CCI.');
}
async function main() {
    const args = process.argv.slice(2); if (args.length && args.join(' ') !== '--datos-ficticios') throw new Error('Argumentos invalidos.');
    offline(); if (args.length) await integracion();
}
main().catch(e => { console.error('PRUEBA DE CAPTURA NO COMPLETADA:', e.name, 'codigo:', typeof e.code === 'number' ? e.code : 'no disponible'); if (e.name === 'AssertionError' || e.esErrorCCE) console.error(e.message); process.exitCode = 1; });
