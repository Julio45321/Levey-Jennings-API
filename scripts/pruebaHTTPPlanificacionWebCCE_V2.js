'use strict';
const assert=require('node:assert/strict'),origen='http://127.0.0.1:3001',id='a'.repeat(24);
async function main(){
    const x=await fetch(origen+'/cce-v2/planificacion.js',{redirect:'error',signal:AbortSignal.timeout(20000)});
    assert.equal(x.status,200);assert.match(x.headers.get('content-type')||'',/javascript/);assert.match(await x.text(),/CCEPlanificacion/);
    const h=await fetch(origen+'/cce-v2/',{redirect:'error',signal:AbortSignal.timeout(20000)});assert.equal(h.status,200);assert.match(await h.text(),/src="planificacion.js"/);
    const rutas=[['estrategias','GET'],['estrategias/permisos','GET'],['estrategias/'+id,'GET'],['estrategias/procedimiento/'+id+'/previsualizar','POST'],['estrategias/procedimiento/'+id,'POST'],...['enviar-revision','devolver','autorizar'].map(x=>['estrategias/'+id+'/'+x,'POST']),['acciones-correctivas','GET'],['acciones-correctivas/'+id,'GET'],['acciones-correctivas/resultado/'+id,'POST'],...['plan','iniciar-seguimiento','ejecucion','verificar-eficacia','replanificar','cerrar'].map(x=>['acciones-correctivas/'+id+'/'+x,'POST'])];
    for(const [ruta,method] of rutas){const r=await fetch(origen+'/api/cce/v2/'+ruta,{method,redirect:'manual',signal:AbortSignal.timeout(20000)});assert.equal(r.status,401,method+' '+ruta);await r.json();}
    console.log('CORRECTO: modulo planificacion y acciones publicado; '+rutas.length+' rutas protegidas.');
    console.log('PRUEBA HTTP PLANIFICACION WEB CCE V2 APROBADA. Sin escrituras.');
}
main().catch(e=>{console.error('PRUEBA HTTP PLANIFICACION WEB NO COMPLETADA:',e.name,e.message,e.cause?.code||'');process.exitCode=1;});
