const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const s = fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const inicio = s.indexOf('app.patch("/api/control/revisar-medicion/:id"');
const fin = s.indexOf('\napp.',inicio+1);
const r = s.slice(inicio,fin);
const pruebas = [
 ['cantidad del analisis', /const requeridas = analisisAsociado\.medicionesRequeridas;/],
 ['solo 20 o 40', /!\[20, 40\]\.includes\(requeridas\)/],
 ['conservar conjunto completo', /medicionesConjunto\.length !== requeridas/],
 ['reemplazo obligatorio', /medicionesValidas\.length < requeridas/],
 ['estadisticas con cantidad explicita', /calcularEstadisticasPrecisas\(\s*medicionesValidas\.map\(\(m\) => m\.valor\), requeridas/],
 ['proteccion de interrupcion', /ANALISIS_INTERRUMPIDO/],
 ['proteccion de concurrencia', /bloqueoRevision\.matchedCount !== 1/],
 ['exclusion documentada', /medicion\.exclusion = \{/],
 ['transaccion conservada', /await confirmarTransaccion\(session\)/]
];
for(const [nombre,patron] of pruebas){assert.match(r,patron);console.log('CORRECTO:',nombre);}
console.log({totalPruebas:pruebas.length,pruebasExitosas:pruebas.length,tipo:'revision estatica',persistenciaRealizada:false});
