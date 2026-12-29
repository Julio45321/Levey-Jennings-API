'use strict';
// CCE de integración exclusivamente. Autenticación y lector CCI simulados.
// Ninguna conexión CCI ni Firebase; limpiar sólo fixtures exclusivos de esta ejecución.
const assert=require('node:assert/strict'),mongoose=require('mongoose'),{randomUUID}=require('node:crypto');
const {cargarEntornoCCE_V2}=require('../config/entornoCCE_V2'),db=require('../config/databaseCCE_V2');
const {obtenerModelosCCE_V2}=require('../models/cceV2'),{obtenerModeloETaCCE_V2}=require('../models/cceV2/especificacionETa');
const {obtenerModeloAnalisisPreventivo,exigirEstructura:exigirA}=require('../models/cceV2/analisisPreventivo'),{obtenerModeloRegistroPACAL,exigirEstructura}=require('../models/cceV2/registroPACAL');
const {crearServicio:crearA,crearRepoMongo:repoA}=require('../services/analisisPreventivosCCE_V2.service'),{crearPreventivo}=require('../services/preventivoCCE_V2.service');
const {crearServicio,crearRepoMongo}=require('../services/registrosPACALCCE_V2.service'),U=require('../utils/registroPACALCCE_V2');
const oid=()=>new mongoose.Types.ObjectId(),dias=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
(async()=>{
    assert.deepEqual(process.argv.slice(2),['--datos-ficticios'],'Se requiere --datos-ficticios.');
    const uid='prueba-pacal04-'+randomUUID(),auth='FICTICIO',ctx={ubicacionId:String(oid()),departamentoId:String(oid()),equipoId:String(oid()),analitoId:String(oid())};
    const ident={...ctx,versionConfiguracionCCI:1,laboratorio:'FICTICIO',departamento:'FICTICIO',equipo:'FICTICIO',analito:'FICTICIO',numeroSerie:uid,metodoCCI:'M FICTICIO',unidadCCI:'mg/dL'};
    let M,E,A,R,pid=null,creado=false;
    try{
        cargarEntornoCCE_V2();const cn=await db.conectarDBCCE_V2();assert.equal(cn.name,'cce_v2_integracion_test');assert.equal(cn.db.databaseName,'cce_v2_integracion_test');
        M=obtenerModelosCCE_V2();E=obtenerModeloETaCCE_V2();A=obtenerModeloAnalisisPreventivo();R=obtenerModeloRegistroPACAL();
        await exigirA(cn,A);await exigirEstructura(cn,R);
        for(const m of [M.ProcedimientoCCE_V2,E,A,R])assert.equal(await m.countDocuments({creadoPor:uid}),0);
        creado=true;console.log('CCE DE PRUEBAS CONFIRMADO. CCI Y FIREBASE SIMULADOS.');
        const p=await M.ProcedimientoCCE_V2.create({identidadCCI:ident,familiaId:oid(),version:1,metodologia:'M FICTICIO',matriz:'FICTICIA',tipoResultado:'cuantitativo',unidadMedida:'mg/dL',fechaInicioVigencia:new Date(Date.now()-60000),creadoPor:uid});pid=String(p._id);
        const e=await E.create({procedimientoId:p._id,procedimientoVersion:1,version:1,unidadMedida:'mg/dL',fuente:{tipo:'otra',nombre:'FICTICIA',version:'prueba',referencia:'SOLO PRUEBA'},criterio:'Ficticio',justificacion:'Ficticio',tramos:[{tipo:'porcentual',porcentaje:10}],estado:'autorizada',creadoPor:uid,autorizadoPor:uid,motivoAutorizacion:'Ficticio',fechaInicioVigencia:new Date(Date.now()-60000)});
        const cfg={identidadCCI:ident,nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'}]},catalogo={configuracion:async(id,h)=>{assert.equal(id,ctx.analitoId);assert.equal(h,auth);return cfg;},identidad:async(id,h)=>{assert.equal(id,ctx.analitoId);assert.equal(h,auth);return ident;}};
        const prev=crearPreventivo(catalogo,{consultar:async()=>({estado:'precision_observada_disponible',grupos:[{jornadas:12,loteControl:'FICTICIO',materiales:{control:{media:100,referencia:'R'}}}],estadisticos:{media:100,cvPorcentual:2.2067,n:24},motivos:[],mediciones:[]})});
        const sa=crearA({catalogo,preventivo:prev,repo:repoA()}),hoy=U.hoy(new Date()),periodo={desde:dias(hoy,-22),hasta:dias(hoy,-1),fechaCorte:hoy,escala:'true',comparabilidad:'true',justificacion:'Solo prueba ficticia'};
        const v=await prev.consultar(ctx.analitoId,{...periodo,nivelControl:'Nivel 1'},auth);
        const a=await sa.guardar({procedimientoId:pid,procedimientoVersion:1,especificacionId:String(e._id),especificacionVersion:1,periodo,niveles:[{nivelControl:'Nivel 1',huellaEvidencia:v.huellaEvidencia,referencia:{valor:101,documento:'FICTICIO',confirmada:true}}],referenciaEvaluacion:'RONDA FICTICIA',declaracionPreInforme:true,confirmar:true},uid,auth);
        const original=await A.findById(a._id).lean(),svc=crearServicio({repo:crearRepoMongo(),catalogo});
        const b={contexto:ctx,procedimientoId:pid,procedimientoVersion:1,analisisId:a._id,ronda:'RONDA FICTICIA',muestra:'M-01',fechaProcesamiento:hoy,fechaEnvio:hoy,resultadoEnviado:'105.0',unidad:'mg/dL',observaciones:null,confirmar:true};
        const [r1,r2]=await Promise.all([svc.guardarEnvio(b,uid,auth),svc.guardarEnvio(b,uid,auth)]);
        assert.equal(r1.envio._id,r2.envio._id);assert.equal([r1,r2].filter(r=>!r.reutilizado).length,1);assert.equal(await R.countDocuments({creadoPor:uid,tipo:'envio'}),1);
        const eid=r1.envio._id;
        await assert.rejects(svc.guardarEnvio({...b,resultadoEnviado:'999'},uid,auth),x=>x.status===409);
        const q={contexto:ctx,anteriorId:null,codigoInforme:'IF-FICTICIO',fechaRecepcion:hoy,documento:'DOCUMENTO FICTICIO',unidad:'mg/dL',resultadoLaboratorio:'105.0',valorAsignado:'100.0',desviacionProveedor:'2.5',zProveedor:'2.0',pivProveedor:'32',clasificacionProveedor:'FICTICIO',criterioProveedor:null,observaciones:null,motivoCorreccion:null,confirmar:true};
        const [i1,i2]=await Promise.all([svc.guardarInforme(eid,q,uid),svc.guardarInforme(eid,q,uid)]);
        assert.equal(i1.informe._id,i2.informe._id);assert.equal([i1,i2].filter(r=>!r.reutilizado).length,1);
        assert.equal(i1.informe.comparacion.diferenciaPorcentual,5);assert.equal(i1.informe.comparacion.zCalculado,2);
        const i3=await svc.guardarInforme(eid,{...q,anteriorId:i1.informe._id,valorAsignado:'102.0',motivoCorreccion:'FICTICIO'},uid);assert.equal(i3.informe.version,2);
        const hist=await svc.listar(ctx),det=await svc.detalle(eid,ctx);
        assert.equal(hist.total,1);assert.equal(hist.registros[0].informe.version,2);assert.equal(det.informes.length,2);assert.equal(det.informes[0].datos.valorAsignado.original,'100.0');
        assert.equal(det.envio.analisis.huellaContenido,a.huellaContenido);assert.deepEqual(await A.findById(a._id).lean(),original);
        await assert.rejects(R.updateOne({_id:eid},{$set:{creadoPor:'OTRO'}}),x=>x.status===409);
        await assert.rejects(R.deleteOne({_id:eid}),x=>x.status===409);
        assert.equal(await R.countDocuments({creadoPor:uid}),3);
        console.log('CORRECTO: índice único, concurrencia envío/informe, vínculo inmutable, corrección versionada, contraste e historial.');
    }finally{
        try{
            if(creado){
                // Exclusivamente IDs y autoría ficticios de esta ejecución.
                const oidctx=Object.fromEntries(Object.entries(ctx).map(([k,v])=>[k,new mongoose.Types.ObjectId(v)]));
                await R.collection.deleteMany({...oidctx,creadoPor:uid});
                if(pid){await A.collection.deleteMany({creadoPor:uid,procedimientoId:new mongoose.Types.ObjectId(pid)});await E.deleteMany({creadoPor:uid,procedimientoId:pid});}
                await M.ProcedimientoCCE_V2.deleteMany({creadoPor:uid});
                for(const m of [R,A,E,M.ProcedimientoCCE_V2])assert.equal(await m.countDocuments({creadoPor:uid}),0);
                console.log('LIMPIEZA: exclusivamente documentos ficticios de esta ejecución.');
            }
        }finally{await db.cerrarDBCCE_V2();}
    }
    console.log('PRUEBA INTEGRACIÓN REGISTROS PACAL CCE V2 04 APROBADA. Solo CCE de pruebas.');
})().catch(e=>{console.error('PRUEBA DETENIDA:',e.name,e.esErrorCCE||e.name==='AssertionError'?e.message:'Valida la configuración de pruebas.');process.exitCode=1;});
