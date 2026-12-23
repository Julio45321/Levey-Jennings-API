'use strict';
// Consultas sin token; sin acceso a datos, sin escrituras.
const assert=require('node:assert/strict'),origen='http://127.0.0.1:3001',id='a'.repeat(24);
async function main(){
 const h=await fetch(origen+'/cce-v2/',{redirect:'error',signal:AbortSignal.timeout(20000)});assert.equal(h.status,200);assert.match(await h.text(),/src="archivo.js"/);
 for(const name of ['archivo.js','configuracion.js','rondas.js','flujoPEEC.js','planificacion.js']){
   const r=await fetch(origen+'/cce-v2/'+name,{redirect:'error',signal:AbortSignal.timeout(20000)});assert.equal(r.status,200);assert.match(r.headers.get('content-type')||'',/javascript/);assert.match(await r.text(),name==='archivo.js'?/CCEArchivo/:/soloLectura/);
 }
 const rutas=['rondas','rondas/'+id,'muestras/ronda/'+id,'muestras/'+id,'resultados/muestra/'+id,'resultados/'+id,'seguimiento/ronda/'+id,'seguimiento/ronda/'+id+'/resultados','envios/ronda/'+id,'informes/ronda/'+id,'informes/'+id,'seguimiento/ronda/'+id+'/auditoria','evaluaciones','evaluaciones/'+id,'estrategias','estrategias/'+id,'acciones-correctivas','acciones-correctivas/'+id,'cci/procedimientos','cci/procedimientos/'+id,'especificaciones-eta','especificaciones-eta/'+id,'catalogos/proveedores','catalogos/proveedores/'+id,'catalogos/programas','catalogos/programas/'+id];
 for(const ruta of rutas){const r=await fetch(origen+'/api/cce/v2/'+ruta,{redirect:'manual',signal:AbortSignal.timeout(20000)});assert.equal(r.status,401,'GET '+ruta);await r.json();}
 console.log('CORRECTO: archivo publicado y '+rutas.length+' consultas protegidas sin token.');
 console.log('PRUEBA HTTP ARCHIVO WEB CCE V2 APROBADA. Sin escrituras.');
}
main().catch(e=>{console.error('PRUEBA HTTP ARCHIVO WEB NO COMPLETADA:',e.name,e.message,e.cause?.code||'');process.exitCode=1;});
