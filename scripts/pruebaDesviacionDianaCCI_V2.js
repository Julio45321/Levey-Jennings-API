const assert = require('node:assert/strict');
const { validarLimitesDiana, evaluarDiana } = require('../utils/evaluacionDiana');
const p = { minimo: 90, media: 100, maximo: 110 };
let total = 0, correctas = 0;
function probar(nombre, fn) { total++; try { fn(); correctas++; console.log('CORRECTO:', nombre); } catch (e) { console.error('ERROR:', nombre, e.message); } }
for (const de of [3.5, 0.001, 10]) probar('de positiva ' + de, () => assert.equal(validarLimitesDiana({...p, desviacionEstandarDiana:de}).desviacionEstandarDiana,de));
for (const de of [0,-2,'3.5','abc',null,NaN,Infinity,-Infinity]) probar('rechazar de ' + de, () => assert.throws(()=>validarLimitesDiana({...p,desviacionEstandarDiana:de})));
probar('historico sin de',()=>assert.deepEqual(validarLimitesDiana(p),p));
probar('copia de referencia',()=>assert.equal(evaluarDiana(101,{...p,desviacionEstandarDiana:3.5}).desviacionEstandarDiana,3.5));
probar('limites independientes de de',()=>assert.equal(evaluarDiana(111,{...p,desviacionEstandarDiana:20}).estado,'encima_rango'));
probar('niveles independientes',()=>assert.deepEqual([2,4,10].map(de=>evaluarDiana(100,{...p,desviacionEstandarDiana:de}).desviacionEstandarDiana),[2,4,10]));
console.log({totalPruebas:total,pruebasExitosas:correctas,pruebasFallidas:total-correctas});
process.exitCode=total===correctas?0:1;
