'use strict';
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { randomUUID } = require('node:crypto');
const { schema, obtenerModeloETaCCE_V2 } = require('../models/cceV2/especificacionETa');
const { obtenerModelosCCE_V2 } = require('../models/cceV2');
const db = require('../config/databaseCCE_V2');
const { cargarEntornoCCE_V2, BASE_CCE_V2 } = require('../config/entornoCCE_V2');
const S = require('../services/especificacionesETaCCE_V2.service');
const oid = () => new mongoose.Types.ObjectId();
const fuente = { tipo: 'otra', nombre: 'FUENTE FICTICIA - NO USAR', version: 'prueba', referencia: 'Referencia ficticia exclusivamente para pruebas' };
const datos = { fuente, criterio: 'Criterio ficticio', justificacion: 'Prueba estructural, no especificacion clinica',
    tramos: [{ tipo: 'porcentual', porcentaje: 7 }] };
const decision = { confirmar: true, motivo: 'Decision ficticia de prueba' };
async function offline() {
    const cn = mongoose.createConnection();
    try {
        const E = cn.model('ETaPruebaOffline', schema);
        const d = { procedimientoId: oid(), procedimientoVersion: 1, version: 1, unidadMedida: 'unidad ficticia', creadoPor: 'usuario-ficticio', ...datos };
        const ok = async v => new E(v).validate();
        const no = async (v, campo) => assert.rejects(new E(v).validate(), e => !!e.errors?.[campo], 'Debia rechazar: ' + campo);
        await ok(d);
        await ok({ ...d, tramos: [{ tipo: 'absoluto', valorAbsoluto: 2 }] });
        await ok({ ...d, tramos: [{ tipo: 'combinado', porcentaje: 7, valorAbsoluto: 2, seleccion: 'mayor' }] });
        await no({ ...d, tramos: [{ tipo: 'combinado', porcentaje: 7, valorAbsoluto: 2 }] }, 'tramos.0.seleccion');
        await no({ ...d, tramos: [{ tipo: 'porcentual', porcentaje: 0 }] }, 'tramos.0.porcentaje');
        await no({ ...d, tramos: [{ tipo: 'porcentual', porcentaje: 7, valorAbsoluto: 1 }] }, 'tramos.0.valorAbsoluto');
        await ok({ ...d, tramos: [
            { tipo: 'absoluto', valorAbsoluto: 2, maximoExcluido: 20 },
            { tipo: 'porcentual', porcentaje: 7, minimoIncluido: 20 }
        ] });
        await no({ ...d, tramos: [
            { tipo: 'absoluto', valorAbsoluto: 2, maximoExcluido: 20 },
            { tipo: 'porcentual', porcentaje: 7, minimoIncluido: 19 }
        ] }, 'tramos');
        await no({ ...d, version: 2 }, 'anteriorId');
        await no({ ...d, estado: 'autorizada' }, 'autorizadoPor');
        await no({ ...d, fuente: undefined }, 'fuente');
        assert.equal(cn.readyState, 0);
        assert.equal(mongoose.connection.readyState, 0);
        console.log('CORRECTO: tipos de limites, rangos, fuente obligatoria y trazabilidad');
        console.log('PRUEBAS DE ESQUEMA ETa APROBADAS. Sin conexion a MongoDB.');
    } finally { await cn.destroy(); }
}
async function integracion() {
    const clave = randomUUID(), usuario = 'prueba-eta-' + clave;
    let M, E, server, permitido = false;
    try {
        cargarEntornoCCE_V2();
        const cn = await db.conectarDBCCE_V2();
        assert.equal(cn.name, BASE_CCE_V2);
        M = obtenerModelosCCE_V2(); E = obtenerModeloETaCCE_V2();
        const existentes = await E.collection.indexes();
        for (const [key, opt] of E.schema.indexes()) assert.ok(existentes.some(i =>
            JSON.stringify(i.key) === JSON.stringify(key) && !!i.unique === !!opt.unique &&
            (!opt.name || i.name === opt.name) &&
            (!opt.partialFilterExpression || JSON.stringify(i.partialFilterExpression) === JSON.stringify(opt.partialFilterExpression))), 'Falta indice ETa.');
        assert.equal(await M.ProcedimientoCCE_V2.countDocuments({ creadoPor: usuario }), 0);
        assert.equal(await E.countDocuments({ creadoPor: usuario }), 0);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({ usuarioUid: usuario }), 0);
        permitido = true;
        const p = await M.ProcedimientoCCE_V2.create({
            identidadCCI: { ubicacionId: oid(), departamentoId: oid(), equipoId: oid(), analitoId: oid(), versionConfiguracionCCI: 1,
                laboratorio: 'Ficticio', departamento: 'Ficticio', equipo: 'Ficticio', analito: 'Ficticio', numeroSerie: clave, unidadCCI: 'unidad ficticia' },
            familiaId: oid(), version: 1, metodologia: 'Ficticia', matriz: 'Ficticia', tipoResultado: 'cuantitativo',
            unidadMedida: 'unidad ficticia', fechaInicioVigencia: new Date(), creadoPor: usuario
        });
        const pid = String(p._id);
        const no = (f, status) => assert.rejects(f, e => e.esErrorCCE && e.status === status);
        await no(() => S.crear({ ...datos, procedimientoId: '000000000000000000000000' }, usuario), 409);
        await no(() => S.crear({ ...datos, procedimientoId: pid, tramos: [{ tipo: 'porcentual', porcentaje: '7' }] }, usuario), 400);
        const v1 = await S.crear({ ...datos, procedimientoId: pid }, usuario);
        const i1 = String(v1._id);
        assert.equal(v1.version, 1);
        await no(() => S.crear({ ...datos, procedimientoId: pid }, usuario), 409);
        await no(() => S.vigente(pid), 404);
        await S.editar(i1, { ...datos, justificacion: 'Propuesta de prueba editada' }, usuario);
        await no(() => S.autorizar(i1, { confirmar: false, motivo: 'No confirmado' }, usuario), 400);
        const a1 = await S.autorizar(i1, decision, usuario);
        assert.equal(a1.estado, 'autorizada');
        assert.equal(String((await S.vigente(pid))._id), i1);
        await no(() => S.editar(i1, datos, usuario), 409);
        console.log('CORRECTO: propuesta editable, autorizacion explicita y version autorizada protegida');
        const v2 = await S.crear({ ...datos, procedimientoId: pid, tramos: [{ tipo: 'combinado', porcentaje: 7, valorAbsoluto: 2, seleccion: 'mayor' }] }, usuario);
        const i2 = String(v2._id);
        assert.equal(v2.version, 2); assert.equal(String(v2.anteriorId), i1);
        await no(() => S.autorizar(i2, decision, usuario), 409);
        await S.retirar(i1, decision, usuario);
        await no(() => S.vigente(pid), 404);
        await S.autorizar(i2, decision, usuario);
        assert.equal(String((await S.vigente(pid))._id), i2);
        const anterior = await S.consultar(i1);
        assert.equal(anterior.estado, 'retirada');
        assert.equal(anterior.tramos[0].porcentaje, 7);
        assert.ok(anterior.fechaFinVigencia);
        const v3 = await S.crear({ ...datos, procedimientoId: pid }, usuario);
        await S.descartar(String(v3._id), decision, usuario);
        assert.equal((await S.listar({ procedimientoId: pid })).total, 3);
        assert.equal((await S.listar({ procedimientoId: pid, estado: 'autorizada' })).total, 1);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({ usuarioUid: usuario }), 8);
        console.log('CORRECTO: versiones, retiro, descarte, historial y 8 eventos de auditoria');
        const app = require('../serverCCE_V2').crearAppCCE_V2();
        server = await new Promise((resolve, reject) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); s.once('error', reject); });
        const ruta = 'http://127.0.0.1:' + server.address().port + '/api/cce/v2/especificaciones-eta';
        const r = await fetch(ruta); assert.equal(r.status, 401); await r.json();
        console.log('CORRECTO: acceso HTTP sin token rechazado');
    } finally {
        try {
            if (server) await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
            if (permitido) {
                const n1 = await E.deleteMany({ creadoPor: usuario });
                const n2 = await M.ProcedimientoCCE_V2.deleteMany({ creadoPor: usuario });
                const n3 = await M.AuditoriaCCE_V2.deleteMany({ usuarioUid: usuario });
                assert.equal(await E.countDocuments({ creadoPor: usuario }), 0);
                assert.equal(await M.ProcedimientoCCE_V2.countDocuments({ creadoPor: usuario }), 0);
                assert.equal(await M.AuditoriaCCE_V2.countDocuments({ usuarioUid: usuario }), 0);
                console.log('LIMPIEZA FICTICIA VERIFICADA:', n1.deletedCount, 'ETa,', n2.deletedCount, 'procedimientos,', n3.deletedCount, 'eventos');
            }
        } finally { await db.cerrarDBCCE_V2(); }
    }
    console.log('PRUEBAS DE INTEGRACION ETa APROBADAS. No se configuraron limites reales.');
}
async function main() {
    const args = process.argv.slice(2);
    if (args.length && args.join(' ') !== '--datos-ficticios') throw new Error('Argumentos invalidos.');
    await offline();
    if (args.length) await integracion();
}
main().catch(e => {
    console.error('PRUEBA ETa NO COMPLETADA:', e.name, 'codigo:', typeof e.code === 'number' ? e.code : 'no disponible');
    if (e.name === 'AssertionError' || e.name === 'ValidationError' || e.esErrorCCE) console.error(e.message);
    process.exitCode = 1;
});
