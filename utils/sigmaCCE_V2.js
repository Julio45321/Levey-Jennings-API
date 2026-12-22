'use strict';
// Indicadores exploratorios a partir de la salida interna del motor de ET (3.5).
// No publica una estrategia ni cambia reglas de control CCI.
const Decimal=require('decimal.js');
const {POLITICA_CCE_V2:p}=require('../config/criteriosEvaluacionCCE_V2');
const D=Decimal.clone({precision:50,rounding:Decimal.ROUND_HALF_EVEN});
const error=codigo=>Object.assign(new Error(codigo),{status:409,codigo,esErrorCCE:true});
const exigir=(x,c)=>{if(!x)throw error(c);};
const oid=v=>typeof v==='string'&&/^[a-f0-9]{24}$/i.test(v);
const version=v=>Number.isSafeInteger(v)&&v>=1;
const patron=/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;
function dec(m,d,k){
    const v=m[k],s=d[k];
    if(v===null){exigir(s===null,'decimal_sigma_incompatible_'+k);return null;}
    exigir(typeof v==='number'&&Number.isFinite(v)&&typeof s==='string'&&s.length<=120&&patron.test(s),'decimal_sigma_incompatible_'+k);
    const x=new D(s);
    exigir(x.isFinite()&&x.toNumber()===v&&(v!==0||x.isZero()),'decimal_sigma_incompatible_'+k);
    return x;
}
function calcularSigmaCCE(et){
    const s=et?.procedencia,m=et?.metricas,d=et?.metricasDecimales;
    exigir(et?.versionPolitica===p.version&&et.alcance==='estimacion_error_total_exploratoria'&&et.autorizaUsoClinico===false&&et.aplicaReglasCCI===false&&
        ['et_comparado','et_disponible_sin_eta','no_evaluable_et','no_aplica_cualitativo'].includes(et.estado)&&s&&
        ['procedimientoId','familiaProcedimientoId','resultadoId','informeId'].every(k=>oid(s[k]))&&version(s.procedimientoVersion)&&version(s.informeVersion)&&
        typeof s.fechaProcesamiento==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s.fechaProcesamiento)&&
        Array.isArray(et.motivos)&&et.motivos.every(z=>typeof z==='string')&&m&&d,'evidencia_et_incompatible');
    const campos=['sigmaMetrico','deltaEScrit','opspecsXPorcentual','opspecsYPorcentual'];
    const out={estado:'no_evaluable_sigma',versionPolitica:p.version,alcance:'indicadores_sigma_opspecs_exploratorios',
        autorizaUsoClinico:false,aplicaReglasCCI:false,procedencia:{...s},motivos:[],metricas:Object.fromEntries(campos.map(k=>[k,null])),
        metricasDecimales:Object.fromEntries(campos.map(k=>[k,null])),baseNormalizacion:'eta_equivalente_porcentual'};
    const factor=dec(m,d,'factorErrorTotal');
    exigir(factor!==null&&factor.eq(new D(String(p.factorErrorTotal))),'factor_sigma_incompatible');
    const b=dec(m,d,'diferenciaPorcentualFirmada'),mag=dec(m,d,'magnitudDiferenciaPorcentual'),cv=dec(m,d,'cvPorcentual'),
        componente=dec(m,d,'componenteImprecisionPorcentual'),total=dec(m,d,'errorTotalEstimadoPorcentual'),meta=dec(m,d,'etaPorcentual');
    exigir((b===null&&mag===null)||(b!==null&&mag!==null&&mag.eq(b.abs())),'magnitud_sigma_incompatible');
    exigir(cv===null||cv.gt(0),'cv_sigma_no_positivo');
    exigir(meta===null||meta.gt(0),'eta_sigma_no_positivo');
    exigir(componente===null||(cv!==null&&componente.eq(cv.times(factor))),'componente_et_incompatible');
    exigir(total===null||(b!==null&&cv!==null&&componente!==null&&total.eq(mag.plus(cv.times(factor)))),'error_total_no_coincide_para_sigma');
    if(et.estado==='no_aplica_cualitativo'){
        exigir(s.unidadMedida===null&&[b,mag,cv,componente,total,meta].every(x=>x===null)&&m.cumpleEta===null,'estado_cualitativo_sigma_incompatible');
        out.estado='no_aplica_cualitativo';out.motivos.push('sigma_numerico_no_aplica');return out;
    }
    exigir(typeof s.unidadMedida==='string'&&s.unidadMedida.trim().length>0,'unidad_sigma_incompatible');
    if(et.estado==='no_evaluable_et'){
        exigir(total===null&&m.cumpleEta===null&&et.motivos.length>0,'estado_et_no_evaluable_incompatible');
        out.motivos.push('error_total_no_evaluable',...et.motivos);return out;
    }
    if(et.estado==='et_disponible_sin_eta'){
        exigir(total!==null&&meta===null&&m.cumpleEta===null&&et.motivos.length>0,'estado_et_sin_eta_incompatible');
        out.motivos.push('eta_no_disponible_para_sigma',...et.motivos);return out;
    }
    exigir(et.estado==='et_comparado'&&et.motivos.length===0&&[b,mag,cv,componente,total,meta].every(x=>x!==null)&&
        typeof m.cumpleEta==='boolean'&&m.cumpleEta===total.lte(meta),'comparacion_et_incompatible');
    // Preservar signo, incluso si el sesgo consume mas que toda la meta de error.
    const sigma=meta.minus(mag).div(cv);
    const delta=sigma.minus(factor);
    const x=cv.times(100).div(meta),y=mag.times(100).div(meta);
    const calculados={sigmaMetrico:sigma,deltaEScrit:delta,opspecsXPorcentual:x,opspecsYPorcentual:y};
    const valores={};
    for(const k of campos){
        const z=calculados[k],n=z.toNumber();
        if(!z.isFinite()||!Number.isFinite(n)||(n===0&&!z.isZero()))out.motivos.push('rango_numerico_'+k);
        else valores[k]=n===0?0:n;
    }
    // No publicar un conjunto parcial de indicadores que pudiera parecer completo.
    if(out.motivos.length)return out;
    for(const k of campos){out.metricas[k]=valores[k];out.metricasDecimales[k]=calculados[k].isZero()?'0':calculados[k].toString();}
    out.estado='sigma_disponible';return out;
}
module.exports={calcularSigmaCCE};
