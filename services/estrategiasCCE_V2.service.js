'use strict';
const c=require('./comunesFlujoCCE_V2');
const {obtenerConexionCCE_V2}=require('../config/databaseCCE_V2');
const {obtenerModelosCompletosCCE_V2}=require('../models/cceV2/registroCompleto');
const {prepararRevisionEstrategiaCCE}=require('../utils/criteriosEstrategiaCCE_V2');
const {verificarDocumentoEvaluacionCCE}=require('../utils/instantaneaEvaluacionCCE_V2');
const p=require('../utils/propuestasEstrategiaCCE_V2');
const exigir=(x,status,m)=>{if(!x)throw c.error(status,m);};
const iguales=(a,b)=>String(a)===String(b);
const porId=(M,id,s)=>M.findById(id).session(s).lean();
async function tx(fn){
    const ses=await obtenerConexionCCE_V2().startSession();
    try{let out;await ses.withTransaction(async()=>{out=await fn(obtenerModelosCompletosCCE_V2(),ses);});return out;}
    catch(e){if(e.code===11000)throw c.error(409,'Version de estrategia en conflicto. Consulte otra vez.');
        if(['ValidationError','CastError','StrictModeError'].includes(e.name))throw c.error(409,'Propuesta incompatible.');throw e;}
    finally{await ses.endSession();}
}
async function fuentes(M,s,id,sol,bloquear){
    // Cargar identificadores primero; bloquear rondas en orden estable, luego procedimiento,
    // igual que en el servicio de evaluaciones y de informes.
    const refs=await M.EvaluacionCCE_V2.find({_id:{$in:sol.evaluacionesIds}}).select('_id rondaId procedimientoId').session(s).lean();
    exigir(refs.length===sol.evaluacionesIds.length&&refs.every(e=>iguales(e.procedimientoId,id)),409,'Evaluaciones no pertenecen al procedimiento.');
    const rondas=[...new Set(refs.map(e=>String(e.rondaId)))].sort(),a=new Map();
    for(const rid of rondas){
        let r=await porId(M.RondaCCE_V2,rid,s);
        exigir(r&&['abierta','cerrada'].includes(r.estado),409,'Ronda no disponible.');
        if(bloquear&&r.estado==='abierta')r=await M.RondaCCE_V2.findOneAndUpdate({_id:rid,estado:'abierta'},{$inc:{__v:1}},{session:s,returnDocument:'after',timestamps:false}).lean();
        exigir(r,409,'Ronda cambio.');a.set(rid,r);
    }
    const q=bloquear?await M.ProcedimientoCCE_V2.findOneAndUpdate({_id:id,activo:true,fechaFinVigencia:null},{$inc:{__v:1}},{session:s,returnDocument:'after',timestamps:false}).lean():
        await porId(M.ProcedimientoCCE_V2,id,s);
    exigir(q&&q.activo===true&&q.fechaFinVigencia==null,409,'Procedimiento no activo.');
    const evidencias=[];
    for(const eid of sol.evaluacionesIds){
        const e=await porId(M.EvaluacionCCE_V2,eid,s);
        exigir(e,409,'Evaluacion no disponible.');
        const r=await porId(M.ResultadoCCE_V2,e.resultadoId,s),m=r&&await porId(M.MuestraCCE_V2,r.muestraId,s);
        exigir(r&&m&&m.estado==='activa'&&iguales(m._id,e.muestraId)&&iguales(m.rondaId,e.rondaId)&&a.has(String(m.rondaId)),409,'Resultado o muestra incompatible.');
        const i=await porId(M.InformeCCE_V2,e.informeId,s);
        exigir(i&&iguales(i.rondaId,m.rondaId)&&i.version===e.informeVersion,409,'Informe incompatible.');
        const ultimo=await M.InformeCCE_V2.findOne({rondaId:i.rondaId,codigo:i.codigo}).collation({locale:'es',strength:2}).sort({version:-1}).select('_id version').session(s).lean();
        exigir(ultimo&&iguales(ultimo._id,i._id)&&ultimo.version===i.version,409,'Informe obsoleto.');
        const ultima=await M.EvaluacionCCE_V2.findOne({resultadoId:r._id}).sort({version:-1}).select('_id version').session(s).lean();
        // Verificar tambien los originales de la fila del informe, no solo su identificador.
        const snap=verificarDocumentoEvaluacionCCE(e),fila=i.filas.find(f=>iguales(f.resultadoId,r._id)),original=snap.insumos.informeVigente.filas[0];
        exigir(fila&&Object.keys(original).every(k=>k==='resultadoId'?iguales(fila[k],original[k]):(fila[k]??null)===(original[k]??null)),409,'Fila de informe alterada.');
        evidencias.push({evaluacion:e,resultadoVigente:r,ultimaEvaluacion:ultima});
    }
    const E=M.EstrategiaCCE_V2;
    const historial=await E.find({procedimientoId:id}).select('_id version anteriorId').sort({version:1}).limit(501).session(s).lean();
    exigir(historial.length<=500&&historial.every((x,j)=>x.version===j+1&&(j===0?x.anteriorId==null:iguales(x.anteriorId,historial[j-1]._id))),409,'Historial de estrategias incompatible.');
    const anterior=historial.at(-1);
    // Primera fase de versionado: conservar todas las propuestas; ninguna se activa aqui.
    if(anterior)p.verificarPropuesta(await porId(E,anterior._id,s));
    return {vista:p.vista(prepararRevisionEstrategiaCCE({procedimiento:q,evidencias,solicitud:sol.planificacion}),anterior?.version??0),
        anteriorId:anterior?String(anterior._id):null};
}
async function previsualizar(id,body){
    id=c.id(id);const sol=p.validarSolicitud(body);
    return tx(async(M,s)=>(await fuentes(M,s,id,sol,false)).vista);
}
async function crear(id,body,usuario){
    id=c.id(id);c.uid(usuario);const sol=p.validarSolicitud(body,true);
    return tx(async(M,s)=>{
        const f=await fuentes(M,s,id,sol,true);
        const dato=p.crearDato(f.vista,sol,usuario,f.anteriorId);
        const [doc]=await M.EstrategiaCCE_V2.create([dato],{session:s});
        await c.auditar(M,s,'estrategia',doc,'registro_propuesta_estrategia',usuario,JSON.stringify({version:doc.version,procedimientoId:id,huellaPlanificacion:doc.huellaPlanificacion,anteriorId:f.anteriorId}));
        return detalle(doc.toObject());
    });
}
function detalle(d){const planificacion=p.verificarPropuesta(d);require('../utils/revisionEstrategiaCCE_V2').validarEstadoDocumental(d);const {planificacionJSON,...r}=d;return {...r,planificacion,autorizaUsoClinico:false,aplicaReglasCCI:false};}
async function consultar(id){
    id=c.id(id);const d=await obtenerModelosCompletosCCE_V2().EstrategiaCCE_V2.findById(id).lean();
    exigir(d,404,'Propuesta no encontrada.');return detalle(d);
}
async function listar(filtros){
    const {pagina,limite}=c.paginacion(filtros,['procedimientoId','estado']);
    const f={};if(filtros.procedimientoId!==undefined)f.procedimientoId=c.id(filtros.procedimientoId);
    if(filtros.estado!==undefined){exigir(['propuesta','en_revision','autorizada','sustituida'].includes(filtros.estado),400,'Estado invalido.');f.estado=filtros.estado;}
    const E=obtenerModelosCompletosCCE_V2().EstrategiaCCE_V2;
    const [registros,total]=await Promise.all([E.find(f).select('-planificacionJSON').sort({createdAt:-1,_id:-1}).skip((pagina-1)*limite).limit(limite).lean(),E.countDocuments(f)]);
    return {registros,total,pagina,limite};
}
module.exports={previsualizar,crear,consultar,listar,fuentes};
