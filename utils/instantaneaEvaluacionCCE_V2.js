'use strict';
// Composicion y verificacion reproducible de evidencia del CCE V2. Sin I/O.
const {createHash}=require('node:crypto');
const {POLITICA_CCE_V2:p}=require('../config/criteriosEvaluacionCCE_V2');
const {calcularMetricasPEEC}=require('./metricasPEEC_CCE_V2');
const {resolverETaPEEC}=require('./seleccionETaCCE_V2');
const {calcularErrorTotalCCE}=require('./errorTotalCCE_V2');
const {calcularSigmaCCE}=require('./sigmaCCE_V2');
const FORMATO='CCE-V2-INSTANTANEA-1';
const MAX_BYTES=2*1024*1024;
const error=codigo=>Object.assign(new Error(codigo),{status:409,codigo,esErrorCCE:true});
const exigir=(x,c)=>{if(!x)throw error(c);};
const oid=v=>typeof v==='string'&&/^[a-f0-9]{24}$/i.test(v);
const idIgual=(a,b)=>oid(a)&&oid(b)&&a===b;
const version=v=>Number.isSafeInteger(v)&&v>0;
const texto=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const fecha=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const fechaDia=v=>fecha(v)&&v.slice(11)==='00:00:00.000Z';
// Solo objetos planos de servicios/lean, Date y ObjectId. No ejecutar toJSON arbitrarios.
function normalizar(x){
    let nodos=0;
    function visitar(v,prof){
        exigir(++nodos<=250000&&prof<=35,'evidencia_demasiado_compleja');
        if(v===null||typeof v==='boolean'||typeof v==='string')return v;
        if(typeof v==='number'){exigir(Number.isFinite(v),'evidencia_no_finita');return v===0?0:v;}
        if(v instanceof Date){exigir(Number.isFinite(v.getTime()),'fecha_evidencia_invalida');return v.toISOString();}
        if(v&&v._bsontype==='ObjectId'&&typeof v.toHexString==='function'){
            const s=v.toHexString();exigir(oid(s),'identificador_evidencia_invalido');return s;
        }
        if(Array.isArray(v))return v.map(z=>visitar(z,prof+1));
        exigir(v&&typeof v==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(v)),'tipo_evidencia_invalido');
        const out={};
        for(const k of Object.keys(v).sort()){
            exigir(!['__proto__','constructor','prototype'].includes(k)&&!k.startsWith('$')&&!k.includes('.'),'clave_evidencia_invalida');
            exigir(v[k]!==undefined,'campo_evidencia_indefinido');
            out[k]=visitar(v[k],prof+1);
        }
        return out;
    }
    return visitar(x,0);
}
function canon(x){
    const s=JSON.stringify(normalizar(x));
    exigir(Buffer.byteLength(s,'utf8')<=MAX_BYTES,'instantanea_supera_limite');
    return s;
}
const huella=s=>createHash('sha256').update(s,'utf8').digest('hex');
const tomar=(x,ks)=>Object.fromEntries(ks.map(k=>[k,x[k]??null]));
const iguales=(a,b)=>JSON.stringify(normalizar(a))===JSON.stringify(normalizar(b));
function diaLocal(s,z){
    exigir(fecha(s),'vigencia_procedimiento_invalida');
    let f;try{f=new Intl.DateTimeFormat('en-CA',{timeZone:z,calendar:'gregory',numberingSystem:'latn',year:'numeric',month:'2-digit',day:'2-digit'});}
    catch{throw error('zona_horaria_laboratorio_invalida');}
    const d=Object.fromEntries(f.formatToParts(new Date(s)).map(v=>[v.type,v.value]));
    return d.year+'-'+d.month+'-'+d.day;
}
function documentoRelacionado(x,fechaCalculo){
    const {procedimiento:q,resultado:r,informeVigente:i,muestra:m,ronda:a,zonaHoraria:z}=x;
    exigir(q&&r&&i&&m&&a&&q.identidadCCI&&idIgual(r.muestraId,m._id)&&idIgual(m.rondaId,a._id)&&idIgual(i.rondaId,a._id)&&
        idIgual(a.ubicacionId,q.identidadCCI.ubicacionId)&&oid(a.programaId)&&m.estado==='activa'&&['abierta','cerrada'].includes(a.estado),'ronda_muestra_procedimiento_incompatibles');
    exigir(texto(a.codigo,100)&&texto(a.periodo,100)&&texto(a.nombreProveedor,200)&&texto(a.nombrePrograma,200)&&texto(a.nombreLaboratorio,100)&&texto(m.codigo,100)&&
        texto(m.matriz,150)&&texto(q.matriz,150)&&texto(q.metodologia,200)&&new Intl.Collator('es',{sensitivity:'accent'}).compare(m.matriz,q.matriz)===0,'contexto_documental_incompatible');
    exigir(Array.isArray(m.procedimientosPrevistos)&&m.procedimientosPrevistos.length>=1&&m.procedimientosPrevistos.length<=200&&
        new Set(m.procedimientosPrevistos.map(v=>v.procedimientoId)).size===m.procedimientosPrevistos.length&&new Set(m.procedimientosPrevistos.map(v=>v.familiaProcedimientoId)).size===m.procedimientosPrevistos.length,'plan_muestra_invalido');
    const planes=m.procedimientosPrevistos.filter(v=>idIgual(v.procedimientoId,q._id));
    exigir(planes.length===1,'procedimiento_fuera_plan');
    const plan=planes[0];
    exigir(idIgual(plan.familiaProcedimientoId,q.familiaId)&&plan.procedimientoVersion===q.version&&plan.tipoResultado===q.tipoResultado&&plan.unidadMedida===q.unidadMedida&&
        plan.metodologia===q.metodologia&&texto(plan.analito,100)&&texto(plan.equipo,100)&&plan.analito===q.identidadCCI.analito&&plan.equipo===q.identidadCCI.equipo,'plan_procedimiento_incompatible');
    exigir(fechaDia(a.fechaApertura)&&fechaDia(a.fechaLimiteEnvio)&&a.fechaApertura<=a.fechaLimiteEnvio&&fechaDia(m.fechaRecepcion)&&fechaDia(r.fechaProcesamiento)&&
        a.fechaApertura<=m.fechaRecepcion&&m.fechaRecepcion<=r.fechaProcesamiento&&fecha(r.fechaRevision)&&r.fechaRevision<=fechaCalculo,'fechas_evaluacion_incompatibles');
    if(a.estado==='cerrada')exigir(fecha(a.fechaCierre)&&a.fechaCierre>=r.fechaRevision&&a.fechaCierre<=fechaCalculo&&texto(a.cerradoPor,128)&&texto(a.motivoCierreDocumental,1000),'cierre_documental_incompatible');
    else exigir(a.fechaCierre==null&&a.cerradoPor==null&&a.motivoCierreDocumental==null,'cierre_documental_incompatible');
    exigir(typeof z==='string'&&z.length<=100&&diaLocal(q.fechaInicioVigencia,z)<=r.fechaProcesamiento.slice(0,10)&&
        (q.fechaFinVigencia==null||(fecha(q.fechaFinVigencia)&&q.fechaFinVigencia>q.fechaInicioVigencia&&diaLocal(q.fechaFinVigencia,z)>=r.fechaProcesamiento.slice(0,10))),'vigencia_procedimiento_incompatible');
    exigir(texto(i.codigo,100)&&['captura_manual','transcripcion_pdf','transcripcion_excel'].includes(i.origen)&&
        (i.origen==='captura_manual'||texto(i.referenciaDocumento,500))&&version(i.version)&&
        (i.version===1?i.anteriorId==null:oid(i.anteriorId)&&i.anteriorId!==i._id),'identidad_informe_incompatible');
    return plan;
}
function metaNormal(m){
    exigir(m&&Object.getPrototypeOf(m)===Object.prototype&&Object.keys(m).every(k=>['version','anteriorId','creadoPor','motivo','fechaCalculo'].includes(k))&&version(m.version)&&
        (m.version===1?m.anteriorId==null:oid(m.anteriorId))&&texto(m.creadoPor,128)&&!/[\s]/.test(m.creadoPor)&&texto(m.motivo,1000)&&fecha(m.fechaCalculo),'version_o_autoria_evaluacion_incompatible');
    return {version:m.version,anteriorId:m.anteriorId??null,creadoPor:m.creadoPor,motivo:m.motivo.trim(),fechaCalculo:m.fechaCalculo};
}
function crearDocumentoEvaluacionCCE(entrada,metadatos){
    // El llamador autentica, consulta todas las dependencias vigentes y asigna la nueva version en transaccion.
    const x=normalizar(entrada),meta=metaNormal(normalizar(metadatos));
    exigir(x&&Object.keys(x).every(k=>['procedimiento','resultado','informeVigente','muestra','ronda','precisionCCI','especificaciones','confirmacionesPEEC','criterioETa','zonaHoraria'].includes(k)),'entrada_evaluacion_invalida');
    const plan=documentoRelacionado(x,meta.fechaCalculo);
    const {procedimiento:q,resultado:r,informeVigente:i,muestra:m,ronda:a}=x;
    // Validar el informe completo antes de reducir la instantanea a la fila del resultado.
    const peecCompleto=calcularMetricasPEEC(r,i,q,x.confirmacionesPEEC??{});
    const fila=i.filas.find(v=>v.resultadoId===r._id);
    const camposFila=['resultadoId','tipoResultado','unidadMedida','valorAsignado','valorAsignadoOriginal','desviacionEstandarPEEC','desviacionEstandarPEECOriginal','puntajeZProveedor','puntajeZProveedorOriginal','resultadoEsperado','clasificacionProveedor','criterioProveedor'];
    const insumos={
        procedimiento:tomar(q,['_id','familiaId','version','versionAnteriorId','tipoResultado','unidadMedida','identidadCCI','matriz','metodologia','fechaInicioVigencia','fechaFinVigencia','activo']),
        resultado:tomar(r,['_id','muestraId','procedimientoId','familiaProcedimientoId','procedimientoVersion','tipoResultado','unidadMedida','estado','fechaProcesamiento','fechaEnvio','fechaRecepcionInforme',
            'fechaRevision','revisadoPor','observacionesRevisionDocumental','loteEnvioId','informeId','informeVersion','valorReportado','valorReportadoOriginal','resultadoReportado',
            'valorAsignado','desviacionEstandarPEEC','puntajeZProveedor','resultadoEsperado','clasificacionProveedor','criterioProveedor']),
        informeVigente:{...tomar(i,['_id','rondaId','codigo','version','anteriorId','fechaRecepcion','origen','referenciaDocumento','motivoCorreccion']),
            resultadosIds:[r._id],filas:[tomar(fila,camposFila)]},
        muestra:{...tomar(m,['_id','rondaId','codigo','matriz','fechaRecepcion','estado']),procedimientosPrevistos:[tomar(plan,['procedimientoId','familiaProcedimientoId','procedimientoVersion','analito','equipo','metodologia','tipoResultado','unidadMedida'])]},
        ronda:tomar(a,['_id','programaId','ubicacionId','codigo','periodo','nombreProveedor','nombrePrograma','nombreLaboratorio','fechaApertura','fechaLimiteEnvio','estado','fechaCierre','cerradoPor','motivoCierreDocumental']),
        precisionCCI:x.precisionCCI??null,especificaciones:x.especificaciones??[],confirmacionesPEEC:x.confirmacionesPEEC??{},criterioETa:x.criterioETa??{},zonaHoraria:x.zonaHoraria
    };
    // El usuario no proporciona la historia ETa ni el CV directamente: los obtiene el servicio.
    const peec=calcularMetricasPEEC(insumos.resultado,insumos.informeVigente,insumos.procedimiento,insumos.confirmacionesPEEC);
    exigir(iguales(peec,peecCompleto),'proyeccion_peec_incompatible');
    if(q.tipoResultado==='cualitativo')exigir(insumos.precisionCCI===null&&Array.isArray(insumos.especificaciones)&&insumos.especificaciones.length===0,'insumos_numericos_no_aplican');
    const eta=resolverETaPEEC(peec,insumos.especificaciones,insumos.criterioETa,insumos.zonaHoraria);
    const et=calcularErrorTotalCCE({procedimiento:insumos.procedimiento,peec,precisionCCI:insumos.precisionCCI,eta});
    const sigma=calcularSigmaCCE(et);
    const estado=q.tipoResultado==='cualitativo'?'no_aplica_cualitativo':et.estado==='et_comparado'&&sigma.estado==='sigma_disponible'?'evaluada':'no_evaluable';
    const motivos=estado==='evaluada'?[]:[...new Set([...et.motivos,...sigma.motivos])];
    exigir(estado==='evaluada'||motivos.length>0,'motivo_evaluacion_requerido');
    const motivoNoEvaluable=estado==='evaluada'?null:motivos.join('; ');
    exigir(motivoNoEvaluable===null||motivoNoEvaluable.length<=4000,'motivos_evaluacion_excesivos');
    const metricas=estado!=='evaluada'?null:{
        sesgoPorcentual:et.metricas.diferenciaPorcentualFirmada,magnitudSesgoPorcentual:et.metricas.magnitudDiferenciaPorcentual,
        cvPorcentual:et.metricas.cvPorcentual,etaPorcentual:et.metricas.etaPorcentual,factorErrorTotal:et.metricas.factorErrorTotal,
        errorTotalEstimadoPorcentual:et.metricas.errorTotalEstimadoPorcentual,cumpleEta:et.metricas.cumpleEta,
        ...sigma.metricas
    };
    const snapshot={formato:FORMATO,versionCalculo:p.version,autorizaUsoClinico:false,aplicaReglasCCI:false,metadatos:meta,insumos,
        motores:{peec,eta,errorTotal:et,sigma},estado,motivos,metricas};
    const evidenciaJSON=canon(snapshot);
    return {procedimientoId:q._id,familiaProcedimientoId:q.familiaId,procedimientoVersion:q.version,rondaId:a._id,muestraId:m._id,
        resultadoId:r._id,informeId:i._id,informeVersion:i.version,tipoResultado:q.tipoResultado,unidadMedida:q.unidadMedida,
        ...meta,versionCalculo:p.version,estado,motivoNoEvaluable,motivos,metricas,evidenciaJSON,huellaEvidencia:huella(evidenciaJSON)};
}
function verificarDocumentoEvaluacionCCE(doc){
    const campos=['procedimientoId','familiaProcedimientoId','procedimientoVersion','rondaId','muestraId','resultadoId','informeId','informeVersion',
        'tipoResultado','unidadMedida','version','anteriorId','creadoPor','motivo','fechaCalculo','versionCalculo','estado','motivoNoEvaluable','motivos','metricas','evidenciaJSON','huellaEvidencia'];
    const d=normalizar(tomar(doc,campos));
    exigir(typeof d.evidenciaJSON==='string'&&Buffer.byteLength(d.evidenciaJSON,'utf8')<=MAX_BYTES&&typeof d.huellaEvidencia==='string'&&huella(d.evidenciaJSON)===d.huellaEvidencia,'huella_evaluacion_incompatible');
    let snapshot;try{snapshot=JSON.parse(d.evidenciaJSON);}catch{throw error('json_evaluacion_invalido');}
    exigir(snapshot?.formato===FORMATO&&snapshot.versionCalculo===p.version&&canon(snapshot)===d.evidenciaJSON,'formato_evaluacion_incompatible');
    const esperado=crearDocumentoEvaluacionCCE(snapshot.insumos,snapshot.metadatos);
    exigir(iguales(esperado,d),'evaluacion_no_reproducible');
    return snapshot;
}
module.exports={crearDocumentoEvaluacionCCE,verificarDocumentoEvaluacionCCE,FORMATO,MAX_BYTES};
