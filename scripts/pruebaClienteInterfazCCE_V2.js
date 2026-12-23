'use strict';
// Ensayo aislado del cliente con transporte simulado. No usa red, credenciales ni MongoDB.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const origen='http://127.0.0.1:3001',requests=[];
let status=200,data={registros:[],total:0},expiradas=0,cantidadToken=0,pendiente=null;
const user={async getIdToken(){cantidadToken++;return 'TOKEN-FICTICIO';}};
const contexto={window:{},location:{origin:origen},URL,Headers,AbortController,AbortSignal,DOMException,fetch:async(url,opts)=>{
    requests.push({url,opts});
    if(pendiente)await pendiente;
    if(opts.signal?.aborted)throw new DOMException('Abortado','AbortError');
    return {status,ok:status>=200&&status<300,json:async()=>data};
}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../publicCCE_V2/api.js'),'utf8'),contexto);
const api=contexto.window.CCEApi;
(async()=>{
    await assert.rejects(api.get('rondas'),/Inicia sesión/);
    assert.equal(requests.length,0);
    data={base:'cce_v2_integracion_test',conectado:true};await api.comprobar(user);
    data={base:'cci_v2_integracion_test',conectado:true};await assert.rejects(api.comprobar(user),/incompatible/);
    api.abrir(user,()=>expiradas++);
    data={registros:[],total:0};
    await api.get('rondas',{estado:'abierta',pagina:1,limite:15});
    const q=requests.at(-1);assert.equal(q.url,origen+'/api/cce/v2/rondas?estado=abierta&pagina=1&limite=15');
    assert.equal(q.opts.headers.get('Authorization'),'Bearer TOKEN-FICTICIO');
    assert.equal(q.opts.redirect,'error');assert.equal(q.opts.cache,'no-store');assert.equal(q.opts.credentials,'omit');
    const tokens=cantidadToken;
    for(const ruta of ['https://mal.example/api/cce/v2/rondas','/api/cce/v2/../../privado','/api/cce/v2/../../../.env','/api/cce/v2/..\\privado'])
        await assert.rejects(api.solicitar(ruta),/Destino/);
    assert.equal(cantidadToken,tokens);
    status=403;data={mensaje:'Permiso insuficiente'};await assert.rejects(api.get('estrategias'),e=>e.status===403);assert.equal(expiradas,0);
    status=200;data={registros:[],total:0};await api.get('rondas');
    // La solicitud pendiente no puede publicar datos después del cierre.
    let liberar;pendiente=new Promise(r=>liberar=r);
    const llamada=api.get('rondas');await Promise.resolve();await Promise.resolve();api.cerrar();liberar();
    await assert.rejects(llamada,e=>e.name==='AbortError');pendiente=null;
    await assert.rejects(api.get('rondas'),/Inicia sesión/);
    api.abrir(user,()=>expiradas++);status=401;data={mensaje:'Token no valido'};
    await assert.rejects(api.get('rondas'),e=>e.status===401);assert.equal(expiradas,1);
    await assert.rejects(api.get('rondas'),/Inicia sesión/);
    console.log('CORRECTO: sesion, destino del token, estado de base, GET, 403, 401 y cancelacion al salir.');
    console.log('PRUEBA CLIENTE INTERFAZ CCE V2 APROBADA. Sin red ni MongoDB.');
})().catch(e=>{console.error('PRUEBA CLIENTE FALLIDA:',e.name,e.message);process.exitCode=1;});
