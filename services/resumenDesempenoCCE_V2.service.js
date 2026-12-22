'use strict';
const c=require('./comunesFlujoCCE_V2'),u=require('../utils/resumenDesempenoCCE_V2');
const {obtenerConexionCCE_V2}=require('../config/databaseCCE_V2');
const {obtenerModelosCompletosCCE_V2}=require('../models/cceV2/registroCompleto');
const g=require('../utils/datosGraficasCCE_V2'),p=require('../utils/propuestasEstrategiaCCE_V2'),r=require('../utils/revisionEstrategiaCCE_V2');
const {verificarSeguimiento}=require('../utils/seguimientoAccionesCCE_V2');
const {fuentes}=require('./estrategiasCCE_V2.service');
const exigir=(x,s,m)=>{if(!x)throw c.error(s,m);};
const igual=(a,b)=>String(a)===String(b);
const valor=v=>v instanceof Date?v.toISOString():v&&v._bsontype==='ObjectId'?String(v):v??null;
const tomar=(o,ks)=>Object.fromEntries(ks.map(k=>[k,valor(o[k])]));
const porId=(M,id,s)=>M.findById(id).session(s).lean();
const filaCampos=['tipoResultado','unidadMedida','valorAsignado','desviacionEstandarPEEC','puntajeZProveedor','resultadoEsperado','clasificacionProveedor','criterioProveedor'];
async function leer(fn){
    const ses=await obtenerConexionCCE_V2().startSession();
    try{let out;await ses.withTransaction(async()=>{out=await fn(obtenerModelosCompletosCCE_V2(),ses);});return out;}
    finally{await ses.endSession();}
}
async function filasResultados(M,s,q,periodo){
    const rs=await M.ResultadoCCE_V2.find({procedimientoId:q._id,fechaProcesamiento:{$gte:c.fechaCalendario(periodo.desde),$lte:c.fechaCalendario(periodo.hasta)}})
        .sort({fechaProcesamiento:1,_id:1}).limit(u.MAX_RESULTADOS+1).session(s).lean();
    exigir(rs.length<=u.MAX_RESULTADOS,422,'Reduzca el periodo: mas de 120 resultados. No se truncaron registros.');
    const E=M.EvaluacionCCE_V2;
    const latest=await E.aggregate([{$match:{resultadoId:{$in:rs.map(x=>x._id)}}},{$project:{resultadoId:1,version:1}},{$sort:{resultadoId:1,version:-1}},
        {$group:{_id:'$resultadoId',evaluacionId:{$first:'$_id'},version:{$first:'$version'},versiones:{$sum:1}}}]).session(s);
    const mapa=new Map(latest.map(x=>[String(x._id),x])),salida=[],identidad=g.identidadProcedimiento(q);
    for(const x of rs){
        const m=await porId(M.MuestraCCE_V2,x.muestraId,s),a=m&&await porId(M.RondaCCE_V2,m.rondaId,s);
        exigir(m&&a&&m.estado==='activa'&&igual(x.familiaProcedimientoId,q.familiaId)&&x.procedimientoVersion===q.version&&
            x.tipoResultado===q.tipoResultado&&x.unidadMedida===q.unidadMedida,409,'Resultado o muestra incompatible.');
        let informe=null,fila=null;
        if(x.informeId){
            const i=await porId(M.InformeCCE_V2,x.informeId,s);
            exigir(i&&igual(i.rondaId,a._id)&&i.version===x.informeVersion,409,'Informe de resultado incompatible.');
            const ultimo=await M.InformeCCE_V2.findOne({rondaId:a._id,codigo:i.codigo}).collation({locale:'es',strength:2}).sort({version:-1}).select('_id version').session(s).lean();
            exigir(ultimo&&igual(ultimo._id,i._id)&&ultimo.version===i.version,409,'Resultado vinculado a informe obsoleto.');
            fila=i.filas.find(f=>igual(f.resultadoId,x._id));exigir(fila&&filaCampos.every(k=>valor(fila[k])===valor(x[k])),409,'Fila del informe incompatible.');
            informe=tomar(i,['_id','codigo','version','fechaRecepcion','origen','referenciaDocumento']);
        }else exigir(!['informe_recibido','revisado'].includes(x.estado),409,'Falta informe del resultado.');
        const l=mapa.get(String(x._id));
        const f={resultadoId:String(x._id),procedimientoId:String(q._id),fechaProcesamiento:c.dia(x.fechaProcesamiento),estadoResultado:x.estado,fueraPlazo:x.fueraPlazo??null,
            muestra:tomar(m,['_id','codigo','matriz']),ronda:tomar(a,['_id','codigo','periodo','nombreProveedor','nombrePrograma','estado']),
            resultado:tomar(x,['tipoResultado','unidadMedida','valorReportado','valorReportadoOriginal','resultadoReportado','fechaEnvio','fechaRevision','revisadoPor']),
            informe,datosProveedor:fila?tomar(fila,[...filaCampos,'valorAsignadoOriginal','desviacionEstandarPEECOriginal','puntajeZProveedorOriginal']):null,
            estadoEvaluacion:x.estado==='revisado'?'sin_evaluacion':'no_revisado',versionesEvaluacion:l?.versiones??0,ultimaEvaluacion:null,metricas:null,
            nivelControl:null,especificacionETa:null,decimales:null,motivos:[]};
        if(l){
            const d=await porId(E,l.evaluacionId,s);
            exigir(d&&d.version===l.version&&l.versiones===l.version&&igual(d.resultadoId,x._id),409,'Evaluacion no encontrada.');
            const ex=g.extraerPuntoGraficaCCE(d),snap=JSON.parse(d.evidenciaJSON); // extraer verifica y reproduce la instantanea.
            exigir(Object.keys(ex.procedimiento).every(k=>ex.procedimiento[k]===identidad[k]),409,'Evaluacion de otro procedimiento.');
            f.ultimaEvaluacion=tomar(d,['_id','version','estado','fechaCalculo','informeId','informeVersion','huellaEvidencia']);
            const vigente=x.estado==='revisado'&&informe&&igual(d.informeId,informe._id)&&d.informeVersion===informe.version&&
                Object.keys(snap.insumos.resultado).every(k=>valor(x[k])===valor(snap.insumos.resultado[k]))&&fila&&
                Object.keys(snap.insumos.informeVigente.filas[0]).every(k=>valor(fila[k])===valor(snap.insumos.informeVigente.filas[0][k]));
            if(vigente){
                const z=ex.punto;f.estadoEvaluacion=z.estado;f.metricas=z.metricas;f.nivelControl=z.nivelControl;f.especificacionETa=z.especificacionETa;f.decimales=z.decimales;f.motivos=z.motivos;
            }else{f.estadoEvaluacion='evaluacion_desactualizada';f.motivos=['revisar_nueva_version_de_evidencia'];}
        }
        salida.push(f);
    }
    return {salida,ids:rs.map(x=>x._id)};
}
async function filasEstrategias(M,s,q){
    const E=M.EstrategiaCCE_V2,salida=[];
    const cursor=E.find({procedimientoId:q._id}).sort({version:1}).limit(u.MAX_ESTRATEGIAS+1).session(s).lean().cursor({batchSize:5});
    try{for await(const e of cursor){
        exigir(salida.length<u.MAX_ESTRATEGIAS,422,'Historial de estrategias excede 500 versiones.');
        const a=p.verificarPropuesta(e);r.validarEstadoDocumental(e);
        exigir(e.version===salida.length+1&&(salida.length?igual(e.anteriorId,salida.at(-1).estrategiaId):e.anteriorId==null),409,'Cadena de estrategias incompatible.');
        const f={estrategiaId:String(e._id),procedimientoId:String(q._id),...tomar(e,['version','estado','metodoSeleccion','numeroMediciones','creadoPor','createdAt','fechaAutorizacion','autorizadoPor','fechaSustitucion','sustituidaPorId','huellaPlanificacion']),
            reglas:e.reglasPropuestas,nivelesControl:a.vista.plan.solicitud.nivelesControl,evidenciaVigente:null};
        if(e.estado==='autorizada'){
            // No confundir autorizacion historica con evidencia vigente. Verificar
            // referencias incluso si estan fuera del intervalo PEEC seleccionado.
            const sol=a.vista.plan.solicitud;
            const solicitud=p.validarSolicitud({evaluacionesIds:e.evaluacionesIds.map(String),planificacion:{metodoSeleccion:sol.metodoSeleccion,nivelesControl:sol.nivelesControl,
                justificacionSeleccion:sol.justificacionSeleccion,considerarAQA50:sol.considerarAQA50,justificacionAQA50:sol.justificacionAQA50}});
            try{const v=await fuentes(M,s,String(q._id),solicitud,false);f.evidenciaVigente=p.vista(v.vista.plan,a.vista.versionActual).huellaPlan===a.vista.huellaPlan;}
            catch(err){if(err.esErrorCCE&&err.status===409)f.evidenciaVigente=false;else throw err;}
        }
        salida.push(f);
    }}finally{await cursor.close();}
    return salida;
}
async function filasAcciones(M,s,q,ids,resultados){
    const salida=[],map=new Map(resultados.map(x=>[x.resultadoId,x]));
    const cursor=M.AccionCorrectivaCCE_V2.find({resultadoId:{$in:ids}}).sort({fechaApertura:1,_id:1}).limit(u.MAX_ACCIONES+1).session(s).lean().cursor({batchSize:5});
    try{for await(const a of cursor){
        exigir(salida.length<u.MAX_ACCIONES,422,'Demasiadas acciones. Reduzca el periodo.');
        exigir(igual(a.procedimientoId,q._id),409,'Accion vinculada a otro procedimiento.');
        const seguimiento=verificarSeguimiento(a),origen=JSON.parse(a.origenJSON),actual=map.get(String(a.resultadoId));
        salida.push({accionId:String(a._id),procedimientoId:String(q._id),resultadoId:String(a.resultadoId),...tomar(a,['estado','eficacia','responsableUid','fechaApertura','fechaCierre','versionPlan','versionSeguimiento','huellaOrigen']),
            fechaSeguimiento:a.fechaSeguimiento?c.dia(a.fechaSeguimiento):null,huellaPlan:seguimiento.huellaPlan,huellaSeguimiento:seguimiento.huellaSeguimiento,
            origenCoincideInformeActual:actual.informe!==null&&igual(actual.informe._id,origen.informe._id)&&actual.informe.version===origen.informe.version});
    }}finally{await cursor.close();}
    return salida;
}
async function resumen(id,filtros){
    id=c.id(id);const periodo=u.validarFiltro(filtros),hoy=c.dia(c.hoyLaboratorio());
    return leer(async(M,s)=>{
        const q=await porId(M.ProcedimientoCCE_V2,id,s);exigir(q,404,'Procedimiento no encontrado.');
        const {salida:resultados,ids}=await filasResultados(M,s,q,periodo);
        const estrategias=await filasEstrategias(M,s,q),acciones=await filasAcciones(M,s,q,ids,resultados);
        return u.construirResumen({procedimiento:{...g.identidadProcedimiento(q),activo:q.activo},periodo,resultados,estrategias,acciones,hoy});
    });
}
module.exports={resumen};
