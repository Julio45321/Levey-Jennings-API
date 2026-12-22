'use strict';
// Registro documental. No determina una causa clinica ni ejecuta acciones CCI.
const {createHash}=require('node:crypto');
const error=(status,codigo)=>Object.assign(new Error(codigo),{status,codigo,esErrorCCE:true});
const exigir=(x,s,c)=>{if(!x)throw error(s,c);};
const oid=v=>typeof v==='string'&&/^[a-f0-9]{24}$/i.test(v);
const id=v=>{exigir(oid(v),400,'identificador_invalido');return v.toLowerCase();};
const uid=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[\s\u0000-\u001f\u007f]/.test(v);
const texto=(v,max)=>{exigir(typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(v),400,'texto_accion_invalido');return v.trim();};
const opc=(v,max)=>v===null?null:texto(v,max);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const claves=(v,ks)=>exigir(v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).every(k=>ks.includes(k)),400,'campos_accion_invalidos');
const dia=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(new Date(v+'T00:00:00Z').getTime())&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const iso=v=>typeof v==='string'&&Number.isFinite(new Date(v).getTime())&&new Date(v).toISOString()===v;
const fecha=v=>v instanceof Date?v.toISOString():v;
function canon(v){
    function f(x){
        if(x===null||typeof x==='string'||typeof x==='boolean')return x;
        if(typeof x==='number'&&Number.isFinite(x))return x;
        if(x instanceof Date)return x.toISOString();
        if(x&&x._bsontype==='ObjectId'&&typeof x.toHexString==='function')return x.toHexString();
        if(Array.isArray(x))return x.map(f);
        exigir(x&&Object.getPrototypeOf(x)===Object.prototype,409,'evidencia_accion_invalida');
        const o={};for(const k of Object.keys(x).sort()){exigir(!['__proto__','constructor','prototype'].includes(k),409,'clave_evidencia_invalida');o[k]=f(x[k]);}return o;
    }
    const s=JSON.stringify(f(v));exigir(Buffer.byteLength(s,'utf8')<=500000,422,'evidencia_accion_extensa');return s;
}
const huella=s=>createHash('sha256').update(s,'utf8').digest('hex');
const normal=x=>JSON.parse(canon(x));
function exigirResponsable(v,env=process.env){
    exigir(uid(v)&&typeof env.FIREBASE_DEMO_ALLOWED_UIDS==='string'&&env.FIREBASE_DEMO_ALLOWED_UIDS.split(',').map(x=>x.trim()).includes(v),403,'responsable_no_autorizado');
}
function validarApertura(b){
    claves(b,['confirmar','motivo','responsableUid','informeId','informeVersion','evaluacionId']);
    exigir(b.confirmar===true&&uid(b.responsableUid)&&Number.isSafeInteger(b.informeVersion)&&b.informeVersion>0&&
        (b.evaluacionId===null||oid(b.evaluacionId)),400,'confirme_informe_evaluacion_y_responsable');
    return {motivo:texto(b.motivo,2000),responsableUid:b.responsableUid,informeId:id(b.informeId),informeVersion:b.informeVersion,evaluacionId:b.evaluacionId===null?null:id(b.evaluacionId)};
}
function validarPlan(b,hoy){
    claves(b,['confirmar','versionPlan','huellaOrigen','motivoEdicion','investigacion','causa','accion','fechaSeguimiento']);
    exigir(b.confirmar===true&&Number.isSafeInteger(b.versionPlan)&&b.versionPlan>=0&&b.versionPlan<30&&hash(b.huellaOrigen),400,'confirme_version_y_huella_accion');
    exigir(dia(hoy)&&(b.fechaSeguimiento===null||(dia(b.fechaSeguimiento)&&b.fechaSeguimiento>=hoy)),400,'fecha_seguimiento_invalida');
    const plan={investigacion:opc(b.investigacion,8000),causa:opc(b.causa,4000),accion:opc(b.accion,8000),fechaSeguimiento:b.fechaSeguimiento};
    exigir(Object.values(plan).some(v=>v!==null),400,'registre_avance_plan');
    return {versionPlan:b.versionPlan,huellaOrigen:b.huellaOrigen,motivoEdicion:texto(b.motivoEdicion,1000),plan};
}
function construirOrigen({procedimiento:q,resultado:r,muestra:m,ronda:a,informe:i,evaluacion:e,fila,sol,usuario,ahora}){
    exigir(uid(usuario)&&iso(fecha(ahora))&&r&&q&&m&&a&&i&&fila,409,'origen_accion_incompleto');
    const origen=normal({formato:'CCE-V2-ACCION-1',creadoPor:usuario,fechaApertura:fecha(ahora),motivo:sol.motivo,responsableUid:sol.responsableUid,
        procedimiento:q,resultado:r,muestra:m,ronda:a,informe:i,fila,evaluacion:e??null,autorizaUsoClinico:false,aplicaReglasCCI:false});
    exigir(origen.resultado._id&&origen.resultado.estado==='revisado'&&origen.informe._id===sol.informeId&&origen.informe.version===sol.informeVersion&&
        (origen.evaluacion?origen.evaluacion._id:null)===sol.evaluacionId,409,'fuentes_accion_cambio');
    const origenJSON=canon(origen);
    return {procedimientoId:origen.procedimiento._id,resultadoId:origen.resultado._id,motivo:sol.motivo,responsableUid:sol.responsableUid,fechaApertura:ahora,
        creadoPor:usuario,origenJSON,huellaOrigen:huella(origenJSON),versionPlan:0,historialPlan:[]};
}
const planVacio={investigacion:null,causa:null,accion:null,fechaSeguimiento:null};
function leerPlan(doc){
    const out={...planVacio};
    for(const k of Object.keys(out))out[k]=doc[k]==null?null:k==='fechaSeguimiento'?fecha(doc[k]).slice(0,10):doc[k];
    return out;
}
function verificarAccion(doc){
    exigir(typeof doc.origenJSON==='string'&&hash(doc.huellaOrigen)&&huella(doc.origenJSON)===doc.huellaOrigen,409,'huella_origen_incompatible');
    let o;try{o=JSON.parse(doc.origenJSON);}catch{throw error(409,'origen_accion_invalido');}
    exigir(canon(o)===doc.origenJSON&&o.formato==='CCE-V2-ACCION-1'&&o.autorizaUsoClinico===false&&o.aplicaReglasCCI===false&&
        String(doc.procedimientoId)===o.procedimiento._id&&String(doc.resultadoId)===o.resultado._id&&doc.creadoPor===o.creadoPor&&
        doc.responsableUid===o.responsableUid&&doc.motivo===o.motivo&&fecha(doc.fechaApertura)===o.fechaApertura,409,'origen_accion_alterado');
    exigir(Array.isArray(doc.historialPlan)&&doc.historialPlan.length<=30&&doc.versionPlan===doc.historialPlan.length,409,'historial_plan_incompatible');
    let anterior=doc.huellaOrigen,ultimo=planVacio,ultimaFecha=o.fechaApertura;
    const historial=[];
    for(const [j,s] of doc.historialPlan.entries()){
        let x;try{x=JSON.parse(s);}catch{throw error(409,'historial_plan_invalido');}
        exigir(canon(x)===s&&x.version===j+1&&x.huellaAnterior===anterior&&uid(x.usuario)&&
            (x.usuario===o.creadoPor||x.usuario===o.responsableUid)&&iso(x.fecha)&&x.fecha>=ultimaFecha&&dia(x.diaLocal),409,'version_plan_incompatible');
        const v=validarPlan({confirmar:true,versionPlan:j,huellaOrigen:doc.huellaOrigen,motivoEdicion:x.motivoEdicion,...x.plan},x.diaLocal);
        exigir(canon(v.plan)===canon(x.plan),409,'plan_archivado_incompatible');
        anterior=huella(s);ultimo=x.plan;ultimaFecha=x.fecha;historial.push({...x,huella:anterior});
    }
    exigir((doc.fechaSeguimiento==null||fecha(doc.fechaSeguimiento)===ultimo.fechaSeguimiento+'T00:00:00.000Z')&&canon(ultimo)===canon(leerPlan(doc)),409,'contenido_plan_alterado');
    return {origen:o,historial,huellaPlan:anterior};
}
function agregarPlan(doc,sol,usuario,ahora,hoy){
    const actual=verificarAccion(doc);
    exigir(doc.estado==='abierta',409,'solo_accion_abierta_editable');
    exigir(usuario===doc.creadoPor||usuario===doc.responsableUid,403,'usuario_no_responsable');
    exigir(doc.versionPlan===sol.versionPlan&&doc.huellaOrigen===sol.huellaOrigen,409,'version_plan_cambio');
    exigir(canon(sol.plan)!==canon(leerPlan(doc)),409,'plan_sin_cambios');
    const s=canon({version:doc.versionPlan+1,huellaAnterior:actual.huellaPlan,usuario,fecha:fecha(ahora),diaLocal:hoy,motivoEdicion:sol.motivoEdicion,plan:sol.plan});
    return {...sol.plan,fechaSeguimiento:sol.plan.fechaSeguimiento===null?null:new Date(sol.plan.fechaSeguimiento+'T00:00:00.000Z'),
        versionPlan:doc.versionPlan+1,historialPlan:[...doc.historialPlan,s],huellaPlan:huella(s)};
}
module.exports={exigirResponsable,validarApertura,validarPlan,construirOrigen,verificarAccion,agregarPlan};
