const assert = require('node:assert/strict');
const { evaluarDiana, validarLimitesDiana } = require('../utils/evaluacionDiana');
const p = { minimo: 90, media: 100, maximo: 110 };
let total = 0, correctas = 0;
function probar(nombre, fn) { total++; try { fn(); correctas++; console.log('CORRECTO:', nombre); } catch (e) { console.error('ERROR:', nombre, e.message); } }
for (const [valor, estado] of [[89,'debajo_rango'],[90,'dentro_rango'],[100,'dentro_rango'],[110,'dentro_rango'],[111,'encima_rango'],[89.999,'debajo_rango'],[110.001,'encima_rango']]) probar(`${valor}: ${estado}`, () => { const r = evaluarDiana(valor,p); assert.equal(r.estado,estado); assert.equal(r.dentroRango,estado==='dentro_rango'); });
for (const v of [NaN,Infinity,-Infinity,'100',null,undefined]) probar(`medicion invalida ${v}`, () => assert.throws(()=>evaluarDiana(v,p)));
for (const v of [null,[],{}, {...p,minimo:110},{...p,media:89},{...p,media:111},{...p,maximo:Infinity},{...p,minimo:'90'}]) probar('limites invalidos',()=>assert.throws(()=>validarLimitesDiana(v)));
probar('limites asimetricos',()=>assert.equal(evaluarDiana(105,{minimo:90,media:92,maximo:110}).dentroRango,true));
probar('no modificar parametros',()=>{ const original={...p}; evaluarDiana(100,p); assert.deepEqual(p,original); });
console.log({totalPruebas:total,pruebasExitosas:correctas,pruebasFallidas:total-correctas});
process.exitCode=total===correctas?0:1;
