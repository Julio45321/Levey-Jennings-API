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
function solicitud(a,r){return {registroDiarioId:String(jornada._id),analitoId:String(ids[a]),reactivoIds:[String(ids[r])],loteControl:'LOTE-PRUEBA',parametrosDiana:[{nivelControl:'Nivel 1',minimo:90,media:100,maximo:110,fechaCaducidad:caducidad},{nivelControl:'Nivel 2',minimo:180,media:200,maximo:220,fechaCaducidad:caducidad}],mediciones:[89,101,200,221].map((valor,i)=>({nivelControl:`Nivel ${Math.floor(i/2)+1}`,numeroMedicion:i%2+1,valor}))};}
async function estado(){return {jornada:await Jornada.findById(jornada._id).lean(),ciclos:await Ciclo.find(filtro).sort({_id:1}).lean(),diana:await Diana.find(filtro).sort({_id:1}).lean(),corridas:await Corrida.find(filtro).sort({_id:1}).lean(),mediciones:await Medicion.find(filtro).sort({_id:1}).lean(),analisis:await Analisis.find(filtro).sort({_id:1}).lean(),parametros:await Parametro.find(filtro).sort({_id:1}).lean()};}
async function main(){
 if(process.argv.slice(2).join(' ')!=='--confirmar-mixta-cci-v2')throw new Error('Se requiere confirmacion explicita.');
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
   if(!primera)d.parametrosDiana=[];
   const delta=[-1,0,1,0,1,-1,0,1,-1,0][i%10];
   d.mediciones=[99+delta,101+delta,198+2*delta,202+2*delta].map((valor,j)=>({nivelControl:`Nivel ${Math.floor(j/2)+1}`,numeroMedicion:j%2+1,valor}));
   return d;
 };
 await prueba('preparar historial de nueve jornadas y nivel uno completo',async()=>{
   for(let i=0;i<9;i++){
     fechaSimulada=fechaDia(i-10);jornada=await abrirRegistroDiario(String(ids.departamento),uid);
     await capturar({datos:datosDia(i,i===0),uid});
   }
   // preparar una corrida historica parcial como fixture, no mediante la captura diaria
   fechaSimulada=fechaDia(-1);
   const anterior=await Corrida.findOne(filtro).sort({fechaCorrida:-1}).lean();
   const originales=await Medicion.find({corridaId:anterior._id,nivelControl:'Nivel 1'}).sort({numeroMedicion:1}).lean();
   assert.equal(originales.length,2);
   const session=await mongoose.startSession();
   try{await session.withTransaction(async()=>{
     const identidad=Object.fromEntries(['departamentoId','analitoId','equipoId','cicloEstadisticoId','claveEstadistica','versionConfiguracion','lote','prueba','equipo'].map(k=>[k,anterior[k]]));
     const fecha=new Date(fechaSimulada+'T12:00:00Z');
     const corrida={...identidad,_id:new mongoose.Types.ObjectId(),fechaCorrida:fecha,N:2,tipoCorrida:'inicial',medicionesPorNivel:2,niveles:anterior.niveles.filter(n=>n.nombre==='Nivel 1')};
     const ms=originales.map((m,i)=>({...identidad,_id:new mongoose.Types.ObjectId(),corridaId:corrida._id,fecha,nivelControl:'Nivel 1',numeroMedicion:i+1,ordenAnalitico:i+1,valor:m.valor,tipoMedicion:'inicial',estado:'valida'}));
     const {prepararTrazabilidadDiana}=require('../services/trazabilidadDiana.service');
     const d=await prepararTrazabilidadDiana({corrida,mediciones:ms,session});
     await new Corrida({...corrida,resumenDiana:d.resumenDiana}).save({session});
     for(const m of ms)await new Medicion({...m,evaluacionDiana:d.evaluaciones.find(e=>e.medicionId===String(m._id)).evaluacionDiana}).save({session});
     await require('../services/grubbs.service').crearAnalisisGrubbsAutomatico({...identidad,nivelControl:'Nivel 1',session});
   });}finally{await session.endSession();}
   const e=await estado();assert.equal(e.mediciones.length,38);assert.equal(e.analisis.length,1);assert.equal(e.analisis[0].estado,'completo');assert.equal(e.analisis[0].nivelControl,'Nivel 1');
 });
 fechaSimulada=hoy;jornada=await abrirRegistroDiario(String(ids.departamento),uid);
 let candidatos;
 await prueba('confirmacion exclusiva del nivel uno sin escrituras',async()=>{
   const antes=await estado();await assert.rejects(()=>capturar({datos:datosDia(0),uid}),e=>{candidatos=e.candidatos;return e.codigo==='CONFIRMAR_INICIO_SEGUIMIENTO';});assert.equal(candidatos.length,1);assert.equal(candidatos[0].nivelControl,'Nivel 1');assert.deepEqual(await estado(),antes);
 });
 await prueba('captura mixta y evaluaciones independientes',async()=>{
   const d=datosDia(0);d.confirmacionSeguimiento=candidatos;resultado=await capturar({datos:d,uid});assert.equal(resultado.tipoCorrida,'mixta');assert.equal(resultado.seguimientoIniciado.length,1);
   const r=await Corrida.findById(resultado.corridaId).lean();assert.ok(r.evaluacionWestgard);assert.equal(r.resumenDiana.totalMediciones,4);
   const ms=await Medicion.find({corridaId:r._id}).lean();assert.equal(ms.length,4);
   for(const m of ms){assert.ok(m.evaluacionDiana);if(m.nivelControl==='Nivel 1'){assert.equal(m.tipoMedicion,'seguimiento');assert.ok(m.parametrosUtilizados);assert.ok(Number.isFinite(m.zScore));}else{assert.equal(m.tipoMedicion,'inicial');assert.equal(m.zScore??null,null);assert.equal(m.parametrosUtilizados??null,null);}}
   const e=await estado();assert.equal(e.parametros.length,1);assert.equal(e.analisis.length,2);assert.ok(e.analisis.every(a=>a.estado==='completo'));assert.equal(e.jornada.totalRegistrados,1);
 });
 }finally{try{if(limpiar&&mongoose.connection.name===base){for(const m of [Medicion,Corrida,Analisis,Parametro])await m.deleteMany(filtro);await Jornada.deleteMany({departamentoId:ids.departamento,creadoPor:uid});for(const m of [Diana,Ciclo,Reactivo])await m.deleteMany({...filtro,creadoPor:uid});await Analito.deleteMany({_id:{$in:[ids.a,ids.b]},creadoPor:uid});await Equipo.deleteOne({_id:ids.equipo,creadoPor:uid});await Departamento.deleteOne({_id:ids.departamento,creadoPor:uid});let n=0;for(const c of await mongoose.connection.db.listCollections({}, {nameOnly:true}).toArray())n+=await mongoose.connection.db.collection(c.name).countDocuments({});console.log('Documentos finales:',n);assert.equal(n,0);}}finally{fechas.obtenerFechaLaboratorio=fechaOriginal;await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}}
}
main().catch(e=>{console.error('Prueba detenida:',e.name,e.code??'');process.exitCode=1;});
