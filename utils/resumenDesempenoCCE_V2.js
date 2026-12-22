'use strict';
// Resumen documental: recuentos, no mezcla ni promedio de metricas.
const error=(status,codigo)=>Object.assign(new Error(codigo),{status,codigo,esErrorCCE:true});
const exigir=(x,s,c)=>{if(!x)throw error(s,c);};
const MAX_RESULTADOS=120,MAX_ESTRATEGIAS=500,MAX_ACCIONES=250;
const estados=['capturado','enviado','informe_recibido','revisado'];
const estadosE=['no_revisado','sin_evaluacion','evaluacion_desactualizada','evaluada','no_evaluable','no_aplica_cualitativo'];
const estadosS=['propuesta','en_revision','autorizada','sustituida'];
const estadosA=['abierta','en_seguimiento','cerrada'];
const dia=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(new Date(v+'T00:00:00Z').getTime())&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
function validarFiltro(x){
    exigir(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>['desde','hasta'].includes(k))&&dia(x.desde)&&dia(x.hasta),400,'periodo_resumen_invalido');
    const dias=(Date.parse(x.hasta)-Date.parse(x.desde))/86400000+1;
    exigir(dias>=1&&dias<=366,400,'periodo_resumen_excede_366_dias');return {desde:x.desde,hasta:x.hasta};
}
const contar=(xs,k,vs)=>Object.fromEntries(vs.map(v=>[v,xs.filter(x=>x[k]===v).length]));
const unicos=xs=>new Set(xs).size===xs.length;
function construirResumen({procedimiento,periodo,resultados,estrategias,acciones,hoy}){
    const rango=validarFiltro(periodo);
    exigir(dia(hoy)&&procedimiento&&typeof procedimiento.procedimientoId==='string'&&Array.isArray(resultados)&&Array.isArray(estrategias)&&Array.isArray(acciones),409,'resumen_incompatible');
    exigir(resultados.length<=MAX_RESULTADOS&&estrategias.length<=MAX_ESTRATEGIAS&&acciones.length<=MAX_ACCIONES,422,'resumen_excede_limites');
    const ids=resultados.map(x=>x.resultadoId),map=new Set(ids);
    exigir(unicos(ids)&&unicos(estrategias.map(x=>x.estrategiaId))&&unicos(acciones.map(x=>x.accionId)),409,'registros_resumen_duplicados');
    for(const r of resultados){
        exigir(r.procedimientoId===procedimiento.procedimientoId&&dia(r.fechaProcesamiento)&&r.fechaProcesamiento>=rango.desde&&r.fechaProcesamiento<=rango.hasta&&
            estados.includes(r.estadoResultado)&&estadosE.includes(r.estadoEvaluacion),409,'resultado_resumen_incompatible');
        exigir(r.estadoResultado==='revisado'?r.estadoEvaluacion!=='no_revisado':['no_revisado','evaluacion_desactualizada'].includes(r.estadoEvaluacion),409,'estado_evaluacion_incompatible');
        exigir(r.estadoEvaluacion==='evaluada'?r.metricas&&typeof r.metricas.cumpleEta==='boolean':r.metricas===null,409,'metricas_resumen_incompatibles');
    }
    exigir(estrategias.every((e,j)=>e.procedimientoId===procedimiento.procedimientoId&&e.version===j+1&&estadosS.includes(e.estado)),409,'historial_estrategias_incompatible');
    exigir(estrategias.filter(e=>e.estado==='autorizada').length<=1,409,'multiples_estrategias_autorizadas');
    exigir(acciones.every(a=>a.procedimientoId===procedimiento.procedimientoId&&map.has(a.resultadoId)&&estadosA.includes(a.estado)&&
        ['pendiente','eficaz','no_eficaz'].includes(a.eficacia)&&(a.fechaSeguimiento===null||dia(a.fechaSeguimiento))),409,'accion_resumen_incompatible');
    const evaluadas=resultados.filter(r=>r.estadoEvaluacion==='evaluada');
    const ac=acciones.map(a=>({...a,seguimientoVencido:a.estado!=='cerrada'&&a.fechaSeguimiento!==null&&a.fechaSeguimiento<hoy}));
    return {formato:'CCE-V2-RESUMEN-1',procedimiento,periodo:rango,consultadoDiaLocal:hoy,
        alcance:{resultados:'por_fecha_procesamiento_peec',evaluaciones:'ultima_version_por_resultado_sin_reemplazo_por_antigua',
            estrategias:'todas_las_versiones_del_procedimiento_sin_filtro_de_fechas',acciones:'asociadas_a_resultados_del_periodo',
            estados:'actuales_al_momento_de_consulta_no_corte_historico',autorizaUsoClinico:false,aplicaReglasCCI:false},
        resumen:{resultados:resultados.length,estadosResultados:contar(resultados,'estadoResultado',estados),
            evaluaciones:contar(resultados,'estadoEvaluacion',estadosE),
            comparacionETa:{cumple:evaluadas.filter(r=>r.metricas.cumpleEta===true).length,noCumple:evaluadas.filter(r=>r.metricas.cumpleEta===false).length,base:evaluadas.length},
            estrategias:contar(estrategias,'estado',estadosS),acciones:contar(ac,'estado',estadosA),
            accionesConSeguimientoVencido:ac.filter(a=>a.seguimientoVencido).length},
        resultados,estrategias,acciones:ac,autorizaUsoClinico:false,aplicaReglasCCI:false};
}
module.exports={validarFiltro,construirResumen,MAX_RESULTADOS,MAX_ESTRATEGIAS,MAX_ACCIONES};
