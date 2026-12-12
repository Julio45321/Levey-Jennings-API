require('dotenv').config();
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { randomBytes } = require('node:crypto');
const { validarEntornoCCI_V2 } = require('../config/entornoCCI_V2');
const Ubicacion = require('../models/ubicacion');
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
const fechas = require('../utils/fechasLaboratorio');
const fechaOriginal = fechas.obtenerFechaLaboratorio;
const hoy = fechaOriginal();
let fechaSimulada = hoy;
fechas.obtenerFechaLaboratorio = (fecha) => fecha === undefined ? fechaSimulada : fechaOriginal(fecha);
const { abrirRegistroDiario } = require('../services/registrosDiarios.service');
const { registrarCapturaTransaccional: capturar } = require('../services/capturaRegistroDiario.service');
const ids = Object.fromEntries(['ubicacion','departamento','equipo','a','b','ra','rb'].map(k=>[k,new mongoose.Types.ObjectId()]));
const marca = randomBytes(6).toString('hex').toUpperCase();
const uid = `prueba-captura-${marca}`;
const filtro = {analitoId:{$in:[ids.a,ids.b]}};
const caducidad = new Date(Date.now()+365*86400000).toISOString().slice(0,10);
let total=0, exitos=0, fallos=0, limpiar=false, jornada, resultado;
async function prueba(nombre,fn){total++;try{await fn();exitos++;console.log('CORRECTO:',nombre);}catch(e){fallos++;console.error('ERROR:',nombre,e.name,e.message?.replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));throw e;}}
function solicitud(niveles, i, nuevos=[]){
 const delta=[-1,0,1,0,1,-1,0,1,-1,0][i%10];
 return {registroDiarioId:String(jornada._id),analitoId:String(ids.a),reactivoIds:[String(ids.ra)],controles:niveles.map(n=>({nivelControl:`Nivel ${n}`,cantidadMediciones:2,loteControl:`CONTROL00${n}`, ...(nuevos.includes(n)?{parametrosDiana:{nivelControl:`Nivel ${n}`,minimo:n*90,media:n*100,maximo:n*110,fechaCaducidad:caducidad,...(n===1?{desviacionEstandarDiana:2}:{})}}:{})})),mediciones:niveles.flatMap(n=>[n*100-n+delta,n*100+n+delta].map((valor,j)=>({nivelControl:`Nivel ${n}`,numeroMedicion:j+1,valor})))};
}
async function estado(){return {jornada:await Jornada.findById(jornada._id).lean(),ciclos:await Ciclo.find(filtro).sort({_id:1}).lean(),diana:await Diana.find(filtro).sort({_id:1}).lean(),corridas:await Corrida.find(filtro).sort({_id:1}).lean(),mediciones:await Medicion.find(filtro).sort({_id:1}).lean(),analisis:await Analisis.find(filtro).sort({_id:1}).lean(),parametros:await Parametro.find(filtro).sort({_id:1}).lean()};}
async function main(){
 if(process.argv.slice(2).join(' ')!=='--confirmar-persistencia-de-diana')throw new Error('Se requiere confirmacion explicita.');
 const base=validarEntornoCCI_V2();assert.equal(base,'cci_v2_integracion_test');assert.ok(process.env.MONGODB_URI_CCI_V2);
 try{
 await mongoose.connect(process.env.MONGODB_URI_CCI_V2,{dbName:base,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000});assert.equal(mongoose.connection.name,base);
 const existentes=await Promise.all([Ubicacion,Departamento,Equipo,Analito,Jornada].map(async m=>({m,ids:(await m.find({}, {_id:1}).lean()).map(d=>d._id)})));
 limpiar=true;
 await prueba('catalogos ficticios y jornada de dos analitos',async()=>{
 await Ubicacion.create({_id:ids.ubicacion,nombre:`Prueba ${marca}`,creadoPor:uid});
 await Departamento.create({_id:ids.departamento,ubicacionId:ids.ubicacion,nombre:`Quimica Clinica ${marca}`,codigo:`D-${marca}`,creadoPor:uid});
 await Equipo.create({_id:ids.equipo,departamentoId:ids.departamento,nombre:'Analizador ficticio',codigo:`E-${marca}`,numeroSerie:marca,modelo:'Prueba',marca:'Ficticia',ubicacion:'Pruebas',creadoPor:uid});
 for(const [a,r] of [['a','ra'],['b','rb']]){await Analito.create({_id:ids[a],departamentoId:ids.departamento,equipoId:ids.equipo,nombre:`Analito ${a}`,codigo:`A-${a.toUpperCase()}-${marca}`,unidadMedida:'mg/dL',nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'},{nivelControl:'Nivel 2',tipoNivel:'normal'}],medicionesPorNivel:2,versionConfiguracion:1,creadoPor:uid});await Reactivo.create({_id:ids[r],analitoId:ids[a],nombre:'Reactivo ficticio',codigoReactivo:`R-${marca}`,fechaCaducidad:new Date(caducidad+'T12:00:00Z'),activo:true,fechaActivacion:new Date(),creadoPor:uid});}
 jornada=await abrirRegistroDiario(String(ids.departamento),uid);assert.equal(jornada.analitos.length,2);assert.equal(jornada.totalRegistrados,0);
 });
 // simular fechas solo dentro del proceso de prueba
 const fechaDia = d => new Date(Date.parse(hoy+'T12:00:00Z')+d*86400000).toISOString().slice(0,10);
 async function dia(d){fechaSimulada=fechaDia(d);jornada=await abrirRegistroDiario(String(ids.departamento),uid);}
 let original;
 await prueba('guardar de diana y nivel historico sin de',async()=>{
   await dia(-2); const d=solicitud([1,3],0,[1,3]);
   await capturar({datos:d,uid}); original=await estado();
   assert.equal(original.diana.length,2);
   assert.equal(original.diana.find(p=>p.nivelControl==='Nivel 1').desviacionEstandarDiana,2);
   assert.equal(original.diana.find(p=>p.nivelControl==='Nivel 3').desviacionEstandarDiana,undefined);
 });
 await prueba('copia historica de de en mediciones',async()=>{
   assert.equal(original.mediciones.length,4);
   for(const m of original.mediciones) assert.equal(m.evaluacionDiana.desviacionEstandarDiana,m.nivelControl==='Nivel 1'?2:undefined);
 });
 await prueba('recuperacion automatica del mismo lote',async()=>{
   await dia(-1); await capturar({datos:solicitud([1,3],1),uid});
   const e=await estado(); assert.equal(e.diana.length,2); assert.equal(e.mediciones.length,8);
   for(const m of e.mediciones) assert.equal(m.evaluacionDiana.desviacionEstandarDiana,m.nivelControl==='Nivel 1'?2:undefined);
 });
 await prueba('proteccion de de y copia historica',async()=>{
   const p=original.diana.find(p=>p.nivelControl==='Nivel 1');
   const m=original.mediciones.find(m=>m.nivelControl==='Nivel 1');
   await assert.rejects(()=>Diana.updateOne({_id:p._id},{$set:{desviacionEstandarDiana:99}}),e=>e.codigo==='TRAZABILIDAD_DIANA_INMUTABLE');
   await assert.rejects(()=>Medicion.updateOne({_id:m._id},{$set:{'evaluacionDiana.desviacionEstandarDiana':99}}),e=>e.codigo==='TRAZABILIDAD_DIANA_INMUTABLE');
 });
 await prueba('rechazar sustitucion de parametros vigentes',async()=>{
   await dia(0); const antes=await estado();
   const d=solicitud([1],0,[1]); d.controles[0].parametrosDiana.desviacionEstandarDiana=99;
   await assert.rejects(()=>capturar({datos:d,uid})); assert.deepEqual(await estado(),antes);
 });
 await prueba('nuevo lote con de independiente conserva historial',async()=>{
   const antes=await estado(); const d=solicitud([1,3],0,[1,3]);
   for(const c of d.controles){c.loteControl+='-NUEVO'; c.parametrosDiana.desviacionEstandarDiana=c.nivelControl==='Nivel 1'?3:6;}
   await capturar({datos:d,uid}); const e=await estado(); assert.equal(e.diana.length,4);
   // identificar referencias vigentes por ciclo activo, no solo por el indicador diana
   const activos=e.ciclos.filter(c=>c.activo);
   assert.equal(activos.length,2,'cantidad de ciclos activos');
   for(const nivel of ['Nivel 1','Nivel 3']){
     const ciclo=activos.find(c=>c.nivelControl===nivel);
     assert.ok(ciclo,`ciclo activo ${nivel}`);
     assert.ok(ciclo.loteControl.endsWith('-NUEVO'));
     const referencias=e.diana.filter(p=>String(p.cicloEstadisticoId)===String(ciclo._id)&&p.activo);
     assert.equal(referencias.length,1);
     const de=nivel==='Nivel 1'?3:6;
     assert.equal(referencias[0].desviacionEstandarDiana,de,`de nueva ${nivel}`);
     const nuevas=e.mediciones.filter(m=>String(m.cicloEstadisticoId)===String(ciclo._id));
     assert.equal(nuevas.length,2);
     for(const m of nuevas) assert.equal(m.evaluacionDiana.desviacionEstandarDiana,de);
   }
   for(const c of antes.ciclos){const anterior=e.ciclos.find(x=>String(x._id)===String(c._id));assert.ok(anterior);assert.equal(anterior.activo,false);}

   for(const m of antes.mediciones) assert.deepEqual(e.mediciones.find(x=>String(x._id)===String(m._id)),m);
   for(const p of antes.diana) assert.equal(e.diana.find(x=>String(x._id)===String(p._id)).desviacionEstandarDiana,p.desviacionEstandarDiana);
 });
 await prueba('conservar catalogos y jornadas anteriores',async()=>{for(const {m,ids} of existentes)assert.equal(await m.countDocuments({_id:{$in:ids}}),ids.length);});
 }finally{try{if(limpiar&&mongoose.connection.name===base){for(const m of [Medicion,Corrida,Analisis,Parametro])await m.collection.deleteMany(filtro);await Jornada.deleteMany({departamentoId:ids.departamento,creadoPor:uid});for(const m of [Diana,Ciclo,Reactivo])await m.collection.deleteMany(filtro);await Analito.deleteMany({_id:{$in:[ids.a,ids.b]},creadoPor:uid});await Equipo.deleteOne({_id:ids.equipo,creadoPor:uid});await Departamento.deleteOne({_id:ids.departamento,creadoPor:uid});await Ubicacion.deleteOne({_id:ids.ubicacion,creadoPor:uid});for(const m of [Medicion,Corrida,Analisis,Parametro,Diana,Ciclo,Reactivo])assert.equal(await m.countDocuments(filtro),0);assert.equal(await Jornada.countDocuments({departamentoId:ids.departamento}),0);console.log('Limpieza de datos propios completada');}}finally{fechas.obtenerFechaLaboratorio=fechaOriginal;await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}}
}
main().catch(e=>{console.error('Prueba detenida:',e.name,e.code??'',String(e.message).replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));process.exitCode=1;});
