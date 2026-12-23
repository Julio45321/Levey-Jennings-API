'use strict';
// Ejecutar contra servidor local de CCE de pruebas activo. No escribe.
const assert=require('node:assert/strict'),origen='http://127.0.0.1:3001';
async function main(){
    const r=await fetch(origen+'/cce-v2/configuracion.js',{redirect:'error',signal:AbortSignal.timeout(20000)});
    assert.equal(r.status,200);assert.match(r.headers.get('content-type')||'',/javascript/);assert.match(await r.text(),/CCEConfiguracion/);
    const h=await fetch(origen+'/cce-v2/',{redirect:'error',signal:AbortSignal.timeout(20000)});
    assert.equal(h.status,200);assert.match(await h.text(),/id="editor-configuracion"/);assert.match(h.headers.get('content-security-policy')||'',/frame-ancestors 'none'/);
    const id='a'.repeat(24);
    for(const [ruta,metodo] of [
        ['catalogos/proveedores','POST'],['catalogos/proveedores/'+id,'PATCH'],['catalogos/proveedores/'+id+'/estado','PATCH'],
        ['catalogos/programas','POST'],['catalogos/programas/'+id,'PATCH'],['catalogos/programas/'+id+'/estado','PATCH'],
        ['cci/ubicaciones','GET'],['cci/analitos/'+id+'/identidad','GET'],['cci/procedimientos','POST'],['cci/procedimientos/'+id+'/retirar','POST'],
        ['especificaciones-eta','POST'],['especificaciones-eta/'+id,'PATCH'],['especificaciones-eta/'+id+'/autorizar','POST'],['especificaciones-eta/'+id+'/retirar','POST'],['especificaciones-eta/'+id+'/descartar','POST']
    ]){const x=await fetch(origen+'/api/cce/v2/'+ruta,{method:metodo,redirect:'manual',signal:AbortSignal.timeout(20000)});assert.equal(x.status,401,metodo+' '+ruta);await x.json();}
    console.log('CORRECTO: modulo de configuracion publicado y 15 rutas de configuracion protegidas.');
    console.log('PRUEBA HTTP CONFIGURACION WEB CCE V2 APROBADA. Sin escrituras.');
}
main().catch(e=>{console.error('PRUEBA HTTP CONFIGURACION WEB NO COMPLETADA:',e.name,e.message);process.exitCode=1;});
