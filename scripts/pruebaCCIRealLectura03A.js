"use strict";
// Contratos reales ejecutados con adaptadores simulados. No Firebase, red ni MongoDB.
const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const root=path.resolve(__dirname,"..");
const read=p=>fs.readFileSync(path.join(root,p),"utf8").replace(/\r\n/g,"\n");
const BASE="cci_v2_laboratorio_real",TEST="cci_v2_integracion_test";
const URI="mongodb+srv://solo-lectura:clave-ficticia@clusterleveyjennings.qsjldwx.mongodb.net/"+BASE+"?retryWrites=true&w=majority";
const pruebas={CCI_V2_ENABLED:"true",MODO_PRUEBAS:"true",ENTORNO_DEMO:"false",FIREBASE_DEMO_ENABLED:"true",DEMO_AUTH_ENABLED:"false",FIREBASE_PROJECT_ID:"abarcausuarios",HOST:"127.0.0.1",FIREBASE_DEMO_ALLOWED_UIDS:"demo-uid"};
const real={...pruebas,CCI_V2_MODO:"real",MODO_PRUEBAS:"false",FIREBASE_DEMO_ENABLED:"false",FIREBASE_REAL_ENABLED:"true",CCI_REAL_ESCRITURAS:"false",PORT:"3010",FIREBASE_REAL_ALLOWED_UIDS:"real-uid",MONGODB_URI_CCI_REAL:URI,MONGODB_URI_CCI_V2:"mongodb://no-usar/test"};
let env={...pruebas};
const proc={get env(){return env;}};
function cargar(file,mods={}){
    const module={exports:{}};
    vm.runInNewContext(read(file),{module,exports:module.exports,require:n=>{assert.ok(n in mods,"Dependencia inesperada: "+n);return mods[n];},process:proc,URL,console,Date,__dirname:path.dirname(path.join(root,file))},{filename:file});
    return module.exports;
}
const entorno=cargar("config/entornoCCI_V2.js");
const politica=cargar("config/politicaLecturaCCIReal.js",{"./entornoCCI_V2":entorno});
const auth=cargar("middleware/autenticacionFirebase.js",{
    "../config/entornoCCI_V2":entorno,
    "../config/firebaseAdmin":{verificarTokenFirebase:async token=>{
        if(token==="real.a.b")return {uid:"real-uid"};
        if(token==="demo.a.b")return {uid:"demo-uid"};
        throw new Error("token no valido");
    }}
});
const rol={ok:1,authInfo:{authenticatedUsers:[{user:"lectura",db:"admin"}],authenticatedUserRoles:[{role:"read",db:BASE}]}};
function respuesta(){
    return {code:200,headers:{},body:null,continuo:false,status(n){this.code=n;return this;},set(k,v){this.headers[k]=v;return this;},json(v){this.body=v;return this;},type(v){this.headers.type=v;return this;},send(v){this.body=v;return this;},end(){return this;},sendFile(){this.body="archivo";return this;}};
}
function req(ruta,method,token,fecha){
    const h={Authorization:token?"Bearer "+token:undefined,"X-CCI-Fecha-Prueba":fecha};
    return {path:ruta,method,get:n=>h[n]};
}
(async()=>{
    assert.equal(entorno.validarEntornoCCI_V2(),TEST);
    env={...pruebas,RENDER:"true",ENTORNO_DEMO:"true"};assert.equal(entorno.validarEntornoCCI_V2(),TEST);
    env={...real};assert.equal(entorno.validarEntornoCCI_V2(),BASE);
    for(const cambios of [{MODO_PRUEBAS:"true"},{FIREBASE_DEMO_ENABLED:"true"},{FIREBASE_REAL_ENABLED:"false"},{CCI_REAL_ESCRITURAS:"true"},{HOST:"0.0.0.0"},{PORT:"3000"},{RENDER:"true"},{RENDER:"false"},{ENTORNO_DEMO:"true"},{DEMO_AUTH_ENABLED:"true"},{FIREBASE_PROJECT_ID:"otro"},{FIREBASE_AUTH_EMULATOR_HOST:"localhost:9099"},{ZONA_HORARIA_LABORATORIO:"UTC"},{CCI_V2_MODO:"ambigua"}]){
        env={...real,...cambios};assert.throws(()=>entorno.validarEntornoCCI_V2());
    }
    env={...pruebas,FIREBASE_REAL_ENABLED:"true"};assert.throws(()=>entorno.validarEntornoCCI_V2());
    env={...real};assert.equal(politica.validarURIReal(URI),URI);
    for(const invalida of [undefined,"",URI.replace(BASE,TEST),URI.replace("clusterleveyjennings.qsjldwx.mongodb.net","otro.mongodb.net"),URI.replace("mongodb+srv","mongodb"),URI+"&tls=false",URI+"&ssl=false",URI+"&tlsAllowInvalidCertificates=true",URI+"&readPreference=secondary",URI+"&dbName="+TEST,URI+"&w=1",URI+"&retryWrites=false",URI.replace("/"+BASE,"/"),URI.replace(":clave-ficticia","")]){
        assert.throws(()=>politica.validarURIReal(invalida));
    }
    politica.verificarRolLectura(rol);
    for(const roles of [[{role:"readWrite",db:BASE}],[{role:"read",db:TEST}],[{role:"read",db:BASE},{role:"readAnyDatabase",db:"admin"}],[]])assert.throws(()=>politica.verificarRolLectura({...rol,authInfo:{...rol.authInfo,authenticatedUserRoles:roles}}));
    console.log("CORRECTO: entorno anterior conservado, real local explicito, sin Render/escrituras/emulador; URI, TLS y rol exclusivo.");
    assert.equal([...auth.validarAccesoFirebaseDemo()].join(","),"real-uid");
    env={...real,FIREBASE_REAL_ALLOWED_UIDS:""};assert.throws(()=>auth.validarAccesoFirebaseDemo());
    env={...pruebas};assert.equal([...auth.validarAccesoFirebaseDemo()].join(","),"demo-uid");
    env={...real};

    const server=read("server.js");
    const seccion=server.slice(server.indexOf("function validarModalidadAcceso()"),server.indexOf("app.use(express.json());"));
    const estado=server.slice(server.indexOf('app.get("/api/sistema/estado"'),server.indexOf("/**\n * =========================================="));
    let middleware,estadoHandler;
    const conexion={readyState:1,name:BASE};
    const contexto={app:{use:f=>middleware=f,get:(r,f)=>estadoHandler=f},...entorno,...auth,...politica,path,__dirname:root,
        mongoose:{connection:conexion},process:proc,obtenerFechaLaboratorio:()=>"2026-12-23",console,
        require:n=>{assert.equal(n,"node:fs");return {readFile:(file,enc,cb)=>cb(null,fs.readFileSync(file,enc))};}
    };
    vm.runInNewContext(seccion+"\n"+estado,contexto);
    async function llamar(ruta,metodo="GET",token="real.a.b",fecha){
        const r=respuesta(),q=req(ruta,metodo,token,fecha);
        await middleware(q,r,()=>{r.continuo=true;if(ruta==="/api/sistema/estado")estadoHandler(q,r);});
        return r;
    }
    assert.equal((await llamar("/api/sistema/estado","GET",null)).code,401);
    assert.equal((await llamar("/api/sistema/estado","GET","demo.a.b")).code,403);
    assert.equal((await llamar("/api/sistema/estado","GET","mal.a.b")).code,401);
    let r=await llamar("/api/sistema/estado");
    assert.equal(r.code,200);assert.equal(r.body.baseDatos,BASE);assert.equal(r.body.modoPruebas,false);assert.equal(r.body.escriturasHabilitadas,false);
    for(const ruta of ["/api/ubicaciones","/api/departamentos","/api/equipos","/api/analitos","/api/reactivos","/api/control/jornadas","/api/control/jornadas/rango","/api/control/jornadas/calibradores/"+"a".repeat(24)]){
        r=await llamar(ruta);assert.equal(r.continuo,true,ruta);
    }
    for(const metodo of ["POST","PATCH","PUT","DELETE","OPTIONS"]){
        r=await llamar("/api/ubicaciones",metodo);assert.equal(r.code,423);assert.equal(r.continuo,false);
    }
    for(const ruta of ["/api/control/jornadas/fecha-prueba","/api/control/probar-grubbs-20","/api/control/reevaluar-grubbs/"+"a".repeat(24),"/api/ubicaciones/../../otra","/.env","/api/ubicaciones%2fotra"]){
        r=await llamar(ruta);assert.equal(r.code,403);assert.equal(r.continuo,false);
    }
    assert.equal((await llamar("/api/ubicaciones","GET","real.a.b","2026-12-22")).code,403);
    assert.equal((await llamar("/api/ubicaciones","GET","real.a.b","")).code,403);
    conexion.name=TEST;assert.equal((await llamar("/api/ubicaciones")).code,503);
    conexion.name=BASE;conexion.readyState=0;assert.equal((await llamar("/api/ubicaciones")).code,503);
    conexion.readyState=1;
    r=await llamar("/", "GET",null);assert.match(r.body,/name="cci-entorno" content="real-lectura"/);assert.equal(r.headers["Content-Security-Policy"],"frame-ancestors 'none'");
    env={...pruebas};conexion.name=TEST;
    r=await llamar("/","GET",null);assert.match(r.body,/name="cci-entorno" content="pruebas"/);
    r=await llamar("/api/ubicaciones","POST","demo.a.b");assert.equal(r.continuo,true);
    r=await llamar("/api/sistema/estado","GET","demo.a.b");assert.equal(r.body.baseDatos,TEST);assert.equal(r.body.modoPruebas,true);assert.equal(r.body.entorno,undefined);
    console.log("CORRECTO: middleware de servidor, UID independiente, 401/403/423, rutas explicitas, fecha simulada bloqueada y modo de pruebas preservado.");

    env={...real};let llamadas=[],falloEstructura=false;
    const mongo={connection:{readyState:0,name:"",db:{command:async x=>llamadas.push(x)}},
        async connect(uri,op){llamadas.push({uri,op});this.connection.readyState=1;this.connection.name=op.dbName;},
        async disconnect(){llamadas.push("disconnect");this.connection.readyState=0;}};
    const db=cargar("config/database.js",{"mongoose":mongo,"./entornoCCI_V2":entorno,"./politicaLecturaCCIReal":politica,"./verificarBaseCCIReal":{verificarBaseCCIReal:async c=>{assert.equal(c.name,BASE);llamadas.push("estructura");if(falloEstructura)throw Error("estructura");}}});
    await db();assert.equal(llamadas[0].uri,URI);assert.equal(llamadas[0].op.dbName,BASE);assert.equal(llamadas[0].op.autoCreate,false);assert.equal(llamadas[0].op.autoIndex,false);assert.equal(llamadas[0].op.tls,true);assert.ok(llamadas.includes("estructura"));
    llamadas=[];env={...real,MONGODB_URI_CCI_REAL:undefined};await assert.rejects(db);assert.equal(llamadas.some(x=>x.uri),false);
    llamadas=[];env={...real};falloEstructura=true;await assert.rejects(db);assert.ok(llamadas.includes("disconnect"));
    llamadas=[];env={...pruebas,MONGODB_URI_CCI_V2:"mongodb://pruebas"};await db();assert.equal(llamadas[0].uri,"mongodb://pruebas");assert.equal(llamadas[0].op.dbName,TEST);assert.equal(llamadas.includes("estructura"),false);
    console.log("CORRECTO: conexion separada sin fallback, autoCreate/autoIndex deshabilitados y cierre ante estructura incompatible.");

    // Verificar fuentes de los modelos y diagnostico de estructura del paso 1 sin DB.
    const huellas=JSON.parse(read("scripts/huellasModelosCCIReal.json"));
    for(const [f,h] of Object.entries(huellas))assert.equal(crypto.createHash("sha256").update(read("models/"+f)).digest("hex"),h,f);
    const plan=Array.from({length:15},(_,i)=>({nombre:"coleccion"+i,indices:Array.from({length:i===14?4:3},()=>({}))}));
    let incompleta=false;
    const mods={"node:fs":fs,"node:path":path,"node:crypto":crypto,"../scripts/estructuraCCIReal":{BASE,ARCHIVOS:[],crearPlan:()=>plan,inspeccionarEstructuraReal:async()=>plan.map((p,i)=>({...p,crear:false,faltantes:incompleta&&i===0?[{}]:[]}))},"../scripts/huellasModelosCCIReal.json":huellas,"./politicaLecturaCCIReal":politica};
    const verificador=cargar("config/verificarBaseCCIReal.js",mods);
    const conn={readyState:1,name:BASE,db:{databaseName:BASE,command:async c=>{assert.equal(c.connectionStatus,1);return rol;}}};
    await verificador.verificarBaseCCIReal(conn);incompleta=true;await assert.rejects(()=>verificador.verificarBaseCCIReal(conn));
    assert.match(read("public/app.js"),/return !realCCI && calendarioPrueba.value/);
    assert.match(read("public/app.js"),/calendarioPrueba.disabled=true/);
    assert.match(read("public/app.js"),/estado.escriturasHabilitadas!==realCaptura/);
    assert.ok(server.indexOf("politicaLecturaReal(req")<server.indexOf("app.use(express.json());"));
    console.log("CORRECTO: modelos intactos, estructura verificada, cliente sin fecha simulada ni altas; bloqueo previo a rutas y cuerpo.");
    console.log("PRUEBA CCI REAL LECTURA 03A APROBADA. Sin Firebase, red ni MongoDB ni escrituras reales.");
})().catch(e=>{console.error(e);process.exitCode=1;});
