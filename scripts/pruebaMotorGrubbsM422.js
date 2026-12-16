const assert = require('node:assert/strict');
const { calcularEstadisticasPrecisas: calcular, calcularEstadisticas: anterior } = require('../utils/estadisticas');
const { pruebaGrubbsPrecisa: grubbs } = require('../utils/grubbs');
const valores = Array.from({length:40}, (_,i)=>i%2 ? 102 : 98);
const datos = v=>v.map(valor=>({valor}));
const cerca = (a,b,t=1e-10)=>assert.ok(Math.abs(a-b)<t, `${a} != ${b}`);
const pruebas = [
 ['cantidad 40',()=>assert.equal(calcular(valores,40).totalMediciones,40)],
 ['media 40',()=>assert.equal(calcular(valores,40).media,100)],
 ['de muestral 40',()=>cerca(calcular(valores,40).desviacionEstandar,2*Math.sqrt(40/39))],
 ['cv 40',()=>cerca(calcular(valores,40).coeficienteVariacion,2*Math.sqrt(40/39))],
 ['rechazar 39',()=>assert.throws(()=>calcular(valores.slice(1),40))],
 ['rechazar 41',()=>assert.throws(()=>calcular([...valores,100],40))],
 ['rechazar cantidad no autorizada',()=>assert.throws(()=>calcular(Array(30).fill(1),30))],
 ['rechazar 40 sin autorizacion explicita',()=>assert.throws(()=>calcular(valores))],
 ['compatibilidad anterior',()=>assert.throws(()=>anterior(valores))],
 ['rechazar huecos',()=>assert.throws(()=>calcular(Array(40),40))],
 ['rechazar nan',()=>assert.throws(()=>calcular([...valores.slice(1),NaN],40))],
 ['sin atipico',()=>assert.equal(grubbs(datos(valores)).esAtipico,false)],
 ['critico bilateral n40',()=>cerca(grubbs(datos(valores)).valorCritico,3.0361,0.001)],
 ['atipico superior',()=>assert.equal(grubbs(datos([...valores.slice(1),150])).esAtipico,true)],
 ['atipico inferior',()=>assert.equal(grubbs(datos([...valores.slice(1),50])).esAtipico,true)],
 ['constantes',()=>assert.ok(grubbs(datos(Array(40).fill(100))).error)],
 ['no mutar',()=>{const copia=Object.freeze([...valores]); calcular(copia,40); assert.deepEqual(copia,valores);}]
];
let ok=0;
for(const [nombre,fn] of pruebas){try{fn();ok++;console.log('CORRECTO:',nombre);}catch(e){console.error('ERROR:',nombre,e.message);}}
console.log({totalPruebas:pruebas.length,pruebasExitosas:ok,pruebasFallidas:pruebas.length-ok,persistenciaRealizada:false});
process.exitCode=ok===pruebas.length?0:1;
