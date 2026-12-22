'use strict';
// Pruebas de integracion en CCE V2 exclusivamente. Crea y limpia solo registros propios identificados por UID aleatorio.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { cargarEntornoCCE_V2, BASE_CCE_V2 } = require('../config/entornoCCE_V2');
const db = require('../config/databaseCCE_V2');
const { obtenerModelosCCE_V2 } = require('../models/cceV2');
const { proveedores: P, programas: G } = require('../services/catalogosPEEC_CCE_V2.service');
const { crearAppCCE_V2 } = require('../serverCCE_V2');
async function main() {
    if (process.argv.slice(2).join(' ') !== '--datos-ficticios') throw new Error('Se requiere --datos-ficticios.');
    const clave = randomUUID(), uid = 'prueba-peec-' + clave;
    let M, server, permitido = false;
    try {
        cargarEntornoCCE_V2();
        const conexion = await db.conectarDBCCE_V2();
        assert.equal(conexion.name, BASE_CCE_V2);
        M = obtenerModelosCCE_V2();
        // No permitir la prueba si faltan las colecciones o sus indices.
        const nombres = new Set((await conexion.db.listCollections({}, { nameOnly: true }).toArray()).map(x => x.name));
        for (const modelo of [M.ProveedorCCE_V2, M.ProgramaCCE_V2, M.AuditoriaCCE_V2]) {
            assert.ok(nombres.has(modelo.collection.name), 'Falta coleccion: ' + modelo.collection.name);
            const existentes = await modelo.collection.indexes();
            for (const [key, options] of modelo.schema.indexes()) {
                assert.ok(existentes.some(i => JSON.stringify(i.key) === JSON.stringify(key) && !!i.unique === !!options.unique &&
                    (!options.collation || (i.collation?.locale === options.collation.locale && i.collation?.strength === options.collation.strength)) &&
                    (!options.name || i.name === options.name)), 'Falta indice requerido.');
            }
            assert.equal(await modelo.countDocuments(modelo === M.AuditoriaCCE_V2 ? { usuarioUid: uid } : { creadoPor: uid }), 0);
        }
        permitido = true;
        const no = (fn, status) => assert.rejects(fn, err => err.esErrorCCE && err.status === status);
        const proveedor = await P.crear({ codigo: 'FICTICIO-' + clave, nombre: 'Proveedor ficticio', correo: 'prueba@example.invalid' }, uid);
        const pid = String(proveedor._id);
        assert.equal((await P.consultar(pid)).nombre, 'Proveedor ficticio');
        await no(() => P.crear({ codigo: proveedor.codigo.toLowerCase(), nombre: 'Duplicado' }, uid), 409);
        await no(() => P.crear({ codigo: 'FICTICIO-' + clave + '-INVALIDO', nombre: 'Prueba', activo: false }, uid), 400);
        await no(() => P.editar(pid, { codigo: 'NO' }, uid), 400);
        console.log('CORRECTO: proveedor, consulta, codigo unico y validacion de campos');
        const programa = await G.crear({ proveedorId: pid, codigo: 'PEEC-' + clave, nombre: 'Programa ficticio' }, uid);
        const gid = String(programa._id);
        assert.equal(String((await G.consultar(gid)).proveedorId), pid);
        await no(() => G.crear({ proveedorId: pid, codigo: programa.codigo.toLowerCase(), nombre: 'Duplicado' }, uid), 409);
        await no(() => G.crear({ proveedorId: '000000000000000000000000', codigo: programa.codigo, nombre: 'No existe' }, uid), 409);
        assert.equal((await G.listar({ proveedorId: pid })).total, 1);
        await no(() => G.listar({ proveedorId: { $ne: null } }), 400);
        await no(() => G.editar(gid, { proveedorId: '000000000000000000000000' }, uid), 400);
        console.log('CORRECTO: programa asociado, filtros, unicidad y proveedor valido');
        assert.equal((await P.editar(pid, { nombre: 'Proveedor ficticio editado' }, uid)).nombre, 'Proveedor ficticio editado');
        assert.equal((await G.editar(gid, { descripcion: 'Descripcion ficticia' }, uid)).descripcion, 'Descripcion ficticia');
        await no(() => P.cambiarEstado(pid, { activo: false }, uid), 409);
        await G.cambiarEstado(gid, { activo: false }, uid);
        assert.equal((await G.listar({ proveedorId: pid })).total, 0);
        assert.equal((await G.listar({ proveedorId: pid, incluirInactivos: 'true' })).total, 1);
        await P.cambiarEstado(pid, { activo: false }, uid);
        await no(() => G.cambiarEstado(gid, { activo: true }, uid), 409);
        await no(() => G.crear({ proveedorId: pid, codigo: 'NUEVO-' + clave, nombre: 'No permitido' }, uid), 409);
        await P.cambiarEstado(pid, { activo: true }, uid);
        await G.cambiarEstado(gid, { activo: true }, uid);
        console.log('CORRECTO: edicion, desactivacion y reactivacion coherentes');
        const auditoria = await M.AuditoriaCCE_V2.find({ usuarioUid: uid }).lean();
        assert.equal(auditoria.length, 8);
        assert.ok(auditoria.every(a => [pid, gid].includes(String(a.entidadId))));
        console.log('CORRECTO: 8 eventos de auditoria transaccional');
        // Comprobacion HTTP local sin token: puerto temporal solo durante la prueba.
        const app = crearAppCCE_V2();
        server = await new Promise((resolve, reject) => {
            const s = app.listen(0, '127.0.0.1', () => resolve(s)); s.once('error', reject);
        });
        const url = 'http://127.0.0.1:' + server.address().port + '/api/cce/v2/catalogos/proveedores';
        for (const headers of [{}, { Authorization: 'Bearer token-ficticio-invalido' }]) {
            const r = await fetch(url, { headers }); assert.equal(r.status, 401); await r.json();
        }
        const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        assert.equal(r.status, 401); await r.json();
        console.log('CORRECTO: rutas HTTP de lectura y escritura protegidas sin token');
    } finally {
        try {
            if (server) await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
            if (permitido) {
                // Solo los documentos del UID aleatorio de esta ejecucion, incluidos los eventos de auditoria.
                // No se elimina ninguna coleccion ni indice.
                const programas = await M.ProgramaCCE_V2.deleteMany({ creadoPor: uid });
                const proveedores = await M.ProveedorCCE_V2.deleteMany({ creadoPor: uid });
                const auditoria = await M.AuditoriaCCE_V2.deleteMany({ usuarioUid: uid });
                assert.equal(await M.ProgramaCCE_V2.countDocuments({ creadoPor: uid }), 0);
                assert.equal(await M.ProveedorCCE_V2.countDocuments({ creadoPor: uid }), 0);
                assert.equal(await M.AuditoriaCCE_V2.countDocuments({ usuarioUid: uid }), 0);
                console.log('LIMPIEZA FICTICIA VERIFICADA:', programas.deletedCount, 'programas,', proveedores.deletedCount, 'proveedores,', auditoria.deletedCount, 'eventos');
            }
        } finally { await db.cerrarDBCCE_V2(); }
    }
    console.log('PRUEBAS CATALOGOS PEEC APROBADAS. CCI sin cambios.');
}
main().catch(err => {
    console.error('PRUEBA NO COMPLETADA:', err.name, 'codigo:', typeof err.code === 'number' ? err.code : 'no disponible');
    if (err.name === 'AssertionError' || err.esErrorCCE) console.error(err.message);
    process.exitCode = 1;
});
