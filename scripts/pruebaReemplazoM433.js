const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const s = fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const a = s.indexOf('app.post("/api/control/agregar-reemplazo/:analisisId"');
const r = s.slice(a,s.indexOf('\napp.',a+1));
const pruebas = [
 ['cantidad del analisis', /const requeridas = analisis\.medicionesRequeridas;/],
 ['cantidad autorizada', /!\[20, 40\]\.includes\(requeridas\)/],
 ['no exceder conjunto', /candidatas\.length > requeridas/],
 ['estadisticas dinamicas', /calcularEstadisticasPrecisas\(candidatas\.map\(\(m\) => m\.valor\), requeridas\)/],
 ['vinculo exclusion', /reemplazaMedicionId: medicionAReemplazar\._id/],
 ['fecha real', /fecha: normalizarFechaLaboratorio\(fecha\)/],
 ['idempotencia', /CLAVE_IDEMPOTENCIA_EN_CONFLICTO/],
 ['concurrencia', /bloqueo\.modifiedCount !== 1/],
 ['interrupcion', /ANALISIS_INTERRUMPIDO/],
 ['conjunto final completo', /totalValidas !== requeridas/],
 ['transaccion', /await confirmarTransaccion\(session\)/]
];
for(const [nombre,patron] of pruebas){assert.match(r,patron);console.log('CORRECTO:',nombre);}
console.log({totalPruebas:pruebas.length,pruebasExitosas:pruebas.length,tipo:'revision estatica',persistenciaRealizada:false});
