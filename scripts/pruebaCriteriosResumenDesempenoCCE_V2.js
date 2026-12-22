'use strict';
const assert=require('node:assert/strict'),u=require('../utils/resumenDesempenoCCE_V2');
const q={procedimientoId:'proc1'},periodo={desde:'2026-11-01',hasta:'2026-11-30'},hoy='2026-12-22';
function r(n,s,metricas=null,estado='revisado'){return {resultadoId:'r'+n,procedimientoId:q.procedimientoId,fechaProcesamiento:'2026-11-11',estadoResultado:estado,estadoEvaluacion:s,metricas};}
const resultados=[r(1,'evaluada',{cumpleEta:true,sigmaMetrico:6}),r(2,'evaluada',{cumpleEta:false,sigmaMetrico:-2}),r(3,'no_evaluable'),r(4,'sin_evaluacion'),r(5,'evaluacion_desactualizada'),r(6,'no_revisado',null,'capturado')];
const estrategias=[{estrategiaId:'e1',procedimientoId:q.procedimientoId,version:1,estado:'sustituida'},{estrategiaId:'e2',procedimientoId:q.procedimientoId,version:2,estado:'autorizada',evidenciaVigente:false}];
const acciones=[{accionId:'a1',procedimientoId:q.procedimientoId,resultadoId:'r1',estado:'en_seguimiento',eficacia:'no_eficaz',fechaSeguimiento:'2026-12-21'},
    {accionId:'a2',procedimientoId:q.procedimientoId,resultadoId:'r2',estado:'cerrada',eficacia:'eficaz',fechaSeguimiento:'2026-12-21'},
    {accionId:'a3',procedimientoId:q.procedimientoId,resultadoId:'r3',estado:'abierta',eficacia:'pendiente',fechaSeguimiento:null}];
const entrada={procedimiento:q,periodo,resultados,estrategias,acciones,hoy},x=u.construirResumen(entrada);
assert.equal(x.resumen.resultados,6);assert.equal(x.resumen.evaluaciones.no_evaluable,1);
assert.deepEqual(x.resumen.comparacionETa,{cumple:1,noCumple:1,base:2});
assert.equal(x.resumen.accionesConSeguimientoVencido,1);assert.equal(x.acciones[1].seguimientoVencido,false);
assert.equal(x.estrategias[1].evidenciaVigente,false);assert.equal(x.autorizaUsoClinico,false);
assert.equal(x.resultados[1].metricas.sigmaMetrico,-2);
assert.equal(u.construirResumen({...entrada,resultados:[],acciones:[]}).resumen.estrategias.autorizada,1);
assert.throws(()=>u.construirResumen({...entrada,resultados:[...resultados,resultados[0]]}));
assert.throws(()=>u.construirResumen({...entrada,resultados:[r(1,'no_evaluable',{cumpleEta:true})],acciones:[]}));
assert.throws(()=>u.construirResumen({...entrada,acciones:[{...acciones[0],resultadoId:'ajeno'}]}));
assert.throws(()=>u.validarFiltro({desde:'2026-02-30',hasta:'2026-03-01'}));
assert.throws(()=>u.validarFiltro({desde:'2025-01-01',hasta:'2026-11-30'}));
assert.throws(()=>u.validarFiltro({...periodo,extra:true}));
console.log('CORRECTO: recuentos sin promedio, metricas no evaluables nulas, fechas, estados actuales, vencimiento y estrategias historicas.');
console.log('PRUEBAS DE CRITERIOS RESUMEN CCE V2 APROBADAS. Sin red ni MongoDB.');
