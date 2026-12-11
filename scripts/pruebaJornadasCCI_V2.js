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
const { abrirRegistroDiario, consultarRegistroDiario, cerrarRegistroDiario } = require('../services/registrosDiarios.service');
const { registrarCapturaTransaccional: capturar } = require('../services/capturaRegistroDiario.service');
const ids = Object.fromEntries(['ubicacion','departamento','equipo','a','b','ra','rb'].map(k=>[k,new mongoose.Types.ObjectId()]));
const marca = randomBytes(6).toString('hex').toUpperCase();
const uid = `prueba-captura-${marca}`;
const filtro = {analitoId:{$in:[ids.a,ids.b]}};
const caducidad = new Date(Date.now()+365*86400000).toISOString().slice(0,10);
let total=0, exitos=0, fallos=0, limpiar=false, jornada, resultado;
async function prueba(nombre,fn){total++;try{await fn();exitos++;console.log('CORRECTO:',nombre);}catch(e){fallos++;console.error('ERROR:',nombre,e.name,e.message?.replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));throw e;}}
function solicitud(a,r){return {registroDiarioId:String(jornada._id),analitoId:String(ids[a]),reactivoIds:[String(ids[r])],loteControl:'LOTE-PRUEBA',parametrosDiana:[{nivelControl:'Nivel 1',minimo:90,media:100,maximo:110,fechaCaducidad:caducidad},{nivelControl:'Nivel 2',minimo:180,media:200,maximo:220,fechaCaducidad:caducidad}],mediciones:[89,101,200,221].map((valor,i)=>({nivelControl:`Nivel ${Math.floor(i/2)+1}`,numeroMedicion:i%2+1,valor}))};}
async function estado(){return {jornada:await Jornada.findById(jornada._id).lean(),ciclos:await Ciclo.find(filtro).sort({_id:1}).lean(),diana:await Diana.find(filtro).sort({_id:1}).lean(),corridas:await Corrida.find(filtro).sort({_id:1}).lean(),mediciones:await Medicion.find(filtro).sort({_id:1}).lean(),analisis:await Analisis.find(filtro).sort({_id:1}).lean(),parametros:await Parametro.find(filtro).sort({_id:1}).lean()};}
async function main(){
 if(process.argv.slice(2).join(' ')!=='--confirmar-jornadas-cci-v2')throw new Error('Se requiere confirmacion explicita.');
 const base=validarEntornoCCI_V2();assert.equal(base,'cci_v2_integracion_test');assert.ok(process.env.MONGODB_URI_CCI_V2);
 try{
 await mongoose.connect(process.env.MONGODB_URI_CCI_V2,{dbName:base,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000});assert.equal(mongoose.connection.name,base);
 const existentes=await Promise.all([Ubicacion,Departamento,Equipo,Analito,Reactivo,Jornada,Ciclo,Diana,Corrida,Medicion,Analisis,Parametro].map(async m=>({m,ids:(await m.find({}, {_id:1}).lean()).map(d=>d._id)})));
 limpiar=true;
 await prueba('catalogos ficticios y jornada de dos analitos',async()=>{
 await Ubicacion.create({_id:ids.ubicacion,nombre:`Prueba ${marca}`,creadoPor:uid});
 await Departamento.create({_id:ids.departamento,ubicacionId:ids.ubicacion,nombre:`Quimica Clinica ${marca}`,codigo:`D-${marca}`,creadoPor:uid});
 await Equipo.create({_id:ids.equipo,departamentoId:ids.departamento,nombre:'Analizador ficticio',codigo:`E-${marca}`,numeroSerie:marca,modelo:'Prueba',marca:'Ficticia',ubicacion:'Pruebas',creadoPor:uid});
 for(const [a,r] of [['a','ra'],['b','rb']]){await Analito.create({_id:ids[a],departamentoId:ids.departamento,equipoId:ids.equipo,nombre:`Analito ${a}`,codigo:`A-${a.toUpperCase()}-${marca}`,unidadMedida:'mg/dL',nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'},{nivelControl:'Nivel 2',tipoNivel:'normal'}],medicionesPorNivel:2,versionConfiguracion:1,creadoPor:uid});await Reactivo.create({_id:ids[r],analitoId:ids[a],nombre:'Reactivo ficticio',codigoReactivo:`R-${marca}`,fechaCaducidad:new Date(caducidad+'T12:00:00Z'),activo:true,fechaActivacion:new Date(),creadoPor:uid});}
 jornada=await abrirRegistroDiario(String(ids.departamento),uid);assert.equal(jornada.analitos.length,2);assert.equal(jornada.totalRegistrados,0);
 });
 const id = () => String(jornada._id);
 const cerrar = () => cerrarRegistroDiario(id(),uid);
 const siguiente = n => new Date(Date.parse(hoy+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
 let anterior, evidencia, corridaAnterior;
 await prueba('recuperacion sin duplicados',async()=>{
   const otra=await abrirRegistroDiario(String(ids.departamento),uid);
   assert.equal(String(otra._id),id());assert.equal(await Jornada.countDocuments({departamentoId:ids.departamento}),1);
 });
 await prueba('rechazo de cierre vacio',async()=>{
   const antes=await estado();await assert.rejects(cerrar,e=>e.status===409);assert.deepEqual(await estado(),antes);
 });
 await prueba('captura independiente',async()=>{
   resultado=await capturar({datos:solicitud('a','ra'),uid});assert.equal(resultado.totalRegistrados,1);
   evidencia=await estado();corridaAnterior=resultado.corridaId;
 });
 await prueba('cierre parcial',async()=>{
   anterior=await cerrar();assert.equal(anterior.estado,'cerrado');assert.equal(anterior.totalRegistrados,1);assert.equal(anterior.cerradoPor,uid);assert.ok(anterior.fechaCierre);
   assert.equal(anterior.analitos.filter(a=>a.estado==='pendiente').length,1);
 });
 await prueba('conservacion y consulta historica',async()=>{
   const e=await estado();for(const k of ['ciclos','diana','corridas','mediciones','analisis','parametros'])assert.deepEqual(e[k],evidencia[k]);
   assert.deepEqual(e.jornada.analitos,evidencia.jornada.analitos);
   const consulta=await consultarRegistroDiario(String(ids.departamento),hoy);assert.equal(String(consulta._id),id());assert.equal(consulta.estado,'cerrado');
 });
 await prueba('captura posterior al cierre rechazada',async()=>{
   const antes=await estado();await assert.rejects(()=>capturar({datos:solicitud('b','rb'),uid}),e=>e.status===409);assert.deepEqual(await estado(),antes);
 });
 await prueba('segundo cierre rechazado y apertura no reabre',async()=>{
   const antes=await estado();await assert.rejects(cerrar,e=>e.status===409);const otra=await abrirRegistroDiario(String(ids.departamento),uid);assert.equal(otra.estado,'cerrado');assert.deepEqual(await estado(),antes);
 });
 await prueba('siguiente jornada independiente',async()=>{
   fechaSimulada=siguiente(1);jornada=await abrirRegistroDiario(String(ids.departamento),uid);assert.notEqual(id(),String(anterior._id));assert.equal(jornada.totalRegistrados,0);assert.equal(jornada.estado,'abierto');
 });
 await prueba('cambio de lote entre jornadas',async()=>{
   const d=solicitud('a','ra');d.loteControl='LOTE-NUEVO';const r=await capturar({datos:d,uid});assert.equal(r.tipoCorrida,'inicial');
   const ciclos=await Ciclo.find({analitoId:ids.a}).sort({numeroCiclo:1}).lean();assert.equal(ciclos.length,2);assert.equal(ciclos[0].activo,false);assert.equal(ciclos[1].activo,true);assert.equal(ciclos[1].loteControl,'LOTE-NUEVO');
   assert.deepEqual(await Medicion.find({corridaId:corridaAnterior}).sort({_id:1}).lean(),evidencia.mediciones);
   assert.equal(await Medicion.countDocuments({cicloEstadisticoId:ciclos[1]._id}),4);
 });
 await prueba('cierre completo',async()=>{
   await capturar({datos:solicitud('b','rb'),uid});const r=await cerrar();assert.equal(r.estado,'cerrado');assert.equal(r.totalRegistrados,2);assert.ok(r.analitos.every(a=>a.estado==='registrado'));
 });
 await prueba('concurrencia entre captura y cierre',async()=>{
   fechaSimulada=siguiente(2);jornada=await abrirRegistroDiario(String(ids.departamento),uid);
   const a=solicitud('a','ra');a.loteControl='LOTE-NUEVO';a.parametrosDiana=[];await capturar({datos:a,uid});
   const b=solicitud('b','rb');b.parametrosDiana=[];
   const [captura,cierre]=await Promise.allSettled([capturar({datos:b,uid}),cerrar()]);
   const e=await Jornada.findById(jornada._id).lean();assert.ok(captura.status==='fulfilled'||cierre.status==='fulfilled');
   if(cierre.status==='fulfilled')assert.equal(e.estado,'cerrado');else {assert.equal(cierre.reason.status,409);assert.equal(e.estado,'abierto');await cerrar();}
   const fila=e.analitos.find(x=>String(x.analitoId)===String(ids.b));
   const corridas=await Corrida.find({registroDiarioId:jornada._id,analitoId:ids.b}).lean();
   if(captura.status==='fulfilled'){assert.equal(fila.estado,'registrado');assert.equal(corridas.length,1);assert.equal(await Medicion.countDocuments({corridaId:corridas[0]._id}),4);}else{assert.equal(captura.reason.status,409);assert.equal(fila.estado,'pendiente');assert.equal(corridas.length,0);assert.equal(await Medicion.countDocuments({registroDiarioId:jornada._id,analitoId:ids.b}),0);}
   assert.equal((await Jornada.findById(jornada._id).lean()).estado,'cerrado');
 });
 }finally{try{if(limpiar&&mongoose.connection.name===base){for(const m of [Medicion,Corrida,Analisis,Parametro])await m.collection.deleteMany(filtro);await Jornada.deleteMany({departamentoId:ids.departamento,creadoPor:uid});for(const m of [Diana,Ciclo,Reactivo])await m.collection.deleteMany(filtro);await Analito.deleteMany({_id:{$in:[ids.a,ids.b]},creadoPor:uid});await Equipo.deleteOne({_id:ids.equipo,creadoPor:uid});await Departamento.deleteOne({_id:ids.departamento,creadoPor:uid});await Ubicacion.deleteOne({_id:ids.ubicacion,creadoPor:uid});for(const m of [Medicion,Corrida,Analisis,Parametro,Diana,Ciclo,Reactivo])assert.equal(await m.countDocuments(filtro),0);assert.equal(await Jornada.countDocuments({departamentoId:ids.departamento}),0);for(const [m,keys] of [[Ubicacion,['ubicacion']],[Departamento,['departamento']],[Equipo,['equipo']],[Analito,['a','b']]])assert.equal(await m.countDocuments({_id:{$in:keys.map(k=>ids[k])}}),0);for(const {m,ids:previos} of existentes)assert.equal(await m.countDocuments({_id:{$in:previos}}),previos.length);console.log('Limpieza propia y conservacion de registros anteriores verificadas');}}finally{fechas.obtenerFechaLaboratorio=fechaOriginal;await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}}
}
main().catch(e=>{console.error('Prueba detenida:',e.name,e.code??'',String(e.message).replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));process.exitCode=1;});