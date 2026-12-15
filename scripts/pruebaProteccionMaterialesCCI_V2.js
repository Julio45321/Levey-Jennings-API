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
const claves = ['a'];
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
 const c=await Corrida.findOne({departamentoId,analitoId:ids.a}).lean();
 const filtroCorrida={_id:c._id,departamentoId,analitoId:ids.a};
 const originalMateriales=JSON.stringify(c.materialesPorNivel);
 const rechazar=async operacion=>{
  await assert.rejects(operacion,{codigo:'TRAZABILIDAD_DIANA_INMUTABLE'});
  const actual=await Corrida.findOne(filtroCorrida).lean();
  assert.equal(JSON.stringify(actual.materialesPorNivel),originalMateriales);
 };
 await prueba('proteger lote de control updateOne',()=>rechazar(Corrida.updateOne(filtroCorrida,{$set:{'materialesPorNivel.0.control.lote':'ALTERADO'}}).exec()));
 await prueba('proteger calibrador updateMany',()=>rechazar(Corrida.updateMany(filtroCorrida,{$set:{'materialesPorNivel.0.calibrador.valorAsignado':999}}).exec()));
 await prueba('proteger reactivo findOneAndUpdate',()=>rechazar(Corrida.findOneAndUpdate(filtroCorrida,{$set:{'materialesPorNivel.0.reactivo.lote':'ALTERADO'}}).exec()));
 await prueba('proteger eliminacion de materiales',()=>rechazar(Corrida.updateOne(filtroCorrida,{$unset:{materialesPorNivel:1}}).exec()));
 await prueba('proteger adicion de materiales',()=>rechazar(Corrida.updateOne(filtroCorrida,{$push:{materialesPorNivel:c.materialesPorNivel[0]}}).exec()));
 await prueba('proteger modificacion mediante save',async()=>{
  const doc=await Corrida.findOne(filtroCorrida);
  doc.materialesPorNivel[0].control.media=101;
  doc.markModified('materialesPorNivel');
  await rechazar(doc.save());
 });
 }finally{
 try{if(conectado){for(const m of [Medicion,Corrida,Analisis,Parametro,Diana,Ciclo]){await m.collection.deleteMany(filtro);assert.equal(await m.countDocuments(filtro),0);}await Jornada.deleteMany({departamentoId,creadoPor:uid});await Analito.deleteMany({_id:{$in:Object.values(ids)},creadoPor:uid});await Equipo.deleteOne({_id:equipoId,creadoPor:uid});await Departamento.deleteOne({_id:departamentoId,creadoPor:uid});await Ubicacion.deleteOne({_id:ubicacionId,creadoPor:uid});console.log('Limpieza de datos propios completada');}}finally{fechas.obtenerFechaLaboratorio=original;await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}}
}
main().catch(e=>{console.error('Prueba detenida:',e.name,String(e.message).replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));process.exitCode=1;});
