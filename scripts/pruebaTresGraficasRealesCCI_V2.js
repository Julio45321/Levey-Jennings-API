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
const { abrirRegistroDiario } = require('../services/registrosDiarios.service');
const { registrarCapturaTransaccional: capturar } = require('../services/capturaRegistroDiario.service');
const { generarGraficaCiclo } = require('../services/graficasCCI_V2.service');
const ids = Object.fromEntries(['ubicacion','departamento','equipo','a','b','ra','rb'].map(k=>[k,new mongoose.Types.ObjectId()]));
const marca = randomBytes(6).toString('hex').toUpperCase();
const uid = `prueba-captura-${marca}`;
const filtro = {analitoId:{$in:[ids.a,ids.b]}};
const caducidad = new Date(Date.now()+365*86400000).toISOString().slice(0,10);
let total=0, exitos=0, fallos=0, limpiar=false, jornada, resultado;
async function prueba(nombre,fn){total++;try{await fn();exitos++;console.log('CORRECTO:',nombre);}catch(e){fallos++;console.error('ERROR:',nombre,e.name,e.message?.replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));throw e;}}
function solicitud(niveles, i, nuevos=[]){
 const delta=i===-1?0:[-1,0,1,0,1,-1,0,1,-1,0][i%10];
 return {registroDiarioId:String(jornada._id),analitoId:String(ids.a),codigoReactivo:'REACTIVO-FICTICIO',controles:niveles.map(n=>({nivelControl:`Nivel ${n}`,cantidadMediciones:i===-1?1:2,loteControl:`CONTROL00${n}`, ...(nuevos.includes(n)?{parametrosDiana:{nivelControl:`Nivel ${n}`,minimo:n*90,media:n*100,maximo:n*110,desviacionEstandarDiana:n*2,fechaCaducidad:caducidad}}:{})})),mediciones:niveles.flatMap(n=>(i===-1?[n*100]:[n*100-n+delta,n*100+n+delta]).map((valor,j)=>({nivelControl:`Nivel ${n}`,numeroMedicion:j+1,valor})))};
}
async function estado(){return {jornada:await Jornada.findById(jornada._id).lean(),ciclos:await Ciclo.find(filtro).sort({_id:1}).lean(),diana:await Diana.find(filtro).sort({_id:1}).lean(),corridas:await Corrida.find(filtro).sort({_id:1}).lean(),mediciones:await Medicion.find(filtro).sort({_id:1}).lean(),analisis:await Analisis.find(filtro).sort({_id:1}).lean(),parametros:await Parametro.find(filtro).sort({_id:1}).lean()};}
async function main(){
 if(process.argv.slice(2).join(' ')!=='--confirmar-tres-graficas-reales')throw new Error('Se requiere confirmacion explicita.');
 const base=validarEntornoCCI_V2();assert.equal(base,'cci_v2_integracion_test');assert.ok(process.env.MONGODB_URI_CCI_V2);
 try{
 await mongoose.connect(process.env.MONGODB_URI_CCI_V2,{dbName:base,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000});assert.equal(mongoose.connection.name,base);
 const existentes=await Promise.all([Ubicacion,Departamento,Equipo,Analito,Jornada].map(async m=>({m,ids:(await m.find({}, {_id:1}).lean()).map(d=>d._id)})));
 limpiar=true;
 await prueba('catalogos ficticios y jornada de dos analitos',async()=>{
 await Ubicacion.create({_id:ids.ubicacion,nombre:`Prueba ${marca}`,creadoPor:uid});
 await Departamento.create({_id:ids.departamento,ubicacionId:ids.ubicacion,nombre:`Quimica Clinica ${marca}`,codigo:`D-${marca}`,creadoPor:uid});
 await Equipo.create({_id:ids.equipo,departamentoId:ids.departamento,nombre:'Analizador ficticio',codigo:`E-${marca}`,numeroSerie:marca,modelo:'Prueba',marca:'Ficticia',ubicacion:'Pruebas',creadoPor:uid});
 for(const [a,r] of [['a','ra'],['b','rb']]){await Analito.create({_id:ids[a],departamentoId:ids.departamento,equipoId:ids.equipo,nombre:`Analito ${a}`,codigo:`A-${a.toUpperCase()}-${marca}`,unidadMedida:'mg/dL',nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'},{nivelControl:'Nivel 3',tipoNivel:'alto'}],medicionesPorNivel:2,versionConfiguracion:1,creadoPor:uid});await Reactivo.create({_id:ids[r],analitoId:ids[a],nombre:'Reactivo ficticio',codigoReactivo:`R-${marca}`,fechaCaducidad:new Date(caducidad+'T12:00:00Z'),activo:true,fechaActivacion:new Date(),creadoPor:uid});}
 jornada=await abrirRegistroDiario(String(ids.departamento),uid);assert.equal(jornada.analitos.length,2);assert.equal(jornada.totalRegistrados,0);
 });
 // simular fechas solo dentro del proceso de prueba
 const fechaDia = d => new Date(Date.parse(hoy+'T12:00:00Z')+d*86400000).toISOString().slice(0,10);
 async function dia(d){fechaSimulada=fechaDia(d);jornada=await abrirRegistroDiario(String(ids.departamento),uid);}
 let ciclo1,ciclo3,candidatos;
 const comprobarPNG = (r,total) => {assert.equal(r.total,total);assert.ok(Buffer.isBuffer(r.imagen));assert.equal(r.imagen.subarray(0,8).toString('hex'),'89504e470d0a1a0a');};
 const dianaGrafica = c => generarGraficaCiclo(String(c._id),undefined,'diana');
 const preliminar = (c,r) => generarGraficaCiclo(String(c._id),r,'preliminar');
 await prueba('nivel uno inicia de forma independiente',async()=>{
   await dia(-15);await capturar({datos:solicitud([1],-1,[1]),uid});const e=await estado();assert.equal(e.mediciones.length,1);assert.equal(e.ciclos.length,1);ciclo1=e.ciclos[0];
 });
 await prueba('preliminar y diana reales con primer valor',async()=>{const antes=await estado();comprobarPNG(await preliminar(ciclo1),1);comprobarPNG(await dianaGrafica(ciclo1),1);assert.deepEqual(await estado(),antes);});
 await prueba('segundo punto real con referencia fija',async()=>{await dia(-14);await capturar({datos:solicitud([1],-1),uid});comprobarPNG(await preliminar(ciclo1),2);comprobarPNG(await dianaGrafica(ciclo1),2);});
 await prueba('nivel tres inicia mientras nivel uno se omite',async()=>{
   await dia(-12);await capturar({datos:solicitud([3],0,[3]),uid});const e=await estado();assert.equal(e.ciclos.length,2);assert.deepEqual(e.ciclos.find(c=>c.nivelControl==='Nivel 1'),ciclo1);ciclo3=e.ciclos.find(c=>c.nivelControl==='Nivel 3');assert.ok(ciclo3);assert.notEqual(ciclo1.claveEstadistica,ciclo3.claveEstadistica);
 });
 await prueba('preliminares independientes y corrida ajena',async()=>{const e=await estado();comprobarPNG(await preliminar(ciclo1),2);comprobarPNG(await preliminar(ciclo3),2);const m=e.mediciones.find(m=>m.nivelControl==='Nivel 3');await assert.rejects(()=>preliminar(ciclo1,String(m.corridaId)),e=>e.status===404);});
 await prueba('recuperar ambos niveles y acumular veinte valores por nivel',async()=>{
   for(let i=1;i<=9;i++){await dia(i-12);const r=await capturar({datos:solicitud([1,3],i),uid});assert.equal(r.tipoCorrida,'inicial');}
   const e=await estado();assert.equal(e.mediciones.length,40);assert.equal(e.corridas.length,12);assert.equal(e.analisis.length,2);assert.equal(e.ciclos.length,2);assert.equal(e.diana.length,2);assert.equal(e.parametros.length,0);
   for(const c of [ciclo1,ciclo3]){assert.equal(e.mediciones.filter(m=>m.claveEstadistica===c.claveEstadistica).length,20);const a=e.analisis.find(a=>a.claveEstadistica===c.claveEstadistica);assert.ok(a);assert.equal(a.estado,'completo');assert.equal(a.totalMedicionesValidas,20);assert.ok(a.desviacionEstandar>0);}
 });
 await prueba('preliminares de veinte valores antes de activar parametros',async()=>{const antes=await estado();for(const c of [ciclo1,ciclo3])comprobarPNG(await preliminar(c),20);assert.deepEqual(await estado(),antes);});
 await dia(0);
 await prueba('confirmacion de seguimiento sin mutacion',async()=>{
   const antes=await estado();await assert.rejects(()=>capturar({datos:solicitud([1,3],0),uid}),e=>{candidatos=e.candidatos;return e.status===409&&e.codigo==='CONFIRMAR_INICIO_SEGUIMIENTO';});assert.equal(candidatos.length,2);assert.deepEqual(await estado(),antes);
 });
 await prueba('confirmacion alterada rechazada',async()=>{
   const antes=await estado();const d=solicitud([1,3],0);d.confirmacionSeguimiento=candidatos.map(c=>({...c,media:c.media+1}));await assert.rejects(()=>capturar({datos:d,uid}),e=>e.codigo==='CONFIRMACION_SEGUIMIENTO_INVALIDA');assert.deepEqual(await estado(),antes);
 });
 await prueba('activar parametros y persistir seguimiento westgard y diana',async()=>{
   const d=solicitud([1,3],0);d.confirmacionSeguimiento=candidatos;resultado=await capturar({datos:d,uid});assert.equal(resultado.tipoCorrida,'seguimiento');assert.equal(resultado.seguimientoIniciado.length,2);const e=await estado();assert.equal(e.parametros.length,2);assert.ok(e.parametros.every(p=>p.activo&&p.estado==='validado'&&p.activadoPor===uid));const r=await Corrida.findById(resultado.corridaId).lean();assert.ok(r.evaluacionWestgard);assert.ok(r.resumenDiana);const ms=await Medicion.find({corridaId:r._id}).lean();assert.equal(ms.length,4);for(const m of ms){assert.equal(m.tipoMedicion,'seguimiento');assert.ok(m.evaluacionDiana);assert.ok(m.parametrosUtilizados);const p=m.parametrosUtilizados;assert.ok(Math.abs(m.zScore-(m.valor-p.media)/p.desviacionEstandar)<1e-9);}
 });
 await prueba('seguimiento de nivel uno sin nivel tres',async()=>{
   const antes=await estado();await dia(1);const r=await capturar({datos:solicitud([1],1),uid});assert.equal(r.tipoCorrida,'seguimiento');assert.equal(r.seguimientoIniciado.length,0);const e=await estado();assert.equal(e.mediciones.length,46);assert.deepEqual(e.mediciones.filter(m=>m.nivelControl==='Nivel 3'),antes.mediciones.filter(m=>m.nivelControl==='Nivel 3'));assert.deepEqual(e.parametros,antes.parametros);
 });
 await prueba('cambio de lote del nivel tres conserva nivel uno',async()=>{
   const antes=await estado();await dia(2);const d=solicitud([1,3],2,[3]);d.controles[1].loteControl='CONTROL003-NUEVO';const r=await capturar({datos:d,uid});assert.equal(r.tipoCorrida,'mixta');const e=await estado();assert.equal(e.ciclos.length,3);assert.equal(e.diana.length,3);const nuevo=e.ciclos.find(c=>c.nivelControl==='Nivel 3'&&c.activo);assert.equal(nuevo.loteControl,'CONTROL003-NUEVO');assert.equal(nuevo.numeroCiclo,2);assert.equal(String(nuevo.cicloAnteriorId),String(ciclo3._id));assert.equal(e.ciclos.find(c=>String(c._id)===String(ciclo3._id)).activo,false);assert.deepEqual(e.ciclos.find(c=>c.nivelControl==='Nivel 1'),antes.ciclos.find(c=>c.nivelControl==='Nivel 1'));const ms=await Medicion.find({corridaId:r.corridaId}).lean();assert.equal(ms.length,4);for(const m of ms){if(m.nivelControl==='Nivel 3'){assert.equal(m.claveEstadistica,nuevo.claveEstadistica);assert.equal(m.tipoMedicion,'inicial');}else{assert.equal(m.claveEstadistica,ciclo1.claveEstadistica);assert.equal(m.tipoMedicion,'seguimiento');assert.ok(Number.isFinite(m.zScore));}}for(const m of antes.mediciones)assert.deepEqual(e.mediciones.find(x=>String(x._id)===String(m._id)),m);assert.deepEqual(e.parametros.filter(p=>p.nivelControl==='Nivel 1'),antes.parametros.filter(p=>p.nivelControl==='Nivel 1'));
 });
 // comprobar las graficas con los datos persistidos de los ciclos propios

 await prueba('grafica real nivel uno seis mediciones de seguimiento',async()=>{comprobarPNG(await generarGraficaCiclo(String(ciclo1._id)),6);});
 await prueba('grafica real nivel tres dos mediciones del lote anterior',async()=>{comprobarPNG(await generarGraficaCiclo(String(ciclo3._id)),2);});
 await prueba('destacar corrida original en ambos niveles',async()=>{for(const c of [ciclo1,ciclo3])comprobarPNG(await generarGraficaCiclo(String(c._id),String(resultado.corridaId)),c===ciclo1?6:2);});
 await prueba('rechazar corrida de otro ciclo',async()=>{const ms=await Medicion.find({...filtro,cicloEstadisticoId:ciclo1._id,tipoMedicion:'seguimiento'}).sort({fecha:-1}).lean();assert.ok(ms.length);await assert.rejects(()=>generarGraficaCiclo(String(ciclo3._id),String(ms[0].corridaId)),e=>e.status===404);});
 await prueba('nuevo lote inicial no mezcla seguimiento anterior',async()=>{const nuevo=await Ciclo.findOne({...filtro,nivelControl:'Nivel 3',activo:true}).lean();assert.ok(nuevo);await assert.rejects(()=>generarGraficaCiclo(String(nuevo._id)),e=>e.status===404);});
 await prueba('consultar graficas no modifica datos',async()=>{const antes=await estado();await generarGraficaCiclo(String(ciclo1._id));await generarGraficaCiclo(String(ciclo3._id));assert.deepEqual(await estado(),antes);});
 await prueba('preliminar nuevo lote independiente',async()=>{const nuevo=await Ciclo.findOne({...filtro,nivelControl:'Nivel 3',activo:true}).lean();comprobarPNG(await preliminar(nuevo),2);comprobarPNG(await preliminar(ciclo3),20);});
 await prueba('diana continua entre etapas sin mezclar lotes',async()=>{comprobarPNG(await dianaGrafica(ciclo1),26);comprobarPNG(await dianaGrafica(ciclo3),22);const nuevo=await Ciclo.findOne({...filtro,nivelControl:'Nivel 3',activo:true}).lean();comprobarPNG(await dianaGrafica(nuevo),2);});
 await prueba('preliminar distingue estados persistidos',async()=>{const nuevo=await Ciclo.findOne({...filtro,nivelControl:'Nivel 3',activo:true}).lean();const ms=await Medicion.find({...filtro,cicloEstadisticoId:nuevo._id}).sort({_id:1}).lean();assert.equal(ms.length,2);try{await Medicion.collection.updateOne({_id:ms[0]._id,...filtro},{$set:{estado:'pendiente_revision'}});await Medicion.collection.updateOne({_id:ms[1]._id,...filtro},{$set:{estado:'excluida'}});const antes=await estado();comprobarPNG(await preliminar(nuevo),1);assert.deepEqual(await estado(),antes);}finally{for(const m of ms)await Medicion.collection.updateOne({_id:m._id,...filtro},{$set:{estado:m.estado}});}});
 await prueba('conservar catalogos y jornadas anteriores',async()=>{for(const {m,ids} of existentes)assert.equal(await m.countDocuments({_id:{$in:ids}}),ids.length);});
 }finally{try{if(limpiar&&mongoose.connection.name===base){for(const m of [Medicion,Corrida,Analisis,Parametro])await m.collection.deleteMany(filtro);await Jornada.deleteMany({departamentoId:ids.departamento,creadoPor:uid});for(const m of [Diana,Ciclo,Reactivo])await m.collection.deleteMany(filtro);await Analito.deleteMany({_id:{$in:[ids.a,ids.b]},creadoPor:uid});await Equipo.deleteOne({_id:ids.equipo,creadoPor:uid});await Departamento.deleteOne({_id:ids.departamento,creadoPor:uid});await Ubicacion.deleteOne({_id:ids.ubicacion,creadoPor:uid});for(const m of [Medicion,Corrida,Analisis,Parametro,Diana,Ciclo,Reactivo])assert.equal(await m.countDocuments(filtro),0);assert.equal(await Jornada.countDocuments({departamentoId:ids.departamento}),0);console.log('Limpieza de datos propios completada');}}finally{fechas.obtenerFechaLaboratorio=fechaOriginal;await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}}
}
main().catch(e=>{console.error('Prueba detenida:',e.name,e.code??'',String(e.message).replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));process.exitCode=1;});
