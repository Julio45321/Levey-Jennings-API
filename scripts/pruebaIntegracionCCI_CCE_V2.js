'use strict';
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { crearConsultaCCI } = require('../services/consultaCCI_CCE_V2.service');
const { crearServicioProcedimientosCCI } = require('../services/procedimientosCCI_CCE_V2.service');
const { cargarEntornoCCE_V2, BASE_CCE_V2 } = require('../config/entornoCCE_V2');
const db = require('../config/databaseCCE_V2');
const { obtenerModelosCCE_V2 } = require('../models/cceV2');
const mongoose = require('mongoose');
const oid = () => String(new mongoose.Types.ObjectId());
const AUTH = 'Bearer abc.def.ghi'; // Ficticio: el transporte simulado nunca sale a la red.
const no = (fn, status) => assert.rejects(fn, e => e.esErrorCCE && e.status === status);
function prepararSimulador() {
    const u = { _id: oid(), nombre: 'Laboratorio ficticio', activo: true };
    const d = { _id: oid(), nombre: 'Departamento ficticio', codigo: 'D', ubicacionId: u._id, activo: true };
    const e = { _id: oid(), nombre: 'Equipo ficticio', codigo: 'E', departamentoId: d._id, numeroSerie: 'S', modelo: 'M', marca: 'M', activo: true };
    const a = { _id: oid(), nombre: 'Analito ficticio', codigo: 'A', departamentoId: d._id, equipoId: e._id, unidadMedida: 'unidad ficticia', metodo: 'Metodo ficticio', versionConfiguracion: 1, activo: true };
    const datos = { ubicaciones: [u], departamentos: [d], equipos: [e], analitos: [a] };
    const singular = { ubicaciones: 'ubicacion', departamentos: 'departamento', equipos: 'equipo', analitos: 'analito' };
    const estado = { estado: 'operativo', modoPruebas: true, mongoDBConectado: true, baseDatos: 'cci_v2_integracion_test' };
    let llamadas = 0;
    const respuesta = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } });
    const consulta = crearConsultaCCI(async (url, opt) => {
        llamadas++;
        const parsed = new URL(url); assert.equal(parsed.origin, 'http://127.0.0.1:3000');
        assert.equal(opt.method, 'GET'); assert.equal(opt.redirect, 'error'); assert.equal(opt.headers.Authorization, AUTH);
        if (parsed.pathname === '/api/sistema/estado') return respuesta(estado);
        const [, api, tipo, identificador, extra] = parsed.pathname.split('/');
        assert.equal(api, 'api'); assert.ok(datos[tipo]); assert.equal(extra, undefined);
        if (identificador) {
            const x = datos[tipo].find(y => y._id === identificador);
            return x ? respuesta({ [singular[tipo]]: x }) : respuesta({}, 404);
        }
        return respuesta({ [tipo]: datos[tipo].filter(x => x.activo), total: datos[tipo].filter(x => x.activo).length });
    });
    return { consulta, estado, u, d, e, a, llamadas: () => llamadas };
}
async function offline() {
    const f = prepararSimulador(), s = f.consulta;
    assert.equal((await s.verificar(AUTH)).soloLectura, true);
    assert.equal((await s.ubicaciones(AUTH))[0]._id, f.u._id);
    assert.equal((await s.departamentos(f.u._id, AUTH))[0]._id, f.d._id);
    assert.equal((await s.equipos(f.d._id, AUTH))[0]._id, f.e._id);
    assert.equal((await s.analitos(f.e._id, AUTH))[0]._id, f.a._id);
    const identidad = await s.identidad(f.a._id, AUTH);
    assert.equal(identidad.ubicacionId, f.u._id); assert.equal(identidad.numeroSerie, 'S');
    assert.equal(identidad.versionConfiguracionCCI, 1);
    const llamadas = f.llamadas();
    await no(() => s.identidad('https://ejemplo.invalid', AUTH), 400); assert.equal(f.llamadas(), llamadas);
    await no(() => s.ubicaciones('Bearer invalido'), 401);
    f.estado.baseDatos = 'base_no_permitida'; await no(() => s.ubicaciones(AUTH), 503); f.estado.baseDatos = 'cci_v2_integracion_test';
    f.a.activo = false; await no(() => s.identidad(f.a._id, AUTH), 409); f.a.activo = true;
    const original = f.e.departamentoId; f.e.departamentoId = oid(); await no(() => s.identidad(f.a._id, AUTH), 409); f.e.departamentoId = original;
    f.d.ubicacionId = null; await no(() => s.identidad(f.a._id, AUTH), 409); f.d.ubicacionId = f.u._id;
    const rechazado = crearConsultaCCI(async () => new Response('{}', { status: 403 }));
    await no(() => rechazado.verificar(AUTH), 403);
    const red = crearConsultaCCI(async () => { throw new Error('error simulado'); });
    await no(() => red.verificar(AUTH), 503);
    const formato = crearConsultaCCI(async () => new Response('<html>', { status: 200, headers: { 'Content-Type': 'text/html' } }));
    await no(() => formato.verificar(AUTH), 502);
    assert.equal(mongoose.connection.readyState, 0);
    console.log('CORRECTO: jerarquia CCI, identidad, token, base de pruebas y transporte exclusivamente GET');
    console.log('CORRECTO: rechazo de identificadores invalidos, inactivos, relaciones incompatibles y errores de origen');
    console.log('PRUEBAS DE CONSULTA SIMULADA APROBADAS. Sin red ni MongoDB.');
}
async function integracion() {
    const f = prepararSimulador(), usuario = 'prueba-cci-' + randomUUID();
    const p = crearServicioProcedimientosCCI(f.consulta);
    let M, permitido = false;
    try {
        cargarEntornoCCE_V2(); const cn = await db.conectarDBCCE_V2(); assert.equal(cn.name, BASE_CCE_V2);
        M = obtenerModelosCCE_V2();
        assert.equal(await M.ProcedimientoCCE_V2.countDocuments({ creadoPor: usuario }), 0);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({ usuarioUid: usuario }), 0);
        permitido = true;
        const b = { analitoId: f.a._id, matriz: 'Matriz ficticia', tipoResultado: 'cuantitativo' };
        const v1 = await p.crear(b, usuario, AUTH);
        assert.equal(v1.unidadMedida, f.a.unidadMedida); assert.equal(v1.metodologia, f.a.metodo);
        assert.equal(v1.version, 1);
        await no(() => p.crear({ ...b, metodologia: 'Incompatible' }, usuario, AUTH), 409);
        await no(() => p.crear({ ...b, unidadMedida: 'alterada' }, usuario, AUTH), 400);
        await no(() => p.crear(b, usuario, AUTH), 409);
        assert.equal((await p.compatibilidad(String(v1._id), AUTH)).compatible, true);
        f.a.versionConfiguracion = 2;
        const cambio = await p.compatibilidad(String(v1._id), AUTH);
        assert.equal(cambio.compatible, false); assert.deepEqual(cambio.cambios, ['versionConfiguracionCCI']);
        assert.equal((await p.consultar(String(v1._id))).identidadCCI.versionConfiguracionCCI, 1);
        await p.retirar(String(v1._id), { confirmar: true, motivo: 'Cambio ficticio' }, usuario);
        const v2 = await p.crear(b, usuario, AUTH);
        assert.equal(v2.version, 2); assert.equal(String(v2.familiaId), String(v1.familiaId)); assert.equal(String(v2.versionAnteriorId), String(v1._id));
        assert.equal(v2.identidadCCI.versionConfiguracionCCI, 2);
        assert.equal((await p.listar({ analitoId: f.a._id, incluirInactivos: 'true' })).total, 2);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({ usuarioUid: usuario }), 3);
        console.log('CORRECTO: procedimiento CCE, metodo y unidad de origen, version incompatible, historial y auditoria');
    } finally {
        try {
            if (permitido) {
                const a = await M.AuditoriaCCE_V2.deleteMany({ usuarioUid: usuario });
                const b = await M.ProcedimientoCCE_V2.deleteMany({ creadoPor: usuario });
                assert.equal(await M.AuditoriaCCE_V2.countDocuments({ usuarioUid: usuario }), 0);
                assert.equal(await M.ProcedimientoCCE_V2.countDocuments({ creadoPor: usuario }), 0);
                console.log('LIMPIEZA FICTICIA VERIFICADA:', b.deletedCount, 'procedimientos,', a.deletedCount, 'eventos');
            }
        } finally { await db.cerrarDBCCE_V2(); }
    }
    console.log('PRUEBAS DE PROCEDIMIENTOS CCE APROBADAS. Sin consultar ni escribir en CCI real.');
}
async function main() {
    const args = process.argv.slice(2);
    if (args.length && args.join(' ') !== '--datos-ficticios') throw new Error('Argumentos invalidos.');
    await offline(); if (args.length) await integracion();
}
main().catch(e => { console.error('PRUEBA NO COMPLETADA:', e.name, 'codigo:', typeof e.code === 'number' ? e.code : 'no disponible'); if (e.name === 'AssertionError' || e.esErrorCCE) console.error(e.message); process.exitCode = 1; });
