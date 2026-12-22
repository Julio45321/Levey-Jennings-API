'use strict';
// Composicion pura de insumos de los puntos 3.2, 3.3 y 3.4.
// Solo se emplea con objetos generados en el servidor. No admitir calculos del cliente.
const Decimal=require('decimal.js');
const {POLITICA_CCE_V2:p,validarPeriodoCCI,verificarSuficiencia}=require('../config/criteriosEvaluacionCCE_V2');
const {calcularPrecisionObservada}=require('./precisionObservadaCCE_V2');
const D=Decimal.clone({precision:50,rounding:Decimal.ROUND_HALF_EVEN});
const factor=()=>new D(String(p.factorErrorTotal));
const error=codigo=>Object.assign(new Error(codigo),{status:409,codigo,esErrorCCE:true});
const exigir=(x,c)=>{if(!x)throw error(c);};
const oid=v=>v!=null&&/^[a-f0-9]{24}$/i.test(String(v));
const version=v=>Number.isSafeInteger(v)&&v>0;
const igualId=(a,b)=>oid(a)&&oid(b)&&String(a)===String(b);
const positivo=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const patron=/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;
const dia=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v?v.slice(0,10):null;
function decimalTrabajo(v,s,c){
    exigir(typeof v==='number'&&Number.isFinite(v)&&typeof s==='string'&&s.length<=120&&patron.test(s),c);
    const d=new D(s);
    exigir(d.isFinite()&&d.toNumber()===v&&(v!==0||d.isZero()),c);
    return d;
}
function mismaProcedenciaCCI(x,proc){
    const a=x?.procedenciaProcedimiento;
    exigir(a&&igualId(a.procedimientoId,proc._id)&&igualId(a.familiaProcedimientoId,proc.familiaId)&&a.procedimientoVersion===proc.version,'procedencia_cci_incompatible');
    const k=['ubicacionId','departamentoId','equipoId','analitoId','numeroSerie','metodoCCI','unidadCCI','versionConfiguracionCCI'];
    exigir(x.identidadCCI&&proc.identidadCCI&&k.slice(0,4).every(z=>oid(proc.identidadCCI[z]))&&version(proc.identidadCCI.versionConfiguracionCCI)&&
        k.every(z=>String(x.identidadCCI[z]??'')===String(proc.identidadCCI[z]??''))&&x.unidadMedida===proc.unidadMedida&&proc.identidadCCI.unidadCCI===proc.unidadMedida,'identidad_cci_incompatible');
}
function validarPrecision(x,proc,fechaPEEC){
    exigir(x.versionPolitica===p.version&&x.soloLectura===true&&x.origen==='cci_v2_integracion_test'&&
        ['precision_observada_disponible','no_evaluable_cci'].includes(x.estado),'fuente_cci_incompatible');
    mismaProcedenciaCCI(x,proc);
    const periodo=validarPeriodoCCI({inicio:x.periodo?.inicio,fin:x.periodo?.fin,fechaProcesamientoPEEC:x.periodo?.fechaProcesamientoPEEC});
    exigir(periodo.fechaProcesamientoPEEC===fechaPEEC&&periodo.dias===x.periodo.dias,'periodo_cci_peec_incompatible');
    exigir(Array.isArray(x.motivos)&&x.motivos.every(m=>typeof m==='string'),'motivos_cci_invalidos');
    if(x.estado==='no_evaluable_cci'){
        exigir(x.estadisticos==null&&x.motivos.length>0,'estado_precision_incompatible');return null;
    }
    exigir(x.motivos.length===0&&Array.isArray(x.exclusiones)&&x.exclusiones.length===0&&Array.isArray(x.calibraciones)&&x.calibraciones.length===0&&
        Array.isArray(x.grupos)&&x.grupos.length===1&&Array.isArray(x.mediciones)&&x.mediciones.length>=2&&x.mediciones.length<=p.maxMediciones,'precision_cci_tiene_bloqueos');
    const g=x.grupos[0],st=x.estadisticos;
    exigir(g&&oid(g.cicloEstadisticoId)&&oid(g.parametroId)&&version(g.parametroVersion)&&g.versionConfiguracionCCI===proc.identidadCCI.versionConfiguracionCCI&&
        ['Nivel 1','Nivel 2','Nivel 3'].includes(g.nivelControl)&&g.nivelControl===x.nivelControl&&g.unidadMedida===proc.unidadMedida&&g.mediciones===x.mediciones.length,'grupo_precision_incompatible');
    const vistos=new Set(),jornadas=new Set();
    for(const m of x.mediciones){
        const d=dia(m?.fecha);
        exigir(m&&oid(m.medicionId)&&oid(m.corridaId)&&oid(m.registroDiarioId)&&!vistos.has(m.medicionId)&&d&&d>=periodo.inicio&&d<=periodo.fin&&
            m.cicloEstadisticoId===g.cicloEstadisticoId&&m.parametroId===g.parametroId&&m.parametroVersion===g.parametroVersion&&
            [1,2].includes(m.numeroMedicion)&&typeof m.valor==='number'&&Number.isFinite(m.valor)&&m.valor>=0,'medicion_precision_incompatible');
        vistos.add(m.medicionId);jornadas.add(d);
    }
    const rec=verificarSuficiencia({mediciones:x.mediciones.length,jornadas:jornadas.size},x.criterio);
    exigir(rec.suficiente&&x.suficiencia?.suficiente===true&&x.suficiencia.mediciones===rec.mediciones&&x.suficiencia.jornadas===rec.jornadas&&
        x.suficiencia.minMediciones===rec.minMediciones&&x.suficiencia.minJornadas===rec.minJornadas&&g.jornadas===rec.jornadas,'suficiencia_cci_incompatible');
    // Recalcular a partir de valores originales recuperados: nunca confiar en un CV manual.
    const calculados=calcularPrecisionObservada(x.mediciones.map(m=>m.valor));
    exigir(st&&st.n===calculados.n&&st.metodo===p.metodoDesviacion&&st.precisionDecimal===50&&
        ['media','desviacionEstandar','cvPorcentual','mediaDecimal','desviacionEstandarDecimal','cvPorcentualDecimal'].every(k=>st[k]===calculados[k]),'estadisticos_cci_no_coinciden');
    const cv=decimalTrabajo(st.cvPorcentual,st.cvPorcentualDecimal,'cv_cci_incompatible');
    exigir(cv.gt(0)&&positivo(st.media)&&positivo(st.desviacionEstandar),'precision_cci_no_positiva');
    return cv;
}
function sesgoPEEC(v){
    const m=v.metricas,dec=v.metricasDecimales;
    exigir(m&&dec,'metricas_peec_ausentes');
    if(m.diferenciaPorcentualFirmada==null||m.magnitudDiferenciaPorcentual==null){
        exigir(m.diferenciaPorcentualFirmada==null&&m.magnitudDiferenciaPorcentual==null&&dec.diferenciaPorcentualFirmada==null&&dec.magnitudDiferenciaPorcentual==null,'metricas_peec_incompletas');
        return null;
    }
    const b=decimalTrabajo(m.diferenciaPorcentualFirmada,dec.diferenciaPorcentualFirmada,'sesgo_peec_incompatible');
    const abs=decimalTrabajo(m.magnitudDiferenciaPorcentual,dec.magnitudDiferenciaPorcentual,'magnitud_peec_incompatible');
    const q=v.peec;
    exigir(v.confirmaciones?.escalaRazonConfirmada===true&&positivo(q.valorAsignado)&&typeof q.valorReportadoOriginal==='string'&&patron.test(q.valorReportadoOriginal)&&
        typeof q.valorAsignadoOriginal==='string'&&patron.test(q.valorAsignadoOriginal)&&abs.eq(b.abs()),'evidencia_sesgo_incompatible');
    const inf=new D(q.valorReportadoOriginal),asig=new D(q.valorAsignadoOriginal);
    exigir(typeof q.valorReportado==='number'&&Number.isFinite(q.valorReportado)&&inf.eq(new D(String(q.valorReportado)))&&asig.eq(new D(String(q.valorAsignado)))&&
        inf.minus(asig).div(asig).times(100).eq(b),'sesgo_peec_no_coincide');
    return b;
}
function etaCompatible(eta,v){
    const s=v.procedencia,peec=v.peec;
    exigir(eta.versionPolitica===p.version&&eta.autorizaUsoClinico===false&&
        ['eta_disponible','no_evaluable_eta'].includes(eta.estado)&&igualId(eta.resultadoId,s.resultadoId)&&
        igualId(eta.informeId,s.informeId)&&eta.informeVersion===s.informeVersion&&igualId(eta.procedimientoId,s.procedimientoId)&&eta.procedimientoVersion===s.procedimientoVersion&&
        eta.fechaProcesamiento===s.fechaProcesamiento&&eta.unidadMedida===peec.unidadMedida&&eta.valorAsignado===peec.valorAsignado&&eta.valorAsignadoOriginal===peec.valorAsignadoOriginal,
        'procedencia_eta_peec_incompatible');
    exigir(Array.isArray(eta.motivos)&&eta.motivos.every(m=>typeof m==='string'),'motivos_eta_invalidos');
    if(eta.estado==='no_evaluable_eta'){exigir(eta.etaPorcentual==null&&eta.etaPorcentualDecimal==null&&eta.motivos.length>0,'estado_eta_incompatible');return null;}
    exigir(eta.motivos.length===0&&eta.criterioAplicabilidad?.aplicabilidadConfirmada===true&&eta.especificacion&&oid(eta.especificacion.especificacionId)&&
        version(eta.especificacion.version)&&igualId(eta.especificacion.procedimientoId,s.procedimientoId)&&eta.especificacion.procedimientoVersion===s.procedimientoVersion&&
        eta.especificacion.unidadMedida===peec.unidadMedida,'eta_sin_trazabilidad');
    const e=decimalTrabajo(eta.etaPorcentual,eta.etaPorcentualDecimal,'eta_decimal_incompatible');
    exigir(e.gt(0),'eta_no_positivo');return e;
}
function calcularErrorTotalCCE({procedimiento,peec,precisionCCI=null,eta=null}){
    const proc=procedimiento,v=peec,s=v?.procedencia;
    exigir(proc&&oid(proc._id)&&oid(proc.familiaId)&&version(proc.version)&&s&&v.versionPolitica===p.version&&v.autorizaUsoClinico===false&&
        igualId(s.procedimientoId,proc._id)&&igualId(s.familiaProcedimientoId,proc.familiaId)&&s.procedimientoVersion===proc.version&&oid(s.resultadoId)&&oid(s.informeId)&&version(s.informeVersion)&&
        v.peec&&v.peec.tipoResultado===proc.tipoResultado,'procedencia_et_incompatible');
    const metricas={factorErrorTotal:p.factorErrorTotal,diferenciaPorcentualFirmada:null,magnitudDiferenciaPorcentual:null,cvPorcentual:null,
        componenteImprecisionPorcentual:null,errorTotalEstimadoPorcentual:null,etaPorcentual:null,cumpleEta:null};
    const metricasDecimales={factorErrorTotal:factor().toString(),diferenciaPorcentualFirmada:null,magnitudDiferenciaPorcentual:null,cvPorcentual:null,
        componenteImprecisionPorcentual:null,errorTotalEstimadoPorcentual:null,etaPorcentual:null};
    const out={estado:'no_evaluable_et',versionPolitica:p.version,alcance:'estimacion_error_total_exploratoria',autorizaUsoClinico:false,aplicaReglasCCI:false,
        procedencia:{...s,unidadMedida:proc.unidadMedida??null},metricas,metricasDecimales,motivos:[]};
    const bloquear=m=>{if(!out.motivos.includes(m))out.motivos.push(m);};
    if(proc.tipoResultado==='cualitativo'){out.estado='no_aplica_cualitativo';bloquear('error_total_numerico_no_aplica');return out;}
    exigir(proc.tipoResultado==='cuantitativo'&&proc.unidadMedida&&proc.unidadMedida===v.peec.unidadMedida&&
        ['metricas_peec_disponibles','metricas_peec_parciales','no_evaluable_peec'].includes(v.estado),'unidad_et_incompatible');
    const b=sesgoPEEC(v);
    const cv=precisionCCI===null?null:validarPrecision(precisionCCI,proc,s.fechaProcesamiento);
    const meta=eta===null?null:etaCompatible(eta,v);
    function guardar(k,d){
        const n=d.toNumber();
        if(!d.isFinite()||!Number.isFinite(n)||(n===0&&!d.isZero())){bloquear('rango_numerico_'+k);return false;}
        metricas[k]=n===0?0:n;metricasDecimales[k]=d.isZero()?'0':d.toString();return true;
    }
    if(b===null)bloquear('diferencia_porcentual_peec_no_disponible');
    else{guardar('diferenciaPorcentualFirmada',b);guardar('magnitudDiferenciaPorcentual',b.abs());}
    if(cv===null){
        bloquear('cv_observado_no_disponible');
        for(const m of precisionCCI?.motivos??[])bloquear('cci:'+m);
    }else guardar('cvPorcentual',cv);
    if(meta===null){
        bloquear('eta_no_disponible');
        for(const m of eta?.motivos??[])bloquear('eta:'+m);
    }else guardar('etaPorcentual',meta);
    // ET no depende de que exista Z-score PEEC ni de que se haya seleccionado un ETa.
    // Sin sesgo relativo o CV observado positivo nunca emitir error total o cumplimiento.
    if(b===null||cv===null)return out;
    const componente=cv.times(factor()),et=b.abs().plus(componente);
    if(!guardar('componenteImprecisionPorcentual',componente)||!guardar('errorTotalEstimadoPorcentual',et))return out;
    if(meta===null){out.estado='et_disponible_sin_eta';return out;}
    metricas.cumpleEta=et.lte(meta); // comparar decimales de trabajo, no cifras redondeadas a pantalla.
    out.estado='et_comparado';return out;
}
module.exports={calcularErrorTotalCCE};
