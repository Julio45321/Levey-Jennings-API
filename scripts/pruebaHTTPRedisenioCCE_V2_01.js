'use strict';
// Servidor local de pruebas ya iniciado. Sin credenciales y sin peticiones de escritura.
const assert=require('node:assert/strict');
const base='http://127.0.0.1:3001';
async function get(path,status){
    const r=await fetch(base+path,{redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(15000)});
    assert.equal(r.status,status,path);return r;
}
(async()=>{
    const h=await get('/cce-v2/redisenio.html',200),t=await h.text();
    assert.match(h.headers.get('content-security-policy')||'',/frame-ancestors 'none'/);
    assert.equal((t.match(/data-tab=/g)||[]).length,4);assert.match(t,/src="logo-abarca\.webp"/);assert.match(t,/id="contenido" hidden/);
    for(const f of ['redisenio.js','archivarPreventivo.js','etaRedisenio.js','redisenio.css','indicadoresPreventivos.js','logo-abarca.webp','api.js','autenticacion.js','firebase-web.bundle.js']){
        const r=await get('/cce-v2/'+f,200);assert.equal(r.headers.get('x-content-type-options'),'nosniff');assert.ok((await r.arrayBuffer()).byteLength);
    }
    const anterior=await get('/cce-v2/',200);assert.equal(((await anterior.text()).match(/data-seccion=/g)||[]).length,7);
    for(const p of ['/api/cce/v2/cci/analitos/'+'0'.repeat(24)+'/configuracion','/api/cce/v2/cci/analitos/'+'0'.repeat(24)+'/preventivo','/api/cce/v2/sistema/estado','/api/cce/v2/especificaciones-eta','/.env'])await get(p,401);
    assert.match(t,/id="red-eta-tabla"/);assert.match(t,/id="red-eta-resumen"/);
    const bloqueada=await fetch(base+'/api/cce/v2/especificaciones-eta/version-simple',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(15000)});
    assert.equal(bloqueada.status,401);
    await get('/api/cce/v2/analisis-preventivos',401);
    const arch=await fetch(base+'/api/cce/v2/analisis-preventivos',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(15000)});
    assert.equal(arch.status,401);
    console.log('PRUEBA HTTP REDISENO CCE V2 APROBADA. Interfaz anterior y nueva, CSP, recursos y API protegida. Sin credenciales ni escrituras.');
})().catch(e=>{console.error('PRUEBA HTTP DETENIDA:',e.name,e.message);process.exitCode=1;});
