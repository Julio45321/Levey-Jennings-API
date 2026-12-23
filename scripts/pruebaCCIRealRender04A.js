"use strict";
const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const raiz=path.resolve(__dirname,"..");
const read=f=>fs.readFileSync(path.join(raiz,f),"utf8").replace(/\r\n/g,"\n");
const BASE="cci_v2_laboratorio_real",TEST="cci_v2_integracion_test";
const demo={CCI_V2_ENABLED:"true",MODO_PRUEBAS:"true",ENTORNO_DEMO:"true",RENDER:"true",FIREBASE_DEMO_ENABLED:"true",DEMO_AUTH_ENABLED:"false",FIREBASE_PROJECT_ID:"abarcausuarios",FIREBASE_DEMO_ALLOWED_UIDS:"demo",PORT:"10000"};
const real={...demo,CCI_V2_MODO:"real",CCI_REAL_RENDER:"true",MODO_PRUEBAS:"false",ENTORNO_DEMO:"false",HOST:"0.0.0.0",FIREBASE_DEMO_ENABLED:"false",FIREBASE_REAL_ENABLED:"true",FIREBASE_DEMO_ALLOWED_UIDS:undefined,FIREBASE_REAL_ALLOWED_UIDS:"real",CCI_REAL_ESCRITURAS:"false",ZONA_HORARIA_LABORATORIO:"America/Mexico_City",GOOGLE_APPLICATION_CREDENTIALS:"/etc/secrets/cci-firebase-admin.json"};
const captura={...real,CCI_V2_MODO:"real-captura",CCI_REAL_ESCRITURAS:"true",CCI_REAL_CONFIRMACION:BASE};
let env={...real};const pm={get env(){return env;}};
function cargar(f,deps={}){let module={exports:{}};vm.runInNewContext(read(f),{module,exports:module.exports,process:pm,URL,console,require:n=>{assert.ok(n in deps,n);return deps[n];}},{filename:f});return module.exports;}
const e=cargar("config/entornoCCI_V2.js");
const p=cargar("config/politicaLecturaCCIReal.js",{"./entornoCCI_V2":e});
const a=cargar("middleware/autenticacionFirebase.js",{"../config/entornoCCI_V2":e,"../config/firebaseAdmin":{verificarTokenFirebase:async t=>{if(t==="r.e.a")return {uid:"real"};if(t==="d.e.m")return {uid:"demo"};throw Error();}}});
function respuesta(){return {code:200,body:null,next:false,headers:{},status(n){this.code=n;return this;},set(k,v){this.headers[k]=v;return this;},json(v){this.body=v;return this;},type(){return this;},send(v){this.body=v;return this;},sendFile(){return this;},end(){return this;}};}
(async()=>{
    assert.equal(e.validarEntornoCCI_V2(),BASE);assert.equal(e.escriturasRealesHabilitadas(),false);assert.equal(e.esRenderReal(),true);
    env={...captura};assert.equal(e.escriturasRealesHabilitadas(),true);
    for(const mod of [{CCI_REAL_RENDER:undefined},{CCI_REAL_RENDER:"false"},{RENDER:undefined},{RENDER:"false"},{ENTORNO_DEMO:"true"},{MODO_PRUEBAS:"true"},{HOST:"127.0.0.1"},{PORT:undefined},{PORT:"0"},{PORT:"65536"},{PORT:"18012"},{PORT:"1e4"},{FIREBASE_DEMO_ALLOWED_UIDS:"demo"},{MONGODB_URI_CCI_V2:"ficticia"},{FIREBASE_PROJECT_ID:"otro"},{FIREBASE_AUTH_EMULATOR_HOST:"localhost"},{DEMO_AUTH_ENABLED:"true"},{FIREBASE_DEMO_ENABLED:"true"},{FIREBASE_REAL_ENABLED:"false"},{CCI_REAL_ESCRITURAS:"false"},{CCI_REAL_CONFIRMACION:TEST},{CCI_REAL_CONFIRMACION:undefined},{ZONA_HORARIA_LABORATORIO:"UTC"},{GOOGLE_APPLICATION_CREDENTIALS:"otro.json"}]){
        env={...captura,...mod};assert.throws(()=>e.validarEntornoCCI_V2());
    }
    env={...demo};assert.equal(e.validarEntornoCCI_V2(),TEST);assert.equal(e.esRenderReal(),false);
    env={...demo,CCI_REAL_RENDER:"true"};assert.throws(()=>e.validarEntornoCCI_V2());
    console.log("CORRECTO: destino Render explicito, lectura y captura separadas, demo conservado, variables incompatibles rechazadas.");

    env={...real};const server=read("server.js");let middleware,handler;
    const conexion={readyState:1,name:BASE};
    const ctx={...e,...p,...a,path,__dirname:raiz,process:pm,console,mongoose:{connection:conexion},obtenerFechaLaboratorio:()=>"2026-12-23",
        app:{use:f=>middleware=f,get:(r,f)=>handler=f},require:n=>{assert.equal(n,"node:fs");return{readFile:(file,enc,cb)=>cb(null,fs.readFileSync(file,enc))};}};
    vm.runInNewContext(server.slice(server.indexOf("function validarModalidadAcceso()"),server.indexOf("app.use(express.json());"))+"\n"+server.slice(server.indexOf('app.get("/api/sistema/estado"'),server.indexOf("/**\n * ==========================================")),ctx);
    async function llamar(ruta,method="GET",token,fecha){
        const q={path:ruta,method,query:{},get:n=>n==="Authorization"?(token?"Bearer "+token:undefined):fecha},r=respuesta();
        await middleware(q,r,()=>{r.next=true;if(ruta==="/api/sistema/estado")handler(q,r);});return r;
    }
    let r=await llamar("/salud-cci-real");assert.equal(r.code,200);assert.equal(r.body,"OK");assert.equal(r.next,false);assert.equal(r.headers["Cache-Control"],"no-store");
    conexion.name=TEST;r=await llamar("/salud-cci-real");assert.equal(r.code,503);assert.equal(r.body,"NO DISPONIBLE");conexion.name=BASE;
    conexion.readyState=0;assert.equal((await llamar("/salud-cci-real")).code,503);conexion.readyState=1;
    assert.equal((await llamar("/salud-cci-real","POST")).code,401);
    assert.equal((await llamar("/api/sistema/estado")).code,401);
    assert.equal((await llamar("/api/sistema/estado","GET","d.e.m")).code,403);
    r=await llamar("/api/sistema/estado","GET","r.e.a");assert.equal(r.body.entorno,"real-lectura");assert.equal(r.body.baseDatos,BASE);
    assert.equal((await llamar("/api/ubicaciones","POST","r.e.a")).code,423);
    r=await llamar("/");assert.match(r.body,/content="real-lectura"/);assert.equal(r.headers["Content-Security-Policy"],"frame-ancestors 'none'");
    env={...captura};assert.equal((await llamar("/api/ubicaciones","POST","r.e.a")).next,true);
    assert.equal((await llamar("/api/control/jornadas/abrir","POST")).code,401);
    assert.equal((await llamar("/api/control/jornadas/abrir","POST","r.e.a","2026-12-22")).code,403);
    assert.equal((await llamar("/api/analitos/"+"a".repeat(24),"DELETE","r.e.a")).code,403);
    assert.equal((await llamar("/.env","GET","r.e.a")).code,403);
    assert.equal((await llamar("/etc/secrets/cci-firebase-admin.json","GET","r.e.a")).code,403);
    env={...demo};assert.equal((await llamar("/salud-cci-real")).code,401);
    console.log("CORRECTO: salud minima, Firebase independiente, CSP, lectura 423 y rutas de captura protegidas.");

    env={...real};let cred={type:"service_account",project_id:"abarcausuarios",private_key:"-----BEGIN PRIVATE KEY-----\nFICTICIA",client_email:"ficticio@abarcausuarios.iam.gserviceaccount.com"};let dot=false,asset=true;
    const pre=cargar("config/preparacionCCIRealRender.js",{"node:path":path,"node:fs":{existsSync:()=>dot,readFileSync:()=>JSON.stringify(cred),statSync:()=>({isFile:()=>asset,size:asset?1:0})}});
    pre.verificarArchivosRender(raiz);cred={...cred,project_id:"otro"};assert.throws(()=>pre.verificarArchivosRender(raiz));cred.project_id="abarcausuarios";
    dot=true;assert.throws(()=>pre.verificarArchivosRender(raiz));dot=false;asset=false;assert.throws(()=>pre.verificarArchivosRender(raiz));asset=true;
    assert.match(server,/if \(esRenderReal\(\)\) \{\n    require\("\.\/config\/preparacionCCIRealRender"\)\.verificarArchivosRender\(__dirname\);/);
    assert.ok(server.indexOf("verificarArchivosRender(__dirname)")<server.lastIndexOf("await conectarDB();"));
    assert.match(server,/if \(process\.env\.RENDER === "true" && !ENTORNO_DEMO && !esRenderReal\(\)\)/);
    const build=read("scripts/construirFirebaseCCIRealRender.js");
    for(const m of ["initializeApp","getAuth","setPersistence","browserSessionPersistence","signInWithEmailAndPassword","signOut","onAuthStateChanged"])assert.match(build,new RegExp("\\b"+m+"\\b"));
    assert.match(build,/globalName:"ControlCalidadFirebase"/);
    console.log("CORRECTO: preflight archivos y proyecto antes de conectar, contrato de bundle Firebase y demo sin cambios visuales.");
    console.log("PRUEBA CCI REAL RENDER 04A APROBADA. Simulacion; sin red, Firebase ni MongoDB.");
})().catch(e=>{console.error(e);process.exitCode=1;});
