'use strict';
// Bloque 4: diagnostico de 12 colecciones/22 indices y prueba HTTP con evidencia ficticia y estado CCI de solo lectura.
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
    assert.equal(suma,22,'Se esperan 22 indices declarados.');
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

const {caso}=require('./fixtures/graficasCCE_V2');
const {crearDocumentoEvaluacionCCE}=require('../utils/instantaneaEvaluacionCCE_V2');
const oid=()=>new mongoose.Types.ObjectId().toString();
function remap(xs){
    const ids=new Map();
    function cambiar(v){
        if(typeof v==='string'&&/^[a-f0-9]{24}$/i.test(v)){if(!ids.has(v))ids.set(v,oid());return ids.get(v);}
        if(v instanceof Date)return v;
        if(Array.isArray(v))return v.map(cambiar);
        if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,z])=>[k,cambiar(z)]));
        return v;
    }
    return xs.map(cambiar);
}
async function sembrar(cn,M,T,x,y,ids,usuario,marca){
    const ses=await cn.startSession();
    const crear=(m,d)=>m.create([{...d,creadoPor:usuario}],{session:ses});
    try{
        await ses.withTransaction(async()=>{
            const proveedorId=oid();
            await crear(M.ProveedorCCE_V2,{_id:proveedorId,codigo:marca,nombre:x.ronda.nombreProveedor});
            await crear(M.ProgramaCCE_V2,{_id:x.ronda.programaId,proveedorId,codigo:marca,nombre:x.ronda.nombrePrograma});
            await crear(M.ProcedimientoCCE_V2,x.procedimiento);
            await crear(M.RondaCCE_V2,{...x.ronda,codigo:marca});
            for(const z of [x,y]){
                await crear(M.MuestraCCE_V2,z.muestra);
                await crear(M.InformeCCE_V2,z.informeVigente);
                await crear(M.ResultadoCCE_V2,{...z.resultado,enviadoPor:usuario,fechaLimiteEnvioRegistro:z.ronda.fechaLimiteEnvio,fueraPlazo:false});
            }
            await crear(T,x.especificaciones[0]);
            const meta={version:1,anteriorId:null,motivo:'Grafica ficticia',creadoPor:usuario,fechaCalculo:new Date('2026-11-23T12:00:00Z')};
            for(const [j,z] of [x,y].entries()) await crear(M.EvaluacionCCE_V2,{_id:ids[j],...crearDocumentoEvaluacionCCE(z,meta)});


        });
    }finally{await ses.endSession();}
}
// Solo la prueba puede eliminar las evaluaciones ficticias inmutables, por sus IDs
// verificados en el arbol exacto del ensayo. No se expone por HTTP.
async function limpiar(cn,M,marca,uid){
    assert.equal(cn.name,BASE_CCE_V2);
    assert.match(marca,/^FICTICIO-B4-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    const ses=await cn.startSession();
    try{
        await ses.withTransaction(async()=>{
            const leer=(m,f)=>m.find({...f,creadoPor:uid}).select('_id').session(ses).lean();
            const ids=xs=>xs.map(x=>x._id);
            const prov=ids(await leer(M.ProveedorCCE_V2,{codigo:marca}));
            const prog=ids(await leer(M.ProgramaCCE_V2,{codigo:marca,proveedorId:{$in:prov}}));
            const proc=ids(await leer(M.ProcedimientoCCE_V2,{matriz:marca}));
            const rondas=ids(await leer(M.RondaCCE_V2,{codigo:marca,programaId:{$in:prog}}));
            const muestras=ids(await leer(M.MuestraCCE_V2,{rondaId:{$in:rondas},codigo:{$in:[marca+'-M1',marca+'-M2']}}));
            const resultados=ids(await leer(M.ResultadoCCE_V2,{muestraId:{$in:muestras},procedimientoId:{$in:proc}}));
            const informes=ids(await leer(M.InformeCCE_V2,{rondaId:{$in:rondas},codigo:{$in:[marca+'-INF1',marca+'-INF2']}}));
            const eta=ids(await leer(M.EspecificacionETaCCE_V2,{procedimientoId:{$in:proc},'fuente.referencia':marca}));
            const evaluaciones=ids(await leer(M.EvaluacionCCE_V2,{resultadoId:{$in:resultados},procedimientoId:{$in:proc},rondaId:{$in:rondas},muestraId:{$in:muestras},informeId:{$in:informes}}));
            const estrategiasDocs=await M.EstrategiaCCE_V2.find({creadoPor:uid,procedimientoId:{$in:proc}}).select('_id evaluacionesIds').session(ses).lean();
            const evaluacionesSet=new Set(evaluaciones.map(String));
            assert.ok(estrategiasDocs.every(e=>e.evaluacionesIds.length>0&&e.evaluacionesIds.every(id=>evaluacionesSet.has(String(id)))),'Estrategia ajena.');
            const estrategias=ids(estrategiasDocs);
            const acciones=ids(await leer(M.AccionCorrectivaCCE_V2,{procedimientoId:{$in:proc},resultadoId:{$in:resultados}}));
            const conjuntos=[
                [M.AccionCorrectivaCCE_V2,acciones,'accion_correctiva'],[M.EstrategiaCCE_V2,estrategias,'estrategia'],
                [M.EvaluacionCCE_V2,evaluaciones,'evaluacion'],[M.EspecificacionETaCCE_V2,eta,'especificacion'],
                [M.InformeCCE_V2,informes,'informe'],[M.ResultadoCCE_V2,resultados,'resultado'],[M.MuestraCCE_V2,muestras,'muestra'],
                [M.RondaCCE_V2,rondas,'ronda'],[M.ProcedimientoCCE_V2,proc,'procedimiento'],[M.ProgramaCCE_V2,prog,'programa'],[M.ProveedorCCE_V2,prov,'proveedor']
            ];
            // La base estaba vacia. Si existe cualquier documento no reconocido, abortar TODA la limpieza.
            for(const [m,lista] of conjuntos)assert.equal(await m.countDocuments({}).session(ses),lista.length,'Registros no identificados de '+m.collection.name);
            const fAudit={usuarioUid:uid,$or:conjuntos.map(([,lista,entidad])=>({entidad,entidadId:{$in:lista}}))};
            const audit=ids(await M.AuditoriaCCE_V2.find(fAudit).select('_id').session(ses).lean());
            assert.equal(await M.AuditoriaCCE_V2.countDocuments({}).session(ses),audit.length,'Auditoria ajena al ensayo.');
            for(const [m,lista] of conjuntos){
                const f={_id:{$in:lista},creadoPor:uid};
                const r=m===M.EvaluacionCCE_V2?await m.collection.deleteMany(f,{session:ses}):await m.deleteMany(f,{session:ses});
                assert.equal(r.deletedCount,lista.length);
            }
            const a=await M.AuditoriaCCE_V2.deleteMany({_id:{$in:audit},...fAudit},{session:ses});assert.equal(a.deletedCount,audit.length);
        });
    }finally{await ses.endSession();}
    await verificar(cn,M,true);
    console.log('LIMPIEZA FICTICIA APROBADA. Las 12 colecciones permanecen vacias.');
}
async function diagnosticarResiduos(M){
    // Marcas de ensayo sin divulgar usuarios reales, valores de medicion ni credenciales.
    const p=/^FICTICIO-B4-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    for(const x of await M.ProveedorCCE_V2.find({codigo:p}).select('codigo -_id').limit(20).lean())console.log('POSIBLE MARCA DE ENSAYO:',x.codigo);
    console.log('DIAGNOSTICO DE RESIDUOS: solo lectura. No se eliminaron documentos.');
}
async function pruebaHTTP(cn,M){
    const {initializeApp,deleteApp}=require('firebase/app');
    const {getAuth,signInWithEmailAndPassword,signOut,setPersistence,inMemoryPersistence}=require('firebase/auth');
    let app,auth,server,uid,permitido=false,etapa='estructura de pruebas';
    const marca='FICTICIO-B4-'+randomUUID();
    try{
        await verificar(cn,M,true);
        etapa='inicio Firebase';
        const c=await recibirCredenciales();
        app=initializeApp(configFirebase(),'prueba-final-b4');auth=getAuth(app);
        await setPersistence(auth,inMemoryPersistence);
        let login;try{login=await signInWithEmailAndPassword(auth,c.correo.trim(),c.clave);}finally{c.clave='';c.correo='';}
        uid=login.user.uid;
        assert.ok(process.env.FIREBASE_DEMO_ALLOWED_UIDS.split(',').map(x=>x.trim()).includes(uid),'Usuario no autorizado.');
        const token=await login.user.getIdToken();
        const api=require('../serverCCE_V2').crearAppCCE_V2();
        server=await new Promise((resolve,reject)=>{const s=api.listen(0,'127.0.0.1',()=>resolve(s));s.once('error',reject);});
        const origen='http://127.0.0.1:'+server.address().port;
        async function req(ruta,metodo='GET',body,status=200,autorizado=true){
            const headers=autorizado?{Authorization:'Bearer '+token}:{};
            if(body!==undefined)headers['Content-Type']='application/json';
            const r=await fetch(origen+'/api/cce/v2'+ruta,{method:metodo,headers,...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(240000)});
            const data=await r.json();
            assert.equal(r.status,status,metodo+' '+ruta.replace(/[a-f0-9]{24}/gi,'[id]')+': HTTP esperado '+status+', recibido '+r.status+
                (r.status!==status&&typeof data.mensaje==='string'?' | '+data.mensaje.slice(0,180):''));
            return data;
        }
        etapa='autorizacion CCE y estado CCI';
        assert.equal((await req('/sistema/estado')).base,BASE_CCE_V2);
        assert.equal((await req('/cci/estado')).base,'cci_v2_integracion_test');
        const permisos=await req('/estrategias/permisos');
        assert.equal(permisos.autorizaUsoClinico,false);
        assert.equal(permisos.aplicaReglasCCI,false);
        console.log('CORRECTO: Firebase autorizado, API CCE y estado CCI de pruebas por GET.');
        etapa='sembrado controlado de evidencia ficticia';
        const [x,y]=remap([caso(1,{meta:18}),caso(2,{meta:18},'Nivel 2')]);
        const ids=[oid(),oid()];
        for(const [j,z] of [x,y].entries()){
            z.resultado.revisadoPor=uid;z.ronda.cerradoPor=uid;z.ronda.codigo=marca;
            z.procedimiento.matriz=marca;z.muestra.matriz=marca;
            z.muestra.codigo=marca+'-M'+(j+1);z.informeVigente.codigo=marca+'-INF'+(j+1);
            z.especificaciones[0].autorizadoPor=uid;z.especificaciones[0].fuente.referencia=marca;
        }
        permitido=true;console.log('MARCA EXCLUSIVA DEL ENSAYO:',marca);
        await sembrar(cn,M,M.EspecificacionETaCCE_V2,x,y,ids,uid,marca);
        const proc=x.procedimiento._id, query='?desde=2026-11-01&hasta=2026-11-30';
        const gp='/graficas/procedimiento/'+proc, ge='/graficas/evaluacion/'+ids[0];
        const sp='/estrategias/procedimiento/'+proc, rp='/desempeno/procedimiento/'+proc+query;
        const ap='/acciones-correctivas/resultado/'+x.resultado._id;
        const er='/evaluaciones/resultado/'+y.resultado._id;
        async function png(ruta){
            const r=await fetch(origen+'/api/cce/v2'+ruta,{headers:{Authorization:'Bearer '+token},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(240000)});
            assert.equal(r.status,200);assert.match(r.headers.get('content-type')||'',/^image\/png/);
            const b=Buffer.from(await r.arrayBuffer());assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
            assert.equal(b.readUInt32BE(16),1200);assert.equal(b.readUInt32BE(20),660);
        }
        etapa='graficas HTTP';
        const datos=await req(gp+query);assert.equal(datos.formato,'CCE-V2-GRAFICAS-1');assert.equal(datos.total,2);assert.equal(datos.evaluables,2);
        const archivada=await req(ge);assert.equal(archivada.modo,'evaluacion_archivada');assert.equal(archivada.total,1);assert.equal(archivada.evaluables,1);
        for(const t of ['sigma','delta-escrit','opspecs'])await png(gp+'/png/'+t+query);
        await png(ge+'/png/sigma');
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({}),0);
        console.log('CORRECTO: graficas JSON, PNG 1200x660, evaluacion archivada y consultas sin escrituras.');
        etapa='propuesta y revision HTTP';
        const solicitud={evaluacionesIds:ids,planificacion:{metodoSeleccion:'sigma',nivelesControl:['Nivel 1','Nivel 2'],justificacionSeleccion:'Ensayo de estrategia ficticia'}};
        const v=await req(sp+'/previsualizar','POST',solicitud);
        assert.equal(v.versionActual,0);assert.ok(v.opcionesComunes.length>0);const o=v.opcionesComunes[0];
        assert.equal(await M.EstrategiaCCE_V2.countDocuments({}),0);
        const e=await req(sp,'POST',{...solicitud,confirmar:true,huellaPlan:v.huellaPlan,versionAnterior:v.versionActual,
            seleccion:{reglas:o.reglas,numeroMediciones:o.numeroMediciones,referencia:'Tabla ficticia',justificacion:'Ensayo sin uso clinico'}},201);
        assert.equal(e.estado,'propuesta');assert.equal(e.creadoPor,uid);
        const ep='/estrategias/'+e._id,decision={confirmar:true,motivo:'Decision ficticia',version:e.version,huellaPlanificacion:e.huellaPlanificacion};
        const rev=await req(ep+'/enviar-revision','POST',decision);assert.equal(rev.estado,'en_revision');
        await req(ep+'/autorizar','POST',{...decision,sustituirId:null},403);
        assert.equal((await req(ep)).estado,'en_revision');
        assert.equal((await req('/estrategias?procedimientoId='+proc)).total,1);
        console.log('CORRECTO: propuesta manual, version, revision y bloqueo de autoautorizacion.');
        etapa='accion correctiva y seguimiento HTTP';
        let a=await req(ap,'POST',{confirmar:true,motivo:'Caso ficticio',responsableUid:uid,informeId:x.informeVigente._id,informeVersion:1,evaluacionId:ids[0]},201);
        assert.equal(a.estado,'abierta');assert.equal(a.creadoPor,uid);
        const ar='/acciones-correctivas/'+a._id,hoy=flujo.dia(flujo.hoyLaboratorio());
        a=await req(ar+'/plan','POST',{confirmar:true,versionPlan:0,huellaOrigen:a.huellaOrigen,motivoEdicion:'Plan ficticio',
            investigacion:'Investigacion ficticia',causa:'Causa ficticia',accion:'Accion ficticia',fechaSeguimiento:hoy});
        const seguimiento=(extra={})=>({confirmar:true,versionPlan:a.versionPlan,huellaPlan:a.huellaPlan,versionSeguimiento:a.versionSeguimiento,huellaSeguimiento:a.huellaSeguimiento,motivo:'Decision ficticia',...extra});
        a=await req(ar+'/iniciar-seguimiento','POST',seguimiento());assert.equal(a.estado,'en_seguimiento');
        a=await req(ar+'/ejecucion','POST',seguimiento({fechaEjecucion:hoy,evidenciaEjecucion:'Constancia ficticia',referenciaEvidencia:'Folio ficticio'}));
        await req(ar+'/verificar-eficacia','POST',seguimiento({eficacia:'eficaz',criterioEficacia:'Criterio ficticio',evidenciaEficacia:'Evidencia ficticia',referenciaEvidencia:'Folio ficticio'}),403);
        await req(ar+'/cerrar','POST',seguimiento(),403);
        assert.equal((await req(ar)).estado,'en_seguimiento');
        assert.equal((await req('/acciones-correctivas?procedimientoId='+proc)).total,1);
        console.log('CORRECTO: apertura, plan, inicio, ejecucion y bloqueo de verificacion propia y cierre sin eficacia.');
        etapa='resumen y nueva version HTTP';
        const r1=await req(rp);
        assert.equal(r1.resumen.resultados,2);assert.equal(r1.resumen.evaluaciones.evaluada,2);assert.equal(r1.resumen.comparacionETa.base,2);
        assert.equal(r1.resumen.estrategias.en_revision,1);assert.equal(r1.resumen.acciones.en_seguimiento,1);
        const v2=await req(er,'POST',{confirmar:true,motivo:'Segunda version ficticia sin precision',informeId:y.informeVigente._id,informeVersion:1,versionAnterior:1,precisionCCI:null},201);
        assert.equal(v2.version,2);assert.equal(v2.estado,'no_evaluable');assert.equal(v2.metricas,null);
        const r2=await req(rp);
        assert.equal(r2.resumen.evaluaciones.evaluada,1);assert.equal(r2.resumen.evaluaciones.no_evaluable,1);assert.equal(r2.resumen.comparacionETa.base,1);
        const fila=r2.resultados.find(z=>z.resultadoId===y.resultado._id);assert.equal(fila.estadoEvaluacion,'no_evaluable');assert.equal(fila.metricas,null);
        assert.equal(r2.estrategias.find(z=>z.estrategiaId===e._id).estado,'en_revision');
        await req(sp+'/previsualizar','POST',solicitud,409);
        assert.equal((await req('/graficas/evaluacion/'+ids[1])).evaluables,1);
        const g2=await req(gp+query);assert.equal(g2.total,2);assert.equal(g2.evaluables,1);
        console.log('CORRECTO: resumen, ultima evaluacion no evaluable, evidencia obsoleta y acceso al historial sin sustitucion.');
        etapa='proteccion y auditoria HTTP';
        const protegidas=[[gp+query,'GET'],[gp+'/png/sigma'+query,'GET'],[ge,'GET'],[ge+'/png/sigma','GET'],
            ['/estrategias','GET'],['/estrategias/permisos','GET'],[ep,'GET'],[sp+'/previsualizar','POST'],[sp,'POST'],[ep+'/enviar-revision','POST'],[ep+'/devolver','POST'],[ep+'/autorizar','POST'],
            ['/acciones-correctivas','GET'],[ar,'GET'],[ap,'POST'],[ar+'/plan','POST'],...[ 'iniciar-seguimiento','ejecucion','verificar-eficacia','replanificar','cerrar'].map(k=>[ar+'/'+k,'POST']),[rp,'GET']];
        for(const [ruta,metodo] of protegidas)await req(ruta,metodo,metodo==='POST'?{}:undefined,401,false);
        const audit=await M.AuditoriaCCE_V2.find({}).lean();
        assert.equal(audit.length,7);assert.ok(audit.every(z=>z.usuarioUid===uid));
        assert.equal(await M.EvaluacionCCE_V2.countDocuments({}),3);
        console.log('CORRECTO: 7 eventos de auditoria con UID Firebase real y '+protegidas.length+' rutas protegidas sin token.');
    }catch(e){console.error('FALLO DE PRUEBA HTTP. Etapa:',etapa);throw e;}
    finally{
        try{
            if(server)await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));
            if(permitido){
                try{await limpiar(cn,M,marca,uid);}
                catch(e){console.error('LIMPIEZA NO CONFIRMADA. Conservar marca:',marca,'y ejecutar diagnostico sin argumentos.');throw e;}
            }
        }finally{if(auth)await signOut(auth).catch(()=>{});if(app)await deleteApp(app).catch(()=>{});}
    }
    console.log('PRUEBA FINAL HTTP BLOQUE 4 APROBADA. CCI sin escrituras. Sin validacion clinica.');
}
async function main(){
    try{
        const args=process.argv.slice(2);assert.ok(!args.length||args.join(' ')==='--datos-ficticios');
        cargarEntornoCCE_V2();const cn=await db.conectarDBCCE_V2();
        const M={...obtenerModelosCompletosCCE_V2(),EspecificacionETaCCE_V2:obtenerModeloETaCCE_V2()};
        if(args.length)await pruebaHTTP(cn,M);
        else{
            const n=await verificar(cn,M);
            if(n){await diagnosticarResiduos(M);console.log('BLOQUEADO: existen documentos. No iniciar pruebas de escritura.');process.exitCode=2;}
            else console.log('DIAGNOSTICO FINAL BLOQUE 4 APROBADO. Base vacia. Sin escrituras.');
        }
    }catch(e){console.error('PRUEBA FINAL BLOQUE 4 NO COMPLETADA:',e.name,'codigo:',typeof e.code==='number'?e.code:'no disponible');
        if(e.name==='AssertionError'||e.esErrorCCE)console.error(e.message);process.exitCode=1;
    }finally{await db.cerrarDBCCE_V2().catch(()=>{});}
}
main();
