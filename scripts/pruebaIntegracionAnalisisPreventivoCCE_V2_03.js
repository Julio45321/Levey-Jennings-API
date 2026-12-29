'use strict';
// Exclusivamente CCE de integración. CCI y Firebase SIMULADOS, MongoDB real de pruebas.
// Elimina solamente los documentos identificados por esta ejecución y procedimiento ficticio.
const assert=require('node:assert/strict'),mongoose=require('mongoose'),{randomUUID}=require('node:crypto');
const {cargarEntornoCCE_V2}=require('../config/entornoCCE_V2'),db=require('../config/databaseCCE_V2'),{obtenerModelosCCE_V2}=require('../models/cceV2'),{obtenerModeloETaCCE_V2}=require('../models/cceV2/especificacionETa'),{obtenerModeloAnalisisPreventivo,exigirEstructura}=require('../models/cceV2/analisisPreventivo'),{crearServicio,crearRepoMongo}=require('../services/analisisPreventivosCCE_V2.service'),{crearPreventivo}=require('../services/preventivoCCE_V2.service');
const oid=()=>new mongoose.Types.ObjectId(),iso=d=>d.toISOString().slice(0,10);
(async()=>{
    assert.deepEqual(process.argv.slice(2),['--datos-ficticios'],'Se requiere --datos-ficticios');
    const usuario='prueba-analisis-'+randomUUID(),auth='FICTICIO',ident={ubicacionId:String(oid()),departamentoId:String(oid()),equipoId:String(oid()),analitoId:String(oid()),versionConfiguracionCCI:1,laboratorio:'FICTICIO',departamento:'FICTICIO',equipo:'FICTICIO',analito:'FICTICIO',numeroSerie:usuario,metodoCCI:'M FICTICIO',unidadCCI:'mg/dL'};
    let M,E,A,pid=null,creado=false;
    try{
        cargarEntornoCCE_V2();const cn=await db.conectarDBCCE_V2();assert.equal(cn.name,'cce_v2_integracion_test');
        M=obtenerModelosCCE_V2();E=obtenerModeloETaCCE_V2();A=obtenerModeloAnalisisPreventivo();await exigirEstructura(cn,A);
        for(const m of [M.ProcedimientoCCE_V2,E,A])assert.equal(await m.countDocuments({creadoPor:usuario}),0);
        creado=true;
        const p=await M.ProcedimientoCCE_V2.create({identidadCCI:ident,familiaId:oid(),version:1,metodologia:'M FICTICIO',matriz:'FICTICIA',tipoResultado:'cuantitativo',unidadMedida:'mg/dL',fechaInicioVigencia:new Date(Date.now()-60000),creadoPor:usuario});
        pid=String(p._id);
        const e=await E.create({procedimientoId:p._id,procedimientoVersion:1,version:1,unidadMedida:'mg/dL',fuente:{tipo:'otra',nombre:'FICTICIA',version:'prueba',referencia:'SOLO PRUEBA'},criterio:'Ficticio',justificacion:'Ficticio',tramos:[{tipo:'porcentual',porcentaje:10}],estado:'autorizada',creadoPor:usuario,autorizadoPor:usuario,motivoAutorizacion:'Ficticio',fechaInicioVigencia:new Date(Date.now()-60000)});
        const cfg={identidadCCI:ident,nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'},{nivelControl:'Nivel 3',tipoNivel:'alto'}]};
        const catalogo={configuracion:async(id,h)=>{assert.equal(id,ident.analitoId);assert.equal(h,auth);return cfg;}};
        const prev=crearPreventivo(catalogo,{consultar:async(pr,q)=>q.nivelControl==='Nivel 1'?{estado:'precision_observada_disponible',grupos:[{jornadas:10,loteControl:'FICTICIO',materiales:{control:{media:100,referencia:'R'}}}],estadisticos:{media:102,cvPorcentual:2,n:20},motivos:[],mediciones:[]}:{estado:'no_evaluable_cci',grupos:[],motivos:['sin_datos_del_nivel'],estadisticos:null,mediciones:[]}});
        const svc=crearServicio({catalogo,preventivo:prev,repo:crearRepoMongo()});
        const fecha=Date.now(),periodo={desde:iso(new Date(fecha-35*86400000)),hasta:iso(new Date(fecha-3*86400000)),fechaCorte:iso(new Date(fecha-2*86400000)),escala:'true',comparabilidad:'true',justificacion:'Solo prueba'};
        const niveles=[];for(const n of cfg.nivelesControl){const v=await prev.consultar(ident.analitoId,{nivelControl:n.nivelControl,...periodo},auth);niveles.push({nivelControl:n.nivelControl,huellaEvidencia:v.huellaEvidencia,referencia:n.nivelControl==='Nivel 1'?{valor:100,documento:'Certificado ficticio',confirmada:true}:null});}
        const body={procedimientoId:pid,procedimientoVersion:1,especificacionId:String(e._id),especificacionVersion:1,periodo,niveles,referenciaEvaluacion:'Ronda ficticia',declaracionPreInforme:true,confirmar:true};
        console.log('CCE DE PRUEBAS CONFIRMADO. LECTOR CCI Y AUTENTICACIÓN SIMULADOS.');
        const [v1,v2]=await Promise.all([svc.guardar(body,usuario,auth),svc.guardar(body,usuario,auth)]);
        assert.equal(v1._id,v2._id);assert.equal([v1,v2].filter(v=>v.reutilizado===false).length,1);assert.equal(v1.niveles[0].metricas.sigma,4);assert.equal(v1.niveles[1].metricas.sigma,null);
        const q=Object.fromEntries(['ubicacionId','departamentoId','equipoId','analitoId'].map(k=>[k,ident[k]])),h=await svc.listar(q);
        assert.equal(h.total,1);assert.equal(h.registros[0]._id,v1._id);assert.equal((await svc.detalle(v1._id)).evidencia.eta.porcentaje,10);
        await assert.rejects(svc.guardar({...body,especificacionVersion:2},usuario,auth),x=>x.status===409);
        await assert.rejects(A.updateOne({_id:v1._id},{$set:{creadoPor:'OTRO'}}),x=>x.status===409);
        await assert.rejects(A.deleteOne({_id:v1._id}),x=>x.status===409);
        assert.equal(await A.countDocuments({creadoPor:usuario}),1);
        console.log('CORRECTO: transacción, índice único, deduplicación concurrente, lectura, nivel pendiente e inmutabilidad.');
    }finally{
        try{
            if(creado){
                // Bypass de hooks de inmutabilidad exclusivamente para eliminar fixtures de esta prueba.
                if(pid){await A.collection.deleteMany({creadoPor:usuario,procedimientoId:new mongoose.Types.ObjectId(pid)});await E.deleteMany({creadoPor:usuario,procedimientoId:pid});}
                await M.ProcedimientoCCE_V2.deleteMany({creadoPor:usuario});
                for(const m of [A,E,M.ProcedimientoCCE_V2])assert.equal(await m.countDocuments({creadoPor:usuario}),0);
                console.log('LIMPIEZA: exclusivamente documentos ficticios de esta ejecución.');
            }
        }finally{await db.cerrarDBCCE_V2();}
    }
    console.log('PRUEBA INTEGRACIÓN ANÁLISIS PREVENTIVOS CCE V2 03 APROBADA. Solo CCE de pruebas.');
})().catch(e=>{console.error('PRUEBA DETENIDA:',e.name,e.esErrorCCE||e.name==='AssertionError'?e.message:'Valida la configuración de pruebas.');process.exitCode=1;});
