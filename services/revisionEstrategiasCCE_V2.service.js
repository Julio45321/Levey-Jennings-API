'use strict';
const c=require('./comunesFlujoCCE_V2');
const {obtenerConexionCCE_V2}=require('../config/databaseCCE_V2');
const {obtenerModelosCompletosCCE_V2}=require('../models/cceV2/registroCompleto');
const {fuentes}=require('./estrategiasCCE_V2.service');
const p=require('../utils/propuestasEstrategiaCCE_V2');
const d=require('../utils/revisionEstrategiaCCE_V2');
const exigir=(x,s,m)=>{if(!x)throw c.error(s,m);};
async function tx(fn){
    const session=await obtenerConexionCCE_V2().startSession();
    try{let out;await session.withTransaction(async()=>{out=await fn(obtenerModelosCompletosCCE_V2(),session);});return out;}
    catch(e){if(e.code===11000)throw c.error(409,'Conflicto de estrategia autorizada. No se aplicaron cambios.');
        if(['ValidationError','CastError','StrictModeError'].includes(e.name))throw c.error(409,'Estado documental incompatible.');throw e;}
    finally{await session.endSession();}
}
function detalle(doc){
    const {planificacionJSON,...r}=doc.toObject();
    // Verificar estado y el contenido archivado antes de devolver.
    d.validarEstadoDocumental(doc.toObject());
    return {...r,planificacion:p.verificarPropuesta(doc.toObject()),autorizaUsoClinico:false,aplicaReglasCCI:false};
}
async function buscar(M,s,id,sol){
    const doc=await M.EstrategiaCCE_V2.findById(id).session(s);
    exigir(doc,404,'Estrategia no encontrada.');
    const raw=doc.toObject();d.verificarDecision(raw,sol);d.validarEstadoDocumental(raw);
    return {doc,archivo:p.verificarPropuesta(raw)};
}
async function revalidar(M,s,doc,archivo){
    const plan=archivo.vista.plan,sol=plan.solicitud;
    const solicitud=p.validarSolicitud({evaluacionesIds:doc.evaluacionesIds.map(String),planificacion:{
        metodoSeleccion:sol.metodoSeleccion,nivelesControl:sol.nivelesControl,justificacionSeleccion:sol.justificacionSeleccion,
        considerarAQA50:sol.considerarAQA50,justificacionAQA50:sol.justificacionAQA50}});
    const actual=await fuentes(M,s,String(doc.procedimientoId),solicitud,true);
    exigir(actual.vista.versionActual===doc.version,409,'Solo la ultima propuesta puede continuar a revision o autorizacion.');
    // El historial ahora incluye esta propuesta. Volver a usar el numero de
    // version previo solo para comparar exactamente la instantanea original.
    const comparable=p.vista(actual.vista.plan,archivo.vista.versionActual);
    exigir(comparable.huellaPlan===archivo.vista.huellaPlan&&actual.vista.plan.estado==='evidencia_para_revision_tecnica',409,'Evidencia cambio. Cree una nueva propuesta.');
}
async function evento(M,s,doc,accion,uid,motivo,extra={}){
    await c.auditar(M,s,'estrategia',doc,accion,uid,JSON.stringify({version:doc.version,huellaPlanificacion:doc.huellaPlanificacion,motivo,...extra}));
}
function crearServicioRevision(exigirPermiso=d.exigirAutorizador){
    async function enviarRevision(id,body,usuario){
        id=c.id(id);c.uid(usuario);const sol=d.validarDecision(body);
        return tx(async(M,s)=>{
            const {doc,archivo}=await buscar(M,s,id,sol);
            exigir(doc.estado==='propuesta',409,'Solo una propuesta puede enviarse a revision.');
            exigir(doc.creadoPor===usuario,403,'Solo el creador puede enviar a revision.');
            await revalidar(M,s,doc,archivo);
            doc.estado='en_revision';doc.solicitadoRevisionPor=usuario;doc.fechaSolicitudRevision=new Date();doc.motivoSolicitudRevision=sol.motivo;
            await doc.save({session:s});await evento(M,s,doc,'solicitud_revision_estrategia',usuario,sol.motivo);
            return detalle(doc);
        });
    }
    async function devolver(id,body,usuario){
        id=c.id(id);c.uid(usuario);exigirPermiso(usuario);const sol=d.validarDecision(body);
        return tx(async(M,s)=>{
            const {doc}=await buscar(M,s,id,sol);
            exigir(doc.estado==='en_revision',409,'Solo puede devolverse una estrategia en revision.');
            exigir(doc.creadoPor!==usuario,403,'Se requiere un revisor distinto del creador.');
            // Permitir devolver incluso si las fuentes quedaron obsoletas; no autorizar es seguro.
            // Serializar con las demas transiciones, sin exigir procedimiento activo.
            const q=await M.ProcedimientoCCE_V2.findOneAndUpdate({_id:doc.procedimientoId},{$inc:{__v:1}},{session:s,returnDocument:'after',timestamps:false});
            exigir(q,409,'Procedimiento no encontrado.');
            const revisionAnterior={solicitadoRevisionPor:doc.solicitadoRevisionPor,fechaSolicitudRevision:doc.fechaSolicitudRevision,motivoSolicitudRevision:doc.motivoSolicitudRevision};
            doc.estado='propuesta';doc.solicitadoRevisionPor=null;doc.fechaSolicitudRevision=null;doc.motivoSolicitudRevision=null;
            await doc.save({session:s});
            await evento(M,s,doc,'devolucion_estrategia',usuario,sol.motivo,{revisionAnterior});
            return detalle(doc);
        });
    }
    async function autorizar(id,body,usuario){
        id=c.id(id);c.uid(usuario);exigirPermiso(usuario);
        const sol=d.validarDecision(body,{autorizar:true});
        return tx(async(M,s)=>{
            const {doc,archivo}=await buscar(M,s,id,sol);
            exigir(doc.estado==='en_revision',409,'Solo se autoriza una propuesta en revision.');
            exigir(doc.creadoPor!==usuario,403,'Se requiere un autorizador distinto del creador.');
            await revalidar(M,s,doc,archivo);
            const E=M.EstrategiaCCE_V2;
            const anterior=await E.findOne({procedimientoId:doc.procedimientoId,estado:'autorizada'}).session(s);
            exigir((anterior?String(anterior._id):null)===sol.sustituirId,409,'Confirme la estrategia autorizada vigente antes de sustituirla.');
            const ahora=new Date();
            if(anterior){
                const raw=anterior.toObject();p.verificarPropuesta(raw);d.validarEstadoDocumental(raw);
                exigir(anterior.version<doc.version&&ahora>anterior.fechaAutorizacion,409,'Version o fecha de sustitucion incompatible.');
                anterior.estado='sustituida';anterior.fechaSustitucion=ahora;anterior.sustituidaPorId=doc._id;anterior.sustituidaPorUid=usuario;anterior.motivoSustitucion=sol.motivo;
                await anterior.save({session:s});
                await evento(M,s,anterior,'sustitucion_estrategia',usuario,sol.motivo,{nuevaId:String(doc._id),nuevaVersion:doc.version});
            }
            doc.estado='autorizada';doc.autorizadoPor=usuario;doc.fechaAutorizacion=ahora;doc.motivoAutorizacion=sol.motivo;
            await doc.save({session:s});
            await evento(M,s,doc,'autorizacion_documental_estrategia',usuario,sol.motivo,{sustituidaId:sol.sustituirId,autorizaUsoClinico:false,aplicaReglasCCI:false});
            return detalle(doc);
        });
    }
    return Object.freeze({enviarRevision,devolver,autorizar});
}
module.exports={crearServicioRevision,revision:crearServicioRevision()};
