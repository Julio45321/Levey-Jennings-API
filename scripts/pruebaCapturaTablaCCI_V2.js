"use strict";
// Simulaciones aisladas. No requiere credenciales ni conexión a MongoDB.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.resolve(__dirname,"..");
const read=p=>fs.readFileSync(path.join(root,p),"utf8");
const plain=x=>JSON.parse(JSON.stringify(x));
const A="a".repeat(24),D="d".repeat(24),E="e".repeat(24),J="1".repeat(24),J2="2".repeat(24),J3="3".repeat(24),C="c".repeat(24);
const niveles=["Nivel 1","Nivel 3"].map(n=>({nivelControl:n,tipoNivel:n.endsWith("1")?"bajo":"alto"}));
const filaBase={analitoId:A,equipoId:E,versionConfiguracion:1,nivelesControl:niveles,medicionesPorNivel:2,nombre:"Prueba",estado:"pendiente"};
function material(n,lote="L"+n.at(-1),cad="2028-01-01"){
    const b={referencia:"REF",lote,fechaCaducidad:cad};
    return {control:{...b,nivelControl:n,minimo:0,media:10,maximo:20},calibrador:{...b,valorAsignado:10},reactivo:{...b}};
}
const materiales=niveles.map(n=>material(n.nivelControl));
const controles=materiales.map(m=>({nivelControl:m.control.nivelControl,loteControl:m.control.lote,cantidadMediciones:2}));
const carga={analitoId:A,revision:null,controles,materialesPorNivel:materiales};
let hoy="2026-12-25",escrituras=0,base="cci_v2_integracion_test",corridas=[],eventos=[];
const docs=new Map();
const fecha=s=>new Date(s+"T00:00:00.000Z");
function jornada(id,dia){const j={_id:id,estado:"abierto",departamentoId:D,fechaRegistro:fecha(dia),analitos:[structuredClone(filaBase)],totalRegistrados:0,save:async()=>{escrituras++;}};docs.set(id,j);return j;}
const j1=jornada(J,hoy),j2=jornada(J2,"2026-12-26"),j3=jornada(J3,"2026-12-27");
function query(v){
    return {session(){return this;},select(){return this;},sort(){return this;},lean:async()=>v,then(a,b){return Promise.resolve(v).then(a,b);}};
}
const models={
    mongoose:{connection:{readyState:1,get name(){return base;}},startSession:async()=>({withTransaction:async f=>f(),endSession:async()=>{}})},
    "node:crypto":require("node:crypto"),
    "../models/registroDiario":{
        findById:id=>query(docs.get(id)),
        findOne:f=>query([...docs.values()].filter(j=>j.departamentoId===f.departamentoId&&j.fechaRegistro<f.fechaRegistro.$lt&&j.analitos.some(a=>a.analitoId===A&&a.preparacionMateriales)).sort((a,b)=>b.fechaRegistro-a.fechaRegistro)[0]||null)
    },
    "../models/corridaControl":{findOne:f=>query(corridas.filter(c=>
        ["_id","analitoId","departamentoId","equipoId","registroDiarioId","versionConfiguracion"].every(k=>f[k]===undefined||String(c[k])===String(f[k]))&&
        c.controles.some(n=>n.nivelControl===f["controles.nivelControl"])&&
        (f.fechaCorrida instanceof Date?c.fechaCorrida.getTime()===f.fechaCorrida.getTime():
        Object.entries(f.fechaCorrida).every(([op,v])=>op==="$lt"?c.fechaCorrida<v:op==="$lte"?c.fechaCorrida<=v:op==="$gte"?c.fechaCorrida>=v:false))
    ).sort((a,b)=>b.fechaCorrida-a.fechaCorrida||b.createdAt-a.createdAt)[0]||null)},
    "../models/eventoMaterial":{find:f=>query(eventos.filter(e=>e.corridaOrigenId===f.corridaOrigenId&&e.nivelControl===f.nivelControl))},
    "../models/analito":{findById:()=>query({...filaBase,departamentoId:D,activo:true})},
    "../models/equipo":{findById:()=>query({_id:E,departamentoId:D,activo:true})},
    "../models/departamento":{findById:()=>query({_id:D,activo:true})},
    "../config/entornoCCI_V2":{validarEntornoCCI_V2:()=>"cci_v2_integracion_test"},
    "../utils/fechasLaboratorio":{obtenerFechaLaboratorio:()=>hoy},
    "../utils/validarMaterialesCaptura":require("../utils/validarMaterialesCaptura"),
    "../utils/validarContinuidadMaterialesCCI_V2":require("../utils/validarContinuidadMaterialesCCI_V2")
};
function cargar(archivo,mods){
    const module={exports:{}};
    vm.runInNewContext(read(archivo),{module,exports:module.exports,require:n=>{assert.ok(Object.hasOwn(mods,n),"Dependencia no simulada: "+n);return mods[n];},Date,console},{filename:archivo});
    return module.exports;
}
const servicio=cargar("services/preparacionMateriales.service.js",models);
const finalizacion=cargar("services/finalizacionMateriales.service.js",{
    ...models,"./ciclosEstadisticos.service":{finalizarLoteEnSesion:()=>{throw Error("No escribir en la prueba de consulta");}}
});

class Nodo{
    constructor(tag){this.tag=tag;this.children=[];this.attributes={};this.events={};this.value="";this.textContent="";}
    append(...n){this.children.push(...n);}
    replaceChildren(...n){this.children=n;this.textContent="";}
    setAttribute(k,v){this.attributes[k]=v;}
    addEventListener(k,v){this.events[k]=v;}
    get descendientes(){return this.children.flatMap(n=>[n,...n.descendientes]);}
}
const app=read("public/app.js").replace(/\r\n/g,"\n");
const aux=app.slice(app.indexOf("  const tipos = "), app.indexOf("  async function apiCaptura("));
const fragmento=app.slice(app.indexOf("  // CCI CAPTURA TABULAR"),app.indexOf("  function actualizarAccionesTabla"));
const ui={Date,console,document:{createElement:t=>new Nodo(t)},actualizarAccionesTabla(){}};
vm.runInNewContext(aux+"\n"+fragmento+"\nthis.niveles=nivelesFilaTabla;this.borradores=borradoresDesdePreparacionTabla;this.materiales=construirMaterialesTabla;this.render=renderMedicionesTabla;this.captura=construirCapturaTabla;this.recuperar=validarPreparacionRecuperadaTabla;",ui);
async function probarGuardadoConjunto(){
    const els=new Map(),el=id=>{if(!els.has(id))els.set(id,new Nodo("button"));return els.get(id);};
    const claves=[A,"b".repeat(24)];
    const nivelesRec=materiales.map(m=>({nivelControl:m.control.nivelControl,materiales:m,finalizados:[],cantidadDiaria:2}));
    const jornada={_id:J,departamentoId:D,fechaRegistro:"2026-12-25T00:00:00.000Z",estado:"abierto",totalRegistrados:0,analitos:claves.map((id,i)=>({...filaBase,analitoId:id,nombre:"Analito "+i}))};
    const servidor=structuredClone(jornada),filas=new Map();
    for(const a of jornada.analitos){
        const f={a,j:jornada,boton:new Nodo("button"),celda:new Nodo("td"),preparacion:{controles,materialesPorNivel:materiales},valores:new Map(),recuperados:nivelesRec,revision:null,turnoMateriales:0};
        for(const c of controles)for(let i=1;i<=c.cantidadMediciones;i++)f.valores.set(c.nivelControl+":"+i,i===1?"0":"9");
        filas.set(a.analitoId,f);
    }
    const t={j:jornada,departamento:{id:D},turno:1,filas,incierto:false};
    const llamadas=[];let fallar=true;
    const apiCaptura=async(url,method="GET",body)=>{
        if(url==="/api/sistema/estado")return {estado:"operativo"};
        if(url.startsWith("/api/control/jornadas?"))return {jornada:structuredClone(servidor)};
        if(url.includes("/materiales/"))return {niveles:structuredClone(nivelesRec),preparacion:null,revisionActual:null};
        if(url.includes("/mediciones-tabla/")){
            const id=url.split("/").at(-1),f=servidor.analitos.find(a=>a.analitoId===id);
            return {corridaId:f.corridaId,mediciones:controles.flatMap(c=>[1,2].map(i=>({nivelControl:c.nivelControl,numeroMedicion:i,valor:i===1?0:9})))};
        }
        assert.equal(method,"POST");assert.ok(url.endsWith("/capturar"));
        llamadas.push(body.analitoId);
        const f=servidor.analitos.find(a=>a.analitoId===body.analitoId);
        assert.equal(f.estado,"pendiente","No reenviar una corrida confirmada");
        if(fallar&&f.analitoId===claves[1])throw new Error("Conexión interrumpida");
        const id=f.analitoId===claves[0]?"f".repeat(24):"e".repeat(24);
        Object.assign(f,{estado:"registrado",corridaId:id,nivelesCapturados:controles.map(c=>({nivelControl:c.nivelControl,cantidadMediciones:c.cantidadMediciones}))});
        servidor.totalRegistrados++;
        return {corridaId:id};
    };
    const parte=app.slice(app.indexOf("  function actualizarAccionesTabla"),app.indexOf("  function actualizarResumenJornada"));
    const ctx={Date,console,URLSearchParams,document:{createElement:t=>new Nodo(t)},el,apiCaptura,comprobarEstadoCCI(){},actualizarResumenJornada(){},
        selector:new Nodo("select"),ubicacionPrincipal:new Nodo("select"),calendarioPrueba:{value:"2026-12-25"},fechaRealPrueba:"2026-12-25",realCCI:false,consultaJornada:1,guardandoCapturaReal:false,
        analitos:claves.map(id=>({id,activo:true})),t};
    vm.runInNewContext(aux+"\n"+fragmento+"\n"+parte+"\ntablaJornadaV2=t;this.guardar=guardarMedicionesTabla;this.actualizar=actualizarAccionesTabla;",ctx);
    ctx.actualizar();assert.equal(el("guardarMedicionesTablaV2").disabled,false);
    await ctx.guardar();
    assert.deepEqual(llamadas,claves);
    assert.equal(t.incierto,true);assert.equal(filas.get(A).a.estado,"registrado");assert.equal(filas.get(claves[1]).a.estado,"pendiente");
    assert.equal(filas.get(claves[1]).valores.get("Nivel 1:1"),"0");
    assert.equal(el("cerrarJornadaV2").disabled,true);assert.equal(el("guardarMedicionesTablaV2").disabled,true);
    await ctx.guardar();assert.equal(llamadas.length,2);
    const recuperar=el("mensajeV2").children.find(n=>n.textContent==="Recuperar jornada");
    assert.ok(recuperar);await recuperar.onclick();assert.equal(t.incierto,false);assert.equal(el("guardarMedicionesTablaV2").disabled,false);
    fallar=false;await ctx.guardar();assert.deepEqual(llamadas,[A,claves[1],claves[1]]);
    assert.equal(servidor.totalRegistrados,2);assert.equal(jornada.totalRegistrados,2);assert.equal(el("cerrarJornadaV2").disabled,false);
    console.log("CORRECTO: guardado secuencial, fallo parcial sin reintentos, conservación de valores, recuperación y no duplicación.");
}
async function main(){
    assert.equal((await servicio.consultarPreparacion(J,A)).preparacion,null);
    const p=await servicio.guardarPreparacion({jornadaId:J,datos:carga,uid:"prueba"});
    assert.ok(p.revision);assert.equal(j1.analitos[0].estado,"pendiente");assert.equal(j1.totalRegistrados,0);
    assert.equal(escrituras,1);assert.equal(corridas.length,0);
    await assert.rejects(servicio.guardarPreparacion({jornadaId:J,datos:carga,uid:"prueba"}),e=>e.status===409);
    await assert.rejects(servicio.guardarPreparacion({jornadaId:J,datos:{...carga,revision:p.revision,materialesPorNivel:materiales.slice(0,1)},uid:"prueba"}),e=>e.status===400);
    await assert.rejects(servicio.guardarPreparacion({jornadaId:J,datos:{...carga,revision:p.revision},uid:""}),e=>e.status===401);
    base="cci_v2_laboratorio_real";await assert.rejects(servicio.guardarPreparacion({jornadaId:J,datos:{...carga,revision:p.revision},uid:"prueba"}),e=>e.status===503);base="cci_v2_integracion_test";
    assert.equal(escrituras,1);
    hoy="2026-12-26";
    const recuperado=await servicio.consultarPreparacion(J2,A);assert.equal(recuperado.preparacion.revision,p.revision);assert.equal(recuperado.revisionActual,null);
    const preparado=await servicio.guardarPreparacion({jornadaId:J2,datos:carga,uid:"prueba"});
    assert.equal(escrituras,2);assert.equal(j2.analitos[0].estado,"pendiente");assert.equal(corridas.length,0);
    console.log("CORRECTO: materiales guardados sin corridas, recuperados otro día; revisión, autorización y base verificadas.");
    corridas.push({_id:C,analitoId:A,departamentoId:D,equipoId:E,versionConfiguracion:1,registroDiarioId:J2,fechaCorrida:new Date(hoy+"T12:00:00.000Z"),createdAt:new Date(Date.now()+1000),controles,materialesPorNivel:materiales.map(m=>{const v=structuredClone(m);for(const k of Object.keys(v))v[k].fechaCaducidad=fecha(v[k].fechaCaducidad);return v;}),niveles:controles.map(c=>({nombre:c.nivelControl,cantidadMediciones:c.cantidadMediciones}))});
    // Misma jornada de calendario, horas UTC diferentes.
    j2.analitos[0].estado="registrado";j2.analitos[0].corridaId=C;
    const sesion={inTransaction:()=>true};
    const args={jornadaId:J2,analitoId:A,nivelControl:"Nivel 1",material:"control",uid:"prueba",session:sesion};
    // Una corrida ajena en el mismo dia, incluso mas reciente, no debe ser elegida.
    const ajena={...structuredClone(corridas[0]),_id:"f".repeat(24),registroDiarioId:J3,fechaCorrida:new Date(hoy+"T18:00:00.000Z")};
    ajena.materialesPorNivel[0].control.lote="AJENO";
    corridas.push(ajena);
    const mat=await finalizacion.recuperarMaterialParaFinalizacion(args);
    assert.equal(mat.corridaId,C);assert.equal(mat.anterior.control.lote,"L1");assert.equal(mat.estadoFila,"registrado");
    j2.analitos[0].corridaId="9".repeat(24);
    await assert.rejects(finalizacion.recuperarMaterialParaFinalizacion(args),e=>e.status===409);
    await assert.rejects(servicio.consultarPreparacion(J2,A),e=>e.status===409);
    j2.analitos[0].corridaId=C;
    const misma=await servicio.consultarPreparacion(J2,A);
    assert.equal(misma.niveles[0].materiales.control.lote,"L1");
    corridas.pop();
    const originalFecha=corridas[0].fechaCorrida;
    corridas[0].fechaCorrida=new Date("2026-12-27T00:00:00Z");
    await assert.rejects(finalizacion.recuperarMaterialParaFinalizacion(args),e=>e.status===409);
    await assert.rejects(servicio.consultarPreparacion(J2,A),e=>e.status===409);
    corridas[0].fechaCorrida=originalFecha;
    console.log("CORRECTO: jornada 00:00 y corrida 12:00, rango diario exacto, ID y jornada exclusivos; corrida ajena o día incorrecto rechazados.");
    const vigente=await servicio.consultarPreparacion(J2,A);
    assert.equal(vigente.niveles[0].materiales.control.lote,"L1");assert.equal(vigente.preparacion,null);assert.equal(vigente.revisionActual,preparado.revision);
    const nuevo=structuredClone(carga);nuevo.revision=preparado.revision;nuevo.materialesPorNivel[0].control.lote="L-NUEVO";nuevo.controles[0].loteControl="L-NUEVO";
    await assert.rejects(servicio.guardarPreparacion({jornadaId:J2,datos:nuevo,uid:"prueba"}),e=>e.status===409);
    eventos.push({corridaOrigenId:C,nivelControl:"Nivel 1",material:"control"});
    corridas[0].createdAt=new Date(Date.now()-1000);
    const pp=await servicio.guardarPreparacion({jornadaId:J2,datos:nuevo,uid:"prueba"});
    assert.equal(j2.analitos[0].estado,"registrado");assert.equal(corridas[0].materialesPorNivel[0].control.lote,"L1");
    hoy="2026-12-27";assert.equal((await servicio.consultarPreparacion(J3,A)).preparacion.revision,pp.revision);
    console.log("CORRECTO: la corrida registrada prevalece sobre preparación antigua; lote nuevo exige finalización y no modifica la corrida.");
    // Cada número de casillas posible; las cantidades fijas se recuperan por nivel.
    for(const [counts,total] of [[[1],1],[[2],2],[[1,2],3],[[2,2],4],[[2,1,2],5],[[2,2,2],6]]){
        const a={...filaBase,nivelesControl:counts.map((_,i)=>({nivelControl:"Nivel "+(i+1)}))};
        const rec=counts.map((c,i)=>({nivelControl:"Nivel "+(i+1),cantidadDiaria:c,finalizados:[],materiales:material("Nivel "+(i+1))}));
        const b=ui.borradores(a,{niveles:rec}),prep=ui.materiales(a,b,hoy,rec);
        const f={a,j:{estado:"abierto"},preparacion:prep,celda:new Nodo("td"),valores:new Map()};
        ui.render(f);
        const inputs=f.celda.descendientes.filter(n=>n.tag==="input");
        assert.equal(inputs.length,total);
        assert.ok(inputs.every(n=>!n.disabled));
        for(const c of prep.controles)for(let i=1;i<=c.cantidadMediciones;i++)f.valores.set(c.nivelControl+":"+i,"0");
        assert.equal(ui.captura(f).mediciones.length,total);assert.ok(ui.captura(f).mediciones.every(m=>m.valor===0));
        f.valores.delete(prep.controles[0].nivelControl+":1");assert.throws(()=>ui.captura(f),/completa/);
        f.a={...a,estado:"registrado"};ui.render(f);assert.ok(f.celda.descendientes.filter(n=>n.tag==="input").every(n=>n.disabled));
        f.preparacion=null;ui.render(f);assert.equal(f.celda.descendientes.length,0);
    }
    const aUno={...filaBase,medicionesPorNivel:1};
    const sinCiclo=materiales.map(m=>({nivelControl:m.control.nivelControl,materiales:null,finalizados:[],cantidadDiaria:null}));
    const conCiclo=materiales.map(m=>({nivelControl:m.control.nivelControl,materiales:m,finalizados:[],cantidadDiaria:2}));
    const vieja={revision:"revision-ficticia",controles,materialesPorNivel:materiales};
    const antigua={niveles:sinCiclo,preparacion:vieja,revisionActual:vieja.revision};
    const bAuto=ui.borradores(aUno,antigua);
    const nueva=ui.materiales(aUno,bAuto,hoy,sinCiclo);
    assert.ok(nueva.controles.every(c=>c.cantidadMediciones===1));
    assert.throws(()=>ui.recuperar(aUno,bAuto,hoy,antigua),/guarda los materiales/);
    const actualizada={...antigua,preparacion:{...vieja,...plain(nueva)}};
    assert.ok(ui.recuperar(aUno,bAuto,hoy,actualizada).controles.every(c=>c.cantidadMediciones===1));
    const activa={niveles:conCiclo,preparacion:vieja,revisionActual:vieja.revision};
    assert.ok(ui.recuperar(aUno,ui.borradores(aUno,activa),hoy,activa).controles.every(c=>c.cantidadMediciones===2));
    assert.doesNotMatch(read("public/index.html"),/Cantidad por nivel|nivelesCapturaV2|unidadCapturaV2/);
    assert.doesNotMatch(app,/nivelesCapturaV2|unidadCapturaV2|cantidadFija\(|namedItem\("cantidad"\)/);
    console.log("CORRECTO: cantidad automática de configuración o ciclo activo; preparación previa incompatible exige guardar materiales; panel retirado.");
    const vacios=ui.borradores(filaBase,{niveles:[{nivelControl:"Nivel 1",materiales:null,finalizados:[],cantidadDiaria:null}]});
    assert.throws(()=>ui.materiales(filaBase,vacios,hoy,[]),/Completa/);
    assert.ok(read("public/index.html").includes('<th>Estado</th><th>Mediciones</th>'));
    assert.ok(!read("public/index.html").includes("<h3>Resultados de control</h3>"));
    assert.match(app,/boton\.textContent="Capturar"/);
    assert.match(app,/guardarMedicionesTabla/);
    assert.match(app,/preparar-materiales/);
    assert.match(read("services/capturaRegistroDiario.service.js"),/preparacionRevision/);
    console.log("CORRECTO: 1–6 casillas exactas, cero válido, faltantes bloqueados y registros de solo consulta.");
    await probarGuardadoConjunto();
    console.log("PRUEBA CAPTURA TABLA CCI V2 APROBADA. Simulaciones sin red ni MongoDB.");
}
main().catch(e=>{console.error(e);process.exitCode=1;});
