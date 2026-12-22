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
const estrategias=require('../services/estrategiasCCE_V2.service');
const {crearServicioRevision}=require('../services/revisionEstrategiasCCE_V2.service');
const resumen=require('../services/resumenDesempenoCCE_V2.service');
const c=require('../services/comunesFlujoCCE_V2');

const oid=()=>new mongoose.Types.ObjectId().toString();
const usuario='prueba-resumen-'+randomUUID(),marca='FICTICIO-RES-'+randomUUID();
const responsable='prueba-responsable-'+randomUUID(),intruso='prueba-intruso-'+randomUUID();
const servicioPrueba=servicio.crearServicioAcciones(u=>p.exigirResponsable(u,{FIREBASE_DEMO_ALLOWED_UIDS:[usuario,responsable].join(',')}));
const verificador='prueba-verificador-'+randomUUID();
const envFicticio={FIREBASE_DEMO_ALLOWED_UIDS:[usuario,responsable,verificador,intruso].join(','),CCE_V2_ESTRATEGIA_AUTORIZADORES_UIDS:[verificador,responsable].join(',')};
const rev=crearServicioRevision(u=>politica.exigirAutorizador(u,envFicticio));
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
        permitido=true;console.log('MARCA EXCLUSIVA DEL ENSAYO:',marca,'| usuario ficticio:',usuario,'| responsable ficticio:',responsable,'| verificador ficticio:',verificador);
        await sembrar(cn,M,T,x,y,ids);
        const proc=x.procedimiento._id,periodo={desde:'2026-11-01',hasta:'2026-11-30'};
        const inicial=await resumen.resumen(proc,periodo);
        assert.equal(inicial.resumen.resultados,2);assert.equal(inicial.resumen.evaluaciones.evaluada,1);assert.equal(inicial.resumen.evaluaciones.sin_evaluacion,1);
        await M.EvaluacionCCE_V2.create({_id:ids[1],...crearDocumentoEvaluacionCCE(y,{version:1,anteriorId:null,motivo:'Evaluacion ficticia',creadoPor:usuario,fechaCalculo:new Date('2026-11-23T12:00:00Z')})});
        const solicitud={evaluacionesIds:ids.slice(0,2),planificacion:{metodoSeleccion:'sigma',nivelesControl:['Nivel 1','Nivel 2'],justificacionSeleccion:'Ensayo de estrategia ficticia'}};
        async function propuesta(){
            const v=await estrategias.previsualizar(proc,solicitud),o=v.opcionesComunes[0];
            return estrategias.crear(proc,{...solicitud,confirmar:true,huellaPlan:v.huellaPlan,versionAnterior:v.versionActual,
                seleccion:{reglas:o.reglas,numeroMediciones:o.numeroMediciones,referencia:'Tabla ficticia',justificacion:'Ensayo sin uso clinico'}},usuario);
        }
        const e=await propuesta(),eid=String(e._id),decision={confirmar:true,motivo:'Decision ficticia',version:e.version,huellaPlanificacion:e.huellaPlanificacion};
        await rev.enviarRevision(eid,decision,usuario);
        await rev.autorizar(eid,{...decision,sustituirId:null},verificador);
        await propuesta();
        const a=await servicioPrueba.abrir(x.resultado._id,{confirmar:true,motivo:'Caso ficticio',responsableUid:responsable,
            informeId:x.informeVigente._id,informeVersion:1,evaluacionId:ids[0]},usuario);
        const v1=await resumen.resumen(proc,periodo);
        assert.equal(v1.resumen.evaluaciones.evaluada,2);assert.equal(v1.resumen.comparacionETa.base,2);
        assert.equal(v1.resumen.estrategias.autorizada,1);assert.equal(v1.resumen.estrategias.propuesta,1);
        assert.equal(v1.estrategias.find(z=>z.estrategiaId===eid).evidenciaVigente,true);
        assert.equal(v1.resumen.acciones.abierta,1);assert.equal(v1.acciones[0].accionId,String(a._id));
        // Nueva version no evaluable: no debe recuperarse la antigua como vigente.
        await M.EvaluacionCCE_V2.create({_id:ids[2],...crearDocumentoEvaluacionCCE({...y,precisionCCI:null},{
            version:2,anteriorId:ids[1],motivo:'Nueva evaluacion ficticia',creadoPor:usuario,fechaCalculo:new Date('2026-11-24T12:00:00Z')})});
        const antes=await M.ProcedimientoCCE_V2.findById(proc).lean(),aud=await M.AuditoriaCCE_V2.countDocuments({});
        const v2=await resumen.resumen(proc,periodo),z=v2.resultados.find(t=>t.resultadoId===y.resultado._id);
        assert.equal(z.ultimaEvaluacion._id,ids[2]);assert.equal(z.versionesEvaluacion,2);assert.equal(z.estadoEvaluacion,'no_evaluable');assert.equal(z.metricas,null);
        assert.equal(v2.resumen.comparacionETa.base,1);
        assert.equal(v2.estrategias.find(t=>t.estrategiaId===eid).evidenciaVigente,false);
        assert.equal(v2.estrategias.find(t=>t.estrategiaId===eid).estado,'autorizada');
        const vacio=await resumen.resumen(proc,{desde:'2026-11-12',hasta:'2026-11-30'});
        assert.equal(vacio.resultados.length,0);assert.equal(vacio.acciones.length,0);assert.equal(vacio.estrategias.length,2);
        assert.equal((await M.ProcedimientoCCE_V2.findById(proc).lean()).__v,antes.__v);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({}),aud);
        assert.equal(await M.EvaluacionCCE_V2.countDocuments({}),3);
        console.log('CORRECTO: historia por procedimiento y fecha, recuentos, estrategia documental con evidencia desactualizada, acciones vinculadas y ausencia de escrituras.');
        const api=require('../serverCCE_V2').crearAppCCE_V2();
        server=await new Promise((res,rej)=>{const s=api.listen(0,'127.0.0.1',()=>res(s));s.once('error',rej);});
        const u='http://127.0.0.1:'+server.address().port+'/api/cce/v2/desempeno/procedimiento/'+proc+'?desde=2026-11-01&hasta=2026-11-30';
        const respuesta=await fetch(u);assert.equal(respuesta.status,401);await respuesta.json();
        console.log('CORRECTO: ruta de resumen protegida sin token.');
    }finally{
        try{if(server)await new Promise(resolve=>server.close(resolve));if(permitido)await limpiar(cn,M,T,ids);}
        finally{await db.cerrarDBCCE_V2();}
    }
    console.log('PRUEBAS DE RESUMEN DESEMPENO CCE V2 APROBADAS. Datos ficticios. Sin consulta ni escritura en CCI.');
}
main().catch(e=>{console.error('PRUEBA RESUMEN DESEMPENO FALLIDA:',e.name,e.codigo||e.code||'');if(e.esErrorCCE||e.name==='AssertionError'||e.name==='ValidationError')console.error(e.message);process.exitCode=1;});
