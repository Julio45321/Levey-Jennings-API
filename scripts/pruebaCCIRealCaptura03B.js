"use strict";
// Contrato del modo real local. Todos los servicios externos son simulados.
const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const raiz=path.resolve(__dirname,"..");
const read=p=>fs.readFileSync(path.join(raiz,p),"utf8").replace(/\r\n/g,"\n");
const BASE="cci_v2_laboratorio_real",TEST="cci_v2_integracion_test";
const id="a".repeat(24),id2="b".repeat(24);
const URI="mongodb+srv://escritura:clave-ficticia@clusterleveyjennings.qsjldwx.mongodb.net/"+BASE+"?retryWrites=true&w=majority";
const pruebas={CCI_V2_ENABLED:"true",MODO_PRUEBAS:"true",ENTORNO_DEMO:"false",FIREBASE_DEMO_ENABLED:"true",DEMO_AUTH_ENABLED:"false",FIREBASE_PROJECT_ID:"abarcausuarios",HOST:"127.0.0.1",FIREBASE_DEMO_ALLOWED_UIDS:"demo-uid"};
const lectura={...pruebas,CCI_V2_MODO:"real",MODO_PRUEBAS:"false",FIREBASE_DEMO_ENABLED:"false",FIREBASE_REAL_ENABLED:"true",CCI_REAL_ESCRITURAS:"false",PORT:"3010",FIREBASE_REAL_ALLOWED_UIDS:"real-uid",MONGODB_URI_CCI_REAL:URI};
const captura={...lectura,CCI_V2_MODO:"real-captura",CCI_REAL_ESCRITURAS:"true",CCI_REAL_CONFIRMACION:BASE,MONGODB_URI_CCI_V2:"mongodb://no-utilizar/pruebas"};
let env={...captura};const processMock={get env(){return env;}};
function cargar(f,deps={}){
    const module={exports:{}};
    vm.runInNewContext(read(f),{module,exports:module.exports,process:processMock,URL,Date,console,__dirname:path.dirname(path.join(raiz,f)),require:n=>{assert.ok(n in deps,"Dependencia inesperada: "+n);return deps[n];}},{filename:f});
    return module.exports;
}
const e=cargar("config/entornoCCI_V2.js");
const p=cargar("config/politicaLecturaCCIReal.js",{"./entornoCCI_V2":e});
const auth=cargar("middleware/autenticacionFirebase.js",{"../config/entornoCCI_V2":e,"../config/firebaseAdmin":{verificarTokenFirebase:async t=>{if(t==="x.y.z")return {uid:"real-uid"};if(t==="d.e.m")return {uid:"demo-uid"};throw Error("invalido");}}});
const rol=r=>({ok:1,authInfo:{authenticatedUsers:[{user:"exclusivo",db:"admin"}],authenticatedUserRoles:[{role:r,db:BASE}]}});
function respuesta(){return {code:200,body:null,headers:{},next:false,status(n){this.code=n;return this;},set(k,v){this.headers[k]=v;return this;},type(){return this;},send(v){this.body=v;return this;},json(v){this.body=v;return this;},end(){return this;},sendFile(){return this;}};}
(async()=>{
    assert.equal(e.validarEntornoCCI_V2(),BASE);assert.equal(e.escriturasRealesHabilitadas(),true);
    for(const cambios of [{CCI_REAL_CONFIRMACION:undefined},{CCI_REAL_CONFIRMACION:TEST},{CCI_REAL_ESCRITURAS:"false"},{CCI_V2_MODO:"real"},{HOST:"0.0.0.0"},{PORT:"3000"},{RENDER:"true"},{FIREBASE_DEMO_ENABLED:"true"},{DEMO_AUTH_ENABLED:"true"},{FIREBASE_REAL_ENABLED:"false"},{MODO_PRUEBAS:"true"},{FIREBASE_AUTH_EMULATOR_HOST:"localhost"},{ZONA_HORARIA_LABORATORIO:"UTC"}]){
        env={...captura,...cambios};assert.throws(()=>e.validarEntornoCCI_V2());
    }
    env={...lectura};assert.equal(e.escriturasRealesHabilitadas(),false);
    env={...pruebas};assert.equal(e.escriturasRealesHabilitadas(),false);
    env={...captura};
    p.verificarRolReal(rol("readWrite"),true);p.verificarRolReal(rol("read"),false);
    assert.throws(()=>p.verificarRolReal(rol("read"),true));assert.throws(()=>p.verificarRolReal(rol("readWrite"),false));
    for(const roles of [[{role:"readWrite",db:TEST}],[{role:"readWriteAnyDatabase",db:"admin"}],[{role:"readWrite",db:BASE},{role:"read",db:TEST}]]){
        assert.throws(()=>p.verificarRolReal({ok:1,authInfo:{authenticatedUsers:[{}],authenticatedUserRoles:roles}},true));
    }
    console.log("CORRECTO: captura real explicita, confirmacion de base, rol readWrite exclusivo, lectura y pruebas separadas.");

    const server=read("server.js");
    const seccion=server.slice(server.indexOf("function validarModalidadAcceso()"),server.indexOf("app.use(express.json());"));
    const estado=server.slice(server.indexOf('app.get("/api/sistema/estado"'),server.indexOf("/**\n * =========================================="));
    let middleware,estadoHandler;const conexion={readyState:1,name:BASE};
    const ctx={...e,...p,...auth,path,__dirname:raiz,process:processMock,console,mongoose:{connection:conexion},obtenerFechaLaboratorio:()=>"2026-12-23",
        app:{use:f=>middleware=f,get:(r,f)=>estadoHandler=f},require:n=>{assert.equal(n,"node:fs");return {readFile:(file,enc,cb)=>cb(null,fs.readFileSync(file,enc))};}};
    vm.runInNewContext(seccion+"\n"+estado,ctx);
    async function llamar(ruta,method="GET",token="x.y.z",fecha,query={}){
        const headers={Authorization:token?"Bearer "+token:undefined,"X-CCI-Fecha-Prueba":fecha};
        const q={path:ruta,method,query,get:n=>headers[n]},r=respuesta();
        await middleware(q,r,()=>{r.next=true;if(ruta==="/api/sistema/estado")estadoHandler(q,r);});
        return r;
    }
    assert.equal((await llamar("/api/ubicaciones","POST",null)).code,401);
    assert.equal((await llamar("/api/ubicaciones","POST","d.e.m")).code,403);
    assert.equal((await llamar("/api/ubicaciones","POST","x.y.z","2026-12-22")).code,403);
    assert.equal((await llamar("/api/ubicaciones","POST","x.y.z",undefined,{fecha:"2026-12-22"})).code,403);
    const validas=[
        ...["ubicaciones","departamentos","equipos","analitos","reactivos"].map(c=>["POST","/api/"+c]),
        ...["ubicaciones","departamentos","equipos","analitos","reactivos"].flatMap(c=>[["PATCH","/api/"+c+"/"+id],["PATCH","/api/"+c+"/"+id+"/estado"]]),
        ["POST","/api/control/jornadas/abrir"],["POST","/api/control/jornadas/calibradores"],
        ["POST","/api/control/jornadas/"+id+"/capturar"],["POST","/api/control/jornadas/"+id+"/usos-calibrador"],
        ["PATCH","/api/control/jornadas/"+id+"/finalizar-material"],["PATCH","/api/control/jornadas/"+id+"/cerrar"],
        ["PATCH","/api/control/jornadas/calibradores/"+id+"/estado"],
        ["PATCH","/api/control/revisar-medicion/"+id],["POST","/api/control/agregar-reemplazo/"+id]
    ];
    for(const [m,ruta] of validas){const r=await llamar(ruta,m);assert.equal(r.next,true,m+" "+ruta);}
    const bloqueadas=[
        ["DELETE","/api/analitos/"+id],["POST","/api/control/registrar-diario"],["POST","/api/control/registrar"],["POST","/api/control/registrar-corrida"],
        ["GET","/api/control/jornadas/fecha-prueba"],["GET","/api/control/probar-grubbs-20"],["GET","/api/control/reevaluar-grubbs/"+id],
        ["POST","/api/control/parametros"],["PATCH","/api/control/parametros/"+id+"/activar"],
        ["PATCH","/api/control/jornadas/"+id+"/finalizar-lote"],["POST","/api/control/jornadas/falso/capturar"],
        ["POST","/api/control/jornadas/"+id+"/capturar/"],["POST","/api/ubicaciones%2fotra"],["PUT","/api/ubicaciones"]
    ];
    for(const [m,ruta] of bloqueadas){const r=await llamar(ruta,m);assert.equal(r.code,403,m+" "+ruta);assert.equal(r.next,false);}
    conexion.name=TEST;assert.equal((await llamar("/api/ubicaciones","POST")).code,503);conexion.name=BASE;
    conexion.readyState=0;assert.equal((await llamar("/api/ubicaciones","POST")).code,503);conexion.readyState=1;
    const r=await llamar("/api/sistema/estado");assert.equal(r.body.entorno,"real-captura");assert.equal(r.body.escriturasHabilitadas,true);assert.equal(r.body.baseDatos,BASE);
    const html=await llamar("/","GET",null);assert.match(html.body,/name="cci-entorno" content="real-captura"/);
    env={...lectura};assert.equal((await llamar("/api/ubicaciones","POST")).code,423);assert.match((await llamar("/","GET",null)).body,/name="cci-entorno" content="real-lectura"/);
    env={...pruebas};conexion.name=TEST;assert.equal((await llamar("/api/ubicaciones","POST","d.e.m")).next,true);conexion.name=BASE;env={...captura};
    console.log("CORRECTO: autorizacion real, catalogos/jornadas/calibradores/Grubbs V2, rutas heredadas y simulacion bloqueadas; lectura sigue 423.");

    // Inspeccion de estructura con datos: no cuenta ni escribe documentos ni ejecuta DDL.
    const estructura=require("./estructuraCCIReal");
    const plan=[{nombre:"ubicaciones",indices:[{nombre:"nombre_1",key:{nombre:1},options:{name:"nombre_1",unique:true}}]}];
    let consultas=0,conteos=0;
    const db={databaseName:BASE,listCollections:()=>({toArray:async()=>{consultas++;return [{name:"ubicaciones",type:"collection",options:{}}];}}),
        collection:()=>({countDocuments:async()=>{conteos++;return 2;},listIndexes:()=>({toArray:async()=>{consultas++;return [{name:"_id_",key:{_id:1}},{name:"nombre_1",key:{nombre:1},unique:true}];}})})};
    const diagnostico=await estructura.inspeccionarEstructuraReal(db,plan);assert.equal(diagnostico[0].faltantes.length,0);assert.equal(conteos,0);assert.equal(consultas,2);
    await assert.rejects(estructura.preparar(db,plan,{crear:true}),/contiene documentos/);assert.equal(conteos,1);
    console.log("CORRECTO: inspeccion de estructura con registros existentes sin DDL; preparador original rechaza documentos.");

    let llamadas=[];
    const mongo={connection:{readyState:0,name:"",db:{command:async x=>llamadas.push(x)}},async connect(uri,op){llamadas.push({uri,op});this.connection.readyState=1;this.connection.name=op.dbName;},async disconnect(){llamadas.push("disconnect");this.connection.readyState=0;}};
    const dbConfig=cargar("config/database.js",{"mongoose":mongo,"./entornoCCI_V2":e,"./politicaLecturaCCIReal":p,"./verificarBaseCCIReal":{verificarBaseCCIReal:async(c,write)=>{assert.equal(c.name,BASE);assert.equal(write,true);llamadas.push("verificacion");}}});
    await dbConfig();assert.equal(llamadas[0].uri,URI);assert.equal(llamadas[0].op.dbName,BASE);assert.equal(llamadas[0].op.autoCreate,false);assert.equal(llamadas[0].op.autoIndex,false);assert.ok(llamadas.includes("verificacion"));
    let sessions=0;
    const calibrador=cargar("services/usoCalibradores.service.js",{"mongoose":{connection:{name:BASE,readyState:1},startSession:async()=>{sessions++;throw Error("no debe iniciar");}},
        "../config/entornoCCI_V2":e,"../utils/fechasLaboratorio":{obtenerFechaLaboratorio:()=>"2026-12-23"},"../models/registroDiario":{},"../models/departamento":{},"../models/equipo":{},"../models/analito":{},"../models/catalogoCalibrador":{},"../models/usoCalibrador":{}});
    await assert.rejects(calibrador.registrarUsoCalibrador({registroDiarioId:id,departamentoId:id,analitoId:id,equipoId:id,fechaUso:"2026-12-22",calibradorIds:[id2]},"real-uid"),err=>err.status===409);
    assert.equal(sessions,0);
    const app=read("public/app.js");
    const segmento=app.slice(app.indexOf("  const modalidadCCI"),app.indexOf('  const selector ='));
    const fechas=app.slice(app.indexOf("  let fechaRealPrueba"),app.indexOf("  // conservar la imagen"));
    const calendario={value:"2026-12-20",disabled:false,readOnly:false,setAttribute(){},addEventListener(){}};
    const c={document:{querySelector:()=>({content:"real-captura"})},el:()=>calendario};
    vm.runInNewContext(segmento+"\n"+fechas+"\nthis.validar=comprobarEstadoCCI;this.cabecera=cabeceraFechaPrueba;",c);
    assert.equal(calendario.disabled,true);assert.equal(Object.keys(c.cabecera()).length,0);
    const estadoReal={estado:"operativo",modoPruebas:false,baseDatos:BASE,entorno:"real-captura",escriturasHabilitadas:true,mongoDBConectado:true,fechaLaboratorio:"2026-12-23"};
    c.validar(estadoReal,true);
    assert.throws(()=>c.validar({...estadoReal,baseDatos:TEST},true));
    assert.throws(()=>c.validar({...estadoReal,entorno:"real-lectura",escriturasHabilitadas:false},true));
    assert.match(app,/comprobarEstadoCCI\(estado,true\);const resultado=await apiCaptura/);
    console.log("CORRECTO: destino de escritura, fecha actual del calibrador, cliente sin fecha simulada y comprobacion previa a captura.");
    console.log("PRUEBA CCI REAL CAPTURA 03B APROBADA. Simulacion; sin Firebase, red, MongoDB ni escrituras reales.");
})().catch(e=>{console.error(e);process.exitCode=1;});
