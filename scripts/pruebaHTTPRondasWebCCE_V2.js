'use strict';
// Servidor CCE local activo; las peticiones sin token no deben escribir.
const assert=require('node:assert/strict'),origen='http://127.0.0.1:3001';
async function main(){
    const r=await fetch(origen+'/cce-v2/rondas.js',{redirect:'error',signal:AbortSignal.timeout(20000)});
    assert.equal(r.status,200);assert.match(r.headers.get('content-type')||'',/javascript/);assert.match(await r.text(),/CCERondas/);
    const h=await fetch(origen+'/cce-v2/',{redirect:'error',signal:AbortSignal.timeout(20000)});
    assert.equal(h.status,200);assert.match(await h.text(),/src="rondas.js"/);
    const id='a'.repeat(24);
    const rutas=[['rondas','GET'],['rondas','POST'],['rondas/'+id,'GET'],['rondas/'+id+'/plazo','PATCH'],['rondas/'+id+'/cancelar','POST'],
        ['muestras/ronda/'+id,'GET'],['muestras/ronda/'+id,'POST'],['muestras/'+id,'GET'],['muestras/'+id,'PATCH'],['muestras/'+id+'/anular','POST'],
        ['resultados/muestra/'+id,'GET'],['resultados/muestra/'+id,'POST'],['resultados/'+id,'GET'],['resultados/'+id,'PATCH']];
    for(const [ruta,metodo] of rutas){const x=await fetch(origen+'/api/cce/v2/'+ruta,{method:metodo,redirect:'manual',signal:AbortSignal.timeout(20000)});assert.equal(x.status,401,metodo+' '+ruta);await x.json();}
    console.log('CORRECTO: modulo rondas publicado y '+rutas.length+' rutas protegidas.');
    console.log('PRUEBA HTTP RONDAS WEB CCE V2 APROBADA. Sin escrituras.');
}
main().catch(e=>{console.error('PRUEBA HTTP RONDAS WEB NO COMPLETADA:',e.name,e.message);process.exitCode=1;});
