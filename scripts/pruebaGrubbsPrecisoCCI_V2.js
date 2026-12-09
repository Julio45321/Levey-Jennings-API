const assert = require('node:assert/strict');
const { pruebaGrubbs, pruebaGrubbsPrecisa } = require('../utils/grubbs');
const datos = v => v.map((valor,i) => ({valor,fecha: `2026-11-${String(i+1).padStart(2,'0')}`}));
const normal = datos(Array.from({length:20},(_,i)=>100+i%5));
const pequeno = datos(Array.from({length:20},(_,i)=>100+(i%2)*0.00001));
const atipico = datos([...Array.from({length:19},(_,i)=>100+i%3),150]);
const pruebas = [
['precision de',()=>assert.ok(pruebaGrubbsPrecisa(pequeno).desviacionEstandar>0)],
['media precisa',()=>assert.equal(pruebaGrubbsPrecisa(pequeno).media,100.000005)],
['empate simetrico',()=>assert.equal(pruebaGrubbsPrecisa(pequeno).hayEmpate,true)],
['sin atipico',()=>assert.equal(pruebaGrubbsPrecisa(normal).esAtipico,false)],
['atipico superior',()=>assert.equal(pruebaGrubbsPrecisa(atipico).indiceSospechoso,19)],
['atipico inferior',()=>assert.equal(pruebaGrubbsPrecisa(datos(atipico.map(m=>-m.valor))).ladoSospechoso,'Inferior')],
['constantes',()=>assert.ok(pruebaGrubbsPrecisa(datos(Array(20).fill(100))).error)],
['alfa cero',()=>assert.ok(pruebaGrubbsPrecisa(normal,0).error)],
['alfa uno',()=>assert.ok(pruebaGrubbsPrecisa(normal,1).error)],
['alfa texto',()=>assert.ok(pruebaGrubbsPrecisa(normal,'0.05').error)],
['entrada nula',()=>assert.ok(pruebaGrubbsPrecisa([null,null,null]).error)],
['huecos',()=>assert.ok(pruebaGrubbsPrecisa(Array(20)).error)],
['compatibilidad G',()=>assert.ok(Math.abs(pruebaGrubbsPrecisa(atipico).estadisticoG-pruebaGrubbs(atipico).estadisticoG)<1e-10)],
['compatibilidad critico',()=>assert.equal(pruebaGrubbsPrecisa(atipico).valorCritico,pruebaGrubbs(atipico).valorCritico)],
['no mutar',()=>{const antes=JSON.stringify(normal);pruebaGrubbsPrecisa(normal);assert.equal(JSON.stringify(normal),antes);}],
['magnitud pequena',()=>assert.ok(pruebaGrubbsPrecisa(datos(normal.map(m=>m.valor*1e-200))).desviacionEstandar>0)]
];
let ok=0;for(const [nombre,fn] of pruebas){try{fn();ok++;console.log('CORRECTO:',nombre);}catch(e){console.error('ERROR:',nombre,e.message);}}
console.log({totalPruebas:pruebas.length,pruebasExitosas:ok,pruebasFallidas:pruebas.length-ok});if(ok!==pruebas.length)process.exitCode=1;
