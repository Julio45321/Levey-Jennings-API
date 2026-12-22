'use strict';
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const { cargarEntornoCCE_V2, BASE_CCE_V2 } = require('../config/entornoCCE_V2');
const db = require('../config/databaseCCE_V2');
const { obtenerModelosCCE_V2 } = require('../models/cceV2');
const { proveedores, programas } = require('../services/catalogosPEEC_CCE_V2.service');
const { crearServicioRondas } = require('../services/rondasPEEC_CCE_V2.service');
const S = require('../services/muestrasPEEC_CCE_V2.service');
const c = require('../services/comunesFlujoCCE_V2');
const oid = () => new mongoose.Types.ObjectId();
const no = (f, status) => assert.rejects(f, e => e.esErrorCCE && e.status === status);
async function main() {
    if (process.argv.slice(2).join(' ') !== '--datos-ficticios') throw new Error('Se requiere --datos-ficticios.');
    const marca = randomUUID(), usuario = 'prueba-muestras-' + marca, ubicacion = String(oid());
    const R = crearServicioRondas({ ubicaciones: async () => [{ _id: ubicacion, nombre: 'Laboratorio ficticio', activo: true }] });
    let M, permitido = false, server;
    try {
        cargarEntornoCCE_V2(); const cn = await db.conectarDBCCE_V2();
        assert.equal(cn.name, BASE_CCE_V2);
        M = obtenerModelosCCE_V2();
        assert.ok(M.MuestraCCE_V2.schema.path('procedimientosPrevistos'), 'Falta integrar modelo.');
        for (const n of ['ProveedorCCE_V2', 'ProgramaCCE_V2', 'RondaCCE_V2', 'MuestraCCE_V2', 'ProcedimientoCCE_V2', 'ResultadoCCE_V2'])
            assert.equal(await M[n].countDocuments({ creadoPor: usuario }), 0);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({ usuarioUid: usuario }), 0);
        permitido = true;
        const hoy = c.hoyLaboratorio(), inicio = new Date(hoy.getTime() - 2 * 86400000), fin = new Date(hoy.getTime() + 2 * 86400000);
        const v = await proveedores.crear({ nombre: 'Proveedor ficticio', codigo: 'FICTICIO-' + marca }, usuario);
        const g = await programas.crear({ proveedorId: String(v._id), nombre: 'Programa ficticio', codigo: 'FICTICIO-' + marca }, usuario);
        const r = await R.crear({ programaId: String(g._id), ubicacionId: ubicacion, codigo: 'RONDA-' + marca,
            periodo: 'PRUEBA', fechaApertura: c.dia(inicio), fechaLimiteEnvio: c.dia(fin) }, usuario, 'ficticio');
        const rid = String(r._id);
        async function procedimiento({ lab = ubicacion, matriz = 'Suero ficticio', cualitativo = false, activo = true } = {}) {
            return M.ProcedimientoCCE_V2.create({ identidadCCI: { ubicacionId: lab, departamentoId: oid(), equipoId: oid(), analitoId: oid(), versionConfiguracionCCI: 1,
                laboratorio: 'Ficticio', departamento: 'Ficticio', equipo: 'Ficticio', analito: 'Ficticio', numeroSerie: marca, unidadCCI: 'unidad ficticia' },
                familiaId: oid(), version: 1, metodologia: 'Ficticia', matriz, tipoResultado: cualitativo ? 'cualitativo' : 'cuantitativo',
                unidadMedida: cualitativo ? null : 'unidad ficticia', fechaInicioVigencia: inicio, activo,
                ...(activo ? {} : { fechaFinVigencia: hoy }), creadoPor: usuario });
        }
        const p1 = await procedimiento(), p2 = await procedimiento({ cualitativo: true }), p3 = await procedimiento({ lab: String(oid()) }),
            p4 = await procedimiento({ matriz: 'Matriz diferente' }), p5 = await procedimiento({ activo: false });
        const b = { codigo: 'FICTICIO-' + marca, matriz: 'Suero ficticio', fechaRecepcion: c.dia(hoy), procedimientosIds: [String(p1._id), String(p2._id)] };
        await no(() => S.crear(rid, { ...b, procedimientosIds: [] }, usuario), 400);
        await no(() => S.crear(rid, { ...b, procedimientosIds: [String(p1._id), String(p1._id)] }, usuario), 400);
        for (const p of [p3, p4, p5]) await no(() => S.crear(rid, { ...b, procedimientosIds: [String(p._id)] }, usuario), 409);
        await no(() => S.crear(rid, { ...b, fechaRecepcion: c.dia(new Date(inicio.getTime() - 86400000)) }, usuario), 400);
        await no(() => S.crear(rid, { ...b, fechaRecepcion: c.dia(fin) }, usuario), 400);
        const m = await S.crear(rid, b, usuario), mid = String(m._id);
        assert.equal(m.procedimientosPrevistos.length, 2);
        assert.equal(m.procedimientosPrevistos[0].unidadMedida, 'unidad ficticia');
        assert.equal(m.procedimientosPrevistos[1].tipoResultado, 'cualitativo');
        await no(() => S.crear(rid, { ...b, codigo: b.codigo.toLowerCase() }, usuario), 409);
        assert.equal((await S.listar(rid)).total, 1);
        assert.equal((await S.consultar(mid)).estado, 'activa');
        console.log('CORRECTO: muestra, fecha, codigo unico y procedimientos previstos');
        console.log('CORRECTO: rechazo de procedimientos repetidos, inactivos, de otro laboratorio o matriz');
        const edit = await S.editar(mid, { ...b, procedimientosIds: [String(p1._id)], observaciones: 'Observacion ficticia', motivo: 'Correccion ficticia' }, usuario);
        assert.equal(edit.procedimientosPrevistos.length, 1);
        const m2 = await S.crear(rid, { ...b, codigo: b.codigo + '-2' }, usuario), m2id = String(m2._id);
        await no(() => S.anular(m2id, { confirmar: false, motivo: 'No confirmado' }, usuario), 400);
        const anulada = await S.anular(m2id, { confirmar: true, motivo: 'Prueba ficticia' }, usuario);
        assert.equal(anulada.estado, 'anulada');
        await no(() => S.editar(m2id, { ...b, motivo: 'No permitido' }, usuario), 409);
        assert.equal((await S.listar(rid, { estado: 'anulada' })).total, 1);
        console.log('CORRECTO: edicion auditada del plan, anulacion y filtros');
        await M.ResultadoCCE_V2.create({ muestraId: m._id, procedimientoId: p1._id, familiaProcedimientoId: p1.familiaId, procedimientoVersion: 1,
            tipoResultado: 'cuantitativo', unidadMedida: p1.unidadMedida, fechaProcesamiento: hoy, valorReportado: 5, creadoPor: usuario });
        await no(() => S.editar(mid, { ...b, motivo: 'No permitido' }, usuario), 409);
        await no(() => S.anular(mid, { confirmar: true, motivo: 'No permitido' }, usuario), 409);
        const n = await M.AuditoriaCCE_V2.countDocuments({ usuarioUid: usuario, entidad: 'muestra' });
        assert.equal(n, 8);
        console.log('CORRECTO: bloqueo con resultados; 8 eventos de auditoria de muestras');
        const app = require('../serverCCE_V2').crearAppCCE_V2();
        server = await new Promise((resolve, reject) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); s.once('error', reject); });
        const url = 'http://127.0.0.1:' + server.address().port + '/api/cce/v2/muestras/ronda/' + rid;
        for (const opt of [{}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }]) {
            const res = await fetch(url, opt); assert.equal(res.status, 401); await res.json();
        }
        console.log('CORRECTO: rutas de muestras protegidas sin token');
    } finally {
        try {
            if (server) await new Promise((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
            if (permitido) {
                for (const n of ['ResultadoCCE_V2', 'MuestraCCE_V2', 'RondaCCE_V2', 'ProcedimientoCCE_V2', 'ProgramaCCE_V2', 'ProveedorCCE_V2']) {
                    await M[n].deleteMany({ creadoPor: usuario });
                    assert.equal(await M[n].countDocuments({ creadoPor: usuario }), 0);
                }
                await M.AuditoriaCCE_V2.deleteMany({ usuarioUid: usuario });
                assert.equal(await M.AuditoriaCCE_V2.countDocuments({ usuarioUid: usuario }), 0);
                console.log('LIMPIEZA FICTICIA VERIFICADA.');
            }
        } finally { await db.cerrarDBCCE_V2(); }
    }
    console.log('PRUEBAS DE MUESTRAS APROBADAS. Sin escrituras en CCI.');
}
main().catch(e => { console.error('PRUEBA DE MUESTRAS NO COMPLETADA:', e.name, 'codigo:', typeof e.code === 'number' ? e.code : 'no disponible'); if (e.name === 'AssertionError' || e.esErrorCCE) console.error(e.message); process.exitCode = 1; });
