'use strict';
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const mongoose=require('mongoose');
const {caso}=require('./fixtures/graficasCCE_V2');
const {crearDocumentoEvaluacionCCE}=require('../utils/instantaneaEvaluacionCCE_V2');
const {cargarEntornoCCE_V2,BASE_CCE_V2}=require('../config/entornoCCE_V2');
const db=require('../config/databaseCCE_V2');
const {obtenerModelosCompletosCCE_V2}=require('../models/cceV2/registroCompleto');
const {obtenerModeloETaCCE_V2}=require('../models/cceV2/especificacionETa');
const servicio=require('../services/accionesCorrectivasCCE_V2.service');
const p=require('../utils/accionesCorrectivasCCE_V2');
const c=require('../services/comunesFlujoCCE_V2');

const oid=()=>new mongoose.Types.ObjectId().toString();
const usuario='prueba-acciones-'+randomUUID(),marca='FICTICIO-ACC-'+randomUUID();
const responsable='prueba-responsable-'+randomUUID(),intruso='prueba-intruso-'+randomUUID();
const servicioPrueba=servicio.crearServicioAcciones(u=>p.exigirResponsable(u,{FIREBASE_DEMO_ALLOWED_UIDS:[usuario,responsable].join(',')}));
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


        });
    }finally{await ses.endSession();}
}
async function limpiar(cn,M,T,ids){
    const ses=await cn.startSession();
    try{
        await ses.withTransaction(async()=>{
            for(const [n,m] of Object.entries({...M,T})){
                const f=n==='AuditoriaCCE_V2'?{usuarioUid:{$in:[usuario,responsable]}}:{creadoPor:usuario};
                assert.equal(await m.countDocuments({$nor:[f]}).session(ses),0,'Datos ajenos: limpieza bloqueada.');
            }
            const f={_id:{$in:ids.map(x=>new mongoose.Types.ObjectId(x))},creadoPor:usuario};
            const n=await M.EvaluacionCCE_V2.countDocuments(f).session(ses);
            assert.equal(n,await M.EvaluacionCCE_V2.countDocuments({}).session(ses),'Evaluacion ajena.');
            const a=await M.EvaluacionCCE_V2.collection.deleteMany(f,{session:ses});assert.equal(a.deletedCount,n);
            await M.AuditoriaCCE_V2.deleteMany({usuarioUid:{$in:[usuario,responsable]}}).session(ses);
            await M.AccionCorrectivaCCE_V2.deleteMany({creadoPor:usuario}).session(ses);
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
        permitido=true;console.log('MARCA EXCLUSIVA DEL ENSAYO:',marca,'| usuario ficticio:',usuario,'| responsable ficticio:',responsable);
        await sembrar(cn,M,T,x,y,ids);
        const resultadoId=x.resultado._id;
        const body={confirmar:true,motivo:'Resultado ficticio para investigacion',responsableUid:responsable,
            informeId:x.informeVigente._id,informeVersion:1,evaluacionId:ids[0]};
        await assert.rejects(servicioPrueba.abrir(resultadoId,{...body,evaluacionId:null},usuario),e=>e.status===409);
        await assert.rejects(servicioPrueba.abrir(resultadoId,{...body,responsableUid:intruso},usuario),e=>e.status===403);
        const intentos=await Promise.allSettled([servicioPrueba.abrir(resultadoId,body,usuario),servicioPrueba.abrir(resultadoId,body,usuario)]);
        if(intentos.every(i=>i.status==='rejected'))throw intentos[0].reason;
        assert.equal(intentos.filter(i=>i.status==='fulfilled').length,1);
        const a=intentos.find(i=>i.status==='fulfilled').value,aid=String(a._id);
        assert.equal(a.estado,'abierta');assert.equal(a.origen.evaluacion._id,ids[0]);
        const b=await servicioPrueba.abrir(y.resultado._id,{...body,informeId:y.informeVigente._id,evaluacionId:null},usuario);
        assert.equal(b.origen.evaluacion,null);
        assert.equal((await servicio.listar({procedimientoId:x.procedimiento._id,estado:'abierta'})).total,2);
        console.log('CORRECTO: apertura desde resultado revisado, evidencia vigente, responsable autorizado, sin evaluacion y duplicado concurrente.');
        const plan={confirmar:true,versionPlan:0,huellaOrigen:a.huellaOrigen,motivoEdicion:'Avance ficticio',investigacion:'Investigacion ficticia',causa:null,accion:null,fechaSeguimiento:null};
        await assert.rejects(servicioPrueba.guardarPlan(aid,plan,intruso),e=>e.status===403);
        const p1=await servicioPrueba.guardarPlan(aid,plan,responsable);
        assert.equal(p1.versionPlan,1);assert.equal(p1.historial.length,1);
        await assert.rejects(servicioPrueba.guardarPlan(aid,plan,responsable),e=>e.status===409);
        const hoy=c.dia(c.hoyLaboratorio()),p2=await servicioPrueba.guardarPlan(aid,{...plan,versionPlan:1,causa:'Causa ficticia documentada',accion:'Accion ficticia',fechaSeguimiento:hoy},usuario);
        assert.equal(p2.versionPlan,2);assert.equal(p2.eficacia,'pendiente');assert.equal(p2.estado,'abierta');
        assert.equal(p2.huellaOrigen,a.huellaOrigen);assert.equal(p2.historial[0].plan.causa,null);
        const detalle=await servicio.consultar(aid);assert.equal(detalle.historial.length,2);assert.equal(detalle.huellaPlan,p2.huellaPlan);
        const alterada=await M.AccionCorrectivaCCE_V2.findById(aid);alterada.causa='Modificacion fuera de historial';
        await assert.rejects(alterada.save(),e=>e.name==='ValidationError');
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({entidad:'accion_correctiva',usuarioUid:{$in:[usuario,responsable]}}),4);
        console.log('CORRECTO: plan parcial, dos versiones, fecha de calendario, conflicto de version, contenido protegido y cuatro eventos de auditoria.');
        const api=require('../serverCCE_V2').crearAppCCE_V2();
        server=await new Promise((res,rej)=>{const s=api.listen(0,'127.0.0.1',()=>res(s));s.once('error',rej);});
        const u='http://127.0.0.1:'+server.address().port+'/api/cce/v2/acciones-correctivas';
        for(const [segmento,method] of [['/','GET'],['/'+aid,'GET'],['/resultado/'+resultadoId,'POST'],['/'+aid+'/plan','POST']]){
            const r=await fetch(u+segmento,{method});assert.equal(r.status,401);await r.json();
        }
        console.log('CORRECTO: cuatro rutas de acciones correctivas protegidas sin token.');
    }finally{
        try{if(server)await new Promise(resolve=>server.close(resolve));if(permitido)await limpiar(cn,M,T,ids);}
        finally{await db.cerrarDBCCE_V2();}
    }
    console.log('PRUEBAS DE ACCIONES CORRECTIVAS CCE V2 APROBADAS. Datos ficticios. Sin consulta ni escritura en CCI.');
}
main().catch(e=>{console.error('PRUEBA ACCIONES CORRECTIVAS FALLIDA:',e.name,e.codigo||e.code||'');if(e.esErrorCCE||e.name==='AssertionError'||e.name==='ValidationError')console.error(e.message);process.exitCode=1;});
