'use strict';
const {createHash}=require('node:crypto'),p=require('./accionesCorrectivasCCE_V2');
const error=(status,codigo)=>Object.assign(new Error(codigo),{status,codigo,esErrorCCE:true});
const exigir=(x,s,c)=>{if(!x)throw error(s,c);};
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const uid=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[\s\u0000-\u001f\u007f]/.test(v);
const texto=(v,max)=>{exigir(typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(v),400,'texto_seguimiento_invalido');return v.trim();};
const dia=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(new Date(v+'T00:00:00Z').getTime())&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const iso=v=>typeof v==='string'&&Number.isFinite(new Date(v).getTime())&&new Date(v).toISOString()===v;
const fecha=v=>v instanceof Date?v.toISOString():v??null;
const tipos=['inicio','ejecucion','verificacion','replanificacion','cierre'];
function canon(v){
    function f(x){if(x===null||typeof x==='string'||typeof x==='boolean')return x;
        if(typeof x==='number'&&Number.isFinite(x))return x;
        exigir(x&&typeof x==='object',409,'evidencia_seguimiento_invalida');
        if(Array.isArray(x))return x.map(f);
        exigir(Object.getPrototypeOf(x)===Object.prototype,409,'evidencia_seguimiento_invalida');
        const o={};for(const k of Object.keys(x).sort()){exigir(!['__proto__','constructor','prototype'].includes(k),409,'clave_invalida');o[k]=f(x[k]);}return o;}
    const s=JSON.stringify(f(v));exigir(Buffer.byteLength(s,'utf8')<=50000,422,'evento_seguimiento_extenso');return s;
}
const huella=s=>createHash('sha256').update(s,'utf8').digest('hex');
const comunes=['confirmar','versionPlan','huellaPlan','versionSeguimiento','huellaSeguimiento','motivo'];
const especificos={inicio:[],ejecucion:['fechaEjecucion','evidenciaEjecucion','referenciaEvidencia'],
    verificacion:['eficacia','criterioEficacia','evidenciaEficacia','referenciaEvidencia'],replanificacion:[],cierre:[]};
function validarSolicitud(tipo,b,hoy){
    exigir(tipos.includes(tipo)&&b&&Object.getPrototypeOf(b)===Object.prototype&&Object.keys(b).every(k=>[...comunes,...especificos[tipo]].includes(k)),400,'campos_seguimiento_invalidos');
    exigir(b.confirmar===true&&Number.isSafeInteger(b.versionPlan)&&b.versionPlan>=1&&b.versionPlan<=30&&hash(b.huellaPlan)&&
        Number.isSafeInteger(b.versionSeguimiento)&&b.versionSeguimiento>=0&&b.versionSeguimiento<100&&hash(b.huellaSeguimiento)&&dia(hoy),400,'confirme_versiones_y_huellas');
    const contenido={motivo:texto(b.motivo,1000)};
    if(tipo==='ejecucion'){
        exigir(dia(b.fechaEjecucion)&&b.fechaEjecucion<=hoy,400,'fecha_ejecucion_invalida');
        Object.assign(contenido,{fechaEjecucion:b.fechaEjecucion,evidenciaEjecucion:texto(b.evidenciaEjecucion,8000),referenciaEvidencia:texto(b.referenciaEvidencia,2000)});
    }
    if(tipo==='verificacion'){
        exigir(['eficaz','no_eficaz'].includes(b.eficacia),400,'decision_eficacia_invalida');
        Object.assign(contenido,{eficacia:b.eficacia,criterioEficacia:texto(b.criterioEficacia,4000),evidenciaEficacia:texto(b.evidenciaEficacia,8000),referenciaEvidencia:texto(b.referenciaEvidencia,2000)});
    }
    return {versionPlan:b.versionPlan,huellaPlan:b.huellaPlan,versionSeguimiento:b.versionSeguimiento,huellaSeguimiento:b.huellaSeguimiento,contenido};
}
function inicial(){return {estado:'abierta',eficacia:'pendiente',evidenciaEficacia:null,verificadoPor:null,fechaVerificacion:null,cerradoPor:null,fechaCierre:null,
    inicio:null,ejecucion:null,verificacion:null,ultimoPlanIniciado:0};}
const camposEstado=['estado','eficacia','evidenciaEficacia','verificadoPor','fechaVerificacion','cerradoPor','fechaCierre'];
function transicion(z,e,o,plan){
    const esResponsable=e.usuario===o.creadoPor||e.usuario===o.responsableUid;
    switch(e.tipo){
        case 'inicio':
            exigir(esResponsable,403,'solo_creador_o_responsable');
            exigir(z.estado==='abierta'&&e.versionPlan>z.ultimoPlanIniciado&&Object.values(plan.plan).every(v=>v!==null),409,'plan_completo_y_nueva_version_requeridos');
            exigir(e.fecha>=plan.fecha,409,'plan_posterior_al_inicio');
            Object.assign(z,inicial(),{estado:'en_seguimiento',inicio:e,ultimoPlanIniciado:e.versionPlan});break;
        case 'ejecucion':
            exigir(esResponsable,403,'solo_creador_o_responsable');
            exigir(z.estado==='en_seguimiento'&&z.inicio&&!z.ejecucion&&e.versionPlan===z.ultimoPlanIniciado,409,'ejecucion_no_disponible');
            exigir(e.contenido.fechaEjecucion>=z.inicio.diaLocal,409,'ejecucion_anterior_al_inicio');
            z.ejecucion=e;break;
        case 'verificacion':
            exigir(!esResponsable&&e.usuario!==z.ejecucion?.usuario,403,'verificador_debe_ser_independiente');
            exigir(z.estado==='en_seguimiento'&&z.ejecucion&&!z.verificacion&&e.versionPlan===z.ultimoPlanIniciado,409,'ejecucion_previa_requerida');
            exigir(e.diaLocal>=z.ejecucion.contenido.fechaEjecucion,409,'verificacion_anterior_a_ejecucion');
            z.verificacion=e;z.eficacia=e.contenido.eficacia;z.evidenciaEficacia=e.contenido.evidenciaEficacia;z.verificadoPor=e.usuario;z.fechaVerificacion=e.fecha;break;
        case 'replanificacion':
            exigir(esResponsable,403,'solo_creador_o_responsable');
            exigir(z.estado==='en_seguimiento'&&z.eficacia==='no_eficaz'&&z.verificacion&&e.versionPlan===z.ultimoPlanIniciado,409,'requiere_verificacion_no_eficaz');
            {const anterior=z.ultimoPlanIniciado;Object.assign(z,inicial(),{ultimoPlanIniciado:anterior});}break;
        case 'cierre':
            exigir(!esResponsable&&e.usuario!==z.ejecucion?.usuario,403,'cierre_independiente_requerido');
            exigir(z.estado==='en_seguimiento'&&z.eficacia==='eficaz'&&z.verificacion&&e.versionPlan===z.ultimoPlanIniciado,409,'cierre_requiere_eficacia_documentada');
            z.estado='cerrada';z.cerradoPor=e.usuario;z.fechaCierre=e.fecha;break;
    }
    return z;
}
function verificarSeguimiento(doc){
    const a=p.verificarAccion(doc),z=inicial();
    const hs=doc.historialSeguimiento??[],vs=doc.versionSeguimiento??0;
    exigir(Array.isArray(hs)&&hs.length<=100&&vs===hs.length,409,'historial_seguimiento_incompatible');
    let previa=doc.huellaOrigen,ultimaFecha=a.origen.fechaApertura;
    const historial=[];
    for(const [j,s] of hs.entries()){
        let e;try{e=JSON.parse(s);}catch{throw error(409,'evento_seguimiento_invalido');}
        exigir(canon(e)===s&&tipos.includes(e.tipo)&&e.version===j+1&&e.huellaAnterior===previa&&uid(e.usuario)&&iso(e.fecha)&&e.fecha>=ultimaFecha&&dia(e.diaLocal),409,'cadena_seguimiento_incompatible');
        const plan=a.historial.find(h=>h.version===e.versionPlan&&h.huella===e.huellaPlan);
        exigir(plan,409,'version_plan_no_encontrada');
        const q=validarSolicitud(e.tipo,{confirmar:true,versionPlan:e.versionPlan,huellaPlan:e.huellaPlan,versionSeguimiento:j,huellaSeguimiento:previa,...e.contenido},e.diaLocal);
        exigir(canon(q.contenido)===canon(e.contenido),409,'contenido_seguimiento_incompatible');
        transicion(z,e,a.origen,plan);
        previa=huella(s);ultimaFecha=e.fecha;historial.push({...e,huella:previa});
    }
    for(const k of camposEstado){
        const val=k==='fechaVerificacion'||k==='fechaCierre'?fecha(doc[k]):doc[k]??null;
        exigir(val===z[k],409,'estado_seguimiento_alterado');
    }
    if(z.estado!=='abierta')exigir(doc.versionPlan===z.ultimoPlanIniciado,409,'plan_modificado_en_seguimiento');
    else exigir(doc.versionPlan>=z.ultimoPlanIniciado,409,'plan_anterior_a_seguimiento');
    return {historialSeguimiento:historial,huellaSeguimiento:previa,estadoDocumental:z,huellaPlan:a.huellaPlan};
}
function agregarEvento(doc,tipo,sol,usuario,ahora,hoy){
    const v=verificarSeguimiento(doc),a=p.verificarAccion(doc);
    exigir(uid(usuario)&&iso(fecha(ahora))&&dia(hoy),409,'autor_o_fecha_invalido');
    exigir(doc.versionPlan===sol.versionPlan&&a.huellaPlan===sol.huellaPlan&&(doc.versionSeguimiento??0)===sol.versionSeguimiento&&v.huellaSeguimiento===sol.huellaSeguimiento,409,'version_seguimiento_cambio');
    const plan=a.historial.at(-1);
    exigir(plan&&plan.version===sol.versionPlan,409,'plan_no_disponible');
    const e={tipo,version:sol.versionSeguimiento+1,versionPlan:sol.versionPlan,huellaPlan:sol.huellaPlan,huellaAnterior:v.huellaSeguimiento,usuario,fecha:fecha(ahora),diaLocal:hoy,contenido:sol.contenido};
    const z=transicion({...v.estadoDocumental},e,a.origen,plan),s=canon(e);
    const cambios=Object.fromEntries(camposEstado.map(k=>[k,(k==='fechaCierre'||k==='fechaVerificacion')&&z[k]!==null?new Date(z[k]):z[k]]));
    return {...cambios,versionSeguimiento:e.version,historialSeguimiento:[...(doc.historialSeguimiento??[]),s],huellaSeguimiento:huella(s)};
}
module.exports={validarSolicitud,verificarSeguimiento,agregarEvento};
