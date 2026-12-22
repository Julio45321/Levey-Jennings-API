'use strict';
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const { cargarEntornoCCE_V2, BASE_CCE_V2 } = require('../config/entornoCCE_V2');
const db = require('../config/databaseCCE_V2');
const { obtenerModelosCCE_V2 } = require('../models/cceV2');
const { proveedores, programas } = require('../services/catalogosPEEC_CCE_V2.service');
const { crearServicioRondas } = require('../services/rondasPEEC_CCE_V2.service');
const c = require('../services/comunesFlujoCCE_V2');
const oid = () => new mongoose.Types.ObjectId();
const no = (f, status) => assert.rejects(f, e => e.esErrorCCE && e.status === status);
function offline() {
    assert.equal(c.dia(c.fechaCalendario('2026-12-22')), '2026-12-22');
    assert.equal(c.dia(c.fechaCalendario('2028-02-29')), '2028-02-29');
    for (const v of ['2026-02-29', '2026-02-30', '22/12/2026', '2026-12-22T00:00:00Z', null])
        assert.throws(() => c.fechaCalendario(v), e => e.status === 400);
    assert.throws(() => c.decision({ confirmar: false, motivo: 'Prueba' }), e => e.status === 400);
    assert.equal(mongoose.connection.readyState, 0);
    console.log('CORRECTO: fechas de calendario, dias invalidos y confirmacion explicita');
}
async function integracion() {
    const marca = randomUUID(), usuario = 'prueba-rondas-' + marca, ubicacion = String(oid());
    const fake = { ubicaciones: async () => [{ _id: ubicacion, nombre: 'Laboratorio ficticio', activo: true }] };
    const R = crearServicioRondas(fake);
    let M, permitido = false, server;
    try {
        cargarEntornoCCE_V2(); const cn = await db.conectarDBCCE_V2();
        assert.equal(cn.name, BASE_CCE_V2);
        M = obtenerModelosCCE_V2();
        const nombres = ['ProveedorCCE_V2', 'ProgramaCCE_V2', 'RondaCCE_V2', 'MuestraCCE_V2', 'ProcedimientoCCE_V2', 'ResultadoCCE_V2'];
        for (const n of nombres) assert.equal(await M[n].countDocuments({ creadoPor: usuario }), 0);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({ usuarioUid: usuario }), 0);
        permitido = true;
        const v = await proveedores.crear({ nombre: 'Proveedor ficticio', codigo: 'FICTICIO-' + marca }, usuario);
        const g = await programas.crear({ proveedorId: String(v._id), nombre: 'Programa ficticio', codigo: 'FICTICIO-' + marca }, usuario);
        const b = { programaId: String(g._id), ubicacionId: ubicacion, codigo: 'RONDA-' + marca, periodo: '2026', fechaApertura: '2026-12-01', fechaLimiteEnvio: '2026-12-15' };
        await no(() => R.crear({ ...b, fechaLimiteEnvio: '2026-11-30' }, usuario, 'ficticio'), 400);
        await no(() => R.crear({ ...b, ubicacionId: String(oid()) }, usuario, 'ficticio'), 409);
        await no(() => R.crear({ ...b, programaId: String(oid()) }, usuario, 'ficticio'), 409);
        await no(() => R.crear({ ...b, nombreProveedor: 'Alterado' }, usuario, 'ficticio'), 400);
        const r1 = await R.crear(b, usuario, 'ficticio'), r1id = String(r1._id);
        assert.equal(r1.nombreProveedor, v.nombre); assert.equal(r1.nombrePrograma, g.nombre); assert.equal(r1.nombreLaboratorio, 'Laboratorio ficticio');
        await no(() => R.crear({ ...b, codigo: b.codigo.toLowerCase() }, usuario, 'ficticio'), 409);
        assert.equal((await R.listar({ ubicacionId: ubicacion, programaId: String(g._id), periodo: '2026' })).total, 1);
        assert.equal((await R.consultar(r1id)).estado, 'abierta');
        await no(() => R.cambiarPlazo(r1id, { fechaLimiteEnvio: '2026-11-30', motivo: 'Prueba' }, usuario), 400);
        const editada = await R.cambiarPlazo(r1id, { fechaLimiteEnvio: '2026-12-20', motivo: 'Prueba ficticia' }, usuario);
        assert.equal(c.dia(editada.fechaLimiteEnvio), '2026-12-20');
        console.log('CORRECTO: apertura, instantanea de catalogo, filtros, duplicados y cambio auditado de plazo');
        const r2 = await R.crear({ ...b, codigo: b.codigo + '-2' }, usuario, 'ficticio');
        await no(() => R.cancelar(String(r2._id), { confirmar: false, motivo: 'Prueba' }, usuario), 400);
        assert.equal((await R.cancelar(String(r2._id), { confirmar: true, motivo: 'Prueba ficticia' }, usuario)).estado, 'cancelada');
        await no(() => R.cambiarPlazo(String(r2._id), { fechaLimiteEnvio: '2026-12-20', motivo: 'No permitido' }, usuario), 409);
        assert.equal((await R.listar({ ubicacionId: ubicacion, estado: 'cancelada' })).total, 1);
        await programas.cambiarEstado(String(g._id), { activo: false }, usuario);
        await no(() => R.crear({ ...b, codigo: b.codigo + '-3' }, usuario, 'ficticio'), 409);
        await programas.cambiarEstado(String(g._id), { activo: true }, usuario);
        console.log('CORRECTO: cancelacion explicita, bloqueo de ronda cancelada y programa inactivo');
        // Fixtures de los proximos bloques: creados exclusivamente para verificar el bloqueo de cancelacion/plazo.
        const m = await M.MuestraCCE_V2.create({ rondaId: r1._id, codigo: 'FICTICIO-' + marca, matriz: 'Matriz ficticia', fechaRecepcion: c.fechaCalendario('2026-12-03'), creadoPor: usuario });
        await no(() => R.cancelar(r1id, { confirmar: true, motivo: 'No permitido' }, usuario), 409);
        const p = await M.ProcedimientoCCE_V2.create({ identidadCCI: { ubicacionId: ubicacion, departamentoId: oid(), equipoId: oid(), analitoId: oid(), versionConfiguracionCCI: 1,
            laboratorio: 'Ficticio', departamento: 'Ficticio', equipo: 'Ficticio', analito: 'Ficticio', numeroSerie: marca, unidadCCI: 'unidad ficticia' },
            familiaId: oid(), version: 1, metodologia: 'Ficticia', matriz: m.matriz, tipoResultado: 'cuantitativo', unidadMedida: 'unidad ficticia',
            fechaInicioVigencia: c.fechaCalendario('2026-12-01'), creadoPor: usuario });
        await M.ResultadoCCE_V2.create({ muestraId: m._id, procedimientoId: p._id, familiaProcedimientoId: p.familiaId, procedimientoVersion: 1,
            tipoResultado: 'cuantitativo', unidadMedida: p.unidadMedida, fechaProcesamiento: c.fechaCalendario('2026-12-04'), valorReportado: 5, creadoPor: usuario });
        await no(() => R.cambiarPlazo(r1id, { fechaLimiteEnvio: '2026-12-21', motivo: 'No permitido' }, usuario), 409);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({ usuarioUid: usuario, entidad: 'ronda' }), 4);
        console.log('CORRECTO: bloqueo de cancelacion con muestras y cambio de plazo con resultados; 4 eventos de ronda');
        const app = require('../serverCCE_V2').crearAppCCE_V2();
        server = await new Promise((resolve, reject) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); s.once('error', reject); });
        const url = 'http://127.0.0.1:' + server.address().port + '/api/cce/v2/rondas';
        for (const opt of [{}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }]) {
            const r = await fetch(url, opt); assert.equal(r.status, 401); await r.json();
        }
        console.log('CORRECTO: rutas de rondas protegidas sin token');
    } finally {
        try {
            if (server) await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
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
    console.log('PRUEBAS DE RONDAS APROBADAS. Sin escrituras en CCI.');
}
async function main() {
    const args = process.argv.slice(2);
    if (args.length && args.join(' ') !== '--datos-ficticios') throw new Error('Argumentos invalidos.');
    offline();
    if (args.length) await integracion();
}
main().catch(e => { console.error('PRUEBA DE RONDAS NO COMPLETADA:', e.name, 'codigo:', typeof e.code === 'number' ? e.code : 'no disponible'); if (e.name === 'AssertionError' || e.esErrorCCE) console.error(e.message); process.exitCode = 1; });
