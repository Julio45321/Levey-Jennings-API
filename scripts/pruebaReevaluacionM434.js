const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const s = fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const a = s.indexOf('app.get("/api/control/reevaluar-grubbs/:analisisId"');
assert.ok(a >= 0);
const r = s.slice(a,s.indexOf('\napp.post(',a));
const pruebas = [
 ['cantidad del analisis', /const requeridas = analisis\.medicionesRequeridas \?\? 20/],
 ['cantidad autorizada', /!\[20, 40\]\.includes\(requeridas\)/],
 ['identidad para 40', /requeridas === 40 && !grubbsIdentidadV2\.validarConjunto/],
 ['identidad de conjunto', /grubbsIdentidadV2\.validarConjunto\(analisis, mediciones\)/],
 ['exclusion de descartadas', /m\.estado === "valida" \|\| m\.estado === "pendiente_revision"/],
 ['cantidad exacta', /candidatas\.length !== requeridas/],
 ['calculo de candidatas', /pruebaGrubbsPrecisa\(datosGrubbs\)/],
 ['proteccion interrupcion', /ANALISIS_INTERRUMPIDO/],
 ['resultado invalido', /!resultadoGrubbs \|\| resultadoGrubbs\.error/],
 ['consulta sin escrituras', null]
];
for(const [nombre,patron] of pruebas){if(patron) assert.match(r,patron);else assert.doesNotMatch(r,/\.(save|updateOne|updateMany|deleteOne|deleteMany|create)\s*\(/);console.log('CORRECTO:',nombre);}
console.log({totalPruebas:pruebas.length,pruebasExitosas:pruebas.length,tipo:'revision estatica',persistenciaRealizada:false});
