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
const uid=`prueba-cierre-${marca}`;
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
 let idAnalisis;
 await prueba('grubbs pendiente se interrumpe al finalizar reactivo',async()=>{
 const antes=await ciclo('Nivel 1');
 const analisis=await Analisis.create({...filtro,equipoId,cicloEstadisticoId:antes._id,claveEstadistica:antes.claveEstadistica,versionConfiguracion:antes.versionConfiguracion,prueba:`FIN ${marca}`,equipo:'Analizador ficticio',nivelControl:'Nivel 1',lote:'CONTROL-1',estado:'pendiente_revision',mediciones:[{fecha:new Date(),valor:101}],totalMediciones:1});
 idAnalisis=analisis._id;
 await finalizar('Nivel 1','reactivo','lote');
 const posterior=await Analisis.findById(idAnalisis).lean();
 assert.equal(posterior.estado,'interrumpido');assert.equal(posterior.interrupcion.estadoAnterior,'pendiente_revision');assert.equal(posterior.interrupcion.material,'reactivo');assert.equal(posterior.interrupcion.responsable,uid);assert.deepEqual(posterior.mediciones,analisis.toObject().mediciones);
 assert.equal((await ciclo('Nivel 1')).activo,false);assert.equal((await ciclo('Nivel 2')).activo,true);
 });
 await prueba('finalizar segundo lote conserva primer cierre',async()=>{
 const antes=await ciclo('Nivel 1');await finalizar('Nivel 1','calibrador','lote');assert.deepEqual(await ciclo('Nivel 1'),antes);
 });
 const b={referencia:'REF-PRUEBA',fechaCaducidad:new Date(Date.parse(hoy+'T12:00:00Z')+365*86400000).toISOString().slice(0,10)};
 const captura=(lote,nuevo=false)=>({registroDiarioId:solicitud.jornadaId,analitoId:String(analitoId),controles:[1,2].map(n=>({nivelControl:`Nivel ${n}`,loteControl:n===1?lote:'CONTROL-2',cantidadMediciones:1})),materialesPorNivel:[1,2].map(n=>({control:{...b,lote:n===1?lote:'CONTROL-2',nivelControl:`Nivel ${n}`,minimo:90*n,media:100*n,maximo:110*n},calibrador:{...b,lote:n===1&&nuevo?"CAL-NUEVO-1":`CAL-${n}`,valorAsignado:100*n},reactivo:{...b,lote:n===1&&nuevo?"REACT-NUEVO-1":`REACT-${n}`}})),mediciones:[1,2].map(n=>({nivelControl:`Nivel ${n}`,numeroMedicion:1,valor:101*n}))});
 await prueba('rechazar captura con lote finalizado',async()=>{
 const j=await Jornada.findById(solicitud.jornadaId).lean();
 await assert.rejects(registrarCapturaTransaccional({uid,datos:captura('CONTROL-1')}),e=>e.status===409);
 assert.deepEqual(await Jornada.findById(solicitud.jornadaId).lean(),j);
 assert.equal(await Corrida.countDocuments(filtro),1);
 });
 await prueba('nuevo lote abre ciclo y conserva el otro nivel e historial',async()=>{
 const anterior=await ciclo('Nivel 1');const otro=await ciclo('Nivel 2');
 const r=await registrarCapturaTransaccional({uid,datos:captura('CONTROL-1',true)});
 const c=await Corrida.findById(r.corridaId).lean();assert.ok(c);
 const n1=c.controles.find(x=>x.nivelControl==='Nivel 1');const n2=c.controles.find(x=>x.nivelControl==='Nivel 2');
 const nuevo=await Ciclo.findById(n1.cicloEstadisticoId).lean();assert.ok(nuevo);assert.equal(nuevo.activo,true);assert.equal(nuevo.loteControl,'CONTROL-1');assert.equal(nuevo.numeroCiclo,anterior.numeroCiclo+1);assert.equal(String(nuevo.cicloAnteriorId),String(anterior._id));
 assert.equal(String(n2.cicloEstadisticoId),String(otro._id));assert.equal((await ciclo('Nivel 2')).activo,true);
 assert.deepEqual(await ciclo('Nivel 1'),anterior);assert.deepEqual(await Corrida.findById(corrida._id).lean(),corrida);assert.equal(await Evento.countDocuments(eventoFiltro('Nivel 1','reactivo','lote')),1);
 });
 }finally{try{if(conectado){for(const m of [Evento,Medicion,Corrida,Analisis,Parametro,Diana,Ciclo]){await m.collection.deleteMany(filtro);assert.equal(await m.countDocuments(filtro),0);}await Jornada.deleteMany({departamentoId,creadoPor:uid});await Analito.deleteOne({_id:analitoId,creadoPor:uid});await Equipo.deleteOne({_id:equipoId,creadoPor:uid});await Departamento.deleteOne({_id:departamentoId,creadoPor:uid});await Ubicacion.deleteOne({_id:ubicacionId,creadoPor:uid});console.log('Limpieza de datos propios completada');}}finally{fechas.obtenerFechaLaboratorio=original;await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}}
}
main().catch(e=>{console.error('Prueba detenida:',e.name,String(e.message).replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));process.exitCode=1;});
