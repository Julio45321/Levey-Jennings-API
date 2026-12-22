'use strict';
// Verificacion de 12 colecciones/indices y prueba HTTP con registros estrictamente ficticios.
// Sin argumento: solo lectura. --datos-ficticios: usa credenciales de Firebase recibidas por stdin.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs'), path = require('node:path');
const mongoose = require('mongoose');
const flujo = require('../services/comunesFlujoCCE_V2');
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
    return documentos;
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
// Recuperar solo el arbol de registros propios por marca y UID, dentro de una transaccion.
async function limpiar(cn,M,marca,uid) {
    assert.equal(cn.name,BASE_CCE_V2);
    assert.match(marca,/^FICTICIO-B2-[0-9a-f-]{36}$/);
    const ses=await cn.startSession();
    try {
        await ses.withTransaction(async()=>{
            const propio={creadoPor:uid};
            const leer=(mod,f)=>mod.find({...f,...propio}).select('_id').session(ses).lean();
            const ids=xs=>xs.map(x=>x._id);
            const prov=ids(await leer(M.ProveedorCCE_V2,{codigo:marca}));
            const prog=ids(await leer(M.ProgramaCCE_V2,{codigo:marca,proveedorId:{$in:prov}}));
            const proc=ids(await leer(M.ProcedimientoCCE_V2,{matriz:marca}));
            const rondas=ids(await leer(M.RondaCCE_V2,{codigo:marca,programaId:{$in:prog}}));
            const muestras=ids(await leer(M.MuestraCCE_V2,{rondaId:{$in:rondas},codigo:{$in:[marca+'-M1',marca+'-M2']}}));
            const resultados=ids(await leer(M.ResultadoCCE_V2,{muestraId:{$in:muestras},procedimientoId:{$in:proc}}));
            const informes=ids(await leer(M.InformeCCE_V2,{rondaId:{$in:rondas},codigo:marca+'-INF'}));
            // Abortar si aparecen dependencias que no pertenecen al ensayo.
            for (const [mod,f,propios] of [
                [M.ProgramaCCE_V2,{proveedorId:{$in:prov}},prog],
                [M.RondaCCE_V2,{programaId:{$in:prog}},rondas],
                [M.MuestraCCE_V2,{rondaId:{$in:rondas}},muestras],
                [M.ResultadoCCE_V2,{$or:[{muestraId:{$in:muestras}},{procedimientoId:{$in:proc}}]},resultados],
                [M.InformeCCE_V2,{rondaId:{$in:rondas}},informes]
            ]) {
                if (await mod.exists({...f,_id:{$nin:propios}}).session(ses)) throw new Error('Dependencias ajenas al ensayo; limpieza bloqueada.');
            }
            if (await M.EvaluacionCCE_V2.exists({resultadoId:{$in:resultados}}).session(ses) ||
                await M.AccionCorrectivaCCE_V2.exists({resultadoId:{$in:resultados}}).session(ses) ||
                await M.EspecificacionETaCCE_V2.exists({procedimientoId:{$in:proc}}).session(ses) ||
                await M.EstrategiaCCE_V2.exists({procedimientoId:{$in:proc}}).session(ses))
                throw new Error('Dependencias posteriores; limpieza bloqueada.');
            const conjuntos=[
                [M.InformeCCE_V2,informes,'informe'],[M.ResultadoCCE_V2,resultados,'resultado'],
                [M.MuestraCCE_V2,muestras,'muestra'],[M.RondaCCE_V2,rondas,'ronda'],
                [M.ProcedimientoCCE_V2,proc,'procedimiento'],[M.ProgramaCCE_V2,prog,'programa'],[M.ProveedorCCE_V2,prov,'proveedor']
            ];
            for (const [mod,lista,entidad] of conjuntos) {
                const f={entidad,entidadId:{$in:lista}};
                if (await M.AuditoriaCCE_V2.exists({...f,usuarioUid:{$ne:uid}}).session(ses)) throw new Error('Auditoria de otro usuario; limpieza bloqueada.');
                await M.AuditoriaCCE_V2.deleteMany({...f,usuarioUid:uid},{session:ses});
                await mod.deleteMany({_id:{$in:lista},creadoPor:uid},{session:ses});
            }
        });
    } finally {await ses.endSession();}
    await verificar(cn,M,true);
    console.log('LIMPIEZA FICTICIA APROBADA. Las 12 colecciones permanecen vacias.');
}
async function diagnosticarResiduos(M) {
    // No imprime documentos, datos de laboratorio ni UIDs reales. Solo identifica las marcas de la prueba interrumpida B2.7.
    const patron=/^prueba-cierre-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    const grupos=new Map();
    for(const [nombre,mod] of Object.entries(M)) {
        const campo=nombre==='AuditoriaCCE_V2'?'usuarioUid':'creadoPor';
        const xs=await mod.aggregate([{$match:{[campo]:patron}},{$group:{_id:'$'+campo,total:{$sum:1}}}]);
        for(const x of xs){
            if(!grupos.has(x._id))grupos.set(x._id,[]);
            grupos.get(x._id).push(nombre+': '+x.total);
        }
    }
    for(const [marca,cuentas] of grupos)console.log('RESIDUO POSIBLE DE ENSAYO:',marca,'|',cuentas.join(' | '));
    console.log('DIAGNOSTICO DE RESIDUOS: solo lectura; no se elimino ningun documento.');
}
async function pruebaHTTP(cn, M) {
    const { initializeApp, deleteApp } = require('firebase/app');
    const { getAuth, signInWithEmailAndPassword, signOut, setPersistence, inMemoryPersistence } = require('firebase/auth');
    let app, auth, server, uid, permitido = false, etapa = 'inicio Firebase';
    const marca = 'FICTICIO-B2-' + randomUUID();
    try {
        // No ejecutar ensayos de escritura si ya se capturaron datos de CCE.
        await verificar(cn, M, true);
        const c = await recibirCredenciales();
        app = initializeApp(configFirebase(), 'prueba-final-b2'); auth = getAuth(app);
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
        etapa='ronda y muestras por HTTP';
        const hoy=flujo.dia(flujo.hoyLaboratorio());
        const ronda=await req('/rondas','POST',{programaId:prog._id,ubicacionId:p.identidadCCI.ubicacionId,codigo:marca,periodo:'FICTICIO',fechaApertura:hoy,fechaLimiteEnvio:hoy},201);
        const rid=ronda._id, muestrasRuta='/muestras/ronda/'+rid, seguimiento='/seguimiento/ronda/'+rid;
        const decision={confirmar:true,motivo:'Prueba ficticia exclusivamente'};
        await req(seguimiento+'/cerrar','POST',decision,409);
        const baseM={matriz:marca,fechaRecepcion:hoy,procedimientosIds:[p._id]};
        const m1=await req(muestrasRuta,'POST',{...baseM,codigo:marca+'-M1'},201);
        const m2=await req(muestrasRuta,'POST',{...baseM,codigo:marca+'-M2'},201);
        assert.equal((await req(muestrasRuta)).total,2);
        assert.equal((await req(seguimiento)).estados.pendiente,2);
        assert.equal((await req('/rondas?estado=abierta&ubicacionId='+p.identidadCCI.ubicacionId)).total,1);
        console.log('CORRECTO: ronda, muestras previstas, filtros y bloqueo de cierre incompleto por HTTP');
        etapa='captura y envio por HTTP';
        const cap={procedimientoId:p._id,fechaProcesamiento:hoy,valorReportado:'100.00'};
        const q1=await req('/resultados/muestra/'+m1._id,'POST',cap,201);
        const eRuta='/envios/ronda/'+rid;
        const envio={modo:'completo',fechaEnvio:hoy,confirmar:true};
        await req(eRuta,'POST',envio,409);
        await req(eRuta,'POST',{...envio,modo:'parcial',resultadoIds:[q1._id],referenciaEnvio:'FICTICIO'},201);
        await req('/resultados/'+q1._id,'PATCH',{fechaProcesamiento:hoy,valorReportado:'999',motivo:'No permitido'},409);
        const q2=await req('/resultados/muestra/'+m2._id,'POST',{...cap,valorReportado:'101.50'},201);
        await req(eRuta,'POST',envio,201);
        assert.equal((await req(eRuta)).total,2); assert.equal((await req(seguimiento)).estados.enviado,2);
        console.log('CORRECTO: captura original, envio parcial y completo, historial y bloqueo de edicion por HTTP');
        etapa='informes y revision por HTTP';
        const iRuta='/informes/ronda/'+rid;
        const fila=q=>({resultadoId:q._id,unidadMedida:p.unidadMedida,valorAsignado:'100.0',desviacionEstandarPEEC:'2.0',clasificacionProveedor:'DICTAMEN FICTICIO'});
        const informe={codigo:marca+'-INF',fechaRecepcion:hoy,confirmar:true,origen:'transcripcion_pdf',referenciaDocumento:'FICTICIO.pdf',filas:[fila(q1),fila(q2)]};
        const i1=await req(iRuta,'POST',informe,201);
        const i2=await req(iRuta+'/version/'+i1._id,'POST',{...informe,filas:[{...fila(q1),valorAsignado:'98.00'},fila(q2)],motivoCorreccion:'Correccion ficticia'},201);
        assert.equal(i2.version,2); assert.equal((await req('/informes/'+i1._id)).filas[0].valorAsignadoOriginal,'100.0');
        assert.equal((await req(iRuta)).total,2);
        const rev={confirmar:true,informeId:i2._id,informeVersion:2,observaciones:'Cotejo ficticio; campos no informados en el ejemplo.'};
        const r1=seguimiento+'/resultados/'+q1._id+'/revisar',r2=seguimiento+'/resultados/'+q2._id+'/revisar';
        await req(r1,'POST',{...rev,informeId:i1._id,informeVersion:1},409);
        assert.equal((await req(r1,'POST',rev)).revisadoPor,uid);
        await req(seguimiento+'/cerrar','POST',decision,409);
        await req(r2,'POST',rev);
        assert.equal((await req(seguimiento)).puedeCerrar,true);
        const cierre=await req(seguimiento+'/cerrar','POST',decision);
        assert.equal(cierre.estado,'cerrada'); assert.equal(cierre.cerradoPor,uid);
        await req(seguimiento+'/cerrar','POST',decision,409);
        await req(muestrasRuta,'POST',{...baseM,codigo:'NO-PERMITIDA'},409);
        await req(iRuta+'/version/'+i2._id,'POST',{...informe,motivoCorreccion:'No permitida'},409);
        const h=await req(seguimiento+'/resultados?estado=revisado&limite=1');
        assert.equal(h.total,2); assert.equal(h.registros.length,1);
        assert.equal((await req('/resultados/'+q1._id)).valorReportadoOriginal,'100.00');
        assert.equal((await req('/resultados/'+q2._id)).valorReportadoOriginal,'101.50');
        assert.equal((await req('/resultados/'+q1._id)).valorAsignado,98);
        console.log('CORRECTO: informe multirresultado, versionado, revision documental, cierre e historial por HTTP');
        etapa='auditoria y proteccion de rutas';
        const audit=await req(seguimiento+'/auditoria?limite=100');
        assert.ok(audit.registros.every(x=>x.usuarioUid===uid));
        assert.equal(audit.registros.filter(x=>x.accion==='revision_documental').length,2);
        assert.equal(audit.registros.filter(x=>x.accion==='cierre_documental').length,1);
        assert.equal(audit.registros.filter(x=>x.accion==='informe_corregido').length,1);
        for(const [ruta,metodo] of [
            ['/rondas','GET'],['/rondas','POST'],[muestrasRuta,'GET'],[muestrasRuta,'POST'],
            ['/resultados/'+q1._id,'GET'],['/resultados/muestra/'+m1._id,'POST'],[eRuta,'GET'],[eRuta,'POST'],
            [iRuta,'GET'],[iRuta,'POST'],[seguimiento,'GET'],[seguimiento+'/auditoria','GET'],[seguimiento+'/resultados','GET'],[r1,'POST'],[seguimiento+'/cerrar','POST']
        ]) await req(ruta,metodo,metodo==='POST'?{}:undefined,401,false);
        assert.equal(await M.EvaluacionCCE_V2.countDocuments({}),0);
        console.log('CORRECTO: auditoria con UID real y bloqueo de 15 rutas sin token. Sin dictamen clinico automatico.');
    } catch (e) {
        console.error('FALLO DE PRUEBA HTTP. Etapa:', etapa);
        throw e;
    } finally {
        try {
            if (server) await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
            if (permitido) {
                try { await limpiar(cn,M,marca,uid); }
                catch(e) {
                    console.error('LIMPIEZA NO CONFIRMADA. Conservar marca:',marca,'y ejecutar diagnostico sin argumentos.');
                    throw e;
                }
            }
        } finally {
            if (auth) await signOut(auth).catch(() => {});
            if (app) await deleteApp(app).catch(() => {});
        }
    }
    console.log('PRUEBA FINAL HTTP BLOQUE 2 APROBADA. CCI sin escrituras.');
}
async function main() {
    try {
        const args = process.argv.slice(2);
        if (args.length && args.join(' ') !== '--datos-ficticios') throw new Error('Argumentos invalidos.');
        cargarEntornoCCE_V2();
        const cn = await db.conectarDBCCE_V2();
        const M = { ...obtenerModelosCompletosCCE_V2(), EspecificacionETaCCE_V2: obtenerModeloETaCCE_V2() };
        if (args.length) await pruebaHTTP(cn, M);
        else {
            const n=await verificar(cn,M);
            if(n){await diagnosticarResiduos(M);console.log('BLOQUEADO: existen documentos. No iniciar pruebas de escritura.');process.exitCode=2;}
            else console.log('DIAGNOSTICO FINAL BLOQUE 2 APROBADO. Base vacia. Sin escrituras.');
        }
    } catch (e) {
        console.error('PRUEBA FINAL NO COMPLETADA:', e.name, 'codigo:', typeof e.code === 'number' ? e.code : 'no disponible');
        if (e.name === 'AssertionError' || e.esErrorCCE) console.error(e.message);
        process.exitCode = 1;
    } finally { await db.cerrarDBCCE_V2().catch(() => {}); }
}
main();
