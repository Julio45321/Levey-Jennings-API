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
let fecha=hoy;
fechas.obtenerFechaLaboratorio=f=>f===undefined?fecha:original(f);
const {abrirRegistroDiario}=require('../services/registrosDiarios.service');
const {registrarCapturaTransaccional}=require('../services/capturaRegistroDiario.service');
const {finalizarMaterial}=require('../services/finalizacionMateriales.service');
const marca=randomBytes(8).toString('hex');
const uid=`prueba-fin-${marca}`;
const oid=()=>new mongoose.Types.ObjectId();
const ubicacionId=oid(),departamentoId=oid(),equipoId=oid(),analitoId=oid();
const filtro={departamentoId,analitoId};
let conectado=false,total=0,exitos=0,fallos=0;
let solicitud,corrida,ciclos;
async function prueba(nombre,fn){total++;try{await fn();exitos++;console.log('CORRECTO:',nombre);}catch(e){fallos++;console.error('ERROR:',nombre);throw e;}}
const eventoFiltro=(nivelControl,material,tipo)=>({...filtro,nivelControl,material,tipo,corridaOrigenId:corrida._id});
const finalizar=(nivelControl,material,tipo)=>finalizarMaterial({...solicitud,nivelControl,material,tipo});
const ciclo=n=>Ciclo.findById(ciclos[n]).lean();
async function main(){
 assert.equal(process.argv.slice(2).join(' '),'--confirmar-materiales');
 const base=validarEntornoCCI_V2();assert.equal(base,'cci_v2_integracion_test');assert.ok(process.env.MONGODB_URI_CCI_V2);
 try{
 await mongoose.connect(process.env.MONGODB_URI_CCI_V2,{dbName:base,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000});assert.equal(mongoose.connection.name,base);conectado=true;
 const indices=await Evento.collection.listIndexes().toArray();assert.ok(indices.some(i=>i.name==='cci_v2_finalizacion_lote_unica'&&i.unique===true));
 await Ubicacion.create({_id:ubicacionId,nombre:`FIN ${marca}`,creadoPor:uid});
 await Departamento.create({_id:departamentoId,ubicacionId,nombre:`FIN ${marca}`,codigo:`D-${marca}`,creadoPor:uid});
 await Equipo.create({_id:equipoId,departamentoId,nombre:'Analizador ficticio',codigo:`E-${marca}`,numeroSerie:marca,modelo:'Prueba',marca:'Ficticia',ubicacion:'Pruebas',creadoPor:uid});
 await Analito.create({_id:analitoId,departamentoId,equipoId,nombre:`FIN ${marca}`,codigo:`FIN-${marca}`,unidadMedida:'mg/dL',nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'},{nivelControl:'Nivel 2',tipoNivel:'normal'}],medicionesPorNivel:2,versionConfiguracion:1,creadoPor:uid});
 await prueba('preparar corrida anterior y jornada vigente',async()=>{
 fecha=new Date(Date.parse(hoy+'T12:00:00Z')-86400000).toISOString().slice(0,10);
 const j=await abrirRegistroDiario(String(departamentoId),uid);
 const b={referencia:'REF-PRUEBA',fechaCaducidad:new Date(Date.parse(hoy+'T12:00:00Z')+365*86400000).toISOString().slice(0,10)};
 const r=await registrarCapturaTransaccional({uid,datos:{registroDiarioId:String(j._id),analitoId:String(analitoId),controles:[1,2].map(n=>({nivelControl:`Nivel ${n}`,loteControl:`CONTROL-${n}`,cantidadMediciones:1})),materialesPorNivel:[1,2].map(n=>({control:{...b,lote:`CONTROL-${n}`,nivelControl:`Nivel ${n}`,minimo:90*n,media:100*n,maximo:110*n},calibrador:{...b,lote:`CAL-${n}`,valorAsignado:100*n},reactivo:{...b,lote:`REACT-${n}`}})),mediciones:[1,2].map(n=>({nivelControl:`Nivel ${n}`,numeroMedicion:1,valor:101*n}))}});
 corrida=await Corrida.findById(r.corridaId).lean();assert.ok(corrida);
 ciclos=Object.fromEntries(corrida.controles.map(c=>[c.nivelControl,c.cicloEstadisticoId]));
 assert.equal((await ciclo('Nivel 1')).activo,true);assert.equal((await ciclo('Nivel 2')).activo,true);
 fecha=hoy;const vigente=await abrirRegistroDiario(String(departamentoId),uid);
 solicitud={jornadaId:String(vigente._id),analitoId:String(analitoId),uid};
 });
 await prueba('viales sucesivos conservan el ciclo y los materiales',async()=>{
 for(let i=0;i<2;i++){const e=await finalizar('Nivel 1','control','vial');assert.equal(e.anterior.control.lote,'CONTROL-1');assert.deepEqual(e.anterior,e.nuevo);}
 assert.equal(await Evento.countDocuments(eventoFiltro('Nivel 1','control','vial')),2);assert.equal((await ciclo('Nivel 1')).activo,true);
 });
 await prueba('reversion del cierre de ciclo y bloqueo de jornada',async()=>{
 const antes=await ciclo('Nivel 1');const j=await Jornada.findById(solicitud.jornadaId).lean();const guardar=Evento.prototype.save;let inyectado=false;
 Evento.prototype.save=async function(...args){if(String(this.analitoId)===String(analitoId)){inyectado=true;throw new Error('FALLO_FINALIZACION_M1');}return guardar.apply(this,args);};
 try{await assert.rejects(finalizar('Nivel 1','control','lote'),/FALLO_FINALIZACION_M1/);}finally{Evento.prototype.save=guardar;}
 assert.equal(inyectado,true);assert.deepEqual(await ciclo('Nivel 1'),antes);assert.deepEqual(await Jornada.findById(solicitud.jornadaId).lean(),j);assert.equal(await Evento.countDocuments(eventoFiltro('Nivel 1','control','lote')),0);
 });
 await prueba('reintento cierra exclusivamente el ciclo seleccionado',async()=>{const e=await finalizar('Nivel 1','control','lote');assert.equal(e.nuevo??null,null);const c=await ciclo('Nivel 1');assert.equal(c.activo,false);assert.equal(c.motivoCierre,'finalizacion_lote');assert.equal(c.cerradoPor,uid);assert.ok(c.fechaCierre instanceof Date);assert.equal((await ciclo('Nivel 2')).activo,true);assert.equal(await Evento.countDocuments(eventoFiltro('Nivel 1','control','lote')),1);});
 await prueba('finalizar calibrador conserva primer cierre',async()=>{await finalizar('Nivel 1','calibrador','lote');assert.equal(await Evento.countDocuments(eventoFiltro('Nivel 1','calibrador','lote')),1);assert.equal((await ciclo('Nivel 1')).activo,false);});
 await prueba('rechazar lote duplicado y vial posterior',async()=>{for(const tipo of ['lote','vial'])await assert.rejects(finalizar('Nivel 1','calibrador',tipo),e=>e.status===409);assert.equal(await Evento.countDocuments(eventoFiltro('Nivel 1','calibrador','lote')),1);});
 await prueba('solicitudes simultaneas de finalizacion de reactivo',async()=>{const r=await Promise.allSettled([finalizar('Nivel 1','reactivo','lote'),finalizar('Nivel 1','reactivo','lote')]);assert.equal(r.filter(x=>x.status==='fulfilled').length,1);const rechazo=r.find(x=>x.status==='rejected');assert.ok(rechazo.reason.status===409||rechazo.reason.code===11000);assert.equal(await Evento.countDocuments(eventoFiltro('Nivel 1','reactivo','lote')),1);assert.equal((await ciclo('Nivel 1')).activo,false);});
 await prueba('indice fisico rechaza duplicado directo',async()=>{const e=await Evento.findOne(eventoFiltro('Nivel 1','reactivo','lote')).lean();assert.ok(e);delete e._id;await assert.rejects(Evento.collection.insertOne(e),x=>x.code===11000);});
 await prueba('finalizacion independiente del segundo nivel',async()=>{await finalizar('Nivel 2','control','lote');assert.equal((await ciclo('Nivel 2')).activo,false);assert.equal(await Evento.countDocuments(eventoFiltro('Nivel 2','control','lote')),1);});
 }finally{try{if(conectado){for(const m of [Evento,Medicion,Corrida,Analisis,Parametro,Diana,Ciclo]){await m.collection.deleteMany(filtro);assert.equal(await m.countDocuments(filtro),0);}await Jornada.deleteMany({departamentoId,creadoPor:uid});await Analito.deleteOne({_id:analitoId,creadoPor:uid});await Equipo.deleteOne({_id:equipoId,creadoPor:uid});await Departamento.deleteOne({_id:departamentoId,creadoPor:uid});await Ubicacion.deleteOne({_id:ubicacionId,creadoPor:uid});console.log('Limpieza de datos propios completada');}}finally{fechas.obtenerFechaLaboratorio=original;await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}}
}
main().catch(e=>{console.error('Prueba detenida:',e.name,String(e.message).replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));process.exitCode=1;});
