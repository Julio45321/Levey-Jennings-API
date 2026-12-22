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
const politica=require('../utils/revisionEstrategiaCCE_V2');
const {crearServicioSeguimiento}=require('../services/seguimientoAccionesCCE_V2.service');
const c=require('../services/comunesFlujoCCE_V2');

const oid=()=>new mongoose.Types.ObjectId().toString();
const usuario='prueba-seguimiento-'+randomUUID(),marca='FICTICIO-SEG-'+randomUUID();
const responsable='prueba-responsable-'+randomUUID(),intruso='prueba-intruso-'+randomUUID();
const servicioPrueba=servicio.crearServicioAcciones(u=>p.exigirResponsable(u,{FIREBASE_DEMO_ALLOWED_UIDS:[usuario,responsable].join(',')}));
const verificador='prueba-verificador-'+randomUUID();
const envFicticio={FIREBASE_DEMO_ALLOWED_UIDS:[usuario,responsable,verificador,intruso].join(','),CCE_V2_ESTRATEGIA_AUTORIZADORES_UIDS:[verificador,responsable].join(',')};
const seg=crearServicioSeguimiento(u=>politica.exigirAutorizador(u,envFicticio));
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
                const f=n==='AuditoriaCCE_V2'?{usuarioUid:{$in:[usuario,responsable,verificador]}}:{creadoPor:usuario};
                assert.equal(await m.countDocuments({$nor:[f]}).session(ses),0,'Datos ajenos: limpieza bloqueada.');
            }
            const f={_id:{$in:ids.map(x=>new mongoose.Types.ObjectId(x))},creadoPor:usuario};
            const n=await M.EvaluacionCCE_V2.countDocuments(f).session(ses);
            assert.equal(n,await M.EvaluacionCCE_V2.countDocuments({}).session(ses),'Evaluacion ajena.');
            const a=await M.EvaluacionCCE_V2.collection.deleteMany(f,{session:ses});assert.equal(a.deletedCount,n);
            await M.AuditoriaCCE_V2.deleteMany({usuarioUid:{$in:[usuario,responsable,verificador]}}).session(ses);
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
        permitido=true;console.log('MARCA EXCLUSIVA DEL ENSAYO:',marca,'| usuario ficticio:',usuario,'| responsable ficticio:',responsable,'| verificador ficticio:',verificador);
        await sembrar(cn,M,T,x,y,ids);
        const resultadoId=x.resultado._id;
        const body={confirmar:true,motivo:'Resultado ficticio para seguimiento',responsableUid:responsable,informeId:x.informeVigente._id,informeVersion:1,evaluacionId:ids[0]};
        let a=await servicioPrueba.abrir(resultadoId,body,usuario);
        const aid=String(a._id),hoy=c.dia(c.hoyLaboratorio());
        const plan={confirmar:true,versionPlan:0,huellaOrigen:a.huellaOrigen,motivoEdicion:'Plan ficticio',investigacion:'Investigacion ficticia',causa:'Causa ficticia',accion:'Accion ficticia',fechaSeguimiento:hoy};
        a=await servicioPrueba.guardarPlan(aid,{...plan,causa:null},responsable);
        const req=(extra={})=>({confirmar:true,versionPlan:a.versionPlan,huellaPlan:a.huellaPlan,versionSeguimiento:a.versionSeguimiento,huellaSeguimiento:a.huellaSeguimiento,motivo:'Decision ficticia',...extra});
        await assert.rejects(seg.registrar(aid,'inicio',req(),responsable),e=>e.status===409);
        a=await servicioPrueba.guardarPlan(aid,{...plan,versionPlan:1},responsable);
        a=await seg.registrar(aid,'inicio',req(),responsable);
        assert.equal(a.estado,'en_seguimiento');
        const ejecucion={fechaEjecucion:hoy,evidenciaEjecucion:'Constancia ficticia',referenciaEvidencia:'Folio ficticio'};
        const verificacion={eficacia:'no_eficaz',criterioEficacia:'Criterio ficticio',evidenciaEficacia:'No eficaz ficticio',referenciaEvidencia:'Folio ficticio'};
        await assert.rejects(seg.registrar(aid,'verificacion',req(verificacion),verificador),e=>e.status===409);
        const reqEj=req(ejecucion);a=await seg.registrar(aid,'ejecucion',reqEj,responsable);
        await assert.rejects(seg.registrar(aid,'ejecucion',reqEj,responsable),e=>e.status===409);
        await assert.rejects(seg.registrar(aid,'verificacion',req(verificacion),responsable),e=>e.status===403);
        await assert.rejects(seg.registrar(aid,'verificacion',req(verificacion),intruso),e=>e.status===403);
        a=await seg.registrar(aid,'verificacion',req(verificacion),verificador);
        assert.equal(a.eficacia,'no_eficaz');
        await assert.rejects(seg.registrar(aid,'cierre',req(),verificador),e=>e.status===409);
        a=await seg.registrar(aid,'replanificacion',req(),responsable);
        assert.equal(a.estado,'abierta');assert.equal(a.eficacia,'pendiente');
        await assert.rejects(seg.registrar(aid,'inicio',req(),responsable),e=>e.status===409);
        a=await servicioPrueba.guardarPlan(aid,{...plan,versionPlan:2,accion:'Nuevo plan ficticio'},responsable);
        a=await seg.registrar(aid,'inicio',req(),responsable);
        a=await seg.registrar(aid,'ejecucion',req(ejecucion),responsable);
        a=await seg.registrar(aid,'verificacion',req({...verificacion,eficacia:'eficaz',evidenciaEficacia:'Eficacia ficticia'}),verificador);
        const cierre=req(),intentos=await Promise.allSettled([seg.registrar(aid,'cierre',cierre,verificador),seg.registrar(aid,'cierre',cierre,verificador)]);
        if(intentos.every(i=>i.status==='rejected'))throw intentos[0].reason;
        assert.equal(intentos.filter(i=>i.status==='fulfilled').length,1);
        a=await servicio.consultar(aid);
        assert.equal(a.estado,'cerrada');assert.equal(a.eficacia,'eficaz');assert.equal(a.cerradoPor,verificador);
        assert.equal(a.seguimiento.historialSeguimiento.length,8);
        assert.equal(a.seguimiento.historialSeguimiento[2].contenido.eficacia,'no_eficaz');
        await assert.rejects(servicioPrueba.guardarPlan(aid,{...plan,versionPlan:3},responsable),e=>e.status===409);
        const alterada=await M.AccionCorrectivaCCE_V2.findById(aid);alterada.evidenciaEficacia='Cambio fuera del historial';
        await assert.rejects(alterada.save(),e=>e.name==='ValidationError');
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({entidad:'accion_correctiva',usuarioUid:{$in:[usuario,responsable,verificador]}}),12);
        assert.equal((await servicio.listar({estado:'cerrada'})).total,1);
        console.log('CORRECTO: plan completo, ejecucion, permisos, verificacion no eficaz, replanificacion y cierre con eficacia.');
        console.log('CORRECTO: concurrencia, historial de dos ciclos, bloqueo de modificaciones posteriores y 12 eventos de auditoria.');
        const api=require('../serverCCE_V2').crearAppCCE_V2();
        server=await new Promise((res,rej)=>{const s=api.listen(0,'127.0.0.1',()=>res(s));s.once('error',rej);});
        const u='http://127.0.0.1:'+server.address().port+'/api/cce/v2/acciones-correctivas';
        for(const ruta of ['iniciar-seguimiento','ejecucion','verificar-eficacia','replanificar','cerrar']){
            const r=await fetch(u+'/'+aid+'/'+ruta,{method:'POST'});assert.equal(r.status,401);await r.json();
        }
        console.log('CORRECTO: cinco rutas de seguimiento protegidas sin token.');
    }finally{
        try{if(server)await new Promise(resolve=>server.close(resolve));if(permitido)await limpiar(cn,M,T,ids);}
        finally{await db.cerrarDBCCE_V2();}
    }
    console.log('PRUEBAS DE SEGUIMIENTO Y CIERRE ACCIONES CCE V2 APROBADAS. Datos ficticios. Sin consulta ni escritura en CCI.');
}
main().catch(e=>{console.error('PRUEBA SEGUIMIENTO ACCIONES FALLIDA:',e.name,e.codigo||e.code||'');if(e.esErrorCCE||e.name==='AssertionError'||e.name==='ValidationError')console.error(e.message);process.exitCode=1;});
