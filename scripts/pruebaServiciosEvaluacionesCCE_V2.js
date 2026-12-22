'use strict';
// Prueba sin red con validacion de solicitud; --datos-ficticios habilita persistencia CCE y GET CCI simulado.
// No se crean registros reales ni se consulta CCI en este ensayo.
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const mongoose=require('mongoose');
const {fixture}=require('./fixtures/evaluacionCCE_V2');
const {verificarSuficiencia}=require('../config/criteriosEvaluacionCCE_V2');
const {validarSolicitud,crearServicioEvaluaciones}=require('../services/evaluacionesCCE_V2.service');
const {cargarEntornoCCE_V2,BASE_CCE_V2}=require('../config/entornoCCE_V2');
const db=require('../config/databaseCCE_V2');
const {obtenerModelosCompletosCCE_V2}=require('../models/cceV2/registroCompleto');
const {obtenerModeloETaCCE_V2}=require('../models/cceV2/especificacionETa');
const no=(f,status)=>assert.rejects(f,e=>e.esErrorCCE&&e.status===status);
const oid=()=>new mongoose.Types.ObjectId().toString();
const marca='FICTICIO-B3-SERVICIO-'+randomUUID(),usuario='prueba-evaluacion-'+randomUUID();
const contenido=x=>({confirmar:true,motivo:'Evaluacion de ensayo',informeId:x.informeVigente._id,informeVersion:1,versionAnterior:0,
    confirmacionesPEEC:x.confirmacionesPEEC,criterioETa:x.criterioETa,
    precisionCCI:x.precisionCCI?{nivelControl:x.precisionCCI.nivelControl,inicio:x.precisionCCI.periodo.inicio,fin:x.precisionCCI.periodo.fin,criterio:x.precisionCCI.criterio}:null});
function datosUnicos(cualitativo=false){
    const x=fixture({cualitativo}),ids=new Map();
    function cambiar(v){
        if(typeof v==='string'&&/^[a-f0-9]{24}$/i.test(v)){
            if(!ids.has(v))ids.set(v,oid());return ids.get(v);
        }
        if(v instanceof Date)return v;
        if(Array.isArray(v))return v.map(cambiar);
        if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,p])=>[k,cambiar(p)]));
        return v;
    }
    const y=cambiar(x);
    if(cualitativo){y.confirmacionesPEEC={};y.criterioETa={};}
    return y;
}
function pruebaSolicitud(){
    const x=fixture(),b=contenido(x);
    const s=validarSolicitud(b);assert.equal(s.versionAnterior,0);assert.equal(s.solicitudPrecision.nivelControl,'Nivel 1');
    for(const otro of [
        {...b,confirmar:false},{...b,cvPorcentual:2},{...b,eta:6},{...b,metricas:{}},{...b,creadoPor:usuario},
        {...b,versionAnterior:-1},{...b,informeId:'invalido'},{...b,precisionCCI:{...b.precisionCCI,fechaProcesamientoPEEC:'2026-11-11'}},
        {...b,precisionCCI:{...b.precisionCCI,criterio:{...b.precisionCCI.criterio,minMediciones:19}}},
        {...b,precisionCCI:{...b.precisionCCI,criterio:{...b.precisionCCI.criterio,comparabilidadConfirmada:false}}},
        {...b,confirmacionesPEEC:{escalaRazonConfirmada:true}},{...b,criterioETa:{aplicabilidadConfirmada:false,justificacionAplicabilidad:'No'}}
    ])assert.throws(()=>validarSolicitud(otro),e=>e.esErrorCCE&&e.status===400);
    console.log('CORRECTO: solicitud estricta, confirmaciones, version y rechazo de insumos manuales.');
}
async function cargarFixture(M,T,x,ses){
    const tag=marca+'-'+x.procedimiento._id,proveedorId=oid();
    const crear=async(M,d)=>M.create([{...d,creadoPor:usuario}],{session:ses});
    await crear(M.ProveedorCCE_V2,{_id:proveedorId,nombre:x.ronda.nombreProveedor,codigo:tag});
    await crear(M.ProgramaCCE_V2,{_id:x.ronda.programaId,proveedorId,nombre:x.ronda.nombrePrograma,codigo:tag});
    await crear(M.ProcedimientoCCE_V2,x.procedimiento);
    await crear(M.RondaCCE_V2,{...x.ronda,codigo:tag,cerradoPor:x.ronda.estado==='cerrada'?usuario:null});
    await crear(M.MuestraCCE_V2,{...x.muestra,codigo:tag});
    await crear(M.InformeCCE_V2,{...x.informeVigente,codigo:tag});
    await crear(M.ResultadoCCE_V2,{...x.resultado,revisadoPor:usuario,enviadoPor:usuario,fechaLimiteEnvioRegistro:x.ronda.fechaLimiteEnvio,fueraPlazo:false});
    for(const e of x.especificaciones)await crear(T,{...e,autorizadoPor:usuario});
}
async function limpiar(cn,M,T,idsResultados){
    const modelos={...M,EspecificacionETaCCE_V2:T},ses=await cn.startSession();
    try{
        await ses.withTransaction(async()=>{
            // Base vacia al inicio. NO borrar si hay cualquier registro no perteneciente al ensayo.
            for(const [n,m] of Object.entries(modelos)){
                const filtro=n==='AuditoriaCCE_V2'?{usuarioUid:usuario}:{creadoPor:usuario};
                assert.equal(await m.countDocuments({$nor:[filtro]}).session(ses),0,'Datos ajenos: limpieza bloqueada.');
            }
            const E=M.EvaluacionCCE_V2,ef={creadoPor:usuario,resultadoId:{$in:idsResultados.map(i=>new mongoose.Types.ObjectId(i))}};
            const evaluaciones=await E.find(ef).select('_id').session(ses).lean();
            assert.equal(evaluaciones.length,await E.countDocuments({}).session(ses),'Evaluaciones fuera de identidad de prueba.');
            // Excepcion exclusiva del ensayo para retirar documentos ficticios inmutables.
            // Nunca un endpoint de borrado ni un metodo de negocio.
            if(evaluaciones.length){
                const res=await E.collection.deleteMany({...ef,_id:{$in:evaluaciones.map(e=>e._id)}},{session:ses});
                assert.equal(res.deletedCount,evaluaciones.length);
            }
            await M.AuditoriaCCE_V2.deleteMany({usuarioUid:usuario}).session(ses);
            for(const m of [T,M.InformeCCE_V2,M.ResultadoCCE_V2,M.MuestraCCE_V2,M.RondaCCE_V2,M.ProcedimientoCCE_V2,M.ProgramaCCE_V2,M.ProveedorCCE_V2])
                await m.deleteMany({creadoPor:usuario}).session(ses);
        });
        for(const m of Object.values(modelos))assert.equal(await m.countDocuments({}),0,'Base no vacia despues de limpieza.');
        console.log('LIMPIEZA FICTICIA VERIFICADA: 12 colecciones vacias.');
    }finally{await ses.endSession();}
}
async function persistencia(){
    let cn,M,T,permitido=false,server;
    const x=datosUnicos(),y=datosUnicos(true),ids=[x.resultado._id,y.resultado._id];
    const b=contenido(x),q=contenido(y);
    let lecturas=0,modo='ok';
    const lector={consultar:async(proc,sol,auth)=>{
        lecturas++;assert.equal(auth,'Bearer ficticio.prueba.token');
        assert.equal(String(proc._id),x.procedimiento._id);assert.equal(sol.periodo.fechaProcesamientoPEEC,'2026-11-11');
        if(modo==='error')throw Object.assign(new Error('CCI no disponible.'),{status:503,esErrorCCE:true});
        if(modo==='cambio'){
            // Solo fixture: cambia el estado documental externo a la operacion en curso.
            await M.RondaCCE_V2.updateOne({_id:x.ronda._id,creadoPor:usuario},{$set:{motivoCierreDocumental:'Cierre ficticio modificado'}});
        }
        const p=structuredClone(x.precisionCCI);
        if(modo==='faltante'){
            p.estado='no_evaluable_cci';p.estadisticos=null;p.motivos=['mediciones_insuficientes','jornadas_insuficientes'];
            p.mediciones=[];p.grupos=[];p.suficiencia=verificarSuficiencia({mediciones:0,jornadas:0},p.criterio);
        }
        if(modo==='periodo')p.periodo.fin='2026-11-09';
        return p;
    }};
    const s=crearServicioEvaluaciones(lector),auth='Bearer ficticio.prueba.token',crear=(body=b,id=x.resultado._id)=>s.crear(id,body,usuario,auth);
    try{
        cargarEntornoCCE_V2();cn=await db.conectarDBCCE_V2();assert.equal(cn.name,BASE_CCE_V2);
        M=obtenerModelosCompletosCCE_V2();T=obtenerModeloETaCCE_V2();
        for(const m of [...Object.values(M),T])assert.equal(await m.countDocuments({}),0,'Se requiere base de ensayos vacia.');
        assert.ok((await M.EvaluacionCCE_V2.collection.indexes()).some(i=>i.name==='evaluacion_resultado_version_unica'&&i.unique===true));
        permitido=true;
        console.log('MARCA EXCLUSIVA DEL ENSAYO:',marca,'| usuario ficticio:',usuario);
        const ses=await cn.startSession();try{await ses.withTransaction(async()=>{await cargarFixture(M,T,x,ses);await cargarFixture(M,T,y,ses);});}finally{await ses.endSession();}
        await no(()=>crear({...b,informeId:oid()}),409);
        await no(()=>crear({...b,informeVersion:2}),409);
        await no(()=>crear({...b,versionAnterior:1}),409);
        await no(()=>crear({...b,precisionCCI:{...b.precisionCCI,fin:'2026-11-11'}}),400);
        assert.equal(lecturas,0);
        modo='error';await no(()=>crear(),503);
        modo='periodo';await no(()=>crear(),502);
        modo='cambio';await no(()=>crear(),409);
        assert.equal(await M.EvaluacionCCE_V2.countDocuments({}),0);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({}),0);
        await M.RondaCCE_V2.updateOne({_id:x.ronda._id,creadoPor:usuario},{$set:{motivoCierreDocumental:x.ronda.motivoCierreDocumental}});
        console.log('CORRECTO: informe vigente, periodo derivado, falla CCI y cambio concurrente sin persistencia.');
        modo='ok';
        const e=await crear();assert.equal(e.estado,'evaluada');assert.equal(e.version,1);assert.equal(e.creadoPor,usuario);
        assert.ok(Math.abs(e.metricas.sigmaMetrico-2)<1e-10);assert.equal(e.evidencia.insumos.precisionCCI.mediciones.length,20);
        assert.equal(e.evidencia.autorizaUsoClinico,false);assert.equal(e.evidencia.motores.peec.peec.valorReportadoOriginal,'102');
        assert.equal((await s.consultar(String(e._id))).huellaEvidencia,e.huellaEvidencia);
        const h=await s.historial(x.resultado._id);assert.equal(h.versionActual,1);assert.equal(h.total,1);assert.ok(!('evidenciaJSON' in h.registros[0]));
        await no(()=>crear(),409);
        modo='faltante';
        const dos=await Promise.allSettled([crear({...b,versionAnterior:1,motivo:'Nueva version ficticia'}),
            crear({...b,versionAnterior:1,motivo:'Nueva version concurrente ficticia'})]);
        assert.equal(dos.filter(v=>v.status==='fulfilled').length,1);
        assert.equal(dos.filter(v=>v.status==='rejected'&&v.reason.esErrorCCE&&v.reason.status===409).length,1);
        const e2=dos.find(v=>v.status==='fulfilled').value;assert.equal(e2.version,2);
        assert.equal(String(e2.anteriorId),String(e._id));assert.equal(e2.metricas,null);assert.equal(e2.estado,'no_evaluable');
        assert.equal((await s.consultar(String(e._id))).huellaEvidencia,e.huellaEvidencia);
        const before=lecturas;
        const ec=await crear(q,y.resultado._id);assert.equal(ec.estado,'no_aplica_cualitativo');assert.equal(ec.metricas,null);assert.equal(lecturas,before);
        assert.equal((await s.listar({estado:'evaluada',limite:'1'})).total,1);
        assert.equal((await s.listar({resultadoId:x.resultado._id})).total,2);
        assert.equal((await s.historial(x.resultado._id,{limite:'1',pagina:'2'})).registros[0].version,1);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({entidad:'evaluacion',usuarioUid:usuario,accion:'registro_evaluacion_exploratoria'}),3);
        assert.equal((await M.RondaCCE_V2.findById(x.ronda._id).lean()).estado,'cerrada');
        await no(()=>s.consultar(oid()),404);await no(()=>s.listar({estado:'aprobado'}),400);
        console.log('CORRECTO: persistencia, solicitud concurrente, historial, consulta integra, cualitativo y auditoria transaccional.');
        const app=require('../serverCCE_V2').crearAppCCE_V2();
        server=await new Promise((resolve,reject)=>{const z=app.listen(0,'127.0.0.1',()=>resolve(z));z.once('error',reject);});
        const url='http://127.0.0.1:'+server.address().port+'/api/cce/v2/evaluaciones';
        for(const [ruta,metodo] of [[url,'GET'],[url+'/resultado/'+x.resultado._id,'GET'],[url+'/'+String(e._id),'GET'],[url+'/resultado/'+x.resultado._id,'POST']]){
            const resp=await fetch(ruta,{method:metodo});assert.equal(resp.status,401);await resp.json();
        }
        console.log('CORRECTO: cuatro rutas protegidas sin token.');
    }finally{
        try{if(server)await new Promise(resolve=>server.close(resolve));if(permitido)await limpiar(cn,M,T,ids);}
        finally{await db.cerrarDBCCE_V2();}
    }
}
async function main(){
    const args=process.argv.slice(2);assert.ok(!args.length||args.join(' ')==='--datos-ficticios');
    pruebaSolicitud();
    if(!args.length){console.log('PRUEBAS DE SOLICITUD APROBADAS. Sin red ni MongoDB.');return;}
    await persistencia();
    console.log('PRUEBAS DE SERVICIOS DE EVALUACION CCE V2 APROBADAS. Sin consultas ni escrituras en CCI.');
}
main().catch(e=>{console.error('PRUEBA DE SERVICIOS NO COMPLETADA:',e.name,e.codigo||e.code||'');if(e.esErrorCCE||e.name==='AssertionError'||e.name==='ValidationError')console.error(e.message);process.exitCode=1;});
