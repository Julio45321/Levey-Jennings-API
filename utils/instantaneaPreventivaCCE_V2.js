'use strict';
// Snapshot reproducible del diagnóstico del método, no evaluación del proveedor.
const {createHash}=require('node:crypto');
const {calcular}=require('../publicCCE_V2/indicadoresPreventivos');
const FORMATO='CCE-ANALISIS-METODO-1', POLITICA='CCE-PREVENTIVO-METODO-1.0.0', MAX_BYTES=2*1024*1024;
const error=(status,mensaje)=>Object.assign(Error(mensaje),{status,esErrorCCE:true});
const exigir=(x,m)=>{if(!x)throw error(409,m);};
const oid=x=>typeof x==='string'&&/^[a-f0-9]{24}$/.test(x);
const firma=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const positivo=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const texto=(x,max)=>typeof x==='string'&&x===x.trim()&&x.length>0&&x.length<=max&&!/[\u0000-\u001f\u007f]/.test(x);
const niveles=['Nivel 1','Nivel 2','Nivel 3'];
const clavesIdentidad=['ubicacionId','departamentoId','equipoId','analitoId','versionConfiguracionCCI','numeroSerie','metodoCCI','unidadCCI'];
function normalizar(x){
    let n=0;function visita(v,d){
        exigir(++n<=250000&&d<=32,'Evidencia demasiado compleja.');
        if(v===null||typeof v==='string'||typeof v==='boolean')return v;
        if(typeof v==='number'){exigir(Number.isFinite(v),'Evidencia no finita.');return v===0?0:v;}
        if(v instanceof Date){exigir(Number.isFinite(v.getTime()),'Fecha incompatible.');return v.toISOString();}
        if(v?._bsontype==='ObjectId'){const id=v.toHexString();exigir(oid(id),'Identificador incompatible.');return id;}
        if(Array.isArray(v))return v.map(x=>visita(x,d+1));
        exigir(v&&[Object.prototype,null].includes(Object.getPrototypeOf(v)),'Objeto de evidencia incompatible.');
        const o={};for(const k of Object.keys(v).sort()){
            exigir(!['__proto__','constructor','prototype'].includes(k)&&!k.startsWith('$')&&!k.includes('.'),'Clave de evidencia incompatible.');
            if(v[k]!==undefined)o[k]=visita(v[k],d+1);
        }return o;
    }return visita(x,0);
}
function canon(x){const s=JSON.stringify(normalizar(x));exigir(Buffer.byteLength(s,'utf8')<=MAX_BYTES,'La evidencia supera el límite técnico.');return s;}
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const huella=x=>sha(canon(x));
const iguales=(a,b)=>canon(a)===canon(b);
const identidadIgual=(a,b)=>a&&b&&clavesIdentidad.every(k=>String(a[k]??'')===String(b[k]??''));
function proceder(p){
    const a=p?.identidadCCI;
    exigir(p?.activo===true&&p.tipoResultado==='cuantitativo'&&oid(String(p._id))&&oid(String(p.familiaId))&&Number.isSafeInteger(p.version)&&p.version>0&&a&&['ubicacionId','departamentoId','equipoId','analitoId'].every(k=>oid(String(a[k])))&&Number.isSafeInteger(a.versionConfiguracionCCI)&&a.versionConfiguracionCCI>0&&texto(p.matriz,150)&&texto(p.metodologia,200)&&texto(p.unidadMedida,80)&&p.unidadMedida===a.unidadCCI,'Procedimiento CCE incompatible.');
    return normalizar({_id:p._id,familiaId:p.familiaId,version:p.version,identidadCCI:a,matriz:p.matriz,metodologia:p.metodologia,unidadMedida:p.unidadMedida,fechaInicioVigencia:p.fechaInicioVigencia});
}
function etaVigente(e,p,ahora){
    const t=e?.tramos?.[0],fecha=Date.parse(e?.fechaInicioVigencia);
    exigir(e?.estado==='autorizada'&&oid(String(e._id))&&String(e.procedimientoId)===String(p._id)&&e.procedimientoVersion===p.version&&e.unidadMedida===p.unidadMedida&&Number.isSafeInteger(e.version)&&e.version>0&&Number.isFinite(fecha)&&fecha<=ahora.getTime()&&e.fechaFinVigencia==null&&Array.isArray(e.tramos)&&e.tramos.length===1&&t?.tipo==='porcentual'&&t.minimoIncluido==null&&t.maximoExcluido==null&&t.valorAbsoluto==null&&t.seleccion==null&&positivo(t.porcentaje)&&texto(e.fuente?.nombre,200)&&texto(e.fuente?.version,150)&&texto(e.fuente?.referencia,1000)&&texto(e.fuente?.tipo,100)&&texto(e.autorizadoPor,128)&&texto(e.motivoAutorizacion,1000),'ETa vigente no compatible con cálculo porcentual.');
    return normalizar({_id:e._id,procedimientoId:e.procedimientoId,procedimientoVersion:e.procedimientoVersion,version:e.version,porcentaje:t.porcentaje,fuente:e.fuente,fechaInicioVigencia:e.fechaInicioVigencia,autorizadoPor:e.autorizadoPor,motivoAutorizacion:e.motivoAutorizacion});
}
// Conservar huella de la respuesta resumida Y de la evidencia original del lector CCI.
function sellar(vista,detalle){
    const datos={vista,detalle};return {vista:{...vista,huellaEvidencia:huella(datos)},detalle};
}
function construirNivel(captura,sol,p,eta,periodo,criterio){
    const {vista,detalle}=captura||{},n=sol.nivelControl;
    exigir(niveles.includes(n)&&vista?.nivelControl===n&&vista.formato==='CCE-PREVENTIVO-1'&&vista.origen==='cci_v2_integracion_test'&&vista.soloLectura===true&&vista.autorizaUsoClinico===false&&vista.aplicaReglasCCI===false&&identidadIgual(vista.identidadCCI,p.identidadCCI)&&iguales(vista.periodo,periodo)&&iguales(vista.criterio,criterio)&&['disponible','pendiente'].includes(vista.estado)&&firma(vista.huellaEvidencia),'Evidencia CCI incompatible.');
    const {huellaEvidencia,...sinHuella}=vista;
    exigir(huella({vista:sinHuella,detalle})===huellaEvidencia&&huellaEvidencia===sol.huellaEvidencia,'Cambió la evidencia CCI. Consulta nuevamente antes de guardar.');
    const ref=sol.referencia,st=vista.estadisticos;
    if(vista.estado==='disponible'){
        exigir(positivo(st?.media)&&positivo(st?.cvPorcentual)&&Number.isSafeInteger(st.n)&&st.n>=criterio.minMediciones&&Number.isSafeInteger(vista.jornadas)&&vista.jornadas>=criterio.minJornadas&&vista.jornadas<=st.n&&vista.motivos?.length===0,'Estadísticos CCI no compatibles.');
    }else exigir(st===null&&ref===null,'Un nivel sin evidencia no admite referencia ni cálculo.');
    if(ref!==null)exigir(positivo(ref.valor)&&ref.confirmada===true&&texto(ref.documento,500),'Referencia independiente no documentada.');
    const metricas=calcular({media:st?.media,cv:st?.cvPorcentual,referencia:ref?.valor,eta:eta.porcentaje,confirmada:ref?.confirmada===true});
    const motivos=vista.estado==='pendiente'?(Array.isArray(vista.motivos)&&vista.motivos.length?[...vista.motivos]:['evidencia_insuficiente']):ref===null?['referencia_independiente_pendiente']:metricas.estado!=='estimacion_exploratoria'?['metricas_no_finitas']:[];
    return normalizar({nivelControl:n,huellaEvidencia,referencia:ref,estadisticos:st,jornadas:vista.jornadas,materialControl:vista.referenciaControl,metricas,motivos,vista:sinHuella,evidenciaCCI:detalle});
}
function construirContenido({p,eta,periodo,criterio,niveles,referenciaEvaluacion,declaracionPreInforme}){
    exigir(niveles.length>=1&&niveles.length<=3&&new Set(niveles.map(n=>n.nivelControl)).size===niveles.length&&niveles.some(n=>n.metricas.estado==='estimacion_exploratoria'),'Se requiere al menos un nivel con evaluación exploratoria completa.');
    return normalizar({formato:FORMATO,politica:POLITICA,autorizaUsoClinico:false,origen:'cci_v2_integracion_test',procedimiento:p,eta,periodo,criterio,niveles,referenciaEvaluacion,declaracionPreInforme,clasificacion:'analisis_preparatorio_no_vinculado'});
}
function documento(contenido,usuario,fecha){
    exigir(texto(usuario,128)&&! /\s/.test(usuario)&&fecha instanceof Date&&Number.isFinite(fecha.getTime()),'Autoría inválida.');
    const p=contenido.procedimiento,a=p.identidadCCI,contenidoJSON=canon(contenido);
    return {procedimientoId:p._id,analitoId:a.analitoId,ubicacionId:a.ubicacionId,departamentoId:a.departamentoId,equipoId:a.equipoId,creadoPor:usuario,fechaGuardado:fecha,
        contenidoJSON,huellaContenido:sha(contenidoJSON),huellaRegistro:huella({contenido,usuario,fecha})};
}
function verificar(d){
    exigir(typeof d.contenidoJSON==='string'&&Buffer.byteLength(d.contenidoJSON,'utf8')<=MAX_BYTES&&firma(d.huellaContenido)&&firma(d.huellaRegistro)&&sha(d.contenidoJSON)===d.huellaContenido,'Huella del análisis incompatible.');
    let c;try{c=JSON.parse(d.contenidoJSON);}catch{throw error(409,'Contenido del análisis no válido.');}
    exigir(c.formato===FORMATO&&c.politica===POLITICA&&c.autorizaUsoClinico===false&&canon(c)===d.contenidoJSON&&c.clasificacion==='analisis_preparatorio_no_vinculado','Formato de análisis incompatible.');
    exigir(Array.isArray(c.niveles)&&c.niveles.length>=1&&c.niveles.length<=3,'Niveles archivados inválidos.');
    exigir(c.procedimiento&&c.eta&&c.periodo&&c.criterio&&c.eta.procedimientoId===c.procedimiento._id&&c.eta.procedimientoVersion===c.procedimiento.version&&positivo(c.eta.porcentaje),'ETa archivado incompatible.');
    const niveles=c.niveles.map(n=>construirNivel({vista:{...n.vista,huellaEvidencia:n.huellaEvidencia},detalle:n.evidenciaCCI},{nivelControl:n.nivelControl,huellaEvidencia:n.huellaEvidencia,referencia:n.referencia},c.procedimiento,c.eta,c.periodo,c.criterio));
    exigir(iguales(construirContenido({p:c.procedimiento,eta:c.eta,periodo:c.periodo,criterio:c.criterio,niveles,referenciaEvaluacion:c.referenciaEvaluacion,declaracionPreInforme:c.declaracionPreInforme}),c),'Análisis archivado no reproducible.');
    const esperado=documento(c,d.creadoPor,new Date(d.fechaGuardado));
    for(const k of ['procedimientoId','analitoId','ubicacionId','departamentoId','equipoId','huellaContenido','huellaRegistro'])exigir(String(d[k])===String(esperado[k]),'Identidad del análisis incompatible.');
    return c;
}
function resumen(d){
    const c=verificar(d);
    return {_id:String(d._id),fechaGuardado:new Date(d.fechaGuardado).toISOString(),creadoPor:d.creadoPor,huellaContenido:d.huellaContenido,procedimiento:c.procedimiento,eta:c.eta,periodo:c.periodo,referenciaEvaluacion:c.referenciaEvaluacion,declaracionPreInforme:c.declaracionPreInforme,clasificacion:c.clasificacion,autorizaUsoClinico:false,
        niveles:c.niveles.map(({nivelControl,estadisticos,jornadas,referencia,materialControl,metricas,motivos})=>({nivelControl,estadisticos,jornadas,referencia,materialControl,metricas,motivos}))};
}
module.exports={FORMATO,POLITICA,MAX_BYTES,error,oid,firma,texto,positivo,canon,huella,iguales,identidadIgual,proceder,etaVigente,sellar,construirNivel,construirContenido,documento,verificar,resumen};
