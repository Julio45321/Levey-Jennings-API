require('dotenv').config();
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { randomBytes } = require('node:crypto');
const { validarEntornoCCI_V2 } = require('../config/entornoCCI_V2');
const Ubicacion = require('../models/ubicacion');
const Departamento = require('../models/departamento');
const Equipo = require('../models/equipo');
const Analito = require('../models/analito');
const Jornada = require('../models/registroDiario');
const Corrida = require('../models/corridaControl');
const Medicion = require('../models/medicion');
const Diana = require('../models/parametroDiana');
const Ciclo = require('../models/cicloEstadistico');
const Analisis = require('../models/analisis');
const Parametro = require('../models/parametroControl');
const fechas = require('../utils/fechasLaboratorio');
const original = fechas.obtenerFechaLaboratorio;
const hoy = original();
let fecha = hoy;
fechas.obtenerFechaLaboratorio = f => f === undefined ? fecha : original(f);
const { abrirRegistroDiario, cerrarRegistroDiario } = require('../services/registrosDiarios.service');
const { registrarCapturaTransaccional } = require('../services/capturaRegistroDiario.service');
const marca = randomBytes(8).toString('hex');
const uid = `prueba-wg-${marca}`;
const oid = () => new mongoose.Types.ObjectId();
const ubicacionId = oid(), departamentoId = oid(), equipoId = oid();
const claves = ['a','b','c','d','e'];
const ids = Object.fromEntries(claves.map(k => [k,oid()]));
const filtro = {departamentoId,analitoId:{$in:Object.values(ids)}};
const caducidad = new Date(Date.parse(hoy+'T12:00:00Z')+365*86400000).toISOString().slice(0,10);
let total=0, exitos=0, fallos=0, conectado=false;
async function prueba(nombre,fn){total++;try{await fn();exitos++;console.log('CORRECTO:',nombre);}catch(e){fallos++;console.error('ERROR:',nombre);throw e;}}
async function crearAnalito(k){await Analito.create({_id:ids[k],departamentoId,equipoId,nombre:`WG ${k} ${marca}`,codigo:`WG-${k}-${marca}`,unidadMedida:'mg/dL',nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'},{nivelControl:'Nivel 2',tipoNivel:'normal'}],medicionesPorNivel:2,versionConfiguracion:1,creadoPor:uid});}
async function jornada(d){fecha=new Date(Date.parse(hoy+'T12:00:00Z')+d*86400000).toISOString().slice(0,10);return abrirRegistroDiario(String(departamentoId),uid);}
async function datos(k,d,grupos){
 const j=await jornada(d);
 const base={referencia:'REF-PRUEBA',fechaCaducidad:caducidad};
 return {registroDiarioId:String(j._id),analitoId:String(ids[k]),controles:grupos.map(([n,v])=>({nivelControl:`Nivel ${n}`,loteControl:`CONTROL-${n}`,cantidadMediciones:v.length})),materialesPorNivel:grupos.map(([n])=>({control:{...base,lote:`CONTROL-${n}`,nivelControl:`Nivel ${n}`,minimo:90*n,media:100*n,maximo:110*n},calibrador:{...base,lote:`CAL-${n}`,valorAsignado:100*n},reactivo:{...base,lote:`REACT-${n}`}})),mediciones:grupos.flatMap(([n,v])=>v.map((valor,i)=>({nivelControl:`Nivel ${n}`,numeroMedicion:i+1,valor})))};
}
async function main(){
 assert.equal(process.argv.slice(2).join(' '),'--confirmar-materiales');
 const base=validarEntornoCCI_V2();assert.equal(base,'cci_v2_integracion_test');assert.ok(process.env.MONGODB_URI_CCI_V2);
 try{
 await mongoose.connect(process.env.MONGODB_URI_CCI_V2,{dbName:base,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000});assert.equal(mongoose.connection.name,base);conectado=true;
 await Ubicacion.create({_id:ubicacionId,nombre:`WG ${marca}`,creadoPor:uid});
 await Departamento.create({_id:departamentoId,ubicacionId,nombre:`WG ${marca}`,codigo:`D-${marca}`,creadoPor:uid});
 await Equipo.create({_id:equipoId,departamentoId,nombre:'Analizador ficticio',codigo:`E-${marca}`,numeroSerie:marca,modelo:'Prueba',marca:'Ficticia',ubicacion:'Pruebas',creadoPor:uid});
 for(const k of claves)await crearAnalito(k);
 await prueba('captura real sin de y materiales completos',async()=>{
 const solicitud=await datos('a',-2,[[1,[101]]]);
 const r=await registrarCapturaTransaccional({datos:solicitud,uid});
 const c=await Corrida.findById(r.corridaId).lean();
 assert.ok(c);assert.equal(c.tipoCorrida,'inicial');assert.equal(c.evaluacionWestgardInicial,null);
 const m=c.materialesPorNivel[0];assert.equal(m.control.lote,'CONTROL-1');assert.equal(m.calibrador.valorAsignado,100);assert.equal(m.reactivo.lote,'REACT-1');assert.equal(m.control.desviacionEstandarDiana,undefined);
 const p=await Diana.findOne({departamentoId,analitoId:ids.a}).lean();assert.ok(p);assert.equal(p.desviacionEstandarDiana??null,null);
 assert.equal(await Medicion.countDocuments({corridaId:c._id}),1);
 });
 await prueba('captura multinivel con cantidades independientes',async()=>{
 const r=await registrarCapturaTransaccional({datos:await datos('b',-2,[[1,[101,99]],[2,[202]]]),uid});
 const c=await Corrida.findById(r.corridaId).lean();assert.equal(c.materialesPorNivel.length,2);assert.equal(c.materialesPorNivel.find(m=>m.control.nivelControl==='Nivel 2').control.media,200);assert.equal(await Medicion.countDocuments({corridaId:c._id}),3);
 });
 await prueba('rechazo de materiales caducados sin persistencia',async()=>{
 const solicitud=await datos('c',-2,[[1,[101]]]);solicitud.materialesPorNivel[0].reactivo.fechaCaducidad='2000-01-01';
 await assert.rejects(registrarCapturaTransaccional({datos:solicitud,uid}),/caducado/i);
 for(const m of [Corrida,Medicion,Diana,Ciclo])assert.equal(await m.countDocuments({departamentoId,analitoId:ids.c}),0);
 });
 await prueba('reversion tras guardar corrida y primera medicion',async()=>{
 const solicitud=await datos('d',-2,[[1,[101,99]]]);
 const guardar=Medicion.prototype.save;
 let guardadas=0, falloInyectado=false;
 Medicion.prototype.save=async function(...args){
  if(String(this.analitoId)===String(ids.d)){
   if(guardadas===1){falloInyectado=true;throw new Error('FALLO_ATOMICIDAD_M1');}
   const resultado=await guardar.apply(this,args);guardadas++;return resultado;
  }
  return guardar.apply(this,args);
 };
 try{await assert.rejects(registrarCapturaTransaccional({datos:solicitud,uid}),/FALLO_ATOMICIDAD_M1/);}finally{Medicion.prototype.save=guardar;}
 assert.equal(guardadas,1);assert.equal(falloInyectado,true);
 for(const m of [Corrida,Medicion,Diana,Ciclo,Analisis,Parametro])assert.equal(await m.countDocuments({departamentoId,analitoId:ids.d}),0);
 const j=await Jornada.findById(solicitud.registroDiarioId).lean();
 const fila=j.analitos.find(f=>String(f.analitoId)===String(ids.d));assert.equal(fila.estado,'pendiente');assert.equal(fila.corridaId??null,null);
 });
 await prueba('reintento despues de reversion',async()=>{
 const r=await registrarCapturaTransaccional({datos:await datos('d',-2,[[1,[101,99]]]),uid});
 assert.equal(await Corrida.countDocuments({departamentoId,analitoId:ids.d}),1);
 assert.equal(await Medicion.countDocuments({corridaId:r.corridaId}),2);
 });
 await prueba('compatibilidad real del formato anterior',async()=>{
 const solicitud=await datos('e',-2,[[1,[101]]]);
 delete solicitud.materialesPorNivel;
 solicitud.codigoReactivo='REACTIVO-LEGADO';
 solicitud.controles[0].parametrosDiana={nivelControl:'Nivel 1',minimo:90,media:100,maximo:110,fechaCaducidad:caducidad,desviacionEstandarDiana:2};
 const r=await registrarCapturaTransaccional({datos:solicitud,uid});
 const c=await Corrida.findById(r.corridaId).lean();
 assert.ok(c);assert.equal(c.codigoReactivo,'REACTIVO-LEGADO');assert.equal(c.materialesPorNivel,undefined);
 const p=await Diana.findOne({departamentoId,analitoId:ids.e}).lean();assert.equal(p.desviacionEstandarDiana,2);
 const j=await Jornada.findById(solicitud.registroDiarioId).lean();
 const fila=j.analitos.find(f=>String(f.analitoId)===String(ids.e));assert.equal(fila.estado,'registrado');assert.equal(fila.codigoReactivo,'REACTIVO-LEGADO');
 assert.equal(await Medicion.countDocuments({corridaId:c._id}),1);
 assert.equal(await Corrida.countDocuments({departamentoId,analitoId:ids.a}),1);
 });
 }finally{
 try{if(conectado){for(const m of [Medicion,Corrida,Analisis,Parametro,Diana,Ciclo]){await m.collection.deleteMany(filtro);assert.equal(await m.countDocuments(filtro),0);}await Jornada.deleteMany({departamentoId,creadoPor:uid});await Analito.deleteMany({_id:{$in:Object.values(ids)},creadoPor:uid});await Equipo.deleteOne({_id:equipoId,creadoPor:uid});await Departamento.deleteOne({_id:departamentoId,creadoPor:uid});await Ubicacion.deleteOne({_id:ubicacionId,creadoPor:uid});console.log('Limpieza de datos propios completada');}}finally{fechas.obtenerFechaLaboratorio=original;await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}}
}
main().catch(e=>{console.error('Prueba detenida:',e.name,String(e.message).replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));process.exitCode=1;});
