'use strict';
// CCE V2 DEMO. El cliente solo selecciona periodo, confirma criterios y version.
// Ninguna escritura en CCI; la lectura externa ocurre fuera de la transaccion Mongo.
const c=require('./comunesFlujoCCE_V2');
const {obtenerConexionCCE_V2}=require('../config/databaseCCE_V2');
const {obtenerModelosCompletosCCE_V2}=require('../models/cceV2/registroCompleto');
const {obtenerModeloETaCCE_V2}=require('../models/cceV2/especificacionETa');
const {lectorPrecisionCCI}=require('./precisionCCI_CCE_V2.service');
const {validarCriterioCCI,validarPeriodoCCI}=require('../config/criteriosEvaluacionCCE_V2');
const {crearDocumentoEvaluacionCCE,verificarDocumentoEvaluacionCCE}=require('../utils/instantaneaEvaluacionCCE_V2');
const MAX_VERSIONES=500;
const estados=['evaluada','no_evaluable','no_aplica_cualitativo'];
const vigencias=['abierta','cerrada'];
const error=c.error;
const exigir=(x,status,m)=>{if(!x)throw error(status,m);};
const iguales=(a,b)=>String(a)===String(b);
const numeroVersion=(v,min=1)=>Number.isSafeInteger(v)&&v>=min&&v<=MAX_VERSIONES;
const zona=()=>process.env.ZONA_HORARIA_LABORATORIO||'America/Mexico_City';
function confirmaciones(x,pares){
    c.claves(x,pares.flat());
    const out={};
    for(const [b,j] of pares){
        exigir(x[b]===undefined||typeof x[b]==='boolean',400,'Confirmacion invalida.');
        out[b]=x[b]===true;
        if(out[b])out[j]=c.texto(x[j],2000);
        else exigir(x[j]==null,400,'Justificacion sin confirmacion.');
    }
    return out;
}
function validarSolicitud(body){
    c.claves(body,['confirmar','motivo','informeId','informeVersion','versionAnterior','precisionCCI','confirmacionesPEEC','criterioETa']);
    exigir(body.confirmar===true,400,'Confirme expresamente la evaluacion exploratoria.');
    exigir(Number.isSafeInteger(body.informeVersion)&&body.informeVersion>0&&numeroVersion(body.versionAnterior,0),400,'Version invalida.');
    const precision=body.precisionCCI??null;
    let solicitudPrecision=null;
    if(precision!==null){
        c.claves(precision,['nivelControl','inicio','fin','criterio']);
        exigir(['Nivel 1','Nivel 2','Nivel 3'].includes(precision.nivelControl),400,'Nivel de control invalido.');
        c.fechaCalendario(precision.inicio);c.fechaCalendario(precision.fin);
        let criterio;try{criterio=validarCriterioCCI(precision.criterio);}catch(e){if(e.esErrorCriterioCCE)throw error(400,e.message);throw e;}
        solicitudPrecision={nivelControl:precision.nivelControl,inicio:precision.inicio,fin:precision.fin,criterio};
    }
    return {motivo:c.texto(body.motivo,1000),informeId:c.id(body.informeId),informeVersion:body.informeVersion,versionAnterior:body.versionAnterior,
        solicitudPrecision,confirmacionesPEEC:confirmaciones(body.confirmacionesPEEC??{},[['escalaRazonConfirmada','justificacionEscala'],['deEvaluacionPEECConfirmada','justificacionDEPEEC']]),
        criterioETa:confirmaciones(body.criterioETa??{},[['aplicabilidadConfirmada','justificacionAplicabilidad']])};
}
async function tx(fn){
    const cn=obtenerConexionCCE_V2(),ses=await cn.startSession();
    try{
        let out;
        await ses.withTransaction(async()=>{out=await fn(obtenerModelosCompletosCCE_V2(),obtenerModeloETaCCE_V2(),ses);});
        return out;
    }catch(e){
        if(e.esErrorCCE)throw e;
        if(e.esErrorCriterioCCE)throw error(400,e.message);
        if(e.code===11000)throw error(409,'Version en conflicto. Consulte el historial antes de repetir.');
        if(['ValidationError','CastError','StrictModeError'].includes(e.name))throw error(409,'Evidencia de evaluacion incompatible.');
        throw e;
    }finally{await ses.endSession();}
}
const query=(q,ses)=>ses?q.session(ses):q;
async function porId(M,id,ses){return query(M.findById(id),ses).lean();}
function documentoSeguro(x){return JSON.parse(JSON.stringify(x));}
async function leerFuentes(M,T,resultadoId,sol,ses=null,bloquear=false){
    const resultado=await porId(M.ResultadoCCE_V2,resultadoId,ses);
    exigir(resultado,404,'Resultado no encontrado.');
    exigir(resultado.estado==='revisado'&&iguales(resultado.informeId,sol.informeId)&&resultado.informeVersion===sol.informeVersion,409,'Seleccione la version vigente del informe revisado.');
    const muestra=await porId(M.MuestraCCE_V2,resultado.muestraId,ses);
    exigir(muestra&&muestra.estado==='activa',409,'Muestra incompatible.');
    let ronda=await porId(M.RondaCCE_V2,muestra.rondaId,ses);
    exigir(ronda&&vigencias.includes(ronda.estado),409,'Ronda incompatible.');
    // Si esta abierta, adquirir el mismo bloqueo que las operaciones PEEC.
    // Una ronda cerrada permanece intacta: su flujo documental ya es inmutable.
    if(bloquear&&ronda.estado==='abierta'){
        ronda=await M.RondaCCE_V2.findOneAndUpdate({_id:ronda._id,estado:'abierta'},{$inc:{__v:1}},
            {session:ses,returnDocument:'after',timestamps:false}).lean();
        exigir(ronda,409,'La ronda cambio durante la evaluacion.');
    }
    let procedimiento=await porId(M.ProcedimientoCCE_V2,resultado.procedimientoId,ses);
    exigir(procedimiento,409,'Procedimiento no encontrado.');
    if(bloquear){
        // Mismo documento de serializacion que autorizaciones/retiros ETa y retiro del procedimiento.
        procedimiento=await M.ProcedimientoCCE_V2.findOneAndUpdate({_id:procedimiento._id},{$inc:{__v:1}},
            {session:ses,returnDocument:'after',timestamps:false}).lean();
        exigir(procedimiento,409,'Procedimiento incompatible.');
    }
    const informeVigente=await porId(M.InformeCCE_V2,resultado.informeId,ses);
    exigir(informeVigente&&iguales(informeVigente.rondaId,ronda._id),409,'Informe incompatible con la ronda.');
    const ultimo=await query(M.InformeCCE_V2.findOne({rondaId:ronda._id,codigo:informeVigente.codigo})
        .collation({locale:'es',strength:2}).sort({version:-1}).select('_id version'),ses).lean();
    exigir(ultimo&&iguales(ultimo._id,informeVigente._id)&&ultimo.version===informeVigente.version,409,'Informe obsoleto.');
    const historial=await query(M.EvaluacionCCE_V2.find({resultadoId}).sort({version:1}).limit(MAX_VERSIONES+1)
        .select('_id anteriorId version procedimientoId familiaProcedimientoId procedimientoVersion'),ses).lean();
    exigir(historial.length<=MAX_VERSIONES,409,'Historial de evaluacion excede el limite tecnico.');
    for(let j=0;j<historial.length;j++){
        const h=historial[j];
        exigir(h.version===j+1&&(j===0?h.anteriorId==null:iguales(h.anteriorId,historial[j-1]._id))&&
            iguales(h.procedimientoId,procedimiento._id)&&iguales(h.familiaProcedimientoId,procedimiento.familiaId)&&h.procedimientoVersion===procedimiento.version,409,'Cadena de evaluaciones incompatible.');
    }
    const previa=historial.at(-1);
    exigir((previa?.version??0)===sol.versionAnterior&&sol.versionAnterior<MAX_VERSIONES,409,'Version anterior no vigente. Consulte el historial.');
    if(previa)verificarDocumentoEvaluacionCCE(await porId(M.EvaluacionCCE_V2,previa._id,ses));
    let especificaciones=[];
    if(procedimiento.tipoResultado==='cuantitativo'){
        especificaciones=await query(T.find({procedimientoId:procedimiento._id}).sort({version:1}).limit(501),ses).lean();
        exigir(especificaciones.length<=500,409,'Historia ETa demasiado extensa; no se permite truncarla.');
    }else{
        exigir(sol.solicitudPrecision===null&&!sol.confirmacionesPEEC.escalaRazonConfirmada&&!sol.confirmacionesPEEC.deEvaluacionPEECConfirmada&&
            !sol.criterioETa.aplicabilidadConfirmada,400,'Los criterios numericos no aplican al resultado cualitativo.');
    }
    return {entrada:documentoSeguro({procedimiento,resultado,muestra,ronda,informeVigente,especificaciones,
        confirmacionesPEEC:sol.confirmacionesPEEC,criterioETa:sol.criterioETa,zonaHoraria:zona(),precisionCCI:null}),
        anteriorId:previa?String(previa._id):null};
}
function resumen(d){
    const {evidenciaJSON,...r}=d;
    return r;
}
function detalle(d){return {...resumen(d),evidencia:verificarDocumentoEvaluacionCCE(d)};}
function crearServicioEvaluaciones(lector=lectorPrecisionCCI){
    async function crear(resultadoId,body,usuario,auth){
        resultadoId=c.id(resultadoId);c.uid(usuario);
        const sol=validarSolicitud(body);
        // Primera lectura, sin adquirir bloqueos mientras se consulta la API CCI.
        const inicial=await leerFuentes(obtenerModelosCompletosCCE_V2(),obtenerModeloETaCCE_V2(),resultadoId,sol);
        const meta={version:sol.versionAnterior+1,anteriorId:inicial.anteriorId,creadoPor:usuario,motivo:sol.motivo,fechaCalculo:new Date()};
        const control=crearDocumentoEvaluacionCCE(inicial.entrada,meta).huellaEvidencia;
        let precision=null;
        if(sol.solicitudPrecision){
            const q=sol.solicitudPrecision;
            const periodo={inicio:q.inicio,fin:q.fin,fechaProcesamientoPEEC:inicial.entrada.resultado.fechaProcesamiento.slice(0,10)};
            try{validarPeriodoCCI(periodo);}catch(e){if(e.esErrorCriterioCCE)throw error(400,e.message);throw e;}
            // Una falla de transporte no se disfraza como insuficiencia estadistica ni deja evaluaciones.
            precision=await lector.consultar(inicial.entrada.procedimiento,{nivelControl:q.nivelControl,periodo,criterio:q.criterio},auth);
            exigir(precision&&typeof precision==='object'&&precision.nivelControl===q.nivelControl&&
                ['inicio','fin','fechaProcesamientoPEEC'].every(k=>precision.periodo?.[k]===periodo[k])&&
                Object.keys(q.criterio).every(k=>precision.criterio?.[k]===q.criterio[k]),502,'Respuesta de precision CCI incompatible.');
        }
        return tx(async(M,T,ses)=>{
            const actual=await leerFuentes(M,T,resultadoId,sol,ses,true);
            exigir(actual.anteriorId===inicial.anteriorId&&crearDocumentoEvaluacionCCE(actual.entrada,meta).huellaEvidencia===control,409,'Las fuentes CCE cambiaron; consulte de nuevo antes de evaluar.');
            const dato=crearDocumentoEvaluacionCCE({...actual.entrada,precisionCCI:precision},{...meta,fechaCalculo:new Date()});
            const [doc]=await M.EvaluacionCCE_V2.create([dato],{session:ses});
            await c.auditar(M,ses,'evaluacion',doc,'registro_evaluacion_exploratoria',usuario,JSON.stringify({
                resultadoId,version:doc.version,informeId:sol.informeId,informeVersion:sol.informeVersion,estado:doc.estado,
                anteriorId:actual.anteriorId,huellaEvidencia:doc.huellaEvidencia,motivo:sol.motivo}));
            return detalle(doc.toObject());
        });
    }
    async function listar(filtros={}){
        const {pagina,limite}=c.paginacion(filtros,['resultadoId','procedimientoId','estado','rondaId']);
        const f={};for(const k of ['resultadoId','procedimientoId','rondaId'])if(filtros[k]!==undefined)f[k]=c.id(filtros[k]);
        if(filtros.estado!==undefined){exigir(estados.includes(filtros.estado),400,'Estado de evaluacion invalido.');f.estado=filtros.estado;}
        const E=obtenerModelosCompletosCCE_V2().EvaluacionCCE_V2;
        const [registros,total]=await Promise.all([E.find(f).select('-evidenciaJSON').sort({fechaCalculo:-1,_id:-1}).skip((pagina-1)*limite).limit(limite).lean(),E.countDocuments(f)]);
        return {registros,total,pagina,limite};
    }
    async function consultar(id){
        id=c.id(id);
        const x=await porId(obtenerModelosCompletosCCE_V2().EvaluacionCCE_V2,id);
        exigir(x,404,'Evaluacion no encontrada.');
        return detalle(x);
    }
    async function historial(resultadoId,filtros={}){
        resultadoId=c.id(resultadoId);const {pagina,limite}=c.paginacion(filtros,[]);
        const M=obtenerModelosCompletosCCE_V2();
        exigir(await M.ResultadoCCE_V2.exists({_id:resultadoId}),404,'Resultado no encontrado.');
        const E=M.EvaluacionCCE_V2,f={resultadoId};
        const [registros,total,ultima]=await Promise.all([E.find(f).select('-evidenciaJSON').sort({version:-1}).skip((pagina-1)*limite).limit(limite).lean(),E.countDocuments(f),
            E.findOne(f).sort({version:-1}).select('_id version').lean()]);
        return {registros,total,pagina,limite,versionActual:ultima?.version??0,evaluacionActualId:ultima?String(ultima._id):null};
    }
    return Object.freeze({crear,listar,consultar,historial});
}
module.exports={validarSolicitud,crearServicioEvaluaciones,evaluaciones:crearServicioEvaluaciones()};
