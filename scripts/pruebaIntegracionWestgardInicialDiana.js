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
const claves = ['a','b','c','d','e','f','g','h','i'];
const ids = Object.fromEntries(claves.map(k => [k,oid()]));
const filtro = {departamentoId,analitoId:{$in:Object.values(ids)}};
const caducidad = new Date(Date.parse(hoy+'T12:00:00Z')+365*86400000).toISOString().slice(0,10);
let total=0, exitos=0, fallos=0, conectado=false;
async function prueba(nombre,fn){total++;try{await fn();exitos++;console.log('CORRECTO:',nombre);}catch(e){fallos++;console.error('ERROR:',nombre);throw e;}}
async function crearAnalito(k){await Analito.create({_id:ids[k],departamentoId,equipoId,nombre:`WG ${k} ${marca}`,codigo:`WG-${k}-${marca}`,unidadMedida:'mg/dL',nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'},{nivelControl:'Nivel 2',tipoNivel:'normal'}],medicionesPorNivel:2,versionConfiguracion:1,creadoPor:uid});}
async function jornada(d){fecha=new Date(Date.parse(hoy+'T12:00:00Z')+d*86400000).toISOString().slice(0,10);return abrirRegistroDiario(String(departamentoId),uid);}
async function captura(k,d,grupos,nuevos=[],lote='WG'){
 const j=await jornada(d);
 const datos={registroDiarioId:String(j._id),analitoId:String(ids[k]),codigoReactivo:'REACTIVO-FICTICIO',controles:grupos.map(([n,z])=>({nivelControl:`Nivel ${n}`,loteControl:`${lote}-${n}`,cantidadMediciones:z.length,...(nuevos.includes(n)?{parametrosDiana:{nivelControl:`Nivel ${n}`,minimo:90*n,media:100*n,maximo:110*n,desviacionEstandarDiana:2*n,fechaCaducidad:caducidad}}:{})})),mediciones:grupos.flatMap(([n,z])=>z.map((v,i)=>({nivelControl:`Nivel ${n}`,numeroMedicion:i+1,valor:100*n+v*2*n})))};
 const r=await registrarCapturaTransaccional({datos,uid});
 const guardada=await Corrida.findById(r.corridaId).lean();
 assert.ok(guardada?.evaluacionWestgardInicial);
 assert.deepEqual(JSON.parse(JSON.stringify(guardada.evaluacionWestgardInicial)),JSON.parse(JSON.stringify(r.evaluacionWestgardInicial)));
 assert.equal(r.tipoCorrida,'inicial');
 return r.evaluacionWestgardInicial;
}
const tiene=(e,r)=>e.alertas.some(a=>a.regla===r);
async function main(){
 assert.equal(process.argv.slice(2).join(' '),'--confirmar-westgard-inicial');
 const base=validarEntornoCCI_V2();assert.equal(base,'cci_v2_integracion_test');assert.ok(process.env.MONGODB_URI_CCI_V2);
 try{
 await mongoose.connect(process.env.MONGODB_URI_CCI_V2,{dbName:base,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000});assert.equal(mongoose.connection.name,base);conectado=true;
 await Ubicacion.create({_id:ubicacionId,nombre:`WG ${marca}`,creadoPor:uid});
 await Departamento.create({_id:departamentoId,ubicacionId,nombre:`WG ${marca}`,codigo:`D-${marca}`,creadoPor:uid});
 await Equipo.create({_id:equipoId,departamentoId,nombre:'Analizador ficticio',codigo:`E-${marca}`,numeroSerie:marca,modelo:'Prueba',marca:'Ficticia',ubicacion:'Pruebas',creadoPor:uid});
 for(const k of claves.slice(0,7))await crearAnalito(k);
 await prueba('2-2s historica mismo nivel',async()=>{await captura('a',-10,[[1,[2.5]]],[1]);const e=await captura('a',-9,[[1,[2.5]]]);assert.ok(tiene(e,'2-2s'));assert.equal(e.alertas.find(a=>a.regla==='2-2s').mediciones.length,2);});
 await prueba('2-2s entre niveles misma corrida',async()=>{const e=await captura('b',-10,[[1,[2.5]],[2,[2.5]]],[1,2]);assert.ok(tiene(e,'2-2s'));});
 await prueba('r-4s entre niveles misma corrida flexible',async()=>{const e=await captura('c',-10,[[1,[2.5]],[2,[-2.5,0]]],[1,2]);assert.ok(tiene(e,'R-4s'));assert.equal(e.medicionesEvaluadas.length,3);});
 await prueba('r-4s no entre corridas',async()=>{await captura('d',-10,[[1,[2.5]]],[1]);const e=await captura('d',-9,[[1,[-2.5]]]);assert.ok(!tiene(e,'R-4s'));});
 await prueba('4-1s historica',async()=>{await captura('e',-10,[[1,[1.5,1.5]]],[1]);const e=await captura('e',-9,[[1,[1.5,1.5]]]);assert.ok(tiene(e,'4-1s'));});
 await prueba('7t historica',async()=>{let e;for(let i=0;i<7;i++)e=await captura('f',-10+i,[[1,[-1.5+i*0.5]]],i===0?[1]:[]);assert.ok(tiene(e,'7T'));});
 await prueba('8x historica',async()=>{let e;for(let i=0;i<4;i++)e=await captura('g',-10+i,[[1,[0.5,0.5]]],i===0?[1]:[]);assert.ok(tiene(e,'8x'));assert.ok(!tiene(e,'10x'));});
 await prueba('10x historica',async()=>{const e=await captura('g',-6,[[1,[0.5,0.5]]]);assert.ok(tiene(e,'10x'));});
 await prueba('nuevo lote no hereda ventana',async()=>{const e=await captura('a',-8,[[1,[2.5]]],[1],'NUEVO');assert.ok(!tiene(e,'2-2s'));});
 await prueba('jornada abierta incorpora analito sin duplicados',async()=>{const antes=await jornada(-6);await crearAnalito('h');const j=await jornada(-6);assert.equal(String(j._id),String(antes._id));assert.equal(j.analitos.length,antes.analitos.length+1);assert.equal(j.totalRegistrados,antes.totalRegistrados);assert.deepEqual(j.analitos.slice(0,antes.analitos.length),antes.analitos);const otra=await jornada(-6);assert.deepEqual(otra,j);});
 await prueba('jornada cerrada conserva filas',async()=>{const j=await jornada(-6);const cerrada=await cerrarRegistroDiario(String(j._id),uid);await crearAnalito('i');assert.deepEqual(await jornada(-6),cerrada);});
 }finally{
 try{if(conectado){for(const m of [Medicion,Corrida,Analisis,Parametro,Diana,Ciclo]){await m.collection.deleteMany(filtro);assert.equal(await m.countDocuments(filtro),0);}await Jornada.deleteMany({departamentoId,creadoPor:uid});await Analito.deleteMany({_id:{$in:Object.values(ids)},creadoPor:uid});await Equipo.deleteOne({_id:equipoId,creadoPor:uid});await Departamento.deleteOne({_id:departamentoId,creadoPor:uid});await Ubicacion.deleteOne({_id:ubicacionId,creadoPor:uid});console.log('Limpieza de datos propios completada');}}finally{fechas.obtenerFechaLaboratorio=original;await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}}
}
main().catch(e=>{console.error('Prueba detenida:',e.name,String(e.message).replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));process.exitCode=1;});
