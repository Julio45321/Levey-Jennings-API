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
const { generarGraficaCiclo } = require('../services/graficasCCI_V2.service');
const marca = randomBytes(8).toString('hex');
const uid = `prueba-wg-${marca}`;
const oid = () => new mongoose.Types.ObjectId();
const ubicacionId = oid(), departamentoId = oid(), equipoId = oid();
const claves = ['a','b'];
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
 assert.equal(process.argv.slice(2).join(' '),'--confirmar-m313');
 const base=validarEntornoCCI_V2();assert.equal(base,'cci_v2_integracion_test');assert.ok(process.env.MONGODB_URI_CCI_V2);
 try{
 await mongoose.connect(process.env.MONGODB_URI_CCI_V2,{dbName:base,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000});assert.equal(mongoose.connection.name,base);conectado=true;
 await Ubicacion.create({_id:ubicacionId,nombre:`WG ${marca}`,creadoPor:uid});
 await Departamento.create({_id:departamentoId,ubicacionId,nombre:`WG ${marca}`,codigo:`D-${marca}`,creadoPor:uid});
 await Equipo.create({_id:equipoId,departamentoId,nombre:'Analizador ficticio',codigo:`E-${marca}`,numeroSerie:marca,modelo:'Prueba',marca:'Ficticia',ubicacion:'Pruebas',creadoPor:uid});
 for(const k of claves)await crearAnalito(k);
 let c1,c2,c3,m1,m2,previo;
 async function capturar(solicitud){
  const r=await registrarCapturaTransaccional({datos:solicitud,uid});
  assert.equal(r.tipoCorrida,'inicial');
  assert.equal(r.evaluacionWestgardInicial,null);
  const c=await Corrida.findById(r.corridaId).lean();
  assert.ok(c);return c;
 }
 await prueba('captura inicial de una medicion',async()=>{
  c1=await capturar(await datos('a',-2,[[1,[101]]]));
  m1=await Medicion.find({corridaId:c1._id}).lean();assert.equal(m1.length,1);
 });
 await prueba('captura inicial de dos mediciones',async()=>{
  c2=await capturar(await datos('a',-1,[[2,[201,230]]]));
  m2=await Medicion.find({corridaId:c2._id}).sort({numeroMedicion:1}).lean();assert.equal(m2.length,2);
 });
 await prueba('diana dentro del intervalo',async()=>{
  assert.equal(m1[0].evaluacionDiana.dentroRango,true);assert.equal(m2[0].evaluacionDiana.dentroRango,true);
 });
 await prueba('diana fuera del intervalo',async()=>{assert.equal(m2[1].evaluacionDiana.dentroRango,false);});
 await prueba('captura compatible con de diana sin westgard inicial',async()=>{
  const j=await jornada(-1);
  c3=await capturar({registroDiarioId:String(j._id),analitoId:String(ids.b),codigoReactivo:'REACTIVO-FICTICIO',controles:[{nivelControl:'Nivel 1',loteControl:'WG-1',cantidadMediciones:2,parametrosDiana:{nivelControl:'Nivel 1',minimo:90,media:100,maximo:110,desviacionEstandarDiana:2,fechaCaducidad:caducidad}}],mediciones:[{nivelControl:'Nivel 1',numeroMedicion:1,valor:108},{nivelControl:'Nivel 1',numeroMedicion:2,valor:108}]});
  const p=await Diana.findOne({departamentoId,analitoId:ids.b}).lean();assert.equal(p.desviacionEstandarDiana,2);
  for(const c of [c1,c2,c3])assert.equal(c.evaluacionWestgardInicial,null);
 });
 await prueba('ausencia de evaluacion definitiva y alertas',async()=>{
  for(const c of [c1,c2,c3]){assert.equal(c.evaluacionWestgard?.estado??null,null);assert.equal(c.evaluacionWestgard?.alertas?.length??0,0);assert.equal(c.evaluacionWestgard?.fechaEvaluacion??null,null);}
 });
 await prueba('persistencia inicial sin parametros propios ni z',async()=>{
  const ms=await Medicion.find(filtro).lean();assert.equal(ms.length,5);
  for(const m of ms){assert.equal(m.tipoMedicion,'inicial');assert.equal(m.parametrosUtilizados??null,null);assert.equal(m.zScore??null,null);assert.ok(m.evaluacionDiana);}
  assert.equal(await Analisis.countDocuments(filtro),0);assert.equal(await Parametro.countDocuments(filtro),0);
 });
 await prueba('independencia entre niveles',async()=>{
  assert.notEqual(String(m1[0].cicloEstadisticoId),String(m2[0].cicloEstadisticoId));assert.equal(String(m2[0].cicloEstadisticoId),String(m2[1].cicloEstadisticoId));
  assert.equal(await Medicion.countDocuments({...filtro,analitoId:ids.a,nivelControl:'Nivel 1'}),1);
 });
 await prueba('graficas diana disponibles',async()=>{
  for(const [m,n] of [[m1[0],1],[m2[0],2]]){const g=await generarGraficaCiclo(String(m.cicloEstadisticoId),String(m.corridaId),'diana');assert.equal(g.total,n);assert.ok(Buffer.isBuffer(g.imagen));assert.equal(g.imagen.subarray(0,8).toString('hex'),'89504e470d0a1a0a');}
 });
 await prueba('consultas conservan corridas iniciales previas',async()=>{
  previo=await Corrida.find(filtro).sort({_id:1}).lean();
  await generarGraficaCiclo(String(m1[0].cicloEstadisticoId),String(c1._id),'diana');
  assert.deepEqual(await Corrida.find(filtro).sort({_id:1}).lean(),previo);
 });
 }finally{
 try{if(conectado){for(const m of [Medicion,Corrida,Analisis,Parametro,Diana,Ciclo]){await m.collection.deleteMany(filtro);assert.equal(await m.countDocuments(filtro),0);}await Jornada.deleteMany({departamentoId,creadoPor:uid});await Analito.deleteMany({_id:{$in:Object.values(ids)},creadoPor:uid});await Equipo.deleteOne({_id:equipoId,creadoPor:uid});await Departamento.deleteOne({_id:departamentoId,creadoPor:uid});await Ubicacion.deleteOne({_id:ubicacionId,creadoPor:uid});console.log('Limpieza de datos propios completada');}}finally{fechas.obtenerFechaLaboratorio=original;await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}}
}
main().catch(e=>{console.error('Prueba detenida:',e.name,String(e.message).replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));process.exitCode=1;});
