'use strict';
const Decimal=require('decimal.js');
const D=Decimal.clone({precision:50,rounding:Decimal.ROUND_HALF_EVEN});
function calculoError(codigo){throw Object.assign(new Error(codigo),{esErrorPrecisionCCE:true,codigo});}
function aNumero(x){
    const n=x.toNumber();
    if(!Number.isFinite(n)||(!x.isZero()&&n===0))calculoError('rango_numerico_incompatible');
    return n;
}
// DE muestral de observaciones; no utiliza la media o DE objetivo de control.
function calcularPrecisionObservada(valores){
    if(!Array.isArray(valores)||valores.length<2||valores.length>2000||
        valores.some(v=>typeof v!=='number'||!Number.isFinite(v)||v<0))calculoError('observaciones_invalidas_para_cv');
    const xs=valores.map(v=>new D(String(v)));
    const media=xs.reduce((a,v)=>a.plus(v),new D(0)).div(xs.length);
    if(media.lte(0))calculoError('media_no_positiva');
    const de=xs.reduce((a,v)=>a.plus(v.minus(media).pow(2)),new D(0)).div(xs.length-1).sqrt();
    if(de.lte(0))calculoError('de_cero');
    const cv=de.div(media).times(100);
    return {n:xs.length,media:aNumero(media),desviacionEstandar:aNumero(de),cvPorcentual:aNumero(cv),
        mediaDecimal:media.toString(),desviacionEstandarDecimal:de.toString(),cvPorcentualDecimal:cv.toString(),
        metodo:'muestral_n_menos_1',precisionDecimal:50};
}
module.exports={calcularPrecisionObservada};
