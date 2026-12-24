"use strict";
const assert=require("node:assert/strict"), vm=require("node:vm"), fs=require("node:fs"), path=require("node:path");
const raiz=path.resolve(__dirname,".."),read=f=>fs.readFileSync(path.join(raiz,f),"utf8").replace(/\r\n/g,"\n");
const BASE="cci_v2_laboratorio_real",TOKEN="ficticio.test.token",ORIGEN="https://localhost",URLSERVIDOR="https://abarca-control-calidad.onrender.com";
const real={CCI_V2_ENABLED:"true",CCI_V2_MODO:"real-captura",CCI_REAL_RENDER:"true",CCI_REAL_CONFIRMACION:BASE,CCI_REAL_ESCRITURAS:"true",RENDER:"true",PORT:"10000",HOST:"0.0.0.0",MODO_PRUEBAS:"false",ENTORNO_DEMO:"false",FIREBASE_DEMO_ENABLED:"false",DEMO_AUTH_ENABLED:"false",FIREBASE_REAL_ENABLED:"true",FIREBASE_PROJECT_ID:"abarcausuarios",FIREBASE_REAL_ALLOWED_UIDS:"real",ZONA_HORARIA_LABORATORIO:"America/Mexico_City",GOOGLE_APPLICATION_CREDENTIALS:"/etc/secrets/cci-firebase-admin.json"};
let env=real;const pm={get env(){return env;}};
function cargar(f,deps={}){const module={exports:{}};vm.runInNewContext(read(f),{module,exports:module.exports,URL,process:pm,console,require:n=>{assert.ok(n in deps,n);return deps[n]}},{filename:f});return module.exports;}
const e=cargar("config/entornoCCI_V2.js");
const p=cargar("config/politicaLecturaCCIReal.js",{"./entornoCCI_V2":e});
const auth=cargar("middleware/autenticacionFirebase.js",{"../config/entornoCCI_V2":e,"../config/firebaseAdmin":{verificarTokenFirebase:async t=>({uid:t===TOKEN?"real":"otro"})}});
function respuesta(){return{code:200,headers:{},next:false,body:null,status(x){this.code=x;return this},set(k,v){this.headers[k]=v;return this},type(){return this},send(v){this.body=v;return this},json(v){this.body=v;return this},sendFile(){return this},end(){return this}};}
const server=read("server.js");let middleware;
vm.runInNewContext(server.slice(server.indexOf("function validarModalidadAcceso()"),server.indexOf("app.use(express.json());")),{
    ...e,...p,...auth,path,__dirname:raiz,process:pm,mongoose:{connection:{readyState:1,name:BASE}},
    app:{use:f=>middleware=f},require:n=>{assert.equal(n,"node:fs");return{readFile:(f,enc,cb)=>cb(null,fs.readFileSync(f,enc))}}
});
async function llamar(ruta,method="GET",token){
    const r=respuesta();await middleware({path:ruta,method,query:{},get:k=>k==="Authorization"&&token?"Bearer "+token:undefined},r,()=>r.next=true);return r;
}
const estado={estado:"operativo",modoPruebas:false,baseDatos:BASE,entorno:"real-captura",escriturasHabilitadas:true,mongoDBConectado:true,fechaLaboratorio:"2026-12-24"};
const tick=()=>new Promise(r=>setImmediate(r));
// Simulacion del iframe y del padre existente (sin Firebase ni peticiones externas).
function navegador({modalidad="real-captura",habilitado=true,padreOrigen=ORIGEN,anidado=false,estadoAPI=estado,code=200,directo=false}={}){
    const listeners={},envios=[],peticiones=[],nodos=new Map(); let timer=0;
    const node=id=>{if(!nodos.has(id))nodos.set(id,{hidden:true,style:{},textContent:"",disabled:false,addEventListener(){},setAttribute(){},querySelector(){return null}});return nodos.get(id)};
    const padre={postMessage(m,destino){envios.push({m,destino});}};
    const w={parent:padre,top:anidado?{}:padre,location:{href:URLSERVIDOR+"/",origin:URLSERVIDOR},addEventListener:(n,f)=>listeners[n]=f};
    if(directo)w.parent=w.top=w;
    const documento={referrer:padreOrigen+"/",querySelector:q=>({content:q.includes("qc-auth-mode")?"firebase":q.includes("cci-entorno")?modalidad:habilitado?ORIGEN:""}),getElementById:node};
    const contexto={window:w,document:documento,URL,Headers,AbortController,AbortSignal,crypto:{randomUUID:()=> "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"},setTimeout:()=>++timer,clearTimeout(){},
      fetch:async(url,op)=>{peticiones.push({url,op});return{ok:code===200,status:code,json:async()=>estadoAPI};}};
    vm.runInNewContext(read("public/autenticacion.js"),contexto);
    const mensaje=(origin,source,data)=>listeners.message({origin,source,data});
    const id=()=>envios.find(a=>a.m.tipo==="QC_SOLICITAR_TOKEN")?.m.id;
    return {w,padre,envios,peticiones,node,mensaje,id,entregar:()=>mensaje(ORIGEN,padre,{tipo:"QC_TOKEN",id:id(),token:TOKEN})};
}
(async()=>{
    assert.equal(e.origenTabletaCCIReal(),null);
    let r=await llamar("/");assert.equal(r.headers["Content-Security-Policy"],"frame-ancestors 'none'");assert.doesNotMatch(r.body,/cci-tableta-origen/);
    env={...real,CCI_REAL_TABLETA_ORIGEN:ORIGEN};assert.equal(e.validarEntornoCCI_V2(),BASE);
    for(const ruta of ["/","/index.html"]){r=await llamar(ruta);assert.equal(r.headers["Content-Security-Policy"],"frame-ancestors https://localhost");assert.match(r.body,/name="cci-tableta-origen" content="https:\/\/localhost"/);}
    for(const ruta of ["/api/sistema/estado","/.env","/api/ubicaciones","/salud-cci-real"]){r=await llamar(ruta);assert.equal(r.headers["Content-Security-Policy"],"frame-ancestors 'none'");}
    assert.equal((await llamar("/api/ubicaciones","POST")).code,401);
    assert.equal((await llamar("/api/ubicaciones","POST","otro.test.token")).code,403);
    assert.equal((await llamar("/api/ubicaciones","POST",TOKEN)).next,true);
    for(const valor of ["*","null","http://localhost:8101","https://localhost:444","https://evil.example","https://localhost https://evil.example",""]){env={...real,CCI_REAL_TABLETA_ORIGEN:valor};assert.throws(()=>e.validarEntornoCCI_V2());}
    for(const cambio of [{CCI_V2_MODO:"real",CCI_REAL_ESCRITURAS:"false",CCI_REAL_CONFIRMACION:undefined},{RENDER:undefined,CCI_REAL_RENDER:undefined,HOST:"127.0.0.1",PORT:"3010"},{CCI_V2_MODO:"pruebas"}]){env={...real,...cambio,CCI_REAL_TABLETA_ORIGEN:ORIGEN};assert.throws(()=>e.validarEntornoCCI_V2());}
    console.log("CORRECTO: CSP exclusivo Android, habilitacion explicita, origenes ajenos, API, autenticacion y modos preservados.");

    let b=navegador();assert.equal(b.envios.length,1);assert.equal(b.envios[0].destino,ORIGEN);assert.equal(b.envios[0].m.entorno,"real-captura");
    assert.equal(b.node("qc-contenido").hidden,true);
    await assert.rejects(b.w.ControlCalidadAuth.fetchAutenticado("/api/ubicaciones",{method:"POST"}),/verificarse/);
    for(const [ori,fuente,id] of [["http://localhost:8101",b.padre,b.id()],[ORIGEN,{},b.id()],[ORIGEN,b.padre,"otro"]]){
      b.mensaje(ori,fuente,{tipo:"QC_TOKEN",id,token:TOKEN});await tick();assert.equal(b.peticiones.length,0);
    }
    b.entregar();await tick();assert.equal(b.peticiones.length,1);assert.equal(b.peticiones[0].url,URLSERVIDOR+"/api/sistema/estado");assert.equal(b.peticiones[0].op.headers.get("Authorization"),"Bearer "+TOKEN);assert.equal(b.peticiones[0].op.credentials,"omit");assert.equal(b.peticiones[0].op.redirect,"error");assert.equal(b.node("qc-contenido").hidden,false);assert.equal(b.envios.at(-1).m.estado,"operativo");
    await assert.rejects(b.w.ControlCalidadAuth.fetchAutenticado("https://evil.example/api/ubicaciones"),/Destino no autorizado/);
    b.mensaje(ORIGEN,b.padre,{tipo:"QC_CERRAR_SESION"});assert.equal(b.node("qc-contenido").hidden,true);assert.equal(b.peticiones[0].op.signal.aborted,true);
    await assert.rejects(b.w.ControlCalidadAuth.fetchAutenticado("/api/sistema/estado"),/Acceso disponible/);
    for(const opts of [{habilitado:false},{anidado:true},{modalidad:"real-lectura"}]){b=navegador(opts);await tick();assert.equal(b.envios.length,0);assert.equal(b.peticiones.length,0);assert.equal(b.node("qc-contenido").hidden,true);}
    for(const opts of [{estadoAPI:{...estado,baseDatos:"cci_v2_integracion_test"}},{estadoAPI:{...estado,entorno:"real-lectura"}},{code:403}]){
        b=navegador(opts);b.entregar();await tick();assert.equal(b.node("qc-contenido").hidden,true);assert.ok(b.envios.some(x=>x.m.estado==="no_disponible"));
    }
    b=navegador({modalidad:"pruebas"});assert.equal(b.node("qc-contenido").hidden,false);assert.equal(b.envios.length,0);
    console.log("CORRECTO: token solo del padre exacto, identificador, estado real antes de mostrar, rechazo de destino, cierre y demo conservado.");
    console.log("PRUEBA CCI REAL TABLETA 05A APROBADA. Simulacion, sin Firebase, MongoDB ni escrituras.");
})().catch(e=>{console.error(e);process.exitCode=1;});
