'use strict';
// Recibe credenciales solo por stdin desde Read-Host -AsSecureString. Nunca imprime correo, clave o token.
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const { initializeApp, deleteApp } = require('firebase/app');
const { getAuth, signInWithEmailAndPassword, signOut, setPersistence, inMemoryPersistence } = require('firebase/auth');
const { cargarEntornoCCE_V2, BASE_CCE_V2 } = require('../config/entornoCCE_V2');
const db = require('../config/databaseCCE_V2');
async function leerCredenciales() {
    if (process.stdin.isTTY) throw new Error('Se requiere entrada protegida por PowerShell.');
    const partes = []; let longitud = 0;
    for await (const trozo of process.stdin) {
        longitud += trozo.length; if (longitud > 8192) throw new Error('Entrada invalida.');
        partes.push(trozo);
    }
    const c = JSON.parse(Buffer.concat(partes).toString('utf8').replace(/^\uFEFF/, ''));
    if (typeof c.correo !== 'string' || typeof c.clave !== 'string' || !c.correo || !c.clave) throw new Error('Credenciales incompletas.');
    return c;
}
async function main() {
    let app, auth, server, etapa = 'configuracion';
    try {
        cargarEntornoCCE_V2();
        // Configuracion publica Firebase ya existente en el frontend de este mismo proyecto.
        const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'autenticacion.js'), 'utf8');
        const config = {};
        for (const k of ['apiKey', 'authDomain', 'projectId', 'appId']) {
            const m = new RegExp('\\b' + k + "\\s*:\\s*['\"]([^'\"]+)['\"]").exec(js);
            if (!m) throw new Error('Configuracion web no encontrada.');
            config[k] = m[1];
        }
        if (config.projectId !== 'abarcausuarios' || config.authDomain !== 'abarcausuarios.firebaseapp.com') throw new Error('Proyecto Firebase incompatible.');
        const cred = await leerCredenciales();
        etapa = 'inicio de sesion Firebase';
        app = initializeApp(config, 'prueba-cce-cci'); auth = getAuth(app);
        await setPersistence(auth, inMemoryPersistence);
        let sesion;
        try { sesion = await signInWithEmailAndPassword(auth, cred.correo.trim(), cred.clave); }
        finally { cred.clave = ''; cred.correo = ''; }
        const token = await sesion.user.getIdToken();
        etapa = 'conexion CCE';
        const cn = await db.conectarDBCCE_V2(); assert.equal(cn.name, BASE_CCE_V2);
        const expressApp = require('../serverCCE_V2').crearAppCCE_V2();
        server = await new Promise((resolve, reject) => { const s = expressApp.listen(0, '127.0.0.1', () => resolve(s)); s.once('error', reject); });
        const origen = 'http://127.0.0.1:' + server.address().port;
        async function get(ruta) {
            const r = await fetch(origen + ruta, { headers: { Authorization: 'Bearer ' + token }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(60000) });
            if (!r.ok) { await r.body?.cancel().catch(() => {}); throw Object.assign(new Error('Respuesta HTTP ' + r.status), { statusHTTP: r.status }); }
            return r.json();
        }
        etapa = 'autorizacion CCE';
        assert.equal((await get('/api/cce/v2/sistema/estado')).base, BASE_CCE_V2);
        console.log('CORRECTO: inicio Firebase y autorizacion CCE con token valido');
        etapa = 'estado CCI local';
        const pref = '/api/cce/v2/cci';
        const estado = await get(pref + '/estado'); assert.equal(estado.base, 'cci_v2_integracion_test'); assert.equal(estado.soloLectura, true);
        console.log('CORRECTO: CCI de pruebas conectado por API de solo lectura');
        etapa = 'catalogos CCI';
        const ubicaciones = (await get(pref + '/ubicaciones')).registros;
        console.log('Ubicaciones activas consultadas:', ubicaciones.length);
        let encontrado = null;
        // Buscar una cadena de registros activos sin imprimir datos de laboratorio ni identificadores.
        busqueda: for (const u of ubicaciones.slice(0, 10)) {
            const ds = (await get(pref + '/departamentos?ubicacionId=' + u._id)).registros;
            for (const d of ds.slice(0, 10)) {
                const es = (await get(pref + '/equipos?departamentoId=' + d._id)).registros;
                for (const e of es.slice(0, 10)) {
                    const as = (await get(pref + '/analitos?equipoId=' + e._id)).registros;
                    if (as.length) { encontrado = { u, d, e, a: as[0], nd: ds.length, ne: es.length, na: as.length }; break busqueda; }
                }
            }
        }
        if (!encontrado) throw new Error('No se encontro una jerarquia activa completa en CCI.');
        console.log('Departamentos activos consultados en una ubicacion:', encontrado.nd);
        console.log('Equipos activos consultados en un departamento:', encontrado.ne);
        console.log('Analitos activos consultados en un equipo:', encontrado.na);
        etapa = 'identidad CCI';
        const x = await get(pref + '/analitos/' + encontrado.a._id + '/identidad');
        assert.equal(x.ubicacionId, encontrado.u._id); assert.equal(x.departamentoId, encontrado.d._id);
        assert.equal(x.equipoId, encontrado.e._id); assert.equal(x.analitoId, encontrado.a._id);
        console.log('CORRECTO: identidad completa del analito recuperada por CCE');
        console.log('PRUEBA REAL DE LECTURA CCI APROBADA. No se insertaron ni modificaron documentos.');
    } catch (e) {
        console.error('PRUEBA REAL NO COMPLETADA. Etapa:', etapa, 'HTTP:', e.statusHTTP || 'no disponible');
        process.exitCode = 1;
    } finally {
        try {
            if (server) await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
            if (auth) await signOut(auth).catch(() => {});
            if (app) await deleteApp(app).catch(() => {});
        } finally { await db.cerrarDBCCE_V2().catch(() => {}); }
    }
}
main();
