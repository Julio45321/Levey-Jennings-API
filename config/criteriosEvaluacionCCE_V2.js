'use strict';
// Politica de la DEMO. No constituye validacion clinica ni norma externa.
// Cambiar formulas, criterios de seleccion o limites de esta politica requiere nueva version.
const POLITICA_CCE_V2 = Object.freeze({
    version: 'CCE-V2-ET-SIGMA-1.0.0-DEMO',
    alcance: 'estimacion_analitica_exploratoria',
    factorErrorTotal: 1.65,
    metodoDesviacion: 'muestral_n_menos_1',
    medicionCCI: 'seguimiento_valida_corrida_aceptada',
    minMedicionesDemo: 20,
    minJornadasDemo: 10,
    maxMediciones: 2000,
    maxDiasPeriodo: 366,
    fechaCorteCCI: 'anterior_al_dia_PEEC',
    fechaCorteETa: 'inicio_del_dia_procesamiento_PEEC',
    baseSeleccionETa: 'valor_asignado_PEEC',
    modoETa: 'porcentaje_equivalente_en_valor_asignado',
    modoSesgo: 'diferencia_individual_PEEC_no_estimacion_longitudinal',
    autorizaUsoClinico: false,
    aplicaReglasCCI: false
});
function error(codigo,mensaje){throw Object.assign(new Error(mensaje),{esErrorCriterioCCE:true,codigo});}
function fecha(v) {
    if(typeof v!=='string'||!/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(v))error('fecha_invalida','Usar AAAA-MM-DD.');
    const d=new Date(v+'T00:00:00.000Z');
    if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==v)error('fecha_invalida','Fecha de calendario invalida.');
    return d;
}
function entero(v,min,max,campo) {
    if(!Number.isSafeInteger(v)||v<min||v>max)error('criterio_invalido','Valor invalido de '+campo+'.');
    return v;
}
function texto(v) {
    if(typeof v!=='string'||!v.trim()||v.trim().length>4000||/[\u0000-\u001f\u007f]/.test(v))error('criterio_invalido','Se requiere una justificacion tecnica.');
    return v.trim();
}
function entrada(x,permitidas) {
    if(!x||Object.getPrototypeOf(x)!==Object.prototype||Object.keys(x).some(k=>!permitidas.includes(k)))
        error('criterio_invalido','Campos no permitidos.');
}
// El usuario documenta la suficiencia; el servidor verifica los datos independientemente.
function validarCriterioCCI(x) {
    entrada(x,['minMediciones','minJornadas','justificacion','escalaRazonConfirmada','comparabilidadConfirmada']);
    if(x.escalaRazonConfirmada!==true)error('escala_no_confirmada','No automatizar metricas relativas sin escala de razon apropiada.');
    if(x.comparabilidadConfirmada!==true)error('compatibilidad_no_confirmada','Debe justificarse la representatividad de CCI y PEEC.');
    return {
        minMediciones:entero(x.minMediciones,POLITICA_CCE_V2.minMedicionesDemo,POLITICA_CCE_V2.maxMediciones,'minMediciones'),
        minJornadas:entero(x.minJornadas,POLITICA_CCE_V2.minJornadasDemo,POLITICA_CCE_V2.maxDiasPeriodo,'minJornadas'),
        justificacion:texto(x.justificacion),escalaRazonConfirmada:true,comparabilidadConfirmada:true
    };
}
// Fechas de calendario ya normalizadas en la zona del laboratorio. No representan horas reales.
function validarPeriodoCCI(x) {
    entrada(x,['inicio','fin','fechaProcesamientoPEEC']);
    const a=fecha(x.inicio),b=fecha(x.fin),p=fecha(x.fechaProcesamientoPEEC);
    if(b<a)error('periodo_invertido','El fin no puede preceder al inicio.');
    if(b>=p)error('periodo_posterior','El periodo debe terminar antes del dia de procesamiento PEEC.');
    const dias=(b-a)/86400000+1;
    if(dias>POLITICA_CCE_V2.maxDiasPeriodo)error('periodo_excesivo','Periodo superior al limite tecnico de la demo.');
    return {...x,dias};
}
// Se aplica a los recuentos obtenidos de la fuente CCI, nunca a totales enviados por el cliente.
function verificarSuficiencia({mediciones,jornadas},criterio) {
    const c=validarCriterioCCI(criterio);
    entero(mediciones,0,POLITICA_CCE_V2.maxMediciones,'mediciones');
    entero(jornadas,0,POLITICA_CCE_V2.maxDiasPeriodo,'jornadas');
    if(jornadas>mediciones)error('recuento_incompatible','Las jornadas no pueden superar a las mediciones.');
    const motivos=[];
    if(mediciones<c.minMediciones)motivos.push('mediciones_insuficientes');
    if(jornadas<c.minJornadas)motivos.push('jornadas_insuficientes');
    return {suficiente:motivos.length===0,motivos,mediciones,jornadas,minMediciones:c.minMediciones,minJornadas:c.minJornadas};
}
module.exports={POLITICA_CCE_V2,validarCriterioCCI,validarPeriodoCCI,verificarSuficiencia};
