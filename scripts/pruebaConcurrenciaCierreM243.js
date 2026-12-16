require('dotenv').config({quiet:true});
const assert=require('node:assert/strict');
const mongoose=require('mongoose');
const {randomBytes}=require('node:crypto');
const {validarEntornoCCI_V2}=require('../config/entornoCCI_V2');
const Ubicacion=require('../models/ubicacion');
const Departamento=require('../models/departamento');
const Equipo=require('../models/equipo');
const Analito=require('../models/analito');
const Jornada=require('../models/registroDiario');
const Corrida=require('../models/corridaControl');
const Medicion=require('../models/medicion');
const Diana=require('../models/parametroDiana');
const Ciclo=require('../models/cicloEstadistico');
const Analisis=require('../models/analisis');
const Parametro=require('../models/parametroControl');
const Evento=require('../models/eventoMaterial');
const fechas=require('../utils/fechasLaboratorio');
const original=fechas.obtenerFechaLaboratorio;
const hoy=original();
const {AsyncLocalStorage}=require('node:async_hooks');
const contexto=new AsyncLocalStorage();
fechas.obtenerFechaLaboratorio=f=>f===undefined?(contexto.getStore()||hoy):original(f);
const {abrirRegistroDiario}=require('../services/registrosDiarios.service');
const {registrarCapturaTransaccional}=require('../services/capturaRegistroDiario.service');
const {finalizarMaterial}=require('../services/finalizacionMateriales.service');
const marca=randomBytes(8).toString('hex');
const uid=`prueba-fin-${marca}`;
const oid=()=>new mongoose.Types.ObjectId();
const ubicacionId=oid(),departamentoId=oid(),equipoId=oid(),analitoId=oid();
const filtro={departamentoId,analitoId};
let conectado=false,total=0,exitos=0,fallos=0;

async function prueba(nombre,fn){total++;try{await fn();exitos++;console.log('CORRECTO:',nombre);}catch(e){fallos++;console.error('ERROR:',nombre);throw e;}}
const {prepararCiclosDianaPorNivel}=require('../services/integracionDiana.service');
const dia=n=>new Date(Date.parse(hoy+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const b={referencia:'REF-PRUEBA',fechaCaducidad:dia(365)};
const material=n=>({control:{...b,lote:`CONTROL-${n}`,nivelControl:`Nivel ${n}`,minimo:90*n,media:100*n,maximo:110*n},calibrador:{...b,lote:`CAL-${n}`,valorAsignado:100*n},reactivo:{...b,lote:`REACT-${n}`}});
const jornada=f=>contexto.run(f,()=>abrirRegistroDiario(String(departamentoId),uid));
const captura=(j,f,n,q)=>contexto.run(f,()=>registrarCapturaTransaccional({uid,datos:{registroDiarioId:String(j._id),analitoId:String(analitoId),controles:[{nivelControl:`Nivel ${n}`,loteControl:`CONTROL-${n}`,cantidadMediciones:q}],materialesPorNivel:[material(n)],mediciones:Array.from({length:q},(_,i)=>({nivelControl:`Nivel ${n}`,numeroMedicion:i+1,valor:100*n+i}))}}));
const ciclo=n=>Ciclo.findOne({...filtro,nivelControl:`Nivel ${n}`,activo:true}).lean();
async function main(){
 assert.equal(process.argv.slice(2).join(' '),'--confirmar-cierre');
 const base=validarEntornoCCI_V2();assert.equal(base,'cci_v2_integracion_test');assert.ok(process.env.MONGODB_URI_CCI_V2);
 try{
 await mongoose.connect(process.env.MONGODB_URI_CCI_V2,{dbName:base,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000});assert.equal(mongoose.connection.name,base);conectado=true;
 await Ubicacion.create({_id:ubicacionId,nombre:`FIN ${marca}`,creadoPor:uid});
 await Departamento.create({_id:departamentoId,ubicacionId,nombre:`FIN ${marca}`,codigo:`D-${marca}`,creadoPor:uid});
 await Equipo.create({_id:equipoId,departamentoId,nombre:'Analizador ficticio',codigo:`E-${marca}`,numeroSerie:marca,modelo:'Prueba',marca:'Ficticia',ubicacion:'Pruebas',creadoPor:uid});
 await Analito.create({_id:analitoId,departamentoId,equipoId,nombre:`FIN ${marca}`,codigo:`FIN-${marca}`,unidadMedida:'mg/dL',nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'},{nivelControl:'Nivel 2',tipoNivel:'normal'}],medicionesPorNivel:2,versionConfiguracion:1,creadoPor:uid});

 const fechasPrueba=[dia(-5),dia(-4),dia(-3),dia(-2),dia(-1)];
 const jornadas=[];for(const f of fechasPrueba) jornadas.push(await jornada(f));
 await prueba('crear ciclos sin cantidad ni corridas',async()=>{
 const session=await mongoose.startSession();try{await session.withTransaction(()=>prepararCiclosDianaPorNivel({analitoId:String(analitoId),uid,session,sinDeDiana:true,controles:[1,2].map(n=>{const {nivelControl,minimo,media,maximo,fechaCaducidad}=material(n).control;return {nivelControl,loteControl:`CONTROL-${n}`,parametrosDiana:{nivelControl,minimo,media,maximo,fechaCaducidad}};})}));}finally{await session.endSession();}
 for(const n of [1,2])assert.equal((await ciclo(n)).cantidadMedicionesDiarias??null,null);
 assert.equal(await Corrida.countDocuments(filtro),0);
 });
 await captura(jornadas[0],fechasPrueba[0],1,2);
 await prueba('cierre confirmado antes de escritura concurrente de captura',async()=>{
 const id=(await ciclo(1))._id;
 const update=Ciclo.updateOne;
 let aviso,liberar,timer;
 const llegada=new Promise(r=>aviso=r), permiso=new Promise(r=>liberar=r);
 let interceptado=false;
 Ciclo.updateOne=async function(f,u,o){
 if(String(f._id)===String(id)&&!interceptado){interceptado=true;aviso();await permiso;}
 return update.call(this,f,u,o);
 };
 const intento=captura(jornadas[2],fechasPrueba[2],1,2).then(value=>({value}),error=>({error}));
 try{
 await Promise.race([llegada,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('No se alcanzo el bloqueo')),20000);})]);
 await contexto.run(fechasPrueba[1],()=>finalizarMaterial({jornadaId:String(jornadas[1]._id),analitoId:String(analitoId),nivelControl:'Nivel 1',material:'control',tipo:'lote',uid}));
 }finally{clearTimeout(timer);liberar();Ciclo.updateOne=update;await intento;}
 const resultado=await intento;
 assert.equal(resultado.error?.status,409);
 assert.equal((await Ciclo.findById(id).lean()).activo,false);
 assert.equal(await Corrida.countDocuments(filtro),1);
 assert.equal(await Medicion.countDocuments(filtro),2);
 assert.equal(await Evento.countDocuments({...filtro,tipo:'lote',nivelControl:'Nivel 1'}),1);
 const pendiente=await Jornada.findById(jornadas[2]._id).lean();
 assert.equal(pendiente.analitos.find(a=>String(a.analitoId)===String(analitoId)).estado,'pendiente');
 });
 }finally{try{if(conectado){for(const m of [Evento,Medicion,Corrida,Analisis,Parametro,Diana,Ciclo]){await m.collection.deleteMany(filtro);assert.equal(await m.countDocuments(filtro),0);}await Jornada.deleteMany({departamentoId,creadoPor:uid});await Analito.deleteOne({_id:analitoId,creadoPor:uid});await Equipo.deleteOne({_id:equipoId,creadoPor:uid});await Departamento.deleteOne({_id:departamentoId,creadoPor:uid});await Ubicacion.deleteOne({_id:ubicacionId,creadoPor:uid});console.log('Limpieza de datos propios completada');}}finally{fechas.obtenerFechaLaboratorio=original;await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}}
}
main().catch(e=>{console.error('Prueba detenida:',e.name,String(e.message).replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));process.exitCode=1;});
