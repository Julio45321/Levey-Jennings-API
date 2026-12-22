'use strict';
const assert=require('node:assert/strict');
const {POLITICA_ESTRATEGIA_CCE_V2:p}=require('../config/criteriosEstrategiaCCE_V2');
const {validarSolicitudEstrategia:validar,ordenExploratorioCartas:cartas,tablaDocumental:tabla,prepararRevisionEstrategiaCCE:preparar}=require('../utils/criteriosEstrategiaCCE_V2');
const {crearDocumentoEvaluacionCCE}=require('../utils/instantaneaEvaluacionCCE_V2');
const {fixture,metadatos,id}=require('./fixtures/evaluacionCCE_V2');
const codigo=(fn,c)=>assert.throws(fn,e=>e.esErrorCCE===true&&e.codigo===c);
const sol=(extra={})=>({metodoSeleccion:'sigma',nivelesControl:['Nivel 1','Nivel 2'],justificacionSeleccion:'Revision de evidencia ficticia',...extra});
function datos(n=1,opts={}){
    const x=fixture({meta:18,...opts});
    x.resultado._id=id(1000+n);x.resultado.muestraId=id(2000+n);x.muestra._id=x.resultado.muestraId;
    x.informeVigente._id=id(3000+n);x.resultado.informeId=x.informeVigente._id;
    x.informeVigente.resultadosIds=[x.resultado._id];x.informeVigente.filas[0].resultadoId=x.resultado._id;
    if(x.precisionCCI){
        const nivel='Nivel '+n;x.precisionCCI.nivelControl=nivel;
        for(const g of x.precisionCCI.grupos)g.nivelControl=nivel;
    }
    const e={_id:id(4000+n),...crearDocumentoEvaluacionCCE(x,metadatos())};
    return {procedimiento:x.procedimiento,evaluacion:e,resultadoVigente:x.resultado,ultimaEvaluacion:{_id:e._id,version:e.version}};
}
function plan(evidencias,solicitud=sol(),procedimiento=evidencias[0].procedimiento){return preparar({procedimiento,evidencias,solicitud});}
assert.equal(p.autorizaUsoClinico,false);assert.ok(Object.isFrozen(p)&&Object.isFrozen(p.tablas.sigma[0].opciones[0]));
assert.throws(()=>{p.tablas.sigma[0].minimo='3';},TypeError);
for(const [m,lista] of [
    ['sigma',[['6','excelente'],['5.999999999999999999999','bueno'],['5','bueno'],['4.99999999999','marginal'],['4','marginal'],['3.9999','pobre'],['-1','pobre']]],
    ['delta_escrit',[['4','excelente'],['3.999999999999999999999','bueno'],['3','bueno'],['2.9999','marginal'],['2','marginal'],['1.9999','pobre'],['0','pobre']]]
]){
    for(const [v,b] of lista){
        const r=tabla(m,v,Number(v),2);assert.equal(r.desempenoDocumental,b);
        assert.ok(r.opcionesDocumentales.every(x=>x.requiereRevision&&x.probabilidadDeteccion===null&&x.probabilidadFalsoRechazo===null));
    }
}
assert.equal(tabla('sigma','6',6,3).desempenoDocumental,null);
codigo(()=>tabla('sigma','5',6,2),'decimal_planificacion_incompatible');
console.log('CORRECTO: politica inmutable, tablas del documento, limites exactos y no extrapolacion a tres materiales.');
assert.deepEqual(cartas(2).map(x=>[x.numeroMediciones,x.aqaObjetivo]),[[2,90],[4,90]]);
assert.deepEqual(cartas(3,true).map(x=>[x.numeroMediciones,x.aqaObjetivo]),[[3,90],[6,90],[3,50],[6,50]]);
assert.ok(cartas(2,true).every(x=>x.compatibilidadOperacional===null&&x.probabilidadFalsoRechazo===null&&x.requiereCartaVerificada));
for(const [b,c] of [
    [sol({nivelesControl:['Nivel 1','Nivel 1']}),'niveles_control_invalidos'],
    [sol({nivelesControl:['Nivel 1']}),'niveles_control_invalidos'],
    [sol({considerarAQA50:true,justificacionAQA50:'Ficticio'}),'aqa50_requiere_justificacion'],
    [sol({metodoSeleccion:'opspecs',considerarAQA50:true}),'aqa50_requiere_justificacion'],
    [sol({justificacionAQA50:'Sin confirmacion'}),'justificacion_aqa_sin_confirmacion'],
    [sol({reglas:['1-3s']}),'campos_planificacion_invalidos']
])codigo(()=>validar(b),c);
console.log('CORRECTO: orden documental de cartas, dos o tres niveles y 50% AQA solo con justificacion; sin probabilidades inventadas.');
const a=datos(1),b=datos(2),original=JSON.stringify([a,b]);
const t=plan([a,b]);
assert.equal(t.estado,'evidencia_para_revision_tecnica');assert.equal(t.motivos.length,0);assert.equal(t.evaluaciones.length,2);
assert.equal(t.cobertura[0].evaluables,1);assert.equal(t.cobertura[1].evaluables,1);assert.equal(t.reglasSeleccionadas,null);
assert.equal(t.numeroMedicionesSeleccionado,null);assert.equal(t.autorizaEstrategia,false);assert.equal(t.autorizaUsoClinico,false);assert.equal(t.aplicaReglasCCI,false);
assert.equal(JSON.stringify([a,b]),original);
assert.equal(plan([a]).estado,'requiere_revision_adicional');assert.ok(plan([a]).motivos.includes('cobertura_incompleta_de_niveles'));
const parcial=datos(2,{positivoCCI:false});assert.ok(plan([a,parcial]).motivos.includes('evaluaciones_no_evaluables'));
const malo=datos(2,{meta:6});assert.ok(plan([a,malo]).motivos.includes('desempeno_requiere_investigacion'));
const discrep=datos(2,{meta:11.96});assert.ok(plan([a,discrep]).motivos.includes('criterios_documentales_no_coinciden'));
const tres=plan([a,b,datos(3)],sol({nivelesControl:['Nivel 1','Nivel 2','Nivel 3']}));
assert.ok(tres.motivos.includes('tabla_no_aplica_a_tres_materiales'));
const ops=plan([a,b],sol({metodoSeleccion:'opspecs',considerarAQA50:true,justificacionAQA50:'Solo demostracion de orden de cartas'}));
assert.equal(ops.cartasAConsultar.length,4);assert.equal(ops.reglasSeleccionadas,null);
const cual=datos(1,{cualitativo:true});assert.equal(plan([cual]).estado,'no_aplica_cualitativo');
console.log('CORRECTO: trazabilidad por nivel, evidencia insuficiente, desempeño adverso, discrepancias y cualitativo sin seleccion automatica.');
codigo(()=>plan([a,a]),'evaluaciones_o_resultados_duplicados');
const desactualizado={...b,ultimaEvaluacion:{_id:id(987),version:2}};codigo(()=>plan([a,desactualizado]),'evaluacion_no_vigente');
const informe={...b,resultadoVigente:{...b.resultadoVigente,informeVersion:2}};codigo(()=>plan([a,informe]),'procedimiento_resultado_o_informe_incompatible');
const resultado={...b,resultadoVigente:{...b.resultadoVigente,valorReportadoOriginal:'999'}};codigo(()=>plan([a,resultado]),'resultado_cambio_desde_evaluacion');
codigo(()=>plan([a,b],sol(),{...a.procedimiento,activo:false}),'procedimiento_no_activo_o_incompatible');
codigo(()=>plan([a,b],sol(),{...a.procedimiento,metodologia:'Otro metodo'}),'evidencia_planificacion_incompatible');
codigo(()=>plan([a,datos(3)]),'nivel_ajeno_a_planificacion');
assert.throws(()=>plan([a,{...b,evaluacion:{...b.evaluacion,metricas:{...b.evaluacion.metricas,sigmaMetrico:999}}}]));
// Mismo procedimiento pero una especificacion ETa distinta y autorizada antes del dia PEEC.
const x=fixture({meta:18}); x.resultado._id=id(7001);x.informeVigente.resultadosIds=[x.resultado._id];x.informeVigente.filas[0].resultadoId=x.resultado._id;
x.especificaciones[0]._id=id(7002);
const e={_id:id(7003),...crearDocumentoEvaluacionCCE(x,metadatos())};
const diferente={procedimiento:x.procedimiento,evaluacion:e,resultadoVigente:x.resultado,ultimaEvaluacion:{_id:e._id,version:1}};
assert.ok(plan([a,b,diferente]).motivos.includes('especificaciones_eta_diferentes'));
console.log('CORRECTO: versiones vigentes, informe, datos originales, duplicados, integridad y ETa incompatibles.');
console.log('PRUEBAS DE CRITERIOS DE ESTRATEGIA CCE V2 APROBADAS. Datos ficticios. Sin red ni MongoDB.');
