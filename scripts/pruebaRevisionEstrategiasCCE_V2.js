'use strict';
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const mongoose=require('mongoose');
const {caso}=require('./fixtures/graficasCCE_V2');
const {crearDocumentoEvaluacionCCE}=require('../utils/instantaneaEvaluacionCCE_V2');
const {cargarEntornoCCE_V2,BASE_CCE_V2}=require('../config/entornoCCE_V2');
const db=require('../config/databaseCCE_V2');
const {obtenerModelosCompletosCCE_V2}=require('../models/cceV2/registroCompleto');
const {obtenerModeloETaCCE_V2}=require('../models/cceV2/especificacionETa');
const servicio=require('../services/estrategiasCCE_V2.service');
const politica=require('../utils/revisionEstrategiaCCE_V2');
const {crearServicioRevision}=require('../services/revisionEstrategiasCCE_V2.service');

const oid=()=>new mongoose.Types.ObjectId().toString();
const usuario='prueba-revision-'+randomUUID(),marca='FICTICIO-REV-'+randomUUID();
const revisor='prueba-revisor-'+randomUUID(),intruso='prueba-intruso-'+randomUUID();
const envFicticio={FIREBASE_DEMO_ALLOWED_UIDS:[usuario,revisor,intruso].join(','),CCE_V2_ESTRATEGIA_AUTORIZADORES_UIDS:[usuario,revisor].join(',')};
const revision=crearServicioRevision(u=>politica.exigirAutorizador(u,envFicticio));
const periodo={desde:'2026-11-01',hasta:'2026-11-30'};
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
async function sembrar(cn,M,T,x,y,ids){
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
            await crear(M.EvaluacionCCE_V2,{_id:ids[0],...crearDocumentoEvaluacionCCE(x,meta)});
            await crear(M.EvaluacionCCE_V2,{_id:ids[1],...crearDocumentoEvaluacionCCE(y,meta)});

        });
    }finally{await ses.endSession();}
}
async function limpiar(cn,M,T,ids){
    const ses=await cn.startSession();
    try{
        await ses.withTransaction(async()=>{
            for(const [n,m] of Object.entries({...M,T})){
                const f=n==='AuditoriaCCE_V2'?{usuarioUid:{$in:[usuario,revisor]}}:{creadoPor:usuario};
                assert.equal(await m.countDocuments({$nor:[f]}).session(ses),0,'Datos ajenos: limpieza bloqueada.');
            }
            const f={_id:{$in:ids.map(x=>new mongoose.Types.ObjectId(x))},creadoPor:usuario};
            const n=await M.EvaluacionCCE_V2.countDocuments(f).session(ses);
            assert.equal(n,await M.EvaluacionCCE_V2.countDocuments({}).session(ses),'Evaluacion ajena.');
            const a=await M.EvaluacionCCE_V2.collection.deleteMany(f,{session:ses});assert.equal(a.deletedCount,n);
            await M.AuditoriaCCE_V2.deleteMany({usuarioUid:{$in:[usuario,revisor]}}).session(ses);
            await M.EstrategiaCCE_V2.deleteMany({creadoPor:usuario}).session(ses);
            for(const m of [T,M.InformeCCE_V2,M.ResultadoCCE_V2,M.MuestraCCE_V2,M.RondaCCE_V2,M.ProcedimientoCCE_V2,M.ProgramaCCE_V2,M.ProveedorCCE_V2])
                await m.deleteMany({creadoPor:usuario}).session(ses);
        });
        for(const m of [...Object.values(M),T])assert.equal(await m.countDocuments({}),0,'Base no vacia.');
        console.log('LIMPIEZA FICTICIA VERIFICADA: 12 colecciones vacias.');
    }finally{await ses.endSession();}
}
async function main(){
    assert.equal(process.argv.slice(2).join(' '),'--datos-ficticios');
    let cn,M,T,server,permitido=false;
    const [x,y]=remap([caso(1,{meta:18}),caso(2,{meta:18},'Nivel 2')]);
    const ids=[oid(),oid(),oid()];
    for(const z of [x,y]){z.resultado.revisadoPor=usuario;z.ronda.cerradoPor=usuario;z.ronda.codigo=marca;z.especificaciones[0].autorizadoPor=usuario;}
    try{
        cargarEntornoCCE_V2();cn=await db.conectarDBCCE_V2();assert.equal(cn.name,BASE_CCE_V2);
        M=obtenerModelosCompletosCCE_V2();T=obtenerModeloETaCCE_V2();
        for(const m of [...Object.values(M),T])assert.equal(await m.countDocuments({}),0,'Se requiere base de pruebas vacia.');
        permitido=true;console.log('MARCA EXCLUSIVA DEL ENSAYO:',marca,'| usuario ficticio:',usuario,'| revisor ficticio:',revisor);
        await sembrar(cn,M,T,x,y,ids);
        const proc=x.procedimiento._id;
        const solicitud={evaluacionesIds:ids.slice(0,2),planificacion:{metodoSeleccion:'sigma',nivelesControl:['Nivel 1','Nivel 2'],justificacionSeleccion:'Ensayo de estrategia ficticia'}};
        async function nueva(){
            const v=await servicio.previsualizar(proc,solicitud),o=v.opcionesComunes[0];
            return servicio.crear(proc,{...solicitud,confirmar:true,huellaPlan:v.huellaPlan,versionAnterior:v.versionActual,
                seleccion:{reglas:o.reglas,numeroMediciones:o.numeroMediciones,referencia:'Tabla ficticia',justificacion:'Ensayo sin uso clinico'}},usuario);
        }
        const decision=r=>({confirmar:true,motivo:'Decision documental ficticia',version:r.version,huellaPlanificacion:r.huellaPlanificacion});
        const a=await nueva(),aId=String(a._id),da=decision(a);
        await assert.rejects(revision.autorizar(aId,{...da,sustituirId:null},revisor),e=>e.status===409);
        await assert.rejects(revision.enviarRevision(aId,da,intruso),e=>e.status===403);
        const ar=await revision.enviarRevision(aId,da,usuario);
        assert.equal(ar.estado,'en_revision');assert.equal(ar.solicitadoRevisionPor,usuario);
        await assert.rejects(revision.autorizar(aId,{...da,sustituirId:null},usuario),e=>e.status===403);
        await assert.rejects(revision.autorizar(aId,{...da,sustituirId:null},intruso),e=>e.status===403);
        const aa=await revision.autorizar(aId,{...da,sustituirId:null},revisor);
        assert.equal(aa.estado,'autorizada');assert.equal(aa.autorizadoPor,revisor);assert.equal(aa.aplicaReglasCCI,false);
        assert.equal(aa.huellaPlanificacion,a.huellaPlanificacion);
        const b=await nueva(),bId=String(b._id),dbb=decision(b);
        await revision.enviarRevision(bId,dbb,usuario);
        const dev=await revision.devolver(bId,dbb,revisor);
        assert.equal(dev.estado,'propuesta');assert.equal(dev.fechaSolicitudRevision,null);
        await revision.enviarRevision(bId,dbb,usuario);
        await assert.rejects(revision.autorizar(bId,{...dbb,sustituirId:null},revisor),e=>e.status===409);
        assert.equal((await servicio.consultar(aId)).estado,'autorizada');
        const intentos=await Promise.allSettled([revision.autorizar(bId,{...dbb,sustituirId:aId},revisor),revision.autorizar(bId,{...dbb,sustituirId:aId},revisor)]);
        if(intentos.every(i=>i.status==='rejected'))throw intentos[0].reason;
        assert.equal(intentos.filter(i=>i.status==='fulfilled').length,1);
        const hist=await servicio.consultar(aId),vigente=await servicio.consultar(bId);
        assert.equal(hist.estado,'sustituida');assert.equal(String(hist.sustituidaPorId),bId);
        assert.equal(vigente.estado,'autorizada');assert.equal(vigente.huellaPlanificacion,b.huellaPlanificacion);
        assert.equal(await M.EstrategiaCCE_V2.countDocuments({estado:'autorizada'}),1);
        const editada=await M.EstrategiaCCE_V2.findById(bId);editada.reglasPropuestas=['1-2.5s'];
        await assert.rejects(editada.save(),e=>e.name==='ValidationError');
        console.log('CORRECTO: revision, devolucion, prohibicion de autoautorizacion, sustitucion atomica, concurrencia y contenido inalterado.');
        const c=await nueva(),cId=String(c._id),dc=decision(c);
        await revision.enviarRevision(cId,dc,usuario);
        await M.EvaluacionCCE_V2.create({_id:ids[2],...crearDocumentoEvaluacionCCE({...y,precisionCCI:null},{
            version:2,anteriorId:ids[1],motivo:'Cambio ficticio',creadoPor:usuario,fechaCalculo:new Date('2026-11-24T12:00:00Z')})});
        await assert.rejects(revision.autorizar(cId,{...dc,sustituirId:bId},revisor),e=>e.status===409);
        assert.equal((await servicio.consultar(bId)).estado,'autorizada');
        assert.equal((await servicio.consultar(cId)).estado,'en_revision');
        await revision.devolver(cId,dc,revisor);
        assert.equal(await M.EstrategiaCCE_V2.countDocuments({estado:'autorizada'}),1);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({accion:'autorizacion_documental_estrategia',usuarioUid:revisor}),2);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({accion:'sustitucion_estrategia',usuarioUid:revisor}),1);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({accion:'devolucion_estrategia',usuarioUid:revisor}),2);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({entidad:'estrategia',usuarioUid:{$in:[usuario,revisor]}}),12);
        console.log('CORRECTO: cambio de evidencia bloquea autorizacion, conserva estrategia anterior y registra 12 eventos auditados.');
        const api=require('../serverCCE_V2').crearAppCCE_V2();
        server=await new Promise((res,rej)=>{const s=api.listen(0,'127.0.0.1',()=>res(s));s.once('error',rej);});
        const u='http://127.0.0.1:'+server.address().port+'/api/cce/v2/estrategias';
        for(const [segmento,method] of [['/permisos','GET'],['/'+aId+'/enviar-revision','POST'],['/'+aId+'/devolver','POST'],['/'+aId+'/autorizar','POST']]){
            const r=await fetch(u+segmento,{method});assert.equal(r.status,401);await r.json();
        }
        console.log('CORRECTO: cuatro nuevas rutas protegidas sin token.');
    }finally{
        try{if(server)await new Promise(resolve=>server.close(resolve));if(permitido)await limpiar(cn,M,T,ids);}
        finally{await db.cerrarDBCCE_V2();}
    }
    console.log('PRUEBAS DE REVISION Y AUTORIZACION CCE V2 APROBADAS. Datos ficticios. Sin consulta ni escritura en CCI.');
}
main().catch(e=>{console.error('PRUEBA REVISION FALLIDA:',e.name,e.codigo||e.code||'');if(e.esErrorCCE||e.name==='AssertionError'||e.name==='ValidationError')console.error(e.message);process.exitCode=1;});
