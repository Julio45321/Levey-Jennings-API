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
const { registrarCapturaTransaccional: capturar } = require('../services/capturaRegistroDiario.service');
const ids = Object.fromEntries(['departamento','equipo','a','b','ra','rb'].map(k=>[k,new mongoose.Types.ObjectId()]));
const marca = randomBytes(6).toString('hex').toUpperCase();
const uid = `prueba-captura-${marca}`;
const filtro = {analitoId:{$in:[ids.a,ids.b]}};
const caducidad = new Date(Date.now()+365*86400000).toISOString().slice(0,10);
let total=0, exitos=0, fallos=0, limpiar=false, jornada, resultado;
async function prueba(nombre,fn){total++;try{await fn();exitos++;console.log('CORRECTO:',nombre);}catch(e){fallos++;console.error('ERROR:',nombre,e.name,e.message?.replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));throw e;}}
function solicitud(a,r){return {registroDiarioId:String(jornada._id),analitoId:String(ids[a]),reactivoIds:[String(ids[r])],controles:[{nivelControl:'Nivel 1',loteControl:'CONTROL001',parametrosDiana:{nivelControl:'Nivel 1',minimo:90,media:100,maximo:110,fechaCaducidad:caducidad}},{nivelControl:'Nivel 2',loteControl:'CONTROL002',parametrosDiana:{nivelControl:'Nivel 2',minimo:180,media:200,maximo:220,fechaCaducidad:caducidad}}],mediciones:[89,101,200,221].map((valor,i)=>({nivelControl:`Nivel ${Math.floor(i/2)+1}`,numeroMedicion:i%2+1,valor}))};}
async function estado(){return {jornada:await Jornada.findById(jornada._id).lean(),ciclos:await Ciclo.find(filtro).sort({_id:1}).lean(),diana:await Diana.find(filtro).sort({_id:1}).lean(),corridas:await Corrida.find(filtro).sort({_id:1}).lean(),mediciones:await Medicion.find(filtro).sort({_id:1}).lean(),analisis:await Analisis.find(filtro).sort({_id:1}).lean()};}
async function main(){
 if(process.argv.slice(2).join(' ')!=='--confirmar-captura-por-nivel')throw new Error('Se requiere confirmacion explicita.');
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
 await prueba('captura inicial atomica',async()=>{resultado=await capturar({datos:solicitud('a','ra'),uid});assert.ok(resultado.corridaId);assert.equal(resultado.totalRegistrados,1);});
 await prueba('persistencia e identidad de corrida y mediciones',async()=>{const e=await estado();assert.equal(e.ciclos.length,2);assert.equal(new Set(e.ciclos.map(c=>c.claveEstadistica)).size,2);assert.equal(e.corridas[0].controles.length,2);assert.equal(e.diana.length,2);assert.equal(e.corridas.length,1);assert.equal(e.mediciones.length,4);assert.equal(e.analisis.length,0);for(const m of e.mediciones){assert.equal(String(m.corridaId),resultado.corridaId);assert.equal(String(m.registroDiarioId),String(jornada._id));const c=e.ciclos.find(c=>c.nivelControl===m.nivelControl);assert.ok(c);assert.equal(m.claveEstadistica,c.claveEstadistica);assert.equal(m.lote,c.loteControl);assert.equal(String(m.cicloEstadisticoId),String(c._id));assert.equal(m.lote,m.nivelControl==='Nivel 1'?'CONTROL001':'CONTROL002');assert.equal(m.tipoMedicion,'inicial');assert.equal(m.estado,'valida');}});
 await prueba('diana independiente y resumen',async()=>{const e=await estado();const r=e.corridas[0].resumenDiana;assert.equal(r.dentroRango,2);assert.equal(r.debajoRango,1);assert.equal(r.encimaRango,1);assert.equal(r.estado,'fuera_rango');assert.ok(e.mediciones.every(m=>m.evaluacionDiana.valor===m.valor));});
 await prueba('jornada parcial y trazabilidad',async()=>{const e=await estado();assert.equal(e.jornada.totalRegistrados,1);assert.equal(e.jornada.estado,'abierto');const a=e.jornada.analitos.find(f=>String(f.analitoId)===String(ids.a));assert.equal(a.estado,'registrado');assert.equal(a.controles.length,2);assert.equal(String(a.corridaId),resultado.corridaId);assert.equal(a.registradoPor,uid);assert.equal(e.jornada.analitos.find(f=>String(f.analitoId)===String(ids.b)).estado,'pendiente');});
 await prueba('duplicado no modifica datos',async()=>{const antes=await estado();await assert.rejects(()=>capturar({datos:solicitud('a','ra'),uid}),e=>e.status===409);assert.deepEqual(await estado(),antes);});
 await prueba('diana incompleta revierte ciclo nuevo',async()=>{const antes=await estado();const datos=solicitud('b','rb');delete datos.controles[1].parametrosDiana;await assert.rejects(()=>capturar({datos,uid}));assert.deepEqual(await estado(),antes);});
 await prueba('segundo analito se registra independientemente',async()=>{const r=await capturar({datos:solicitud('b','rb'),uid});assert.equal(r.totalRegistrados,2);const e=await estado();assert.equal(e.corridas.length,2);assert.equal(e.mediciones.length,8);assert.equal(e.ciclos.length,4);assert.equal(e.diana.length,4);});
 }finally{try{if(limpiar&&mongoose.connection.name===base){for(const m of [Medicion,Corrida,Analisis,Parametro])await m.collection.deleteMany(filtro);await Jornada.deleteMany({departamentoId:ids.departamento,creadoPor:uid});for(const m of [Diana,Ciclo,Reactivo])await m.collection.deleteMany(filtro);await Analito.deleteMany({_id:{$in:[ids.a,ids.b]},creadoPor:uid});await Equipo.deleteOne({_id:ids.equipo,creadoPor:uid});await Departamento.deleteOne({_id:ids.departamento,creadoPor:uid});let n=0;for(const c of await mongoose.connection.db.listCollections({}, {nameOnly:true}).toArray())n+=await mongoose.connection.db.collection(c.name).countDocuments({});console.log('Documentos finales:',n);assert.equal(n,0);}}finally{await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}}
}
main().catch(e=>{console.error('Prueba detenida:',e.name,e.code??'');process.exitCode=1;});
