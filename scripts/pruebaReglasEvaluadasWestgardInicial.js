const assert = require('node:assert/strict');
const { evaluarWestgardInicialDiana } = require('../utils/westgardInicialDiana');
const { prepararWestgardInicialDiana } = require('../utils/prepararWestgardInicialDiana');
const evaluar = z => evaluarWestgardInicialDiana({corridaId:'actual',mediciones:[{medicionId:'m',corridaId:'actual',cicloEstadisticoId:'c',nivelControl:'Nivel 1',tipoMedicion:'inicial',zScore:z}]});
const casos = [
    ['sin alertas registra ambas reglas',()=>{const r=evaluar(0.5);assert.deepEqual(r.evaluacionPorNivel[0].evaluadas,['1-2s','1-3s']);assert.equal(r.alertas.length,0);}],
    ['advertencia registra ambas reglas',()=>{const r=evaluar(2.5);assert.deepEqual(r.evaluacionPorNivel[0].evaluadas,['1-2s','1-3s']);assert.deepEqual(r.alertas.map(a=>a.regla),['1-2s']);}],
    ['rechazo registra ambas reglas',()=>{const r=evaluar(3.5);assert.deepEqual(r.evaluacionPorNivel[0].evaluadas,['1-2s','1-3s']);assert.deepEqual(r.alertas.map(a=>a.regla),['1-2s','1-3s']);}],
    ['sin de no inventa evaluacion',()=>{const r=prepararWestgardInicialDiana({actuales:[{_id:'m',tipoMedicion:'inicial'}],historicas:[],corridaId:'actual'});assert.equal(r.estado,'no_evaluada');assert.deepEqual(r.evaluacionPorNivel,[]);}],
    ['reglas historicas siguen pendientes',()=>assert.deepEqual(evaluar(0).evaluacionPorNivel[0].pendientes,['2-2s','4-1s','7T','8x','10x'])]
];
let exitos=0;
for(const [nombre,fn] of casos){try{fn();exitos++;console.log('CORRECTO:',nombre);}catch(e){console.error('ERROR:',nombre,e.message);}}
console.log({totalPruebas:casos.length,pruebasExitosas:exitos,pruebasFallidas:casos.length-exitos});
if(exitos!==casos.length)process.exitCode=1;
