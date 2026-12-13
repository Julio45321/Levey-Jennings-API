const assert=require('node:assert/strict');
const {prepararWestgardInicialDiana}=require('../utils/prepararWestgardInicialDiana');
const d={media:120,desviacionEstandarDiana:3,parametroDianaId:'p',version:1};
const m=(id,valor,corridaId='actual',evaluacionDiana=d)=>({_id:id,valor,corridaId,cicloEstadisticoId:'c',nivelControl:'Nivel 1',tipoMedicion:'inicial',evaluacionDiana});
const run=(actuales,historicas=[])=>prepararWestgardInicialDiana({actuales,historicas,corridaId:'actual'});
const casos=[
['z inicial',()=>assert.equal(run([m('a',122)]).medicionesEvaluadas[0].zScore,2/3)],
['rechazo primera medicion',()=>assert.equal(run([m('a',129)]).estado,'rechazo')],
['historico consecutivo',()=>assert.ok(run([m('a',126)],[m('b',126,'previa')]).alertas.some(a=>a.regla==='2-2s'))],
['sin de',()=>assert.equal(run([m('a',120,'actual',{media:120})]).estado,'no_evaluada')],
['sin mezclar referencias',()=>assert.ok(!run([m('a',126)],[m('b',126,'previa',{...d,version:2})]).alertas.some(a=>a.regla==='2-2s'))],
['seguimiento separado',()=>assert.equal(run([{...m('a',120),tipoMedicion:'seguimiento'}]),null)],
['dos mediciones',()=>assert.equal(run([m('a',120),m('b',122)]).medicionesEvaluadas.length,2)],
['r-4s',()=>assert.ok(run([m('a',126),m('b',114)]).alertas.some(a=>a.regla==='R-4s'))]
];
let exitos=0;for(const [nombre,fn] of casos){try{fn();exitos++;console.log('CORRECTO:',nombre)}catch(e){console.error('ERROR:',nombre,e.message)}}
console.log({totalPruebas:casos.length,pruebasExitosas:exitos,pruebasFallidas:casos.length-exitos});if(exitos!==casos.length)process.exitCode=1;
