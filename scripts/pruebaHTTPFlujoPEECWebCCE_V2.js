'use strict';
// Servidor CCE local en puerto 3001. Solo recursos públicos y llamadas sin token.
const assert=require('node:assert/strict'),origen='http://127.0.0.1:3001',id='a'.repeat(24);
async function main(){
    const x=await fetch(origen+'/cce-v2/flujoPEEC.js',{redirect:'error',signal:AbortSignal.timeout(20000)});
    assert.equal(x.status,200);assert.match(x.headers.get('content-type')||'',/javascript/);assert.match(await x.text(),/CCEFlujoPEEC/);
    const h=await fetch(origen+'/cce-v2/',{redirect:'error',signal:AbortSignal.timeout(20000)});
    assert.equal(h.status,200);assert.match(await h.text(),/src="flujoPEEC.js"/);
    const rutas=[['envios/ronda/'+id,'GET'],['envios/ronda/'+id,'POST'],['informes/ronda/'+id,'GET'],['informes/ronda/'+id,'POST'],['informes/ronda/'+id+'/version/'+id,'POST'],['informes/'+id,'GET'],
        ['seguimiento/ronda/'+id,'GET'],['seguimiento/ronda/'+id+'/resultados','GET'],['seguimiento/ronda/'+id+'/auditoria','GET'],['seguimiento/ronda/'+id+'/resultados/'+id+'/revisar','POST'],['seguimiento/ronda/'+id+'/cerrar','POST']];
    for(const [ruta,method] of rutas){const r=await fetch(origen+'/api/cce/v2/'+ruta,{method,redirect:'manual',signal:AbortSignal.timeout(20000)});assert.equal(r.status,401,method+' '+ruta);await r.json();}
    console.log('CORRECTO: modulo flujo PEEC publicado y '+rutas.length+' rutas protegidas.');
    console.log('PRUEBA HTTP FLUJO PEEC WEB CCE V2 APROBADA. Sin escrituras.');
}
main().catch(e=>{console.error('PRUEBA HTTP FLUJO PEEC WEB NO COMPLETADA:',e.name,e.message,e.cause?.code||'');process.exitCode=1;});
