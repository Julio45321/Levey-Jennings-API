'use strict';
// Propuestas documentales DEMO. No determina reglas clinicas ni modifica CCI.
const {createHash}=require('node:crypto');
const {validarSolicitudEstrategia}=require('./criteriosEstrategiaCCE_V2');
const {POLITICA_ESTRATEGIA_CCE_V2:p}=require('../config/criteriosEstrategiaCCE_V2');
const error=(status,codigo)=>Object.assign(new Error(codigo),{status,codigo,esErrorCCE:true});
const exigir=(x,s,c)=>{if(!x)throw error(s,c);};
const id=v=>{exigir(typeof v==='string'&&/^[a-f0-9]{24}$/i.test(v),400,'identificador_invalido');return v.toLowerCase();};
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const texto=(v,max)=>{exigir(typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(v),400,'texto_propuesta_invalido');return v.trim();};
const claves=(v,ks)=>exigir(v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).every(k=>ks.includes(k)),400,'campos_propuesta_invalidos');
function canon(v){
    const f=x=>{
        if(x===null||typeof x==='string'||typeof x==='boolean')return x;
        if(typeof x==='number'&&Number.isFinite(x))return x;
        if(Array.isArray(x))return x.map(f);
        exigir(x&&Object.getPrototypeOf(x)===Object.prototype,409,'planificacion_no_serializable');
        const o={};for(const k of Object.keys(x).sort()){exigir(!['__proto__','constructor','prototype'].includes(k),409,'clave_invalida');o[k]=f(x[k]);}return o;
    };
    const s=JSON.stringify(f(v));exigir(Buffer.byteLength(s,'utf8')<=2*1024*1024,422,'planificacion_demasiado_extensa');return s;
}
const huella=s=>createHash('sha256').update(s,'utf8').digest('hex');
const reglasPermitidas=[...new Set(Object.values(p.tablas).flatMap(t=>t.flatMap(f=>f.opciones.flat())))];
const claveOpcion=o=>o.numeroMediciones+':'+[...o.reglas].sort().join(',');
function validarSolicitud(body,crear=false){
    claves(body,['evaluacionesIds','planificacion',...(crear?['confirmar','huellaPlan','versionAnterior','seleccion']:[])]);
    exigir(Array.isArray(body.evaluacionesIds)&&body.evaluacionesIds.length>=1&&body.evaluacionesIds.length<=p.maxEvaluaciones,400,'evaluaciones_requeridas');
    const evaluacionesIds=body.evaluacionesIds.map(id).sort();
    exigir(new Set(evaluacionesIds).size===evaluacionesIds.length,400,'evaluaciones_duplicadas');
    // Validar ahora; conservar forma aceptada por el motor (no enviar campos derivados).
    const normal=validarSolicitudEstrategia(body.planificacion);
    const planificacion={metodoSeleccion:normal.metodoSeleccion,nivelesControl:normal.nivelesControl,justificacionSeleccion:normal.justificacionSeleccion,
        considerarAQA50:normal.considerarAQA50,justificacionAQA50:normal.justificacionAQA50};
    if(!crear)return {evaluacionesIds,planificacion};
    exigir(body.confirmar===true&&hash(body.huellaPlan)&&Number.isSafeInteger(body.versionAnterior)&&body.versionAnterior>=0&&body.versionAnterior<500,400,'confirmacion_huella_o_version_requerida');
    const s=body.seleccion;
    claves(s,['reglas','numeroMediciones','referencia','justificacion','aqaObjetivo','confirmarCartaConsultada']);
    exigir(Array.isArray(s.reglas)&&s.reglas.length>0&&s.reglas.every(r=>reglasPermitidas.includes(r))&&new Set(s.reglas).size===s.reglas.length,400,'reglas_no_disponibles');
    exigir(Number.isSafeInteger(s.numeroMediciones)&&[normal.numeroMateriales,normal.numeroMateriales*2].includes(s.numeroMediciones),400,'numero_mediciones_incompatible');
    const ops=normal.metodoSeleccion==='opspecs';
    if(ops)exigir(s.confirmarCartaConsultada===true&&[90,50].includes(s.aqaObjetivo)&&(s.aqaObjetivo!==50||normal.considerarAQA50),400,'carta_consultada_y_aqa_requeridas');
    else exigir(s.confirmarCartaConsultada==null&&s.aqaObjetivo==null,400,'carta_no_aplica');
    return {evaluacionesIds,planificacion,huellaPlan:body.huellaPlan,versionAnterior:body.versionAnterior,
        seleccion:{reglas:[...s.reglas].sort(),numeroMediciones:s.numeroMediciones,referencia:texto(s.referencia,2000),
            justificacion:texto(s.justificacion,4000),aqaObjetivo:ops?s.aqaObjetivo:null,confirmarCartaConsultada:ops}};
}
function opcionesComunes(plan){
    const m=plan.solicitud.metodoSeleccion;
    if(!['sigma','delta_escrit'].includes(m)||plan.estado!=='evidencia_para_revision_tecnica')return [];
    const listas=plan.evaluaciones.map(e=>(m==='sigma'?e.sigma:e.deltaEScrit)?.opcionesDocumentales??[]);
    return (listas[0]??[]).filter(o=>listas.every(l=>l.some(z=>claveOpcion(z)===claveOpcion(o))));
}
function vista(plan,versionActual){
    const base={plan,versionActual,opcionesComunes:opcionesComunes(plan)};
    return {...base,huellaPlan:huella(canon(base)),seleccionAutomatica:false,autorizaUsoClinico:false};
}
function crearDato(v,sol,usuario,anteriorId){
    exigir(v.huellaPlan===sol.huellaPlan&&v.versionActual===sol.versionAnterior,409,'plan_o_version_cambio');
    const plan=v.plan,s=sol.seleccion;
    exigir(plan.estado==='evidencia_para_revision_tecnica',409,'evidencia_requiere_revision_adicional');
    exigir(sol.evaluacionesIds.join(',')===plan.evaluaciones.map(e=>e.evaluacionId).sort().join(','),409,'evaluaciones_incompatibles');
    if(['sigma','delta_escrit'].includes(plan.solicitud.metodoSeleccion))
        exigir(v.opcionesComunes.some(o=>claveOpcion(o)===claveOpcion(s)),409,'opcion_no_comun_a_evaluaciones');
    if(plan.solicitud.metodoSeleccion==='opspecs')
        exigir(plan.cartasAConsultar.some(c=>c.numeroMediciones===s.numeroMediciones&&c.aqaObjetivo===s.aqaObjetivo),409,'carta_incompatible');
    const version=v.versionActual+1;
    const evidencia={formato:'CCE-V2-PROPUESTA-1',version,anteriorId:anteriorId??null,creadoPor:usuario,
        vista:v,seleccion:s,autorizaUsoClinico:false,aplicaReglasCCI:false};
    const planificacionJSON=canon(evidencia);
    return {procedimientoId:plan.procedimientoId,version,anteriorId:anteriorId??null,evaluacionesIds:sol.evaluacionesIds,
        numeroMediciones:s.numeroMediciones,reglasPropuestas:s.reglas,metodoSeleccion:plan.solicitud.metodoSeleccion,
        referencia:s.referencia,justificacion:s.justificacion,estado:'propuesta',creadoPor:usuario,planificacionJSON,huellaPlanificacion:huella(planificacionJSON)};
}
function verificarPropuesta(d){
    exigir(typeof d.planificacionJSON==='string'&&Buffer.byteLength(d.planificacionJSON,'utf8')<=2*1024*1024&&hash(d.huellaPlanificacion)&&huella(d.planificacionJSON)===d.huellaPlanificacion,409,'huella_propuesta_incompatible');
    let x;try{x=JSON.parse(d.planificacionJSON);}catch{throw error(409,'json_propuesta_incompatible');}
    exigir(x.formato==='CCE-V2-PROPUESTA-1'&&canon(x)===d.planificacionJSON&&x.autorizaUsoClinico===false&&x.aplicaReglasCCI===false,409,'formato_propuesta_incompatible');
    const v=x.vista,s=x.seleccion;
    exigir(canon(v)===canon(vista(v.plan,v.versionActual))&&x.version===d.version&&x.version===v.versionActual+1&&
        String(x.anteriorId??'')===String(d.anteriorId??'')&&x.creadoPor===d.creadoPor&&v.plan.procedimientoId===String(d.procedimientoId)&&
        d.evaluacionesIds.map(String).sort().join(',')===v.plan.evaluaciones.map(e=>e.evaluacionId).sort().join(',')&&
        d.numeroMediciones===s.numeroMediciones&&d.reglasPropuestas.join(',')===s.reglas.join(',')&&d.metodoSeleccion===v.plan.solicitud.metodoSeleccion&&
        d.referencia===s.referencia&&d.justificacion===s.justificacion,409,'propuesta_no_coincide_con_evidencia');
    return x;
}
module.exports={validarSolicitud,opcionesComunes,vista,crearDato,verificarPropuesta};
