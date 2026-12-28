"use strict";
// Prueba optativa SOLO en cci_v2_integracion_test. Nunca usa URI ni base real.
require("dotenv").config({quiet:true});
const assert=require("node:assert/strict");
const mongoose=require("mongoose");
const {randomBytes}=require("node:crypto");
const {validarEntornoCCI_V2}=require("../config/entornoCCI_V2");
async function main(){
    assert.equal(process.argv.slice(2).join(" "),"--confirmar-base-pruebas","Se requiere confirmación explícita de la base de pruebas.");
    const base=validarEntornoCCI_V2();
    assert.equal(base,"cci_v2_integracion_test");
    const uri=process.env.MONGODB_URI_CCI_V2;
    assert.ok(uri,"Falta URI de pruebas.");
    const u=new URL(uri);
    assert.ok(["mongodb:","mongodb+srv:"].includes(u.protocol)&&u.pathname==="/cci_v2_integracion_test","La URI debe indicar explícitamente la base de pruebas.");
    assert.ok(!u.searchParams.has("dbName"),"No se admite sustitución de base.");
    const Ubicacion=require("../models/ubicacion"),Departamento=require("../models/departamento"),Equipo=require("../models/equipo"),Analito=require("../models/analito"),Jornada=require("../models/registroDiario");
    const Corrida=require("../models/corridaControl"),Medicion=require("../models/medicion"),Diana=require("../models/parametroDiana"),Ciclo=require("../models/cicloEstadistico"),Analisis=require("../models/analisis"),Parametro=require("../models/parametroControl"),Evento=require("../models/eventoMaterial");
    const fechas=require("../utils/fechasLaboratorio"),original=fechas.obtenerFechaLaboratorio;
    const hoy=original(),dia=n=>new Date(Date.parse(hoy+"T12:00:00Z")+n*86400000).toISOString().slice(0,10);
    let simulado=dia(-1);
    fechas.obtenerFechaLaboratorio=f=>f===undefined?simulado:original(f);
    const {abrirRegistroDiario,cerrarRegistroDiario}=require("../services/registrosDiarios.service");
    const {consultarPreparacion,guardarPreparacion}=require("../services/preparacionMateriales.service");
    const {registrarCapturaTransaccional}=require("../services/capturaRegistroDiario.service");
    const {finalizarMaterial}=require("../services/finalizacionMateriales.service");
    const marca=randomBytes(8).toString("hex"),uid="prueba-tabla-"+marca;
    const oid=()=>new mongoose.Types.ObjectId();
    const ubicacionId=oid(),departamentoId=oid(),equipoId=oid(),analitoId=oid(),filtro={departamentoId,analitoId};
    const aid=String(analitoId),did=String(departamentoId);
    const niveles=[{nivelControl:"Nivel 1",tipoNivel:"bajo"},{nivelControl:"Nivel 3",tipoNivel:"alto"}];
    const b={referencia:"FICTICIO-"+marca,fechaCaducidad:dia(365)};
    const materialesPorNivel=niveles.map(({nivelControl},i)=>({control:{...b,lote:"C-"+i,nivelControl,minimo:90,media:100,maximo:110},calibrador:{...b,lote:"K-"+i,valorAsignado:100},reactivo:{...b,lote:"R-"+i}}));
    const controles=materialesPorNivel.map(m=>({nivelControl:m.control.nivelControl,loteControl:m.control.lote,cantidadMediciones:2}));
    const carga={analitoId:aid,revision:null,controles,materialesPorNivel};
    let conectado=false;
    try{
        await mongoose.connect(uri,{dbName:base,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000});
        assert.equal(mongoose.connection.name,base);assert.equal(mongoose.connection.db.databaseName,base);
        conectado=true;
        // Comprobar el destino antes de cualquier escritura; todos los documentos son exclusivos de esta ejecución.
        await Ubicacion.create({_id:ubicacionId,nombre:"TABLA "+marca,creadoPor:uid});
        await Departamento.create({_id:departamentoId,ubicacionId,nombre:"TABLA "+marca,codigo:"T-"+marca,creadoPor:uid});
        await Equipo.create({_id:equipoId,departamentoId,nombre:"Analizador ficticio",codigo:"E-"+marca,numeroSerie:marca,modelo:"Prueba",marca:"Ficticia",ubicacion:"Pruebas",creadoPor:uid});
        await Analito.create({_id:analitoId,departamentoId,equipoId,nombre:"TABLA "+marca,codigo:"A-"+marca,unidadMedida:"mg/dL",nivelesControl:niveles,medicionesPorNivel:2,versionConfiguracion:1,creadoPor:uid});
        const primera=await abrirRegistroDiario(did,uid),jid=String(primera._id);
        const p=await guardarPreparacion({jornadaId:jid,datos:carga,uid});
        assert.ok(p.revision);
        const recuperada=await abrirRegistroDiario(did,uid);
        assert.equal(recuperada.analitos[0].preparacionMateriales.revision,p.revision);
        assert.equal(recuperada.totalRegistrados,0);
        assert.equal(await Corrida.countDocuments(filtro),0);assert.equal(await Medicion.countDocuments(filtro),0);assert.equal(await Ciclo.countDocuments(filtro),0);
        console.log("CORRECTO: preparación persistida y jornada recuperada sin corridas, mediciones ni ciclos.");
        simulado=hoy;
        const segunda=await abrirRegistroDiario(did,uid),sid=String(segunda._id);
        const contexto=await consultarPreparacion(sid,aid);
        assert.equal(contexto.preparacion.revision,p.revision);assert.equal(contexto.revisionActual,null);
        const actual=await guardarPreparacion({jornadaId:sid,datos:carga,uid});
        await assert.rejects(guardarPreparacion({jornadaId:sid,datos:carga,uid}),e=>e.status===409);
        const mediciones=controles.flatMap(c=>[1,2].map(n=>({nivelControl:c.nivelControl,numeroMedicion:n,valor:100+n})));
        const {revision,...sinRevision}=carga;
        const r=await registrarCapturaTransaccional({uid,datos:{registroDiarioId:sid,...sinRevision,mediciones,preparacionRevision:actual.revision}});
        assert.equal(await Corrida.countDocuments(filtro),1);assert.equal(await Medicion.countDocuments(filtro),4);
        const guardada=await Corrida.findById(r.corridaId).lean();
        assert.ok(guardada);assert.equal((await Jornada.findById(sid).lean()).totalRegistrados,1);
        console.log("CORRECTO: recuperación al día siguiente, revisión obsoleta rechazada y captura por transacción existente.");
        const jornadaGuardada=await Jornada.findById(sid).lean();
        assert.equal(jornadaGuardada.fechaRegistro.toISOString().slice(11),"00:00:00.000Z");
        assert.equal(guardada.fechaCorrida.toISOString().slice(11),"12:00:00.000Z");
        const materialesRegistrados=await consultarPreparacion(sid,aid);
        assert.equal(materialesRegistrados.niveles[0].materiales.control.lote,materialesPorNivel[0].control.lote);
        assert.equal(materialesRegistrados.niveles[0].cantidadDiaria,2);
        console.log("CORRECTO: recuperación de corrida registrada del mismo día (00:00/12:00 UTC).");
        await finalizarMaterial({jornadaId:sid,analitoId:aid,nivelControl:"Nivel 1",material:"control",tipo:"vial",uid});
        await finalizarMaterial({jornadaId:sid,analitoId:aid,nivelControl:"Nivel 1",material:"control",tipo:"lote",uid});
        assert.equal(await Evento.countDocuments({...filtro,corridaOrigenId:guardada._id}),2);
        const nuevos=structuredClone(carga);nuevos.revision=actual.revision;nuevos.materialesPorNivel[0].control.lote="NUEVO-"+marca;nuevos.controles[0].loteControl="NUEVO-"+marca;
        const futura=await guardarPreparacion({jornadaId:sid,datos:nuevos,uid});
        assert.deepEqual(await Corrida.findById(r.corridaId).lean(),guardada);
        assert.equal(await Medicion.countDocuments(filtro),4);
        await cerrarRegistroDiario(sid,uid);
        simulado=dia(1);
        const tercera=await abrirRegistroDiario(did,uid);
        const siguientes=await consultarPreparacion(String(tercera._id),aid);
        assert.equal(siguientes.preparacion.revision,futura.revision);
        assert.equal(siguientes.preparacion.materialesPorNivel[0].control.lote,"NUEVO-"+marca);
        assert.equal(tercera.totalRegistrados,0);
        console.log("CORRECTO: vial/lote tras captura, preparación siguiente, corrida original intacta y cierre.");
        console.log("PRUEBA INTEGRACIÓN TABLA APROBADA. Exclusivamente datos ficticios.");
    }finally{
        try{
            if(conectado){
                assert.equal(mongoose.connection.name,"cci_v2_integracion_test");
                for(const m of [Evento,Medicion,Corrida,Analisis,Parametro,Diana,Ciclo])await m.collection.deleteMany(filtro);
                await Jornada.deleteMany({departamentoId,creadoPor:uid});
                await Analito.deleteOne({_id:analitoId,creadoPor:uid});
                await Equipo.deleteOne({_id:equipoId,creadoPor:uid});
                await Departamento.deleteOne({_id:departamentoId,creadoPor:uid});
                await Ubicacion.deleteOne({_id:ubicacionId,creadoPor:uid});
                console.log("Se eliminaron solamente los documentos ficticios de esta ejecución.");
            }
        }finally{fechas.obtenerFechaLaboratorio=original;await mongoose.disconnect();}
    }
}
main().catch(e=>{console.error("PRUEBA DETENIDA:",e.name,String(e.message).replace(/mongodb(?:\+srv)?:\/\/\S+/gi,"[URI OCULTA]"));process.exitCode=1;});
