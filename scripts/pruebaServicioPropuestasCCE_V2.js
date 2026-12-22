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

const oid=()=>new mongoose.Types.ObjectId().toString();
const usuario='prueba-estrategias-'+randomUUID(),marca='FICTICIO-EST-'+randomUUID();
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
                const f=n==='AuditoriaCCE_V2'?{usuarioUid:usuario}:{creadoPor:usuario};
                assert.equal(await m.countDocuments({$nor:[f]}).session(ses),0,'Datos ajenos: limpieza bloqueada.');
            }
            const f={_id:{$in:ids.map(x=>new mongoose.Types.ObjectId(x))},creadoPor:usuario};
            const n=await M.EvaluacionCCE_V2.countDocuments(f).session(ses);
            assert.equal(n,await M.EvaluacionCCE_V2.countDocuments({}).session(ses),'Evaluacion ajena.');
            const a=await M.EvaluacionCCE_V2.collection.deleteMany(f,{session:ses});assert.equal(a.deletedCount,n);
            await M.AuditoriaCCE_V2.deleteMany({usuarioUid:usuario}).session(ses);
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
        permitido=true;console.log('MARCA EXCLUSIVA DEL ENSAYO:',marca,'| usuario ficticio:',usuario);
        await sembrar(cn,M,T,x,y,ids);
        const proc=x.procedimiento._id;
        const solicitud={evaluacionesIds:ids.slice(0,2),planificacion:{metodoSeleccion:'sigma',nivelesControl:['Nivel 1','Nivel 2'],justificacionSeleccion:'Ensayo de estrategia ficticia'}};
        const v=await servicio.previsualizar(proc,solicitud);
        assert.equal(v.plan.estado,'evidencia_para_revision_tecnica');
        assert.equal(await M.EstrategiaCCE_V2.countDocuments({}),0);
        const o=v.opcionesComunes[0];
        const cuerpo={...solicitud,confirmar:true,huellaPlan:v.huellaPlan,versionAnterior:0,
            seleccion:{reglas:o.reglas,numeroMediciones:o.numeroMediciones,referencia:'Tabla ficticia',justificacion:'Ensayo sin uso clinico'}};
        const r=await servicio.crear(proc,cuerpo,usuario);
        assert.equal(r.estado,'propuesta');assert.equal(r.version,1);
        assert.equal(r.autorizadoPor,null);assert.equal(r.aplicaReglasCCI,false);
        assert.equal((await servicio.consultar(String(r._id))).huellaPlanificacion,r.huellaPlanificacion);
        assert.equal((await servicio.listar({procedimientoId:proc})).total,1);
        await assert.rejects(servicio.crear(proc,cuerpo,usuario),e=>e.status===409);
        const v2=await servicio.previsualizar(proc,solicitud);
        const r2=await servicio.crear(proc,{...cuerpo,huellaPlan:v2.huellaPlan,versionAnterior:1},usuario);
        assert.equal(r2.version,2);assert.equal(String(r2.anteriorId),String(r._id));
        assert.equal(await M.EstrategiaCCE_V2.countDocuments({estado:'autorizada'}),0);
        // Nueva evaluacion invalida la vista anterior, aunque no tenga metricas.
        await M.EvaluacionCCE_V2.create({_id:ids[2],...crearDocumentoEvaluacionCCE({...y,precisionCCI:null},{
            version:2,anteriorId:ids[1],motivo:'Cambio ficticio',creadoPor:usuario,fechaCalculo:new Date('2026-11-24T12:00:00Z')})});
        await assert.rejects(servicio.previsualizar(proc,solicitud),e=>e.status===409);
        const v3=await servicio.previsualizar(proc,{...solicitud,evaluacionesIds:[ids[0],ids[2]]});
        assert.equal(v3.plan.estado,'requiere_revision_adicional');
        assert.equal(await M.EstrategiaCCE_V2.countDocuments({}),2);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({entidad:'estrategia',usuarioUid:usuario}),2);
        console.log('CORRECTO: previsualizacion sin escrituras, propuestas manuales versionadas, rechazo de fuentes obsoletas y auditoria transaccional.');
        const api=require('../serverCCE_V2').crearAppCCE_V2();
        server=await new Promise((res,rej)=>{const s=api.listen(0,'127.0.0.1',()=>res(s));s.once('error',rej);});
        const u='http://127.0.0.1:'+server.address().port+'/api/cce/v2/estrategias';
        for(const [segmento,method] of [['/','GET'],['/'+r._id,'GET'],['/procedimiento/'+proc+'/previsualizar','POST'],['/procedimiento/'+proc,'POST']]){
            const r=await fetch(u+segmento,{method});assert.equal(r.status,401);await r.json();
        }
        console.log('CORRECTO: cuatro rutas de estrategias protegidas sin token.');
    }finally{
        try{if(server)await new Promise(resolve=>server.close(resolve));if(permitido)await limpiar(cn,M,T,ids);}
        finally{await db.cerrarDBCCE_V2();}
    }
    console.log('PRUEBAS DE SERVICIO DE PROPUESTAS CCE V2 APROBADAS. Datos ficticios. Sin consulta ni escritura en CCI.');
}
main().catch(e=>{console.error('PRUEBA PROPUESTAS FALLIDA:',e.name,e.codigo||e.code||'');if(e.esErrorCCE||e.name==='AssertionError'||e.name==='ValidationError')console.error(e.message);process.exitCode=1;});
