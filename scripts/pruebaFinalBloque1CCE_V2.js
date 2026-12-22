'use strict';
// Verificacion de 12 colecciones/indices y prueba HTTP con registros estrictamente ficticios.
// Sin argumento: solo lectura. --datos-ficticios: usa credenciales de Firebase recibidas por stdin.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs'), path = require('node:path');
const mongoose = require('mongoose');
const { cargarEntornoCCE_V2, BASE_CCE_V2 } = require('../config/entornoCCE_V2');
const db = require('../config/databaseCCE_V2');
const { obtenerModelosCompletosCCE_V2 } = require('../models/cceV2/registroCompleto');
const { obtenerModeloETaCCE_V2 } = require('../models/cceV2/especificacionETa');
const esperadas = [
    'cce_v2_procedimientos', 'cce_v2_proveedores', 'cce_v2_programas', 'cce_v2_rondas', 'cce_v2_muestras',
    'cce_v2_resultados', 'cce_v2_auditoria', 'cce_v2_informes', 'cce_v2_evaluaciones',
    'cce_v2_estrategias', 'cce_v2_acciones_correctivas', 'cce_v2_especificaciones_eta'
];
async function verificar(cn, modelos, exigirVacias = false) {
    assert.equal(cn.name, BASE_CCE_V2);
    assert.equal(mongoose.connection.readyState, 0, 'La conexion predeterminada no debe estar abierta.');
    assert.equal(Object.keys(mongoose.connection.models).length, 0, 'Modelos globales inesperados.');
    const colecciones = new Map((await cn.db.listCollections({}, { nameOnly: true }).toArray()).map(x => [x.name, x.type]));
    const ms = Object.values(modelos);
    assert.equal(ms.length, 12);
    assert.deepEqual(ms.map(m => m.collection.name).sort(), [...esperadas].sort());
    let suma = 0, documentos = 0;
    for (const m of ms) {
        const n = m.collection.name;
        assert.equal(colecciones.get(n), 'collection', 'Falta coleccion: ' + n);
        assert.equal(m.schema.options.autoCreate, false);
        assert.equal(m.schema.options.autoIndex, false);
        assert.equal(m.schema.options.strict, 'throw');
        const indices = await m.collection.indexes();
        for (const [k, opt] of m.schema.indexes()) {
            assert.ok(indices.some(i => JSON.stringify(i.key) === JSON.stringify(k) &&
                !!i.unique === !!opt.unique && (!opt.name || i.name === opt.name) &&
                (!opt.partialFilterExpression || JSON.stringify(i.partialFilterExpression) === JSON.stringify(opt.partialFilterExpression)) &&
                (!opt.collation || (i.collation?.locale === opt.collation.locale && i.collation?.strength === opt.collation.strength))), 'Indice incompatible en ' + n + ': ' + JSON.stringify(k));
            suma++;
        }
        const cuenta = await m.countDocuments({});
        documentos += cuenta;
        if (exigirVacias) assert.equal(cuenta, 0, 'El ensayo requiere una base de pruebas vacia: ' + n);
        console.log('VERIFICADA:', n, '| indices declarados:', m.schema.indexes().length, '| documentos:', cuenta);
    }
    console.log('ESTRUCTURA APROBADA:', ms.length, 'colecciones,', suma, 'indices declarados,', documentos, 'documentos.');
}
async function recibirCredenciales() {
    if (process.stdin.isTTY) throw new Error('Usar entrada protegida desde PowerShell.');
    const partes = []; let n = 0;
    for await (const trozo of process.stdin) { n += trozo.length; if (n > 8192) throw new Error('Entrada invalida.'); partes.push(trozo); }
    const c = JSON.parse(Buffer.concat(partes).toString('utf8').replace(/^\uFEFF/, ''));
    if (typeof c.correo !== 'string' || typeof c.clave !== 'string' || !c.correo || !c.clave) throw new Error('Credenciales incompletas.');
    return c;
}
function configFirebase() {
    const fuente = fs.readFileSync(path.join(__dirname, '..', 'public', 'autenticacion.js'), 'utf8');
    const config = {};
    for (const k of ['apiKey', 'authDomain', 'projectId', 'appId']) {
        const m = new RegExp('\\b' + k + "\\s*:\\s*['\"]([^'\"]+)['\"]").exec(fuente);
        if (!m) throw new Error('Configuracion publica no disponible.');
        config[k] = m[1];
    }
    if (config.projectId !== 'abarcausuarios' || config.authDomain !== 'abarcausuarios.firebaseapp.com') throw new Error('Proyecto Firebase incompatible.');
    return config;
}
async function pruebaHTTP(cn, M) {
    const { initializeApp, deleteApp } = require('firebase/app');
    const { getAuth, signInWithEmailAndPassword, signOut, setPersistence, inMemoryPersistence } = require('firebase/auth');
    let app, auth, server, uid, permitido = false, etapa = 'inicio Firebase';
    const marca = 'FICTICIO-B1-' + randomUUID();
    try {
        // No ejecutar ensayos de escritura si ya se capturaron datos de CCE.
        await verificar(cn, M, true);
        const c = await recibirCredenciales();
        app = initializeApp(configFirebase(), 'prueba-final-b1'); auth = getAuth(app);
        await setPersistence(auth, inMemoryPersistence);
        let login;
        try { login = await signInWithEmailAndPassword(auth, c.correo.trim(), c.clave); }
        finally { c.clave = ''; c.correo = ''; }
        uid = login.user.uid;
        const token = await login.user.getIdToken();
        const api = require('../serverCCE_V2').crearAppCCE_V2();
        server = await new Promise((resolve, reject) => { const s = api.listen(0, '127.0.0.1', () => resolve(s)); s.once('error', reject); });
        const origen = 'http://127.0.0.1:' + server.address().port;
        async function req(ruta, metodo = 'GET', body, status = 200, autorizado = true) {
            const headers = autorizado ? { Authorization: 'Bearer ' + token } : {};
            if (body !== undefined) headers['Content-Type'] = 'application/json';
            const r = await fetch(origen + '/api/cce/v2' + ruta, { method: metodo, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }), redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(60000) });
            assert.equal(r.status, status, metodo + ' ' + ruta.replace(/[a-f0-9]{24}/gi, '[id]') + ': HTTP esperado ' + status + ', recibido ' + r.status);
            return r.json();
        }
        etapa = 'autorizacion de rutas';
        assert.equal((await req('/sistema/estado')).base, BASE_CCE_V2);
        for (const r of ['/catalogos/proveedores', '/catalogos/programas', '/especificaciones-eta', '/cci/procedimientos']) {
            await req(r, 'GET', undefined, 401, false);
            await req(r, 'POST', {}, 401, false);
            assert.equal((await req(r)).total, 0);
        }
        console.log('CORRECTO: acceso autenticado y bloqueo de lecturas/escrituras sin token');
        etapa = 'seleccion de analito CCI';
        assert.equal((await req('/cci/estado')).base, 'cci_v2_integracion_test');
        const us = (await req('/cci/ubicaciones')).registros;
        let a;
        buscar: for (const u of us.slice(0, 10)) {
            for (const d of (await req('/cci/departamentos?ubicacionId=' + u._id)).registros.slice(0, 10)) {
                for (const e of (await req('/cci/equipos?departamentoId=' + d._id)).registros.slice(0, 10)) {
                    const as = (await req('/cci/analitos?equipoId=' + e._id)).registros;
                    if (as.length) { a = as[0]; break buscar; }
                }
            }
        }
        assert.ok(a, 'No hay un analito activo con jerarquia completa.');
        permitido = true;
        console.log('MARCA EXCLUSIVA DEL ENSAYO:', marca);
        etapa = 'catalogos PEEC por HTTP';
        const prov = await req('/catalogos/proveedores', 'POST', { codigo: marca, nombre: 'Proveedor ' + marca }, 201);
        assert.equal(prov.creadoPor, uid);
        await req('/catalogos/proveedores', 'POST', { codigo: marca.toLowerCase(), nombre: 'Duplicado' }, 409);
        const prog = await req('/catalogos/programas', 'POST', { proveedorId: prov._id, codigo: marca, nombre: 'Programa ' + marca }, 201);
        assert.equal(prog.creadoPor, uid);
        await req('/catalogos/proveedores/' + prov._id, 'PATCH', { nombre: 'Proveedor editado ' + marca });
        assert.equal((await req('/catalogos/programas?proveedorId=' + prov._id)).total, 1);
        await req('/catalogos/proveedores/' + prov._id + '/estado', 'PATCH', { activo: false }, 409);
        console.log('CORRECTO: proveedores, programas, unicidad y relaciones por HTTP');
        etapa = 'procedimiento CCE por HTTP';
        const b = { analitoId: a._id, matriz: marca, tipoResultado: 'cuantitativo', ...(a.metodo ? {} : { metodologia: 'Metodo ficticio de prueba' }) };
        const p = await req('/cci/procedimientos', 'POST', b, 201);
        assert.equal(p.creadoPor, uid); assert.equal(String(p.identidadCCI.analitoId), a._id);
        assert.equal(p.unidadMedida, a.unidadMedida);
        await req('/cci/procedimientos', 'POST', b, 409);
        assert.equal((await req('/cci/procedimientos/' + p._id + '/compatibilidad')).compatible, true);
        console.log('CORRECTO: procedimiento snapshot CCI, version y compatibilidad por HTTP');
        etapa = 'ETa ficticio por HTTP';
        const datos = { fuente: { tipo: 'otra', nombre: marca, version: 'FICTICIA', referencia: 'ESPECIFICACION FICTICIA NO USAR' },
            criterio: 'Prueba tecnica exclusivamente', justificacion: 'No aplicable al laboratorio', tramos: [{ tipo: 'porcentual', porcentaje: 7 }] };
        const eta = await req('/especificaciones-eta', 'POST', { ...datos, procedimientoId: p._id }, 201);
        assert.equal(eta.creadoPor, uid);
        const motivo = { confirmar: true, motivo: 'Prueba ficticia exclusivamente' };
        await req('/especificaciones-eta/vigente/' + p._id, 'GET', undefined, 404);
        await req('/especificaciones-eta/' + eta._id + '/autorizar', 'POST', { confirmar: false, motivo: 'No confirmado' }, 400);
        const autorizada = await req('/especificaciones-eta/' + eta._id + '/autorizar', 'POST', motivo);
        assert.equal(autorizada.autorizadoPor, uid);
        assert.equal((await req('/especificaciones-eta/vigente/' + p._id))._id, eta._id);
        await req('/especificaciones-eta/' + eta._id, 'PATCH', datos, 409);
        await req('/especificaciones-eta/' + eta._id + '/retirar', 'POST', motivo);
        await req('/especificaciones-eta/vigente/' + p._id, 'GET', undefined, 404);
        await req('/cci/procedimientos/' + p._id + '/retirar', 'POST', motivo);
        await req('/catalogos/programas/' + prog._id + '/estado', 'PATCH', { activo: false });
        await req('/catalogos/proveedores/' + prov._id + '/estado', 'PATCH', { activo: false });
        console.log('CORRECTO: propuesta, autorizacion, inmutabilidad, retiro de ETa y procedimiento por HTTP');
        etapa = 'auditoria';
        const eventos = await M.AuditoriaCCE_V2.find({ entidadId: { $in: [prov._id, prog._id, p._id, eta._id] } }).lean();
        assert.equal(eventos.length, 10); assert.ok(eventos.every(ev => ev.usuarioUid === uid));
        console.log('CORRECTO: 10 eventos de auditoria asociados al usuario autenticado');
    } catch (e) {
        console.error('FALLO DE PRUEBA HTTP. Etapa:', etapa);
        throw e;
    } finally {
        try {
            if (server) await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
            if (permitido) {
                assert.equal(cn.name, BASE_CCE_V2);
                // Localizar registros propios por marca unica y usuario, incluso si una respuesta se perdio.
                const conjuntos = [
                    [M.EspecificacionETaCCE_V2, { 'fuente.nombre': marca, creadoPor: uid }, 'especificacion'],
                    [M.ProcedimientoCCE_V2, { matriz: marca, creadoPor: uid }, 'procedimiento'],
                    [M.ProgramaCCE_V2, { codigo: marca, creadoPor: uid }, 'programa'],
                    [M.ProveedorCCE_V2, { codigo: marca, creadoPor: uid }, 'proveedor']
                ];
                for (const [modelo, filtro, entidad] of conjuntos) {
                    const propios = await modelo.find(filtro).select('_id').lean();
                    for (const doc of propios) {
                        await M.AuditoriaCCE_V2.deleteMany({ entidad, entidadId: doc._id, usuarioUid: uid });
                        await modelo.deleteOne({ ...filtro, _id: doc._id });
                    }
                }
                await verificar(cn, M, true);
                console.log('LIMPIEZA FICTICIA APROBADA. Las 12 colecciones permanecen vacias.');
            }
        } finally {
            if (auth) await signOut(auth).catch(() => {});
            if (app) await deleteApp(app).catch(() => {});
        }
    }
    console.log('PRUEBA FINAL HTTP BLOQUE 1 APROBADA. CCI sin escrituras.');
}
async function main() {
    try {
        const args = process.argv.slice(2);
        if (args.length && args.join(' ') !== '--datos-ficticios') throw new Error('Argumentos invalidos.');
        cargarEntornoCCE_V2();
        const cn = await db.conectarDBCCE_V2();
        const M = { ...obtenerModelosCompletosCCE_V2(), EspecificacionETaCCE_V2: obtenerModeloETaCCE_V2() };
        if (args.length) await pruebaHTTP(cn, M);
        else { await verificar(cn, M); console.log('DIAGNOSTICO FINAL BLOQUE 1 APROBADO. Sin escrituras.'); }
    } catch (e) {
        console.error('PRUEBA FINAL NO COMPLETADA:', e.name, 'codigo:', typeof e.code === 'number' ? e.code : 'no disponible');
        if (e.name === 'AssertionError' || e.esErrorCCE) console.error(e.message);
        process.exitCode = 1;
    } finally { await db.cerrarDBCCE_V2().catch(() => {}); }
}
main();
