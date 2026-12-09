const assert = require('node:assert/strict');
const { calcularEstadisticasPrecisas: calcular, calcularEstadisticas: anterior } = require('../utils/estadisticas');
let exitosas = 0, fallidas = 0;
function prueba(nombre, fn) {
    try { fn(); exitosas++; console.log('CORRECTO:', nombre); }
    catch (error) { fallidas++; console.error('ERROR:', nombre, error.message); }
}
function cerca(a, b) { assert.ok(Math.abs(a-b) <= Math.abs(b)*1e-12, `${a} != ${b}`); }
const alternos = (a,b) => Array.from({length:20}, (_,i)=>i%2 ? b:a);
const valores = alternos(100,100.00001);
prueba('cantidad',()=>assert.equal(calcular(valores).totalMediciones,20));
prueba('media precisa',()=>cerca(calcular(valores).media,100.000005));
prueba('de positiva',()=>cerca(calcular(valores).desviacionEstandar,0.000005*Math.sqrt(20/19)));
prueba('cv preciso',()=>cerca(calcular(valores).coeficienteVariacion,0.000005*Math.sqrt(20/19)/100.000005*100));
prueba('regresion redondeo anterior',()=>assert.equal(anterior(valores).desviacionEstandar,0));
prueba('media ordinaria',()=>assert.equal(calcular(alternos(98,102)).media,100));
prueba('de muestral',()=>cerca(calcular(alternos(98,102)).desviacionEstandar,2*Math.sqrt(20/19)));
prueba('media negativa',()=>assert.equal(calcular(alternos(-102,-98)).media,-100));
prueba('cv positivo con media negativa',()=>cerca(calcular(alternos(-102,-98)).coeficienteVariacion,2*Math.sqrt(20/19)));
prueba('media cero',()=>assert.equal(calcular(alternos(-1,1)).media,0));
prueba('cv indefinido',()=>assert.equal(calcular(alternos(-1,1)).coeficienteVariacion,null));
prueba('constantes',()=>assert.equal(calcular(Array(20).fill(7)).desviacionEstandar,0));
prueba('ceros',()=>assert.deepEqual(calcular(Array(20).fill(0)),{totalMediciones:20,media:0,desviacionEstandar:0,coeficienteVariacion:null}));
prueba('magnitud pequena',()=>cerca(calcular(alternos(1e-200,3e-200)).desviacionEstandar,1e-200*Math.sqrt(20/19)));
prueba('magnitud grande',()=>cerca(calcular(alternos(1e200,3e200)).desviacionEstandar,1e200*Math.sqrt(20/19)));
prueba('no modificar entrada',()=>{const a=Object.freeze([...valores]); calcular(a); assert.deepEqual(a,valores);});
prueba('orden invertido',()=>assert.deepEqual(calcular([...valores].reverse()),calcular(valores)));
for(const [nombre,v] of [['19',Array(19).fill(1)],['21',Array(21).fill(1)],['null',null],['huecos',Array(20)],...([NaN,Infinity,-Infinity,'100',null,undefined].map((v,i)=>['valor invalido '+i,[...Array(19).fill(1),v]]))]) {
    prueba('rechazar '+nombre,()=>assert.throws(()=>calcular(v)));
}
console.log({totalPruebas:exitosas+fallidas,pruebasExitosas:exitosas,pruebasFallidas:fallidas});
process.exitCode=fallidas?1:0;
