'use strict';
// Prueba el servidor CCE de pruebas ya iniciado. No necesita credenciales ni escribe documentos.
const assert=require('node:assert/strict');
const origen='http://127.0.0.1:3001';
async function get(ruta,method='GET',status=200){
    const r=await fetch(origen+ruta,{method,redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(20000)});
    assert.equal(r.status,status,method+' '+ruta);
    return r;
}
async function main(){
    const redir=await get('/cce-v2','GET',302);assert.equal(redir.headers.get('location'),'/cce-v2/');
    const html=await get('/cce-v2/'),t=await html.text();
    assert.match(html.headers.get('content-type')||'',/text\/html/);
    assert.match(html.headers.get('content-security-policy')||'',/frame-ancestors 'none'/);
    assert.match(html.headers.get('cache-control')||'',/no-store/);
    assert.match(t,/id="contenido" hidden/);assert.equal((t.match(/data-seccion=/g)||[]).length,7);
    assert.doesNotMatch(t,/<script\b(?![^>]*\bsrc=)[^>]*>/i);
    for(const f of ['estilos.css','api.js','autenticacion.js','vistas.js','app.js','firebase-web.bundle.js']){
        const r=await get('/cce-v2/'+f);assert.equal(r.headers.get('x-content-type-options'),'nosniff');
        assert.ok((await r.arrayBuffer()).byteLength>0);
    }
    const c=await (await get('/cce-v2/firebase-config.json')).json();
    assert.equal(c.projectId,'abarcausuarios');assert.equal(c.authDomain,'abarcausuarios.firebaseapp.com');
    assert.ok(Object.keys(c).every(k=>['apiKey','authDomain','projectId','appId','storageBucket','messagingSenderId'].includes(k)));
    console.log('CORRECTO: interfaz, 7 secciones, recursos explicitos, CSP y configuracion publica Firebase.');
    for(const [ruta,metodo] of [
        ['/api/cce/v2/sistema/estado','GET'],['/api/cce/v2/rondas','GET'],['/api/cce/v2/rondas','POST'],
        ['/api/cce/v2/cci/estado','GET'],['/api/cce/v2/evaluaciones','GET'],
        ['/api/cce/v2/catalogos/proveedores','GET'],['/api/cce/v2/estrategias','GET'],
        ['/api/cce/v2/acciones-correctivas','GET'],['/api/cce/v2/especificaciones-eta','GET'],
        ['/.env','GET'],['/public/autenticacion.js','GET'],['/cce-v2/archivo-no-publicado.js','GET']
    ])await get(ruta,metodo,401);
    console.log('CORRECTO: API protegida, escritura sin token rechazada, archivos privados no publicados.');
    console.log('PRUEBA HTTP INTERFAZ CCE V2 APROBADA. Sin credenciales ni escrituras.');
}
main().catch(e=>{console.error('PRUEBA INTERFAZ CCE NO COMPLETADA:',e.name,e.message);process.exitCode=1;});
