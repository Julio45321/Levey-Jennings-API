'use strict';
// Solo evidencia archivada y reproducida; no sustituye datos faltantes ni recalcula CCI.
const {verificarDocumentoEvaluacionCCE}=require('./instantaneaEvaluacionCCE_V2');
const MAX_RESULTADOS=120;
const error=(status,codigo)=>Object.assign(new Error(codigo),{status,codigo,esErrorCCE:true});
const exigir=(x,status,c)=>{if(!x)throw error(status,c);};
const id=v=>v==null?null:String(v);
const oid=v=>typeof v==='string'&&/^[a-f0-9]{24}$/i.test(v);
const version=v=>Number.isSafeInteger(v)&&v>=1;
const niveles=['Nivel 1','Nivel 2','Nivel 3'];
const patron=/^\d{4}-\d\d-\d\d$/;
function fecha(v){
    exigir(typeof v==='string'&&patron.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00.000Z'))&&new Date(v+'T00:00:00.000Z').toISOString().slice(0,10)===v,400,'fecha_grafica_invalida');
    return v;
}
function validarFiltroGraficas(x){
    exigir(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>['desde','hasta'].includes(k)),400,'filtro_grafica_invalido');
    const desde=fecha(x.desde),hasta=fecha(x.hasta),dias=(Date.parse(hasta)-Date.parse(desde))/86400000+1;
    exigir(dias>=1&&dias<=366,400,'periodo_grafica_invalido_o_excesivo');
    return {desde,hasta};
}
function identidadProcedimiento(q){
    exigir(q&&oid(id(q._id))&&oid(id(q.familiaId))&&version(q.version)&&['cuantitativo','cualitativo'].includes(q.tipoResultado)&&
        typeof q.identidadCCI?.analito==='string'&&typeof q.identidadCCI?.equipo==='string'&&typeof q.matriz==='string'&&typeof q.metodologia==='string',409,'procedimiento_grafica_incompatible');
    return {procedimientoId:id(q._id),familiaProcedimientoId:id(q.familiaId),procedimientoVersion:q.version,
        analito:q.identidadCCI.analito,equipo:q.identidadCCI.equipo,laboratorio:q.identidadCCI.laboratorio??null,
        matriz:q.matriz,metodologia:q.metodologia,tipoResultado:q.tipoResultado,unidadMedida:q.unidadMedida??null};
}
function extraerPuntoGraficaCCE(doc){
    exigir(doc&&oid(id(doc._id)),409,'evaluacion_grafica_sin_identidad');
    const s=verificarDocumentoEvaluacionCCE(doc),q=identidadProcedimiento(s.insumos.procedimiento),peec=s.motores.peec;
    const n=s.insumos.precisionCCI?.nivelControl??null;
    exigir(n===null||niveles.includes(n),409,'nivel_grafica_invalido');
    const punto={evaluacionId:id(doc._id),evaluacionVersion:doc.version,resultadoId:doc.resultadoId.toString(),
        informeId:doc.informeId.toString(),informeVersion:doc.informeVersion,rondaId:doc.rondaId.toString(),muestraId:doc.muestraId.toString(),
        fechaProcesamiento:fecha(peec.procedencia.fechaProcesamiento),fechaCalculo:s.metadatos.fechaCalculo,nivelControl:n,
        estado:doc.estado,motivos:[...s.motivos],huellaEvidencia:doc.huellaEvidencia,
        sigmaMetrico:null,deltaEScrit:null,opspecsXPorcentual:null,opspecsYPorcentual:null,metricas:null,decimales:null,especificacionETa:null};
    if(doc.estado==='evaluada'){
        exigir(n!==null&&s.motores.sigma.estado==='sigma_disponible'&&s.motores.eta.especificacion,409,'grafica_sin_evidencia_evaluable');
        const ks=['sigmaMetrico','deltaEScrit','opspecsXPorcentual','opspecsYPorcentual'];
        for(const k of ks){
            exigir(typeof s.metricas[k]==='number'&&Number.isFinite(s.metricas[k]),409,'metrica_grafica_invalida');
            punto[k]=s.metricas[k];
        }
        exigir(punto.opspecsXPorcentual>0&&punto.opspecsYPorcentual>=0,409,'coordenadas_grafica_invalidas');
        punto.metricas={...s.metricas};
        punto.decimales={...s.motores.sigma.metricasDecimales};
        punto.especificacionETa={especificacionId:s.motores.eta.especificacion.especificacionId,version:s.motores.eta.especificacion.version,
            fuente:s.motores.eta.especificacion.fuente};
    }
    return {procedimiento:q,punto};
}
function construirDatosGraficasCCE({procedimiento,extraidos,periodo=null,modo='ultima_version_por_resultado',sinEvaluacion=0}){
    const q=identidadProcedimiento(procedimiento);
    exigir(['ultima_version_por_resultado','evaluacion_archivada'].includes(modo)&&Array.isArray(extraidos)&&extraidos.length<=MAX_RESULTADOS&&
        Number.isSafeInteger(sinEvaluacion)&&sinEvaluacion>=0,409,'listado_grafica_invalido');
    const rango=periodo===null?null:validarFiltroGraficas(periodo);
    exigir(modo==='evaluacion_archivada'?extraidos.length===1:rango!==null,409,'modo_o_periodo_grafica_incompatible');
    const resultados=new Set(),evaluaciones=new Set(),puntos=[];
    for(const {procedimiento:origen,punto:x} of extraidos){
        exigir(origen&&Object.keys(q).every(k=>q[k]===origen[k])&&x&&oid(x.evaluacionId)&&oid(x.resultadoId)&&version(x.evaluacionVersion)&&
            !resultados.has(x.resultadoId)&&!evaluaciones.has(x.evaluacionId),409,'procedimiento_o_evaluacion_grafica_duplicada');
        exigir(!rango||(x.fechaProcesamiento>=rango.desde&&x.fechaProcesamiento<=rango.hasta),409,'evaluacion_fuera_fecha_grafica');
        resultados.add(x.resultadoId);evaluaciones.add(x.evaluacionId);puntos.push(x);
    }
    puntos.sort((a,b)=>a.fechaProcesamiento.localeCompare(b.fechaProcesamiento)||a.resultadoId.localeCompare(b.resultadoId));
    const porFecha=new Map();for(const x of puntos)porFecha.set(x.fechaProcesamiento,(porFecha.get(x.fechaProcesamiento)||0)+1);
    const vistos=new Map();
    const registros=puntos.map((x,i)=>{
        const orden=(vistos.get(x.fechaProcesamiento)||0)+1;vistos.set(x.fechaProcesamiento,orden);
        const etiqueta=x.fechaProcesamiento.slice(8,10)+'/'+x.fechaProcesamiento.slice(5,7)+'/'+x.fechaProcesamiento.slice(0,4)+(porFecha.get(x.fechaProcesamiento)>1?' ('+orden+')':'');
        return {...x,indice:i,etiqueta};
    });
    const evaluables=registros.filter(r=>r.estado==='evaluada').length;
    return {formato:'CCE-V2-GRAFICAS-1',procedimiento:q,modo,periodo:rango,registros,total:registros.length,evaluables,
        noEvaluables:registros.filter(r=>r.estado==='no_evaluable').length,cualitativos:registros.filter(r=>r.estado==='no_aplica_cualitativo').length,
        resultadosRevisadosSinEvaluacion:sinEvaluacion,estado:evaluables?'puntos_disponibles':q.tipoResultado==='cualitativo'?'no_aplica_cualitativo':'sin_puntos_evaluables',
        autorizaUsoClinico:false,aplicaReglasCCI:false,curvasDecisionOPSpecs:false,probabilidadesVerificadas:false,unePuntos:false};
}
module.exports={MAX_RESULTADOS,validarFiltroGraficas,identidadProcedimiento,extraerPuntoGraficaCCE,construirDatosGraficasCCE};
