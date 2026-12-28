"use strict";
// Preparaciones independientes: nunca crean corridas, mediciones ni ciclos.
const mongoose = require("mongoose");
const { randomUUID } = require("node:crypto");
const RegistroDiario = require("../models/registroDiario");
const Corrida = require("../models/corridaControl");
const Evento = require("../models/eventoMaterial");
const Analito = require("../models/analito");
const Equipo = require("../models/equipo");
const Departamento = require("../models/departamento");
const { validarEntornoCCI_V2 } = require("../config/entornoCCI_V2");
const { obtenerFechaLaboratorio } = require("../utils/fechasLaboratorio");
const { validarMaterialesCaptura } = require("../utils/validarMaterialesCaptura");
const { validarContinuidadMateriales } = require("../utils/validarContinuidadMaterialesCCI_V2");
const error = (status,mensaje) => Object.assign(new Error(mensaje),{status});
const exigir = (condicion,mensaje,status=400) => { if(!condicion)throw error(status,mensaje); };
const idValido = v => typeof v==="string"&&/^[a-f0-9]{24}$/i.test(v);
const revisionValida = v => v===null || typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const fecha = d => d instanceof Date?d.toISOString().slice(0,10):String(d).slice(0,10);
const igual = (a,b) => String(a)===String(b);
const camposExactos = (v,keys) => v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function verificarEntorno(){
    let base;try{base=validarEntornoCCI_V2();}catch{throw error(503,"Entorno CCI V2 no disponible.");}
    exigir(mongoose.connection.readyState===1&&mongoose.connection.name===base,"Base no disponible.",503);
}
function consulta(q,session){return session?q.session(session):q;}
function serializarPreparacion(p){
    if(!p)return null;
    const a=p.toObject?.()||p;
    return {revision:a.revision,actualizadoPor:a.actualizadoPor,actualizadoEn:a.actualizadoEn,
        controles:a.controles.map(c=>({nivelControl:c.nivelControl,loteControl:c.loteControl,cantidadMediciones:c.cantidadMediciones})),
        materialesPorNivel:a.materialesPorNivel.map(m=>{
            const fila={};
            for(const tipo of ["control","calibrador","reactivo"]){
                const v=m[tipo];fila[tipo]={referencia:v.referencia,lote:v.lote,fechaCaducidad:fecha(v.fechaCaducidad)};
                if(tipo==="control")Object.assign(fila[tipo],{nivelControl:v.nivelControl,minimo:v.minimo,media:v.media,maximo:v.maximo});
                if(tipo==="calibrador")fila[tipo].valorAsignado=v.valorAsignado;
            }
            return fila;
        })
    };
}
function validarPreparacion(fila,datos,niveles,hoy){
    exigir(Array.isArray(datos.controles)&&datos.controles.length===fila.nivelesControl.length,"Completa todos los niveles configurados.");
    const controles=datos.controles.map(c=>{
        exigir(camposExactos(c,["nivelControl","loteControl","cantidadMediciones"])&&typeof c.loteControl==="string"&&c.loteControl.trim().length>0&&c.loteControl.trim().length<=100&&[1,2].includes(c.cantidadMediciones),"Control de preparación inválido.");
        exigir(fila.nivelesControl.some(n=>n.nivelControl===c.nivelControl),"Nivel no configurado.");
        const n=niveles.find(n=>n.nivelControl===c.nivelControl);
        exigir(n,"Nivel de antecedentes no disponible.",409);
        if(n.materiales&&!n.finalizados.length&&[1,2].includes(n.cantidadDiaria))exigir(c.cantidadMediciones===n.cantidadDiaria,"Cantidad fija durante el ciclo.",409);
        return {...c,loteControl:c.loteControl.trim()};
    });
    exigir(new Set(controles.map(c=>c.nivelControl)).size===controles.length,"Nivel duplicado.");
    const materialesPorNivel=validarMaterialesCaptura(datos.materialesPorNivel,controles);
    for(const m of materialesPorNivel){
        exigir(Object.values(m).every(v=>v.fechaCaducidad>=hoy),"Material caducado.",409);
        const n=niveles.find(n=>n.nivelControl===m.control.nivelControl);
        if(n.materiales)validarContinuidadMateriales(m,n.materiales,n.finalizados.map(material=>({material})));
    }
    return {controles,materialesPorNivel};
}
async function leerContexto(jornadaId,analitoId,session){
    verificarEntorno();
    exigir(idValido(jornadaId)&&idValido(analitoId),"Identificador inválido.");
    const jornada=await consulta(RegistroDiario.findById(jornadaId),session);
    const fila=jornada?.analitos.find(a=>igual(a.analitoId,analitoId.toLowerCase()));
    exigir(fila&&jornada.estado==="abierto"&&["pendiente","registrado"].includes(fila.estado)&&fecha(jornada.fechaRegistro)===obtenerFechaLaboratorio(),"Captura no disponible.",409);
    const identidad={departamentoId:jornada.departamentoId,analitoId:fila.analitoId,equipoId:fila.equipoId};
    // Consultar la corrida asociada a la fila, no otra corrida del mismo dia.
    const registrada=fila.estado==="registrado";
    exigir(!registrada||fila.corridaId,"Corrida registrada no disponible.",409);
    const finDia=new Date(jornada.fechaRegistro.getTime()+86400000);
    const origen=registrada
        ?{_id:fila.corridaId,registroDiarioId:jornada._id,fechaCorrida:{$gte:jornada.fechaRegistro,$lt:finDia}}
        :{fechaCorrida:{$lt:jornada.fechaRegistro}};
    const fechasCorrida=[];
    const niveles=[];
    // Las consultas dentro de una sesión transaccional son secuenciales.
    for(const {nivelControl} of fila.nivelesControl){
        // Cuando ya se midió, el lote de referencia es el que realmente se usó hoy.
        const filtro={...identidad,versionConfiguracion:fila.versionConfiguracion,...origen,"controles.nivelControl":nivelControl};
        const corrida=await consulta(Corrida.findOne(filtro).sort({fechaCorrida:-1,createdAt:-1,_id:-1}),session).lean();
        exigir(!registrada||corrida,"Corrida registrada no disponible para el nivel.",409);
        const materiales=corrida?.materialesPorNivel?.find(m=>m.control.nivelControl===nivelControl)||null;
        const eventos=materiales?await consulta(Evento.find({...identidad,nivelControl,corridaOrigenId:corrida._id,tipo:"lote"}).select("material -_id"),session).lean():[];
        const cantidadDiaria=corrida?.niveles?.find(n=>n.nombre===nivelControl)?.cantidadMediciones??corrida?.medicionesPorNivel??null;
        exigir(!corrida||[1,2].includes(cantidadDiaria),"Cantidad diaria anterior inválida.",409);
        if(corrida)fechasCorrida.push({dia:fecha(corrida.fechaCorrida),en:corrida.createdAt||null});
        niveles.push({nivelControl,materiales,finalizados:eventos.map(e=>e.material),cantidadDiaria});
    }
    let preparada=serializarPreparacion(fila.preparacionMateriales),diaPreparada=fecha(jornada.fechaRegistro);
    const revisionActual=preparada?.revision??null;
    if(!preparada){
        const anterior=await consulta(RegistroDiario.findOne({departamentoId:jornada.departamentoId,fechaRegistro:{$lt:jornada.fechaRegistro},analitos:{$elemMatch:{analitoId:fila.analitoId,equipoId:fila.equipoId,versionConfiguracion:fila.versionConfiguracion,"preparacionMateriales.revision":{$exists:true}}}}).sort({fechaRegistro:-1,_id:-1}),session).lean();
        const f=anterior?.analitos.find(a=>igual(a.analitoId,fila.analitoId)&&igual(a.equipoId,fila.equipoId)&&a.versionConfiguracion===fila.versionConfiguracion);
        if(f?.preparacionMateriales){preparada=serializarPreparacion(f.preparacionMateriales);diaPreparada=fecha(anterior.fechaRegistro);}
    }
    // Una corrida posterior prevalece sobre una preparación antigua.
    if(preparada&&fechasCorrida.some(c=>c.dia>diaPreparada||(c.dia===diaPreparada&&c.en&&new Date(c.en)>new Date(preparada.actualizadoEn))))preparada=null;
    return {jornada,fila,niveles,preparacion:preparada,revisionActual};
}
async function consultarPreparacion(jornadaId,analitoId){
    const {niveles,preparacion,revisionActual}=await leerContexto(jornadaId,analitoId);
    return {niveles,preparacion,revisionActual};
}
async function guardarPreparacion({jornadaId,datos,uid}){
    verificarEntorno();
    exigir(typeof uid==="string"&&uid.trim()&&uid.trim().length<=128,"Usuario no autenticado.",401);
    exigir(camposExactos(datos,["analitoId","revision","controles","materialesPorNivel"])&&idValido(datos.analitoId)&&revisionValida(datos.revision),"Solicitud de preparación inválida.");
    const session=await mongoose.startSession();
    try{return await session.withTransaction(async()=>{
        const {jornada,fila,niveles,revisionActual}=await leerContexto(jornadaId,datos.analitoId,session);
        exigir(revisionActual===datos.revision,"La preparación cambió. Recupera los materiales antes de repetir.",409);
        const analito=await Analito.findById(fila.analitoId).session(session).lean();
        const equipo=await Equipo.findById(fila.equipoId).session(session).lean();
        const departamento=await Departamento.findById(jornada.departamentoId).session(session).lean();
        exigir(analito?.activo&&equipo?.activo&&departamento?.activo&&igual(analito.equipoId,fila.equipoId)&&igual(analito.departamentoId,jornada.departamentoId)&&igual(equipo.departamentoId,jornada.departamentoId)&&analito.versionConfiguracion===fila.versionConfiguracion,"Configuración no disponible.",409);
        const material=validarPreparacion(fila,datos,niveles,obtenerFechaLaboratorio());
        const preparacion={...material,revision:randomUUID(),actualizadoPor:uid.trim(),actualizadoEn:new Date()};
        fila.preparacionMateriales=preparacion;
        jornada.actualizadoPor=uid.trim();
        await jornada.save({session});
        return serializarPreparacion(fila.preparacionMateriales);
    });}finally{await session.endSession();}
}
module.exports={validarPreparacion,serializarPreparacion,revisionValida,consultarPreparacion,guardarPreparacion};
