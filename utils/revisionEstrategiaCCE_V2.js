'use strict';
// Autorizacion documental DEMO CCE. No configura permisos de produccion.
const error=(status,codigo)=>Object.assign(new Error(codigo),{status,codigo,esErrorCCE:true});
const exigir=(v,s,c)=>{if(!v)throw error(s,c);};
const oid=v=>typeof v==='string'&&/^[0-9a-f]{24}$/i.test(v);
const uid=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[\s\u0000-\u001f\u007f]/.test(v);
const texto=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const fecha=v=>v instanceof Date&&Number.isFinite(v.getTime());
function autorizadores(env=process.env){
    const s=env.CCE_V2_ESTRATEGIA_AUTORIZADORES_UIDS;
    if(s==null||s==='')return [];
    const xs=typeof s==='string'?s.split(',').map(x=>x.trim()):[];
    const general=typeof env.FIREBASE_DEMO_ALLOWED_UIDS==='string'?env.FIREBASE_DEMO_ALLOWED_UIDS.split(',').map(x=>x.trim()):[];
    exigir(xs.length>0&&xs.every(x=>uid(x)&&general.includes(x))&&new Set(xs).size===xs.length,403,'configuracion_autorizadores_invalida');
    return xs;
}
function exigirAutorizador(usuario,env=process.env){
    exigir(uid(usuario)&&autorizadores(env).includes(usuario),403,'usuario_sin_permiso_documental');
}
function validarDecision(body,{autorizar=false}={}){
    exigir(body&&Object.getPrototypeOf(body)===Object.prototype&&Object.keys(body).every(k=>['confirmar','motivo','version','huellaPlanificacion',...(autorizar?['sustituirId']:[])].includes(k)),400,'campos_decision_invalidos');
    exigir(body.confirmar===true&&texto(body.motivo,1000)&&Number.isSafeInteger(body.version)&&body.version>=1&&body.version<=500&&
        typeof body.huellaPlanificacion==='string'&&/^[a-f0-9]{64}$/.test(body.huellaPlanificacion),400,'confirmacion_version_huella_y_motivo_requeridos');
    if(autorizar)exigir(Object.hasOwn(body,'sustituirId')&&(body.sustituirId===null||oid(body.sustituirId)),400,'confirme_estrategia_a_sustituir_o_null');
    return {motivo:body.motivo.trim(),version:body.version,huellaPlanificacion:body.huellaPlanificacion,...(autorizar?{sustituirId:body.sustituirId===null?null:body.sustituirId.toLowerCase()}: {})};
}
function verificarDecision(d,sol){
    exigir(d.version===sol.version&&d.huellaPlanificacion===sol.huellaPlanificacion,409,'version_o_huella_propuesta_cambio');
}
function validarEstadoDocumental(d){
    const ausencia=(...ks)=>ks.every(k=>d[k]==null);
    const revision=['solicitadoRevisionPor','fechaSolicitudRevision','motivoSolicitudRevision'];
    const autorizacion=['autorizadoPor','fechaAutorizacion','motivoAutorizacion'];
    const sustitucion=['fechaSustitucion','sustituidaPorId','sustituidaPorUid','motivoSustitucion'];
    exigir(['propuesta','en_revision','autorizada','sustituida'].includes(d.estado),409,'estado_documental_invalido');
    if(d.estado==='propuesta'){
        exigir(ausencia(...revision,...autorizacion,...sustitucion),409,'metadatos_no_aplican_a_propuesta');return;
    }
    exigir(uid(d.solicitadoRevisionPor)&&d.solicitadoRevisionPor===d.creadoPor&&fecha(d.fechaSolicitudRevision)&&texto(d.motivoSolicitudRevision,1000),409,'revision_incompleta');
    if(d.estado==='en_revision'){
        exigir(ausencia(...autorizacion,...sustitucion),409,'autorizacion_no_aplica');return;
    }
    exigir(uid(d.autorizadoPor)&&d.autorizadoPor!==d.creadoPor&&fecha(d.fechaAutorizacion)&&d.fechaAutorizacion>=d.fechaSolicitudRevision&&texto(d.motivoAutorizacion,1000),409,'autorizacion_documental_incompleta');
    if(d.estado==='autorizada'){
        exigir(ausencia(...sustitucion),409,'sustitucion_no_aplica');return;
    }
    exigir(oid(String(d.sustituidaPorId??''))&&String(d.sustituidaPorId)!==String(d._id)&&uid(d.sustituidaPorUid)&&fecha(d.fechaSustitucion)&&
        d.fechaSustitucion>d.fechaAutorizacion&&texto(d.motivoSustitucion,1000),409,'sustitucion_documental_incompleta');
}
module.exports={autorizadores,exigirAutorizador,validarDecision,verificarDecision,validarEstadoDocumental};
