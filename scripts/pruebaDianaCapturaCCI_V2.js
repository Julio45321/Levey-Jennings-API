require('dotenv').config();
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { randomBytes } = require('node:crypto');
const { validarEntornoCCI_V2 } = require('../config/entornoCCI_V2');
const Departamento = require('../models/departamento');
const Equipo = require('../models/equipo');
const Analito = require('../models/analito');
const Reactivo = require('../models/reactivo');
const Jornada = require('../models/registroDiario');
const Ciclo = require('../models/cicloEstadistico');
const Diana = require('../models/parametroDiana');
const Corrida = require('../models/corridaControl');
const Medicion = require('../models/medicion');
const Analisis = require('../models/analisis');
const Parametro = require('../models/parametroControl');
const { abrirRegistroDiario } = require('../services/registrosDiarios.service');
const { registrarCapturaInicialTransaccional: capturar } = require('../services/capturaRegistroDiario.service');
const ids = Object.fromEntries(['departamento','equipo','a','b','ra','rb'].map(k=>[k,new mongoose.Types.ObjectId()]));
const marca = randomBytes(6).toString('hex').toUpperCase();
const uid = `prueba-captura-${marca}`;
const filtro = {analitoId:{$in:[ids.a,ids.b]}};
const caducidad = new Date(Date.now()+365*86400000).toISOString().slice(0,10);
let total=0, exitos=0, fallos=0, limpiar=false, jornada, resultado;
async function prueba(nombre,fn){total++;try{await fn();exitos++;console.log('CORRECTO:',nombre);}catch(e){fallos++;console.error('ERROR:',nombre,e.name,e.message?.replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));throw e;}}
function solicitud(a,r){return {registroDiarioId:String(jornada._id),analitoId:String(ids[a]),reactivoIds:[String(ids[r])],loteControl:'LOTE-PRUEBA',parametrosDiana:[{nivelControl:'Nivel 1',minimo:90,media:100,maximo:110,fechaCaducidad:caducidad},{nivelControl:'Nivel 2',minimo:180,media:200,maximo:220,fechaCaducidad:caducidad}],mediciones:[89,101,200,221].map((valor,i)=>({nivelControl:`Nivel ${Math.floor(i/2)+1}`,numeroMedicion:i%2+1,valor}))};}
async function estado(){return {jornada:await Jornada.findById(jornada._id).lean(),ciclos:await Ciclo.find(filtro).sort({_id:1}).lean(),diana:await Diana.find(filtro).sort({_id:1}).lean(),corridas:await Corrida.find(filtro).sort({_id:1}).lean(),mediciones:await Medicion.find(filtro).sort({_id:1}).lean(),analisis:await Analisis.find(filtro).sort({_id:1}).lean()};}
async function main(){
 if(process.argv.slice(2).join(' ')!=='--confirmar-diana-captura-cci-v2')throw new Error('Se requiere confirmacion explicita.');
 const base=validarEntornoCCI_V2();assert.equal(base,'cci_v2_integracion_test');assert.ok(process.env.MONGODB_URI_CCI_V2);
 try{
 await mongoose.connect(process.env.MONGODB_URI_CCI_V2,{dbName:base,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000});assert.equal(mongoose.connection.name,base);
 const db=mongoose.connection.db;const cols=await db.listCollections({}, {nameOnly:true}).toArray();assert.equal(cols.length,11);let indices=0;for(const c of cols){assert.equal(await db.collection(c.name).countDocuments({}),0);indices+=(await db.collection(c.name).indexes()).length;}assert.equal(indices,49);limpiar=true;
 await prueba('catalogos ficticios y jornada de dos analitos',async()=>{
 await Departamento.create({_id:ids.departamento,nombre:`Quimica Clinica ${marca}`,codigo:`D-${marca}`,creadoPor:uid});
 await Equipo.create({_id:ids.equipo,departamentoId:ids.departamento,nombre:'Analizador ficticio',codigo:`E-${marca}`,numeroSerie:marca,modelo:'Prueba',marca:'Ficticia',ubicacion:'Pruebas',creadoPor:uid});
 for(const [a,r] of [['a','ra'],['b','rb']]){await Analito.create({_id:ids[a],departamentoId:ids.departamento,equipoId:ids.equipo,nombre:`Analito ${a}`,codigo:`A-${a.toUpperCase()}-${marca}`,unidadMedida:'mg/dL',nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'},{nivelControl:'Nivel 2',tipoNivel:'alto'}],medicionesPorNivel:2,versionConfiguracion:1,creadoPor:uid});await Reactivo.create({_id:ids[r],analitoId:ids[a],nombre:'Reactivo ficticio',codigoReactivo:`R-${marca}`,fechaCaducidad:new Date(caducidad+'T12:00:00Z'),activo:true,fechaActivacion:new Date(),creadoPor:uid});}
 jornada=await abrirRegistroDiario(String(ids.departamento),uid);assert.equal(jornada.analitos.length,2);assert.equal(jornada.totalRegistrados,0);
 });
 await prueba('captura inicial y evidencia fuera de rango conservada',async()=>{resultado=await capturar({datos:solicitud('a','ra'),uid});const e=await estado();assert.equal(e.mediciones.length,4);assert.equal(e.mediciones.filter(m=>m.evaluacionDiana.dentroRango===false).length,2);assert.ok(e.mediciones.every(m=>m.estado==='valida'&&m.tipoMedicion==='inicial'));});
 // simular otra jornada del mismo dia exclusivamente en memoria no es suficiente; usar el servicio de ciclo dentro de una transaccion de prueba
 const { prepararCicloDiana }=require('../services/integracionDiana.service');
 async function ciclo(datos){const session=await mongoose.startSession();try{return await session.withTransaction(()=>prepararCicloDiana({analitoId:String(ids.a),uid,session,...datos}));}finally{await session.endSession();}}
 const anterior=await estado();
 await prueba('mismo lote reutiliza parametros sin cambios',async()=>{const r=await ciclo({loteControl:'LOTE-PRUEBA'});assert.equal(String(r.ciclo._id),String(anterior.ciclos[0]._id));assert.deepEqual(await estado(),anterior);});
 await prueba('mismo lote rechaza sobrescritura diana',async()=>{await assert.rejects(()=>ciclo({loteControl:'LOTE-PRUEBA',parametrosDiana:solicitud('a','ra').parametrosDiana}));assert.deepEqual(await estado(),anterior);});
 await prueba('nuevo lote sin diana revierte cambios',async()=>{await assert.rejects(()=>ciclo({loteControl:'LOTE-NUEVO'}));assert.deepEqual(await estado(),anterior);});
 await prueba('nuevo lote crea ciclo y conserva evidencia anterior',async()=>{const r=await ciclo({loteControl:'LOTE-NUEVO',parametrosDiana:solicitud('a','ra').parametrosDiana.map(p=>({...p,minimo:p.minimo+1,media:p.media+1,maximo:p.maximo+1}))});const e=await estado();assert.equal(e.ciclos.length,2);assert.equal(e.diana.length,4);assert.equal(e.ciclos.find(c=>String(c._id)===String(anterior.ciclos[0]._id)).activo,false);assert.equal(r.ciclo.activo,true);assert.notEqual(r.ciclo.claveEstadistica,anterior.ciclos[0].claveEstadistica);assert.deepEqual(e.mediciones,anterior.mediciones);assert.deepEqual(e.corridas,anterior.corridas);for(const p of anterior.diana)assert.deepEqual(e.diana.find(d=>String(d._id)===String(p._id)),p);assert.equal(await Medicion.countDocuments({claveEstadistica:r.ciclo.claveEstadistica}),0);});
 }finally{try{if(limpiar&&mongoose.connection.name===base){for(const m of [Medicion,Corrida,Analisis,Parametro])await m.deleteMany(filtro);await Jornada.deleteMany({departamentoId:ids.departamento,creadoPor:uid});for(const m of [Diana,Ciclo,Reactivo])await m.deleteMany({...filtro,creadoPor:uid});await Analito.deleteMany({_id:{$in:[ids.a,ids.b]},creadoPor:uid});await Equipo.deleteOne({_id:ids.equipo,creadoPor:uid});await Departamento.deleteOne({_id:ids.departamento,creadoPor:uid});let n=0;for(const c of await mongoose.connection.db.listCollections({}, {nameOnly:true}).toArray())n+=await mongoose.connection.db.collection(c.name).countDocuments({});console.log('Documentos finales:',n);assert.equal(n,0);}}finally{await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}}
}
main().catch(e=>{console.error('Prueba detenida:',e.name,e.code??'');process.exitCode=1;});
