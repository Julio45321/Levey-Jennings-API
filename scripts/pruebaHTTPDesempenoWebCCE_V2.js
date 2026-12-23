'use strict';
// Servidor CCE local en 3001. No autentica ni escribe.
const assert=require('node:assert/strict'),origen='http://127.0.0.1:3001',id='a'.repeat(24);
async function main(){
    const x=await fetch(origen+'/cce-v2/desempeno.js',{redirect:'error',signal:AbortSignal.timeout(20000)});
    assert.equal(x.status,200);assert.match(x.headers.get('content-type')||'',/javascript/);assert.match(await x.text(),/CCEDesempeno/);
    const h=await fetch(origen+'/cce-v2/',{redirect:'error',signal:AbortSignal.timeout(20000)});
    assert.equal(h.status,200);assert.match(await h.text(),/src="desempeno.js"/);
    const rutas=[['evaluaciones','GET'],['evaluaciones/resultado/'+id,'GET'],['evaluaciones/'+id,'GET'],['evaluaciones/resultado/'+id,'POST'],['desempeno/procedimiento/'+id,'GET'],['graficas/procedimiento/'+id,'GET'],['graficas/procedimiento/'+id+'/png/sigma','GET'],['graficas/evaluacion/'+id,'GET'],['graficas/evaluacion/'+id+'/png/opspecs','GET']];
    for(const [ruta,method] of rutas){const r=await fetch(origen+'/api/cce/v2/'+ruta,{method,redirect:'manual',signal:AbortSignal.timeout(20000)});assert.equal(r.status,401,method+' '+ruta);await r.json();}
    console.log('CORRECTO: modulo desempeño publicado y '+rutas.length+' rutas protegidas.');
    console.log('PRUEBA HTTP DESEMPEÑO WEB CCE V2 APROBADA. Sin escrituras.');
}
main().catch(e=>{console.error('PRUEBA HTTP DESEMPEÑO WEB NO COMPLETADA:',e.name,e.message,e.cause?.code||'');process.exitCode=1;});
