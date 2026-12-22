'use strict';
const c=require('./comunesFlujoCCE_V2'),p=require('../utils/seguimientoAccionesCCE_V2');
const {exigirAutorizador}=require('../utils/revisionEstrategiaCCE_V2');
const {obtenerConexionCCE_V2}=require('../config/databaseCCE_V2');
const {obtenerModelosCompletosCCE_V2}=require('../models/cceV2/registroCompleto');
const {detalle}=require('./accionesCorrectivasCCE_V2.service');
async function tx(fn){
    const ses=await obtenerConexionCCE_V2().startSession();
    try{let out;await ses.withTransaction(async()=>{out=await fn(obtenerModelosCompletosCCE_V2(),ses);});return out;}
    catch(e){if(e.code===11000)throw c.error(409,'Seguimiento en conflicto.');if(['ValidationError','CastError','StrictModeError'].includes(e.name))throw c.error(409,'Evidencia de seguimiento incompatible.');throw e;}
    finally{await ses.endSession();}
}
function crearServicioSeguimiento(exigirPermiso=exigirAutorizador){
    async function registrar(id,tipo,body,usuario){
        id=c.id(id);c.uid(usuario);
        if(['verificacion','cierre'].includes(tipo))exigirPermiso(usuario);
        const hoy=c.dia(c.hoyLaboratorio()),sol=p.validarSolicitud(tipo,body,hoy);
        return tx(async(M,s)=>{
            const doc=await M.AccionCorrectivaCCE_V2.findById(id).session(s);
            if(!doc)throw c.error(404,'Accion no encontrada.');
            const {huellaSeguimiento,...cambios}=p.agregarEvento(doc.toObject(),tipo,sol,usuario,new Date(),hoy);
            for(const [k,v] of Object.entries(cambios))doc[k]=v;
            await doc.save({session:s});
            await c.auditar(M,s,'accion_correctiva',doc,tipo+'_seguimiento_accion',usuario,JSON.stringify({versionPlan:doc.versionPlan,versionSeguimiento:doc.versionSeguimiento,
                huellaSeguimiento,estado:doc.estado,eficacia:doc.eficacia,motivo:sol.contenido.motivo}));
            return detalle(doc.toObject());
        });
    }
    return Object.freeze({registrar});
}
module.exports={crearServicioSeguimiento,seguimiento:crearServicioSeguimiento()};
