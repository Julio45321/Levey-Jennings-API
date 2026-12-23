(() => {
'use strict';
const prefijo='/api/cce/v2/';
let sesion=null;
const destino=ruta=>{
    if(typeof ruta!=='string'||!ruta.startsWith(prefijo)||ruta.includes('\\'))throw new Error('Destino CCE inválido.');
    const u=new URL(ruta,location.origin);
    if(u.origin!==location.origin||!u.pathname.startsWith(prefijo)||u.username||u.password||u.hash)throw new Error('Destino CCE no permitido.');
    return u;
};
class ErrorAPI extends Error{constructor(status,mensaje){super(mensaje);this.status=status;}}
async function peticion(usuario,ruta,signal,opciones={}){
    const url=destino(ruta);
    const token=await usuario.getIdToken();
    if(signal?.aborted)throw new DOMException('Solicitud cancelada','AbortError');
    const png=opciones.formato==='png';
    if(png&&!/^\/api\/cce\/v2\/graficas\/(procedimiento|evaluacion)\/[a-f0-9]{24}\/png\/(sigma|delta-escrit|opspecs)$/.test(url.pathname))throw new Error('Destino PNG no permitido.');
    const headers=new Headers({Accept:png?'image/png':'application/json',Authorization:'Bearer '+token});
    const method=opciones.method||'GET';
    if(!['GET','POST','PATCH'].includes(method))throw new Error('Método no permitido.');
    const body=opciones.body===undefined?undefined:JSON.stringify(opciones.body);
    if(body!==undefined){if(method==='GET')throw new Error('GET no admite cuerpo.');headers.set('Content-Type','application/json');}
    const r=await fetch(url.href,{method,headers,body,signal,cache:'no-store',redirect:'error',credentials:'omit'});
    if(png&&r.ok){
        if(!/^image\/png(?:;|$)/i.test(r.headers.get('content-type')||''))throw new ErrorAPI(r.status,'Imagen PNG no válida.');
        const max=8*1024*1024;
        if(Number(r.headers.get('content-length'))>max)throw new ErrorAPI(r.status,'Imagen demasiado grande.');
        const blob=await r.blob();if(blob.size<24||blob.size>max)throw new ErrorAPI(r.status,'Tamaño de imagen no válido.');
        const h=new Uint8Array(await blob.slice(0,8).arrayBuffer());
        if(![137,80,78,71,13,10,26,10].every((v,i)=>h[i]===v))throw new ErrorAPI(r.status,'Firma PNG inválida.');
        return blob;
    }
    let data;
    try{data=await r.json();}catch{throw new ErrorAPI(r.status,'Respuesta del servidor no válida.');}
    if(!r.ok)throw new ErrorAPI(r.status,typeof data.mensaje==='string'?data.mensaje.slice(0,300):'No fue posible completar la solicitud.');
    return data;
}
function cerrar(){if(sesion){sesion.control.abort();sesion=null;}}
async function comprobar(usuario,signal){
    const d=await peticion(usuario,prefijo+'sistema/estado',signal);
    if(d.base!=='cce_v2_integracion_test'||d.conectado!==true)throw new Error('Base CCE de pruebas incompatible.');
    return d;
}
function abrir(usuario,onExpirada){
    cerrar();sesion={usuario,control:new AbortController(),onExpirada};
}
async function solicitar(ruta,opts={}){
    destino(ruta);
    const actual=sesion;
    if(!actual)throw new Error('Inicia sesión primero.');
    const signal=opts.signal?AbortSignal.any([actual.control.signal,opts.signal]):actual.control.signal;
    try{
        const d=await peticion(actual.usuario,ruta,signal,opts);
        if(actual!==sesion||signal.aborted)throw new DOMException('Solicitud cancelada','AbortError');
        return d;
    }catch(e){
        if(e.status===401&&sesion===actual){cerrar();actual.onExpirada?.();}
        throw e;
    }
}
const get=(ruta,query={},signal)=>{const u=destino(prefijo+ruta);for(const [k,v] of Object.entries(query))if(v!==undefined&&v!==null&&v!=='')u.searchParams.set(k,String(v));return solicitar(u.pathname+u.search,{signal});};
function png(ruta,query={},signal){
    const u=destino(prefijo+ruta);
    if(!/^\/api\/cce\/v2\/graficas\/(procedimiento|evaluacion)\/[a-f0-9]{24}\/png\/(sigma|delta-escrit|opspecs)$/.test(u.pathname)||Object.keys(query).some(k=>!['desde','hasta'].includes(k)))throw new Error('Ruta gráfica inválida.');
    for(const [k,v] of Object.entries(query))u.searchParams.set(k,String(v));
    return solicitar(u.pathname+u.search,{signal,formato:'png'});
}
const uidActual=()=>sesion?.usuario.uid??null;
window.CCEApi=Object.freeze({uidActual,abrir,cerrar,comprobar,solicitar,get,png,ErrorAPI});
})();
