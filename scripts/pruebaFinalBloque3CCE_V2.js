'use strict';
// Bloque 3: diagnostico de 12 colecciones/22 indices y prueba HTTP con CCI real de solo lectura.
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
// Solo la prueba puede eliminar las evaluaciones ficticias inmutables, por sus IDs
// verificados en el arbol exacto del ensayo. No se expone por HTTP.
async function limpiar(cn,M,marca,uid){
    assert.equal(cn.name,BASE_CCE_V2);
    assert.match(marca,/^FICTICIO-B3-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    const ses=await cn.startSession();
    try{
        await ses.withTransaction(async()=>{
            const leer=(m,f)=>m.find({...f,creadoPor:uid}).select('_id').session(ses).lean();
            const ids=xs=>xs.map(x=>x._id);
            const prov=ids(await leer(M.ProveedorCCE_V2,{codigo:marca}));
            const prog=ids(await leer(M.ProgramaCCE_V2,{codigo:marca,proveedorId:{$in:prov}}));
            const proc=ids(await leer(M.ProcedimientoCCE_V2,{matriz:{$in:[marca,marca+'-CUAL']}}));
            const rondas=ids(await leer(M.RondaCCE_V2,{codigo:marca,programaId:{$in:prog}}));
            const muestras=ids(await leer(M.MuestraCCE_V2,{rondaId:{$in:rondas},codigo:{$in:[marca+'-M1',marca+'-M2']}}));
            const resultados=ids(await leer(M.ResultadoCCE_V2,{muestraId:{$in:muestras},procedimientoId:{$in:proc}}));
            const informes=ids(await leer(M.InformeCCE_V2,{rondaId:{$in:rondas},codigo:marca+'-INF'}));
            const eta=ids(await leer(M.EspecificacionETaCCE_V2,{procedimientoId:{$in:proc},'fuente.referencia':marca}));
            const evaluaciones=ids(await leer(M.EvaluacionCCE_V2,{resultadoId:{$in:resultados},procedimientoId:{$in:proc},rondaId:{$in:rondas},muestraId:{$in:muestras},informeId:{$in:informes}}));
            const conjuntos=[
                [M.EvaluacionCCE_V2,evaluaciones,'evaluacion'],[M.EspecificacionETaCCE_V2,eta,'especificacion'],
                [M.InformeCCE_V2,informes,'informe'],[M.ResultadoCCE_V2,resultados,'resultado'],[M.MuestraCCE_V2,muestras,'muestra'],
                [M.RondaCCE_V2,rondas,'ronda'],[M.ProcedimientoCCE_V2,proc,'procedimiento'],[M.ProgramaCCE_V2,prog,'programa'],[M.ProveedorCCE_V2,prov,'proveedor']
            ];
            // La base estaba vacia. Si existe cualquier documento no reconocido, abortar TODA la limpieza.
            for(const [m,lista] of conjuntos)assert.equal(await m.countDocuments({}).session(ses),lista.length,'Registros no identificados de '+m.collection.name);
            for(const m of [M.EstrategiaCCE_V2,M.AccionCorrectivaCCE_V2])assert.equal(await m.countDocuments({}).session(ses),0,'Dependencia ajena.');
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
    const p=/^FICTICIO-B3-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    for(const x of await M.ProveedorCCE_V2.find({codigo:p}).select('codigo -_id').limit(20).lean())console.log('POSIBLE MARCA DE ENSAYO:',x.codigo);
    const g=await M.EvaluacionCCE_V2.aggregate([{$match:{creadoPor:/^prueba-evaluacion-/}},{$group:{_id:null,total:{$sum:1}}}]);
    if(g.length)console.log('Evaluaciones marcadas de prueba de servicio:',g[0].total);
    console.log('DIAGNOSTICO DE RESIDUOS: solo lectura. No se eliminaron documentos.');
}
function restarDias(d,n){return new Date(Date.parse(d+'T00:00:00.000Z')-n*86400000).toISOString().slice(0,10);}
async function pruebaHTTP(cn,M){
    const {initializeApp,deleteApp}=require('firebase/app');
    const {getAuth,signInWithEmailAndPassword,signOut,setPersistence,inMemoryPersistence}=require('firebase/auth');
    let app,auth,server,uid,permitido=false,etapa='estructura de pruebas';
    const marca='FICTICIO-B3-'+randomUUID();
    try{
        await verificar(cn,M,true);
        etapa='inicio Firebase';
        const c=await recibirCredenciales();
        app=initializeApp(configFirebase(),'prueba-final-b3');auth=getAuth(app);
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
        etapa='autorizacion CCE y CCI';
        assert.equal((await req('/sistema/estado')).base,BASE_CCE_V2);
        assert.equal((await req('/cci/estado')).base,'cci_v2_integracion_test');
        assert.equal((await req('/evaluaciones')).total,0);
        await req('/evaluaciones','GET',undefined,401,false);
        console.log('CORRECTO: Firebase autorizado, API CCE y API CCI de pruebas.');
        etapa='catalogo CCI de solo lectura';
        let a;
        buscar:for(const u of (await req('/cci/ubicaciones')).registros.slice(0,10)){
            for(const d of (await req('/cci/departamentos?ubicacionId='+u._id)).registros.slice(0,10)){
                for(const e of (await req('/cci/equipos?departamentoId='+d._id)).registros.slice(0,10)){
                    const as=(await req('/cci/analitos?equipoId='+e._id)).registros;
                    as.sort((a,b)=>Number(/glucosa/i.test(b.nombre))-Number(/glucosa/i.test(a.nombre)));
                    if(as.length){a=as[0];break buscar;}
                }
            }
        }
        assert.ok(a,'No hay analito activo.');
        permitido=true;console.log('MARCA EXCLUSIVA DEL ENSAYO:',marca);
        etapa='catalogos y procedimientos';
        const prov=await req('/catalogos/proveedores','POST',{codigo:marca,nombre:'Proveedor '+marca},201);
        const prog=await req('/catalogos/programas','POST',{proveedorId:prov._id,codigo:marca,nombre:'Programa '+marca},201);
        const base={analitoId:a._id,...(a.metodo?{}:{metodologia:'Metodo ficticio de prueba'})};
        const p=await req('/cci/procedimientos','POST',{...base,matriz:marca,tipoResultado:'cuantitativo'},201);
        const pc=await req('/cci/procedimientos','POST',{...base,matriz:marca+'-CUAL',tipoResultado:'cualitativo'},201);
        assert.equal(p.creadoPor,uid);assert.equal(p.unidadMedida,a.unidadMedida);assert.equal(pc.unidadMedida,null);
        const decision={confirmar:true,motivo:'Ensayo ficticio exclusivamente, no usar como limite clinico.'};
        etapa='ETa y corte historico';
        const eta=await req('/especificaciones-eta','POST',{procedimientoId:p._id,fuente:{tipo:'otra',nombre:'Fuente ficticia',version:'1',referencia:marca},
            criterio:'Ensayo exclusivamente',justificacion:'No usar como limite real',tramos:[{tipo:'porcentual',porcentaje:6}]},201);
        const autorizado=await req('/especificaciones-eta/'+eta._id+'/autorizar','POST',decision);
        assert.equal(autorizado.estado,'autorizada');assert.equal(autorizado.autorizadoPor,uid);
        const hoy=flujo.dia(flujo.hoyLaboratorio());
        // La meta se autorizo HOY, por lo que no es elegible al inicio de este dia de procesamiento.
        etapa='ronda, muestras, resultados, envio e informe';
        const ronda=await req('/rondas','POST',{programaId:prog._id,ubicacionId:p.identidadCCI.ubicacionId,codigo:marca,periodo:'FICTICIO',fechaApertura:hoy,fechaLimiteEnvio:hoy},201);
        const rid=ronda._id,seguimiento='/seguimiento/ronda/'+rid,im='/informes/ronda/'+rid;
        const m1=await req('/muestras/ronda/'+rid,'POST',{matriz:marca,fechaRecepcion:hoy,procedimientosIds:[p._id],codigo:marca+'-M1'},201);
        const m2=await req('/muestras/ronda/'+rid,'POST',{matriz:marca+'-CUAL',fechaRecepcion:hoy,procedimientosIds:[pc._id],codigo:marca+'-M2'},201);
        const q1=await req('/resultados/muestra/'+m1._id,'POST',{procedimientoId:p._id,fechaProcesamiento:hoy,valorReportado:'102.00'},201);
        const q2=await req('/resultados/muestra/'+m2._id,'POST',{procedimientoId:pc._id,fechaProcesamiento:hoy,resultadoReportado:'Positivo ficticio'},201);
        await req('/envios/ronda/'+rid,'POST',{modo:'completo',fechaEnvio:hoy,confirmar:true},201);
        const f1={resultadoId:q1._id,unidadMedida:p.unidadMedida,valorAsignado:'100.0',desviacionEstandarPEEC:'2.0',puntajeZProveedor:'0.9',clasificacionProveedor:'DICTAMEN FICTICIO'};
        const f2={resultadoId:q2._id,resultadoEsperado:'Positivo ficticio',clasificacionProveedor:'DICTAMEN FICTICIO CUAL'};
        const ib={codigo:marca+'-INF',fechaRecepcion:hoy,confirmar:true,origen:'transcripcion_pdf',referenciaDocumento:marca+'.pdf',filas:[f1,f2]};
        const i1=await req(im,'POST',ib,201);
        const i2=await req(im+'/version/'+i1._id,'POST',{...ib,motivoCorreccion:'Control de versiones ficticio'},201);
        const rev={confirmar:true,informeId:i2._id,informeVersion:2,observaciones:'Cotejo ficticio del informe.'};
        const er='/evaluaciones/resultado/'+q1._id,ec='/evaluaciones/resultado/'+q2._id;
        const b={confirmar:true,motivo:'Evaluacion ficticia exploratoria',informeId:i2._id,informeVersion:2,versionAnterior:0,
            precisionCCI:{nivelControl:'Nivel 1',inicio:restarDias(hoy,45),fin:restarDias(hoy,1),criterio:{minMediciones:20,minJornadas:10,
                justificacion:'Ensayo de conectividad, no validacion clinica',escalaRazonConfirmada:true,comparabilidadConfirmada:true}},
            confirmacionesPEEC:{escalaRazonConfirmada:true,justificacionEscala:'Confirmacion ficticia',deEvaluacionPEECConfirmada:true,justificacionDEPEEC:'DE ficticia del informe'},
            criterioETa:{aplicabilidadConfirmada:true,justificacionAplicabilidad:'Ensayo ficticio, no uso clinico'}};
        await req(er,'POST',b,409); // sin revision
        await req(seguimiento+'/resultados/'+q1._id+'/revisar','POST',rev);
        await req(er,'POST',{...b,informeId:i1._id,informeVersion:1},409);
        await req(er,'POST',{...b,cvPorcentual:2},400);
        await req(er,'POST',{...b,precisionCCI:{...b.precisionCCI,fin:hoy}},400);
        assert.equal((await req(er)).versionActual,0);
        console.log('CORRECTO: flujo PEEC, informe vigente y rechazo de captura manual de metricas.');
        etapa='evaluacion con evidencia CCI real de solo lectura';
        console.log('Consultando historial CCI de pruebas con GET; esta etapa puede tardar.');
        const ev=await req(er,'POST',b,201);
        assert.equal(ev.estado,'no_evaluable');assert.equal(ev.version,1);assert.equal(ev.metricas,null);assert.equal(ev.creadoPor,uid);
        const s=ev.evidencia,precision=s.insumos.precisionCCI,peec=s.motores.peec;
        assert.equal(s.autorizaUsoClinico,false);assert.equal(s.aplicaReglasCCI,false);
        assert.equal(precision.soloLectura,true);assert.equal(precision.origen,'cci_v2_integracion_test');assert.equal(precision.periodo.fechaProcesamientoPEEC,hoy);
        assert.ok(['no_evaluable_cci','precision_observada_disponible'].includes(precision.estado));
        assert.equal(precision.procedenciaProcedimiento.procedimientoId,p._id);
        assert.equal(peec.peec.valorReportadoOriginal,'102.00');assert.equal(peec.peec.valorAsignadoOriginal,'100.0');
        assert.equal(peec.metricas.diferenciaPorcentualFirmada,2);assert.equal(peec.metricas.puntajeZCalculado,1);assert.equal(peec.peec.puntajeZProveedor,0.9);
        assert.equal(s.insumos.especificaciones.length,1);assert.equal(s.insumos.especificaciones[0].estado,'autorizada');
        assert.equal(s.motores.eta.estado,'no_evaluable_eta');assert.ok(s.motores.eta.motivos.includes('sin_eta_autorizada_en_fecha'));
        assert.equal(s.motores.eta.etaPorcentual,null);
        console.log('CORRECTO: lectura CCI | corridas:',precision.corridasConsultadas??0,'| mediciones elegibles:',precision.mediciones.length,'| estado:',precision.estado);
        if(precision.motivos.length)console.log('Motivos de precision:',precision.motivos.join(', '));
        console.log('CORRECTO: sesgo y Z separados del proveedor; ETa del mismo dia excluido sin dictamen automatico.');
        etapa='historial de evaluaciones y cierre documental';
        await req(er,'POST',b,409); // version anterior obsoleta, no volver a leer CCI
        const hist=await req(er);assert.equal(hist.versionActual,1);assert.equal(hist.total,1);assert.equal(hist.registros[0].evidenciaJSON,undefined);
        assert.equal((await req('/evaluaciones/'+ev._id)).huellaEvidencia,ev.huellaEvidencia);
        await req(ec,'POST',{confirmar:true,motivo:'Ficticio',informeId:i2._id,informeVersion:2,versionAnterior:0},409);
        await req(seguimiento+'/resultados/'+q2._id+'/revisar','POST',rev);
        await req(seguimiento+'/cerrar','POST',decision);
        await req('/especificaciones-eta/'+eta._id+'/retirar','POST',decision);
        const v2=await req(er,'POST',{...b,precisionCCI:null,versionAnterior:1,motivo:'Segunda version ficticia sin seleccion CCI'},201);
        assert.equal(v2.version,2);assert.equal(v2.anteriorId,ev._id);assert.equal(v2.estado,'no_evaluable');
        assert.equal(v2.evidencia.insumos.especificaciones[0].estado,'retirada');
        const anterior=await req('/evaluaciones/'+ev._id);
        assert.equal(anterior.huellaEvidencia,ev.huellaEvidencia);assert.equal(anterior.evidencia.insumos.especificaciones[0].estado,'autorizada');
        const cual=await req(ec,'POST',{confirmar:true,motivo:'Resultado cualitativo ficticio',informeId:i2._id,informeVersion:2,versionAnterior:0},201);
        assert.equal(cual.estado,'no_aplica_cualitativo');assert.equal(cual.metricas,null);assert.equal(cual.evidencia.insumos.precisionCCI,null);
        assert.equal((await req(er+'?limite=1&pagina=2')).registros[0].version,1);
        assert.equal((await req(er)).versionActual,2);
        assert.equal((await req('/evaluaciones?procedimientoId='+p._id)).total,2);
        assert.equal((await req('/evaluaciones?rondaId='+rid)).total,3);
        assert.equal((await req('/evaluaciones?estado=no_aplica_cualitativo')).total,1);
        await req('/evaluaciones?estado=aprobado','GET',undefined,400);
        await req('/evaluaciones/'+ev._id,'DELETE',undefined,404);
        assert.equal((await req('/resultados/'+q1._id)).clasificacionProveedor,'DICTAMEN FICTICIO');
        assert.equal((await req(seguimiento)).ronda.estado,'cerrada');
        console.log('CORRECTO: historial, segunda version inmutable, cualitativo, filtros y cierre documental.');
        etapa='auditoria y proteccion de rutas';
        for(const [ruta,metodo] of [['/evaluaciones','GET'],[er,'GET'],['/evaluaciones/'+ev._id,'GET'],[er,'POST']])await req(ruta,metodo,metodo==='POST'?{}:undefined,401,false);
        const evaluaciones=await M.EvaluacionCCE_V2.find({resultadoId:{$in:[q1._id,q2._id]}}).select('_id creadoPor').lean();
        assert.equal(evaluaciones.length,3);assert.ok(evaluaciones.every(e=>e.creadoPor===uid));
        const audit=await M.AuditoriaCCE_V2.find({entidad:'evaluacion',entidadId:{$in:evaluaciones.map(e=>e._id)}}).lean();
        assert.equal(audit.length,3);assert.ok(audit.every(a=>a.usuarioUid===uid&&a.accion==='registro_evaluacion_exploratoria'));
        console.log('CORRECTO: UID Firebase real en 3 evaluaciones y su auditoria; 4 rutas protegidas.');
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
    console.log('PRUEBA FINAL HTTP BLOQUE 3 APROBADA. CCI sin escrituras. Sin validacion clinica.');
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
            else console.log('DIAGNOSTICO FINAL BLOQUE 3 APROBADO. Base vacia. Sin escrituras.');
        }
    }catch(e){console.error('PRUEBA FINAL BLOQUE 3 NO COMPLETADA:',e.name,'codigo:',typeof e.code==='number'?e.code:'no disponible');
        if(e.name==='AssertionError'||e.esErrorCCE)console.error(e.message);process.exitCode=1;
    }finally{await db.cerrarDBCCE_V2().catch(()=>{});}
}
main();
