'use strict';
const c=require('./comunesFlujoCCE_V2'),p=require('../utils/accionesCorrectivasCCE_V2');
const {obtenerConexionCCE_V2}=require('../config/databaseCCE_V2');
const {obtenerModelosCompletosCCE_V2}=require('../models/cceV2/registroCompleto');
const {verificarDocumentoEvaluacionCCE}=require('../utils/instantaneaEvaluacionCCE_V2');
const exigir=(x,s,m)=>{if(!x)throw c.error(s,m);};
const igual=(a,b)=>String(a)===String(b);
const tomar=(o,ks)=>Object.fromEntries(ks.map(k=>[k,o[k]??null]));
const porId=(M,id,s)=>M.findById(id).session(s).lean();
async function tx(fn){
    const ses=await obtenerConexionCCE_V2().startSession();
    try{let out;await ses.withTransaction(async()=>{out=await fn(obtenerModelosCompletosCCE_V2(),ses);});return out;}
    catch(e){if(e.code===11000)throw c.error(409,'Registro en conflicto.');if(['ValidationError','CastError','StrictModeError'].includes(e.name))throw c.error(409,'Accion correctiva incompatible.');throw e;}
    finally{await ses.endSession();}
}
const camposFila=['tipoResultado','unidadMedida','valorAsignado','valorAsignadoOriginal','desviacionEstandarPEEC','desviacionEstandarPEECOriginal','puntajeZProveedor','puntajeZProveedorOriginal','resultadoEsperado','clasificacionProveedor','criterioProveedor'];
const camposResultado=['_id','muestraId','procedimientoId','familiaProcedimientoId','procedimientoVersion','tipoResultado','unidadMedida','estado','fechaProcesamiento','fechaEnvio','fechaRecepcionInforme','fechaRevision','revisadoPor','observacionesRevisionDocumental','loteEnvioId','informeId','informeVersion','valorReportado','valorReportadoOriginal','resultadoReportado','valorAsignado','desviacionEstandarPEEC','puntajeZProveedor','resultadoEsperado','clasificacionProveedor','criterioProveedor'];
function valor(v){return v instanceof Date?v.toISOString():v&&v._bsontype==='ObjectId'?String(v):v??null;}
async function fuentes(M,s,id,sol,usuario){
    const r=await porId(M.ResultadoCCE_V2,id,s);
    exigir(r&&r.estado==='revisado'&&r.revisadoPor&&r.fechaRevision&&r.informeId,409,'Se requiere resultado e informe revisados.');
    const m=await porId(M.MuestraCCE_V2,r.muestraId,s);
    exigir(m&&m.estado==='activa',409,'Muestra no disponible.');
    let a=await porId(M.RondaCCE_V2,m.rondaId,s);
    exigir(a&&['abierta','cerrada'].includes(a.estado),409,'Ronda no disponible.');
    if(a.estado==='abierta')a=await M.RondaCCE_V2.findOneAndUpdate({_id:a._id,estado:'abierta'},{$inc:{__v:1}},{session:s,returnDocument:'after',timestamps:false}).lean();
    exigir(a,409,'Ronda cambio.');
    // Serializar con evaluacion, informe y otras acciones. Permite investigar
    // procedimientos historicos retirados sin cambiar sus datos de contenido.
    const q=await M.ProcedimientoCCE_V2.findOneAndUpdate({_id:r.procedimientoId},{$inc:{__v:1}},{session:s,returnDocument:'after',timestamps:false}).lean();
    const plan=m.procedimientosPrevistos.find(x=>igual(x.procedimientoId,r.procedimientoId));
    exigir(q&&igual(q.familiaId,r.familiaProcedimientoId)&&q.version===r.procedimientoVersion&&q.tipoResultado===r.tipoResultado&&q.unidadMedida===r.unidadMedida&&
        plan&&igual(plan.familiaProcedimientoId,q.familiaId)&&plan.procedimientoVersion===q.version&&igual(a.ubicacionId,q.identidadCCI.ubicacionId),409,'Procedimiento o plan incompatible.');
    exigir(igual(r.informeId,sol.informeId)&&r.informeVersion===sol.informeVersion,409,'El informe cambio.');
    const i=await porId(M.InformeCCE_V2,r.informeId,s);
    exigir(i&&igual(i.rondaId,a._id)&&i.version===r.informeVersion&&i.resultadosIds.some(x=>igual(x,id))&&valor(i.fechaRecepcion)===valor(r.fechaRecepcionInforme),409,'Informe incompatible.');
    const ult=await M.InformeCCE_V2.findOne({rondaId:a._id,codigo:i.codigo}).collation({locale:'es',strength:2}).sort({version:-1}).select('_id version').session(s).lean();
    exigir(ult&&igual(ult._id,i._id)&&ult.version===i.version,409,'Informe obsoleto.');
    const fila=i.filas.find(f=>igual(f.resultadoId,id));
    exigir(fila&&camposFila.filter(k=>!k.endsWith('Original')).every(k=>valor(fila[k])===valor(r[k])),409,'Fila del informe incompatible.');
    const e=await M.EvaluacionCCE_V2.findOne({resultadoId:id}).sort({version:-1}).session(s).lean();
    exigir((e?String(e._id):null)===sol.evaluacionId,409,'La evaluacion cambio. Consulte de nuevo.');
    let evaluacion=null;
    if(e){
        const snap=verificarDocumentoEvaluacionCCE(e);
        exigir(igual(e.procedimientoId,q._id)&&igual(e.informeId,i._id)&&e.informeVersion===i.version&&
            camposResultado.every(k=>valor(r[k])===valor(snap.insumos.resultado[k]))&&camposFila.every(k=>valor(fila[k])===valor(snap.insumos.informeVigente.filas[0][k])),409,'Evaluacion incompatible con resultado actual.');
        evaluacion=tomar(e,['_id','version','versionCalculo','estado','motivos','metricas','huellaEvidencia','fechaCalculo']);
    }
    return p.construirOrigen({procedimiento:tomar(q,['_id','familiaId','version','tipoResultado','unidadMedida','matriz','metodologia','identidadCCI']),
        resultado:tomar(r,camposResultado),muestra:tomar(m,['_id','codigo','matriz','rondaId']),ronda:tomar(a,['_id','codigo','programaId','nombreProveedor','nombrePrograma','nombreLaboratorio','periodo','estado']),
        informe:tomar(i,['_id','codigo','version','fechaRecepcion','origen','referenciaDocumento']),fila:tomar(fila,['resultadoId',...camposFila]),evaluacion,usuario,sol,ahora:new Date()});
}
function detalle(doc){
    const ver=p.verificarAccion(doc),seguimiento=require('../utils/seguimientoAccionesCCE_V2').verificarSeguimiento(doc),{origenJSON,historialPlan,historialSeguimiento,...r}=doc;
    return {...r,...ver,seguimiento,huellaSeguimiento:seguimiento.huellaSeguimiento,autorizaUsoClinico:false,aplicaReglasCCI:false};
}
function crearServicioAcciones(exigirResponsable=p.exigirResponsable){
    async function abrir(id,body,usuario){
        id=c.id(id);c.uid(usuario);const sol=p.validarApertura(body);exigirResponsable(sol.responsableUid);
        return tx(async(M,s)=>{
            const dato=await fuentes(M,s,id,sol,usuario);
            const E=M.AccionCorrectivaCCE_V2;
            exigir(!(await E.exists({resultadoId:id,estado:{$in:['abierta','en_seguimiento']}}).session(s)),409,'Ya existe una accion no cerrada para este resultado.');
            const [doc]=await E.create([dato],{session:s});
            await c.auditar(M,s,'accion_correctiva',doc,'apertura_accion_correctiva',usuario,JSON.stringify({resultadoId:id,huellaOrigen:doc.huellaOrigen,responsableUid:doc.responsableUid}));
            return detalle(doc.toObject());
        });
    }
    async function guardarPlan(id,body,usuario){
        id=c.id(id);c.uid(usuario);const hoy=c.dia(c.hoyLaboratorio()),sol=p.validarPlan(body,hoy);
        return tx(async(M,s)=>{
            const doc=await M.AccionCorrectivaCCE_V2.findById(id).session(s);
            exigir(doc,404,'Accion no encontrada.');
            const {huellaPlan,...cambios}=p.agregarPlan(doc.toObject(),sol,usuario,new Date(),hoy);
            for(const [k,v] of Object.entries(cambios))doc[k]=v;
            await doc.save({session:s});
            await c.auditar(M,s,'accion_correctiva',doc,'registro_plan_accion_correctiva',usuario,JSON.stringify({versionPlan:doc.versionPlan,huellaPlan,motivo:sol.motivoEdicion}));
            return detalle(doc.toObject());
        });
    }
    return Object.freeze({abrir,guardarPlan});
}
async function consultar(id){
    id=c.id(id);const doc=await obtenerModelosCompletosCCE_V2().AccionCorrectivaCCE_V2.findById(id).lean();
    exigir(doc,404,'Accion no encontrada.');return detalle(doc);
}
async function listar(filtros){
    const {pagina,limite}=c.paginacion(filtros,['procedimientoId','resultadoId','responsableUid','estado']);
    const f={};for(const k of ['procedimientoId','resultadoId'])if(filtros[k]!==undefined)f[k]=c.id(filtros[k]);
    if(filtros.responsableUid!==undefined)f.responsableUid=c.uid(filtros.responsableUid);
    if(filtros.estado!==undefined){exigir(['abierta','en_seguimiento','cerrada'].includes(filtros.estado),400,'Estado invalido.');f.estado=filtros.estado;}
    const E=obtenerModelosCompletosCCE_V2().AccionCorrectivaCCE_V2;
    const [registros,total]=await Promise.all([E.find(f).select('-origenJSON -historialPlan -historialSeguimiento').sort({fechaApertura:-1,_id:-1}).skip((pagina-1)*limite).limit(limite).lean(),E.countDocuments(f)]);
    return {registros,total,pagina,limite};
}
module.exports={crearServicioAcciones,acciones:crearServicioAcciones(),consultar,listar,detalle};
