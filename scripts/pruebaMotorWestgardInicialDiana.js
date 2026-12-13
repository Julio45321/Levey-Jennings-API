const assert=require('node:assert/strict');
const {evaluarWestgardInicialDiana:evaluar}=require('../utils/westgardInicialDiana');
const puntos=(zs)=>zs.map((z,i)=>({medicionId:String(i),corridaId:i===zs.length-1?'actual':String(i),cicloEstadisticoId:'ciclo',nivelControl:'Nivel 1',tipoMedicion:'inicial',zScore:z}));
const reglas=p=>evaluar({mediciones:p,corridaId:'actual'}).alertas.map(a=>a.regla);
const casos=[
 ['sin alertas',()=>assert.deepEqual(reglas(puntos([0,0.6667])),[])],
 ['1-2s',()=>assert.deepEqual(reglas(puntos([2])),['1-2s'])],
 ['1-3s',()=>assert.ok(reglas(puntos([-3])).includes('1-3s'))],
 ['2-2s',()=>assert.ok(reglas(puntos([2,2])).includes('2-2s'))],
 ['r-4s misma corrida',()=>{const p=puntos([2,-2]);p[0].corridaId='actual';assert.ok(reglas(p).includes('R-4s'));}],
 ['r-4s no entre corridas',()=>assert.ok(!reglas(puntos([2,-2])).includes('R-4s'))],
 ['4-1s',()=>assert.ok(reglas(puntos([1,1,1,1])).includes('4-1s'))],
 ['7t',()=>assert.ok(reglas(puntos([0,0.1,0.2,0.3,0.4,0.5,0.6])).includes('7T'))],
 ['7t empate',()=>assert.ok(!reglas(puntos([0,0.1,0.2,0.3,0.4,0.5,0.5])).includes('7T'))],
 ['8x',()=>assert.ok(reglas(puntos(Array(8).fill(0.5))).includes('8x'))],
 ['10x',()=>assert.ok(reglas(puntos(Array(10).fill(-0.5))).includes('10x'))],
 ['cero interrumpe desplazamiento',()=>assert.ok(!reglas(puntos([1,1,1,1,0,1,1,1,1,1])).includes('8x'))],
 ['ciclos independientes',()=>{const p=puntos([2,2]);p[0].cicloEstadisticoId='otro';assert.ok(!reglas(p).includes('2-2s'));}],
 ['no mezclar etapas',()=>{const p=puntos([1]);p[0].tipoMedicion='seguimiento';assert.throws(()=>reglas(p));}],
 ['reglas pendientes',()=>assert.equal(evaluar({mediciones:puntos([0]),corridaId:'actual'}).evaluacionPorNivel[0].pendientes.length,5)],
 ['distribucion flexible',()=>{const p=puntos([2,-2,0]);p.forEach(m=>m.corridaId='actual');p[1].nivelControl='Nivel 3';p[1].cicloEstadisticoId='otro';assert.ok(reglas(p).includes('R-4s'));}]
];
let exitos=0;for(const [nombre,fn] of casos){try{fn();exitos++;console.log('CORRECTO:',nombre);}catch(e){console.error('ERROR:',nombre,e.message);}}
console.log({totalPruebas:casos.length,pruebasExitosas:exitos,pruebasFallidas:casos.length-exitos});if(exitos!==casos.length)process.exitCode=1;
