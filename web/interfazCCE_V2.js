'use strict';
// Solo recursos publicos enumerados. No publica public/, archivos del proyecto ni .env.
const path=require('node:path'),fs=require('node:fs');
const raiz=path.resolve(__dirname,'..');
function configuracionPublica(archivo=path.join(raiz,'public','autenticacion.js')){
    const fuente=fs.readFileSync(archivo,'utf8'),c={};
    for(const k of ['apiKey','authDomain','projectId','appId','storageBucket','messagingSenderId']){
        const m=new RegExp('\\b'+k+"\\s*:\\s*['\"]([^'\"]+)['\"]").exec(fuente);
        if(!m&&['apiKey','authDomain','projectId','appId'].includes(k))throw new Error('Configuracion publica Firebase incompleta.');
        if(m)c[k]=m[1];
    }
    if(c.projectId!=='abarcausuarios'||c.authDomain!=='abarcausuarios.firebaseapp.com')throw new Error('Proyecto Firebase incompatible.');
    return c;
}
const archivos=Object.freeze({
    'index.html':'publicCCE_V2/index.html',
    'estilos.css':'publicCCE_V2/estilos.css',
    'api.js':'publicCCE_V2/api.js',
    'autenticacion.js':'publicCCE_V2/autenticacion.js',
    'vistas.js':'publicCCE_V2/vistas.js',
    'desempeno.js':'publicCCE_V2/desempeno.js',
    'planificacion.js':'publicCCE_V2/planificacion.js',
    'archivo.js':'publicCCE_V2/archivo.js',
    'app.js':'publicCCE_V2/app.js',
    'configuracion.js':'publicCCE_V2/configuracion.js',
    'flujoPEEC.js':'publicCCE_V2/flujoPEEC.js',
    'rondas.js':'publicCCE_V2/rondas.js',
    'firebase-web.bundle.js':'public/firebase-web.bundle.js'
});
const csp="default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; font-src 'self'; connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://abarcausuarios.firebaseapp.com; frame-src https://abarcausuarios.firebaseapp.com";
function montarInterfazCCE_V2(app){
    const config=configuracionPublica();
    for(const ruta of Object.values(archivos))if(!fs.statSync(path.join(raiz,ruta)).isFile())throw new Error('Recurso web CCE no disponible.');
    function headers(res){res.set('Content-Security-Policy',csp);res.set('Cache-Control','no-store');res.set('X-Content-Type-Options','nosniff');res.set('Referrer-Policy','no-referrer');}
    app.get(/^\/cce-v2$/,(req,res)=>{headers(res);res.redirect(302,'/cce-v2/');});
    app.get(/^\/cce-v2\/$/,(req,res)=>{headers(res);res.sendFile(path.join(raiz,archivos['index.html']));});
    app.get('/cce-v2/firebase-config.json',(req,res)=>{headers(res);res.json(config);});
    for(const [nombre,ruta] of Object.entries(archivos)){
        if(nombre==='index.html')continue;
        app.get('/cce-v2/'+nombre,(req,res)=>{headers(res);res.sendFile(path.join(raiz,ruta));});
    }
}
module.exports={montarInterfazCCE_V2,configuracionPublica,archivos,csp};
