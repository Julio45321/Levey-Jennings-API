'use strict';
// Motor puro de DEMO. No lee bases ni modifica resultados, informes o CCI.
const Decimal=require('decimal.js');
const {POLITICA_CCE_V2}=require('../config/criteriosEvaluacionCCE_V2');
const D=Decimal.clone({precision:50,rounding:Decimal.ROUND_HALF_EVEN});
const patron=/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;
const error=(status,codigo)=>Object.assign(new Error(codigo),{status,codigo,esErrorCCE:true});
const exigir=(x,codigo)=>{if(!x)throw error(409,codigo);};
const oid=x=>x!=null&&/^[a-f0-9]{24}$/i.test(String(x));
const mismaId=(a,b)=>oid(a)&&oid(b)&&String(a)===String(b);
const version=x=>Number.isSafeInteger(x)&&x>=1;
const texto=(x,max)=>typeof x==='string'&&x.trim().length>0&&x.length<=max;
const iguales=(a,b)=>(a??null)===(b??null);
function instante(v){
    const s=v instanceof Date&&Number.isFinite(v.getTime())?v.toISOString():v;
    exigir(typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s,'fecha_documental_invalida');
    return s;
}
function fechaCalendario(v){
    const s=instante(v);
    exigir(s.slice(11)==='00:00:00.000Z','fecha_calendario_invalida');
    return s.slice(0,10);
}
function confirmaciones(x={}){
    const permitidas=['escalaRazonConfirmada','justificacionEscala','deEvaluacionPEECConfirmada','justificacionDEPEEC'];
    if(!x||Object.getPrototypeOf(x)!==Object.prototype||Object.keys(x).some(k=>!permitidas.includes(k)))throw error(400,'confirmaciones_invalidas');
    const out={};
    for(const [b,j] of [['escalaRazonConfirmada','justificacionEscala'],['deEvaluacionPEECConfirmada','justificacionDEPEEC']]){
        if(x[b]!==undefined&&typeof x[b]!=='boolean')throw error(400,'confirmacion_booleana_requerida');
        out[b]=x[b]===true;
        if(out[b]&&(!texto(x[j],2000)||/[\u0000-\u001f\u007f]/.test(x[j])))throw error(400,'justificacion_tecnica_requerida');
        if(!out[b]&&x[j]!=null)throw error(400,'justificacion_sin_confirmacion');
        out[j]=out[b]?x[j].trim():null;
    }
    return out;
}
// Una cifra sin original queda indisponible; una contradiccion entre cifrado y original bloquea la fuente.
function decimalOriginal(obj,campo,motivos){
    const n=obj[campo],s=obj[campo+'Original'];
    if(n==null){exigir(s==null,'original_sin_valor_'+campo);return null;}
    exigir(typeof n==='number'&&Number.isFinite(n),'valor_no_finito_'+campo);
    if(s==null){motivos.push('original_ausente_'+campo);return null;}
    exigir(typeof s==='string'&&s.length<=80&&patron.test(s),'original_invalido_'+campo);
    const d=new D(s);
    exigir(d.isFinite()&&d.eq(new D(String(n))),'original_no_coincide_'+campo);
    return d;
}
// Recibe documentos cargados por el servidor, no objetos controlados por el navegador.
// La futura ruta verificara que informeVigente sea realmente la ultima version del informe
// y la pertenencia del resultado a muestra/ronda antes de invocar esta funcion.
function calcularMetricasPEEC(resultado,informeVigente,procedimiento,solicitud={}){
    const r=resultado,i=informeVigente,p=procedimiento,c=confirmaciones(solicitud);
    exigir(r&&i&&p&&oid(r._id)&&oid(r.muestraId)&&oid(i._id)&&oid(i.rondaId)&&oid(p._id)&&oid(p.familiaId),'identidad_documental_incompleta');
    exigir(r.estado==='revisado'&&texto(r.revisadoPor,128)&&texto(r.observacionesRevisionDocumental,1000)&&r.fechaRevision&&oid(r.loteEnvioId),'revision_documental_requerida');
    exigir(mismaId(r.informeId,i._id)&&version(i.version)&&r.informeVersion===i.version,'informe_no_coincide_con_revision');
    exigir(mismaId(r.procedimientoId,p._id)&&mismaId(r.familiaProcedimientoId,p.familiaId)&&version(p.version)&&r.procedimientoVersion===p.version,'procedimiento_version_incompatible');
    exigir(Array.isArray(i.filas)&&i.filas.length>0&&i.filas.length<=500&&Array.isArray(i.resultadosIds)&&i.resultadosIds.length===i.filas.length,'filas_informe_invalidas');
    const ids=i.resultadosIds.map(String),idsFilas=i.filas.map(f=>String(f?.resultadoId));
    exigir(ids.every(oid)&&idsFilas.every(oid)&&new Set(ids).size===ids.length&&new Set(idsFilas).size===idsFilas.length&&idsFilas.every(id=>ids.includes(id)),'filas_informe_incompatibles');
    const f=i.filas.find(x=>mismaId(x.resultadoId,r._id));
    exigir(f,'resultado_ausente_del_informe');
    exigir(['cuantitativo','cualitativo'].includes(r.tipoResultado)&&r.tipoResultado===p.tipoResultado&&r.tipoResultado===f.tipoResultado,'tipo_resultado_incompatible');
    const procesamiento=fechaCalendario(r.fechaProcesamiento),envio=fechaCalendario(r.fechaEnvio),recepcion=fechaCalendario(i.fechaRecepcion),revision=instante(r.fechaRevision);
    exigir(fechaCalendario(r.fechaRecepcionInforme)===recepcion&&procesamiento<=envio&&envio<=recepcion&&revision>=instante(i.fechaRecepcion),'fechas_documentales_incompatibles');
    for(const k of ['valorAsignado','desviacionEstandarPEEC','puntajeZProveedor','resultadoEsperado','clasificacionProveedor','criterioProveedor']){
        exigir(iguales(r[k],f[k]),'resultado_no_coincide_con_informe_'+k);
    }
    const motivos=[],metricas={diferenciaFirmada:null,diferenciaPorcentualFirmada:null,magnitudDiferenciaPorcentual:null,puntajeZCalculado:null};
    const metricasDecimales={...metricas};
    const salida={estado:'no_evaluable_peec',versionPolitica:POLITICA_CCE_V2.version,alcance:'estimacion_peec_exploratoria',
        autorizaUsoClinico:false,confirmaciones:c,motivos,metricas,metricasDecimales,
        procedencia:{procedimientoId:String(p._id),familiaProcedimientoId:String(p.familiaId),procedimientoVersion:p.version,
            muestraId:String(r.muestraId),rondaId:String(i.rondaId),resultadoId:String(r._id),loteEnvioId:String(r.loteEnvioId),informeId:String(i._id),informeVersion:i.version,
            fechaProcesamiento:procesamiento,fechaEnvio:envio,fechaRecepcionInforme:recepcion,fechaRevision:revision,revisadoPor:r.revisadoPor},
        peec:{tipoResultado:r.tipoResultado,unidadMedida:r.unidadMedida??null,valorReportado:r.valorReportado??null,
            valorReportadoOriginal:r.valorReportadoOriginal??null,valorAsignado:f.valorAsignado??null,valorAsignadoOriginal:f.valorAsignadoOriginal??null,
            desviacionEstandarPEEC:f.desviacionEstandarPEEC??null,desviacionEstandarPEECOriginal:f.desviacionEstandarPEECOriginal??null,
            puntajeZProveedor:f.puntajeZProveedor??null,puntajeZProveedorOriginal:f.puntajeZProveedorOriginal??null,
            resultadoReportado:r.resultadoReportado??null,resultadoEsperado:f.resultadoEsperado??null,
            clasificacionProveedor:f.clasificacionProveedor??null,criterioProveedor:f.criterioProveedor??null}
    };
    if(r.tipoResultado==='cualitativo'){
        exigir(r.unidadMedida==null&&p.unidadMedida==null&&f.unidadMedida==null&&texto(r.resultadoReportado,200)&&
            r.valorReportado==null&&r.valorReportadoOriginal==null&&
            ['valorAsignado','desviacionEstandarPEEC','puntajeZProveedor'].every(k=>f[k]==null&&f[k+'Original']==null),'datos_cualitativos_incompatibles');
        salida.estado='no_aplica_cualitativo';motivos.push('metricas_numericas_no_aplican');
        return salida;
    }
    exigir(texto(r.unidadMedida,80)&&r.unidadMedida===p.unidadMedida&&r.unidadMedida===f.unidadMedida,'unidad_peec_incompatible');
    exigir(r.resultadoReportado==null&&f.resultadoEsperado==null,'resultado_cuantitativo_incompatible');
    const informado=decimalOriginal(r,'valorReportado',motivos);
    const asignado=decimalOriginal(f,'valorAsignado',motivos);
    const de=decimalOriginal(f,'desviacionEstandarPEEC',motivos);
    decimalOriginal(f,'puntajeZProveedor',motivos);// conservarlo, nunca usarlo como sustituto de Z calculado.
    if(informado===null)motivos.push('valor_reportado_no_disponible');
    if(asignado===null)motivos.push('valor_asignado_no_disponible');
    if(!c.escalaRazonConfirmada)motivos.push('escala_razon_no_confirmada');
    if(asignado!==null&&asignado.lte(0))motivos.push('valor_asignado_no_positivo');
    if(de===null)motivos.push('de_evaluacion_no_disponible');
    else if(de.lte(0))motivos.push('de_evaluacion_no_positiva');
    if(!c.deEvaluacionPEECConfirmada)motivos.push('de_evaluacion_no_confirmada');
    function registrar(k,v){
        const n=v.toNumber();
        if(!v.isFinite()||!Number.isFinite(n)||(n===0&&!v.isZero())){
            motivos.push('rango_numerico_'+k);return;
        }
        metricas[k]=n===0?0:n;
        metricasDecimales[k]=v.isZero()?'0':v.toString();
    }
    if(informado!==null&&asignado!==null){
        const delta=informado.minus(asignado);
        registrar('diferenciaFirmada',delta);
        if(c.escalaRazonConfirmada&&asignado.gt(0)){
            const rel=delta.div(asignado).times(100);
            registrar('diferenciaPorcentualFirmada',rel);
            registrar('magnitudDiferenciaPorcentual',rel.abs());
        }
        if(c.deEvaluacionPEECConfirmada&&de!==null&&de.gt(0))registrar('puntajeZCalculado',delta.div(de));
    }
    const valores=Object.values(metricas);
    if(valores.every(v=>v!==null))salida.estado='metricas_peec_disponibles';
    else if(valores.some(v=>v!==null))salida.estado='metricas_peec_parciales';
    // El Z recibido, si existe, vive solo en peec y no genera una clasificacion nueva.
    return salida;
}
module.exports={calcularMetricasPEEC};
