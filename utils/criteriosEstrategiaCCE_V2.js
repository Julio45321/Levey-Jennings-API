'use strict';
// Motor puro de elegibilidad y referencia documental. Ninguna I/O ni cambio CCI.
// Las dependencias (procedimiento, resultados y evaluaciones) las carga el servidor.
const Decimal=require('decimal.js');
const {POLITICA_ESTRATEGIA_CCE_V2:p}=require('../config/criteriosEstrategiaCCE_V2');
const {verificarDocumentoEvaluacionCCE}=require('./instantaneaEvaluacionCCE_V2');
const D=Decimal.clone({precision:50,rounding:Decimal.ROUND_HALF_EVEN});
const error=(status,codigo)=>Object.assign(new Error(codigo),{status,codigo,esErrorCCE:true});
const exigir=(v,status,c)=>{if(!v)throw error(status,c);};
const oid=v=>typeof v==='string'&&/^[a-f0-9]{24}$/i.test(v);
const id=v=>v==null?null:String(v);
const misma=(a,b)=>oid(id(a))&&oid(id(b))&&id(a)===id(b);
const version=v=>Number.isSafeInteger(v)&&v>0;
const texto=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const esPlano=v=>v&&Object.getPrototypeOf(v)===Object.prototype;
const patron=/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;
function claves(v,ks){exigir(esPlano(v)&&Object.keys(v).every(k=>ks.includes(k)),400,'campos_planificacion_invalidos');}
function validarSolicitudEstrategia(x){
    claves(x,['metodoSeleccion','nivelesControl','justificacionSeleccion','considerarAQA50','justificacionAQA50']);
    exigir(p.metodos.includes(x.metodoSeleccion),400,'metodo_seleccion_invalido');
    const ns=x.nivelesControl;
    exigir(Array.isArray(ns)&&p.materiales.includes(ns.length)&&ns.every(n=>p.niveles.includes(n))&&new Set(ns).size===ns.length,400,'niveles_control_invalidos');
    exigir(texto(x.justificacionSeleccion,4000),400,'justificacion_seleccion_requerida');
    exigir(x.considerarAQA50===undefined||typeof x.considerarAQA50==='boolean',400,'confirmacion_aqa_invalida');
    const aqa=x.considerarAQA50===true;
    if(aqa)exigir(x.metodoSeleccion==='opspecs'&&texto(x.justificacionAQA50,2000),400,'aqa50_requiere_justificacion');
    else exigir(x.justificacionAQA50==null,400,'justificacion_aqa_sin_confirmacion');
    const nivelesControl=p.niveles.filter(n=>ns.includes(n));
    return {metodoSeleccion:x.metodoSeleccion,nivelesControl,numeroMateriales:nivelesControl.length,justificacionSeleccion:x.justificacionSeleccion.trim(),
        considerarAQA50:aqa,justificacionAQA50:aqa?x.justificacionAQA50.trim():null};
}
function ordenExploratorioCartas(numeroMateriales,considerarAQA50=false){
    exigir(p.materiales.includes(numeroMateriales)&&typeof considerarAQA50==='boolean',400,'materiales_o_aqa_invalidos');
    const out=[{numeroMediciones:numeroMateriales,aqaObjetivo:90},{numeroMediciones:numeroMateriales*2,aqaObjetivo:90}];
    if(considerarAQA50)out.push({numeroMediciones:numeroMateriales,aqaObjetivo:50},{numeroMediciones:numeroMateriales*2,aqaObjetivo:50});
    // Son cartas a examinar, NO probabilidades observadas ni opciones aprobadas.
    return out.map(x=>({...x,requiereCartaVerificada:true,probabilidadFalsoRechazo:null,compatibilidadOperacional:null}));
}
function decimalArchivado(m,n){
    exigir(typeof m==='string'&&m.length<=120&&patron.test(m)&&typeof n==='number'&&Number.isFinite(n),409,'decimal_planificacion_invalido');
    const d=new D(m);exigir(d.isFinite()&&d.toNumber()===n&&(n!==0||d.isZero()),409,'decimal_planificacion_incompatible');return d;
}
function tablaDocumental(metodo,decimal,valor,numeroMateriales){
    exigir(['sigma','delta_escrit'].includes(metodo),400,'tabla_no_disponible');
    const d=decimalArchivado(decimal,valor);
    exigir(p.materiales.includes(numeroMateriales),400,'materiales_invalidos');
    if(numeroMateriales!==2)return {metodo,valor,decimal,estado:'tabla_no_aplicable_a_materiales',desempenoDocumental:null,opcionesDocumentales:[]};
    const f=p.tablas[metodo].find(x=>x.minimo===null||d.gte(x.minimo));
    return {metodo,valor,decimal,estado:'referencia_documental_no_validada',desempenoDocumental:f.desempeno,
        opcionesDocumentales:f.opciones.map(reglas=>({reglas:[...reglas],numeroMediciones:f.desempeno==='pobre'?4:2,
            requiereRevision:true,probabilidadDeteccion:null,probabilidadFalsoRechazo:null})),
        requiereInvestigacion:f.desempeno==='pobre'};
}
function identidadCompatible(a,b){
    const ks=['ubicacionId','departamentoId','equipoId','analitoId','numeroSerie','metodoCCI','unidadCCI','versionConfiguracionCCI'];
    return a&&b&&ks.every(k=>String(a[k]??'')===String(b[k]??''));
}
function revisarUna(procedimiento,x,sol){
    // Los tres documentos provienen de consultas de servidor. La solicitud web no los elige ni los construye.
    const e=x?.evaluacion,r=x?.resultadoVigente,ultima=x?.ultimaEvaluacion;
    exigir(e&&r&&ultima&&oid(id(e._id))&&misma(e._id,ultima._id)&&e.version===ultima.version,409,'evaluacion_no_vigente');
    exigir(misma(e.procedimientoId,procedimiento._id)&&misma(e.familiaProcedimientoId,procedimiento.familiaId)&&
        e.procedimientoVersion===procedimiento.version&&misma(e.resultadoId,r._id)&&misma(r.procedimientoId,procedimiento._id)&&
        misma(r.familiaProcedimientoId,procedimiento.familiaId)&&r.procedimientoVersion===procedimiento.version&&r.estado==='revisado'&&
        misma(r.informeId,e.informeId)&&r.informeVersion===e.informeVersion,409,'procedimiento_resultado_o_informe_incompatible');
    const s=verificarDocumentoEvaluacionCCE(e);
    exigir(e.versionCalculo===p.versionEvaluacion&&s.versionCalculo===p.versionEvaluacion&&s.autorizaUsoClinico===false&&s.aplicaReglasCCI===false&&
        e.tipoResultado===procedimiento.tipoResultado&&e.unidadMedida===procedimiento.unidadMedida&&s.insumos.procedimiento.matriz===procedimiento.matriz&&
        s.insumos.procedimiento.metodologia===procedimiento.metodologia&&identidadCompatible(s.insumos.procedimiento.identidadCCI,procedimiento.identidadCCI),409,'evidencia_planificacion_incompatible');
    const anterior=s.insumos.resultado;
    const campos=['tipoResultado','unidadMedida','valorReportado','valorReportadoOriginal','resultadoReportado','valorAsignado','desviacionEstandarPEEC',
        'puntajeZProveedor','resultadoEsperado','clasificacionProveedor','criterioProveedor','revisadoPor','observacionesRevisionDocumental'];
    const fecha=v=>v instanceof Date&&Number.isFinite(v.getTime())?v.toISOString():v;
    exigir(campos.every(k=>(r[k]??null)===(anterior[k]??null))&&['fechaProcesamiento','fechaEnvio','fechaRecepcionInforme','fechaRevision'].every(k=>fecha(r[k])===anterior[k])&&
        misma(r.muestraId,anterior.muestraId)&&misma(r.loteEnvioId,anterior.loteEnvioId),409,'resultado_cambio_desde_evaluacion');
    const nivel=s.insumos.precisionCCI?.nivelControl??null;
    if(nivel!==null)exigir(sol.nivelesControl.includes(nivel),409,'nivel_ajeno_a_planificacion');
    const out={evaluacionId:id(e._id),evaluacionVersion:e.version,resultadoId:id(r._id),informeId:id(e.informeId),informeVersion:e.informeVersion,
        huellaEvidencia:e.huellaEvidencia,fechaProcesamiento:s.motores.peec.procedencia.fechaProcesamiento,
        fechaCalculo:s.metadatos.fechaCalculo,nivelControl:nivel,estadoEvaluacion:e.estado,
        motivos:[...e.motivos],metricas:null,eta:null,sigma:null,deltaEScrit:null,requiereInvestigacion:false};
    if(e.estado!=='evaluada')return out;
    exigir(nivel!==null&&s.motores.eta.especificacion&&s.motores.sigma.estado==='sigma_disponible',409,'evaluacion_sin_evidencia_completa');
    out.metricas={...s.metricas};
    out.eta={especificacionId:s.motores.eta.especificacion.especificacionId,version:s.motores.eta.especificacion.version};
    const m=s.motores.sigma.metricasDecimales;
    out.sigma=tablaDocumental('sigma',m.sigmaMetrico,s.metricas.sigmaMetrico,sol.numeroMateriales);
    out.deltaEScrit=tablaDocumental('delta_escrit',m.deltaEScrit,s.metricas.deltaEScrit,sol.numeroMateriales);
    out.requiereInvestigacion=s.metricas.cumpleEta!==true||out.sigma.requiereInvestigacion===true||out.deltaEScrit.requiereInvestigacion===true||
        new D(m.sigmaMetrico).lte(0)||new D(m.deltaEScrit).lte(0);
    return out;
}
function prepararRevisionEstrategiaCCE({procedimiento:q,evidencias,solicitud}={}){
    const sol=validarSolicitudEstrategia(solicitud);
    exigir(q&&oid(id(q._id))&&oid(id(q.familiaId))&&version(q.version)&&q.activo===true&&q.fechaFinVigencia==null&&
        ['cuantitativo','cualitativo'].includes(q.tipoResultado),409,'procedimiento_no_activo_o_incompatible');
    exigir(Array.isArray(evidencias)&&evidencias.length>=1&&evidencias.length<=p.maxEvaluaciones,400,'numero_evaluaciones_invalido');
    const xs=evidencias.map(x=>revisarUna(q,x,sol));
    exigir(new Set(xs.map(x=>x.evaluacionId)).size===xs.length&&new Set(xs.map(x=>x.resultadoId)).size===xs.length,409,'evaluaciones_o_resultados_duplicados');
    // No mezclar versiones ETa en una sola seleccion; no promediar Sigma, CV o sesgo.
    const completas=xs.filter(x=>x.estadoEvaluacion==='evaluada');
    const metas=new Set(completas.map(x=>x.eta.especificacionId+':'+x.eta.version));
    const cobertura=sol.nivelesControl.map(n=>({nivelControl:n,evaluaciones:xs.filter(x=>x.nivelControl===n).length,evaluables:completas.filter(x=>x.nivelControl===n).length}));
    const motivos=[];
    if(q.tipoResultado==='cualitativo')motivos.push('planificacion_numerica_no_aplica');
    if(completas.length!==xs.length)motivos.push('evaluaciones_no_evaluables');
    if(cobertura.some(x=>x.evaluables===0))motivos.push('cobertura_incompleta_de_niveles');
    if(metas.size>1)motivos.push('especificaciones_eta_diferentes');
    if(sol.numeroMateriales!==2&&['sigma','delta_escrit'].includes(sol.metodoSeleccion))motivos.push('tabla_no_aplica_a_tres_materiales');
    if(completas.some(x=>x.requiereInvestigacion))motivos.push('desempeno_requiere_investigacion');
    const discrepancias=completas.filter(x=>x.sigma.desempenoDocumental!==null&&x.deltaEScrit.desempenoDocumental!==null&&x.sigma.desempenoDocumental!==x.deltaEScrit.desempenoDocumental).map(x=>x.evaluacionId);
    if(discrepancias.length)motivos.push('criterios_documentales_no_coinciden');
    const estado=q.tipoResultado==='cualitativo'?'no_aplica_cualitativo':
        motivos.length?'requiere_revision_adicional':'evidencia_para_revision_tecnica';
    // Nunca elegir ni autorizar automáticamente reglas, aun si no hay motivos.
    return {versionPolitica:p.version,alcance:p.alcance,procedimientoId:id(q._id),familiaProcedimientoId:id(q.familiaId),procedimientoVersion:q.version,
        estado,motivos,solicitud:sol,cobertura,evaluaciones:xs,discrepancias,fuenteTabla:p.fuenteTabla,
        cartasAConsultar:sol.metodoSeleccion==='opspecs'?ordenExploratorioCartas(sol.numeroMateriales,sol.considerarAQA50):[],
        reglasSeleccionadas:null,numeroMedicionesSeleccionado:null,requiereRevisionTecnica:true,autorizaEstrategia:false,autorizaUsoClinico:false,aplicaReglasCCI:false};
}
module.exports={validarSolicitudEstrategia,ordenExploratorioCartas,tablaDocumental,prepararRevisionEstrategiaCCE};
