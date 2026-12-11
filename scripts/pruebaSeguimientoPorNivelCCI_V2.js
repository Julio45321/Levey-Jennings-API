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
const fechas = require('../utils/fechasLaboratorio');
const fechaOriginal = fechas.obtenerFechaLaboratorio;
const hoy = fechaOriginal();
let fechaSimulada = hoy;
fechas.obtenerFechaLaboratorio = (fecha) => fecha === undefined ? fechaSimulada : fechaOriginal(fecha);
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
async function estado(){return {jornada:await Jornada.findById(jornada._id).lean(),ciclos:await Ciclo.find(filtro).sort({_id:1}).lean(),diana:await Diana.find(filtro).sort({_id:1}).lean(),corridas:await Corrida.find(filtro).sort({_id:1}).lean(),mediciones:await Medicion.find(filtro).sort({_id:1}).lean(),analisis:await Analisis.find(filtro).sort({_id:1}).lean(),parametros:await Parametro.find(filtro).sort({_id:1}).lean()};}
async function main(){
 if(process.argv.slice(2).join(' ')!=='--confirmar-seguimiento-por-nivel')throw new Error('Se requiere confirmacion explicita.');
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
 // simular fechas solo dentro de este proceso de prueba
 const fechaDia = desplazamiento => new Date(Date.parse(hoy+'T12:00:00Z')+desplazamiento*86400000).toISOString().slice(0,10);
 // la jornada creada inicialmente corresponde a hoy; las diez anteriores son independientes
 const datosDia = (i, primera=false) => {
   const d=solicitud('a','ra');
   if(!primera)for(const c of d.controles)delete c.parametrosDiana;
   const delta=[-1,0,1,0,1,-1,0,1,-1,0][i%10];
   d.mediciones=[99+delta,101+delta,198+2*delta,202+2*delta].map((valor,j)=>({nivelControl:`Nivel ${Math.floor(j/2)+1}`,numeroMedicion:j%2+1,valor}));
   return d;
 };
 await prueba('veinte mediciones validas por nivel en diez jornadas',async()=>{
   for(let i=0;i<10;i++){
     fechaSimulada=fechaDia(i-10);
     jornada=await abrirRegistroDiario(String(ids.departamento),uid);
     const r=await capturar({datos:datosDia(i,i===0),uid});assert.equal(r.tipoCorrida,'inicial');
   }
   const e=await estado();assert.equal(e.mediciones.length,40);assert.equal(e.corridas.length,10);assert.equal(e.analisis.length,2);
   for(const a of e.analisis){assert.equal(a.estado,'completo');assert.equal(a.totalMedicionesValidas,20);assert.ok(a.desviacionEstandar>0);}
   assert.equal(e.parametros.length,0);
 });
 fechaSimulada=hoy;jornada=await abrirRegistroDiario(String(ids.departamento),uid);
 let candidatos;
 await prueba('solicita confirmacion y no modifica datos',async()=>{
   const antes=await estado();await assert.rejects(()=>capturar({datos:datosDia(0),uid}),e=>{candidatos=e.candidatos;return e.status===409&&e.codigo==='CONFIRMAR_INICIO_SEGUIMIENTO';});
   assert.equal(candidatos.length,2);assert.deepEqual(await estado(),antes);
 });
 await prueba('confirmacion alterada no modifica datos',async()=>{
   const antes=await estado();const d=datosDia(0);d.confirmacionSeguimiento=candidatos.map(c=>({...c,media:c.media+1}));
   await assert.rejects(()=>capturar({datos:d,uid}),e=>e.codigo==='CONFIRMACION_SEGUIMIENTO_INVALIDA');assert.deepEqual(await estado(),antes);
 });
 await prueba('confirmacion activa parametros y registra seguimiento',async()=>{
   const d=datosDia(0);d.confirmacionSeguimiento=candidatos;resultado=await capturar({datos:d,uid});assert.equal(resultado.tipoCorrida,'seguimiento');assert.equal(resultado.seguimientoIniciado.length,2);
   const e=await estado();assert.equal(e.parametros.length,2);assert.ok(e.parametros.every(p=>p.activo&&p.estado==='validado'&&p.activadoPor===uid));assert.equal(e.mediciones.length,44);
 });
 await prueba('westgard z score y diana persistidos',async()=>{
   const r=await Corrida.findById(resultado.corridaId).lean();assert.ok(r.evaluacionWestgard);assert.ok(r.resumenDiana);const ms=await Medicion.find({corridaId:r._id}).lean();assert.equal(ms.length,4);
   for(const m of ms){assert.equal(m.tipoMedicion,'seguimiento');assert.ok(m.evaluacionDiana);assert.ok(m.parametrosUtilizados);const p=m.parametrosUtilizados;assert.ok(Math.abs(m.zScore-(m.valor-p.media)/p.desviacionEstandar)<1e-9);}
 });
 await prueba('seguimiento ordinario sin nueva confirmacion',async()=>{
   fechaSimulada=fechaDia(1);jornada=await abrirRegistroDiario(String(ids.departamento),uid);const r=await capturar({datos:datosDia(1),uid});assert.equal(r.tipoCorrida,'seguimiento');assert.equal(r.seguimientoIniciado.length,0);assert.equal(await Parametro.countDocuments(filtro),2);assert.equal(await Medicion.countDocuments(filtro),48);
 });
 await prueba('cambio de lote exclusivo del nivel uno y corrida mixta',async()=>{
   const antes=await estado();
   const bajo=antes.ciclos.find(c=>c.nivelControl==='Nivel 1'&&c.activo);
   const alto=antes.ciclos.find(c=>c.nivelControl==='Nivel 2'&&c.activo);
   assert.ok(bajo&&alto);
   fechaSimulada=fechaDia(2);jornada=await abrirRegistroDiario(String(ids.departamento),uid);
   const d=datosDia(2,true);d.controles[0].loteControl='CONTROL003';delete d.controles[1].parametrosDiana;
   const r=await capturar({datos:d,uid});assert.equal(r.tipoCorrida,'mixta');
   const e=await estado();assert.equal(e.ciclos.length,3);assert.equal(e.diana.length,3);
   const nuevo=e.ciclos.find(c=>c.nivelControl==='Nivel 1'&&c.activo);
   assert.equal(nuevo.loteControl,'CONTROL003');assert.equal(nuevo.numeroCiclo,2);assert.equal(String(nuevo.cicloAnteriorId),String(bajo._id));assert.notEqual(nuevo.claveEstadistica,bajo.claveEstadistica);
   assert.equal(e.ciclos.find(c=>String(c._id)===String(bajo._id)).activo,false);
   assert.deepEqual(e.ciclos.find(c=>String(c._id)===String(alto._id)),alto);
   const ms=await Medicion.find({corridaId:r.corridaId}).lean();assert.equal(ms.length,4);
   for(const m of ms){if(m.nivelControl==='Nivel 1'){assert.equal(m.claveEstadistica,nuevo.claveEstadistica);assert.equal(m.tipoMedicion,'inicial');assert.equal(m.zScore??null,null);}else{assert.equal(m.claveEstadistica,alto.claveEstadistica);assert.equal(m.tipoMedicion,'seguimiento');assert.ok(Number.isFinite(m.zScore));}}
   assert.equal(e.mediciones.length,52);assert.ok((await Corrida.findById(r.corridaId).lean()).evaluacionWestgard);
   for(const m of antes.mediciones)assert.deepEqual(e.mediciones.find(x=>String(x._id)===String(m._id)),m);
   assert.deepEqual(e.parametros.filter(p=>p.nivelControl==='Nivel 2'),antes.parametros.filter(p=>p.nivelControl==='Nivel 2'));
 });
 }finally{try{if(limpiar&&mongoose.connection.name===base){for(const m of [Medicion,Corrida,Analisis,Parametro])await m.collection.deleteMany(filtro);await Jornada.deleteMany({departamentoId:ids.departamento,creadoPor:uid});for(const m of [Diana,Ciclo,Reactivo])await m.collection.deleteMany(filtro);await Analito.deleteMany({_id:{$in:[ids.a,ids.b]},creadoPor:uid});await Equipo.deleteOne({_id:ids.equipo,creadoPor:uid});await Departamento.deleteOne({_id:ids.departamento,creadoPor:uid});let n=0;for(const c of await mongoose.connection.db.listCollections({}, {nameOnly:true}).toArray())n+=await mongoose.connection.db.collection(c.name).countDocuments({});console.log('Documentos finales:',n);assert.equal(n,0);}}finally{fechas.obtenerFechaLaboratorio=fechaOriginal;await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}}
}
main().catch(e=>{console.error('Prueba detenida:',e.name,e.code??'');process.exitCode=1;});
