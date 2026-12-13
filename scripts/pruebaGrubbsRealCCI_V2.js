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
 if(process.argv.slice(2).join(' ')!=='--confirmar-grubbs-real')throw new Error('Se requiere confirmacion explicita.');
 assert.equal(process.env.MODO_PRUEBAS,'true');const base=validarEntornoCCI_V2();assert.equal(base,'cci_v2_integracion_test');assert.ok(process.env.MONGODB_URI_CCI_V2);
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
 // ejecutar los manejadores reales sin servidor http ni simulacion de firebase
 const app = require('../server');
 async function solicitar(metodo,ruta,params,body,esperado){
   const capa=app.router.stack.find(c=>c.route?.path===ruta&&c.route.methods[metodo]);
   assert.ok(capa,'Ruta no encontrada');
   let status=200, respuesta;
   const req={params,body,usuarioFirebase:{uid},get:k=>k.toLowerCase()==='idempotency-key'?`grubbs-${marca}`:undefined};
   const res={status(n){status=n;return this;},json(d){respuesta=d;return this;}};
   await capa.route.stack[0].handle(req,res);
   assert.equal(status,esperado,JSON.stringify(respuesta));return respuesta;
 }
 let ciclo1,ciclo3,analisis,atipico,candidatos,otro;
 const preliminar=c=>generarGraficaCiclo(String(c._id),undefined,'preliminar');
 await prueba('registrar veinte mediciones por nivel con un atipico',async()=>{
   for(let i=0;i<10;i++){await dia(i-12);const d=solicitud([1,3],i,i===0?[1,3]:[]);if(i===9)d.mediciones[1].valor=150;await capturar({datos:d,uid});}
   const e=await estado();assert.equal(e.mediciones.length,40);ciclo1=e.ciclos.find(c=>c.nivelControl==='Nivel 1');ciclo3=e.ciclos.find(c=>c.nivelControl==='Nivel 3');assert.ok(ciclo1&&ciclo3);
 });
 await prueba('grubbs automatico y deteccion del atipico',async()=>{analisis=await Analisis.findOne({...filtro,nivelControl:'Nivel 1'}).lean();assert.ok(analisis);atipico=await Medicion.findOne({...filtro,nivelControl:'Nivel 1',valor:150}).lean();assert.ok(atipico);assert.equal(String(atipico.analisisId),String(analisis._id));});
 await prueba('persistir revision pendiente',async()=>{assert.equal(analisis.estado,'pendiente_revision');assert.equal(atipico.estado,'pendiente_revision');assert.equal(analisis.totalMedicionesValidas,19);otro=await Analisis.findOne({...filtro,nivelControl:'Nivel 3'}).lean();assert.equal(otro.estado,'completo');});
 await prueba('grafica inicial conserva punto pendiente',async()=>{const r=await preliminar(ciclo1);assert.equal(r.total,20);assert.equal(r.imagen.subarray(0,8).toString('hex'),'89504e470d0a1a0a');});
 await dia(0);
 await prueba('bloquear seguimiento prematuro',async()=>{const antes=await estado();await assert.rejects(()=>capturar({datos:solicitud([1],0),uid}),e=>e.status===409);assert.deepEqual(await estado(),antes);});
 await prueba('exclusion documentada mediante manejador real',async()=>{await solicitar('patch','/api/control/revisar-medicion/:id',{id:String(atipico._id)},{decision:'excluir',observaciones:'Investigacion ficticia',motivo:'Error simulado'},200);const m=await Medicion.findById(atipico._id).lean();assert.equal(m.estado,'excluida');assert.equal(m.valor,150);assert.ok(m.exclusion);});
 await prueba('reemplazo obligatorio y grafica de diecinueve puntos',async()=>{const a=await Analisis.findById(analisis._id).lean();assert.equal(a.estado,'requiere_reemplazo');assert.equal(a.totalMedicionesValidas,19);assert.equal((await preliminar(ciclo1)).total,19);});
 await prueba('registrar reemplazo mediante manejador real',async()=>{await solicitar('post','/api/control/agregar-reemplazo/:analisisId',{analisisId:String(analisis._id)},{fecha:hoy,valor:100},201);const m=await Medicion.findOne({...filtro,reemplazaMedicionId:atipico._id}).lean();assert.ok(m);assert.equal(m.claveEstadistica,ciclo1.claveEstadistica);assert.ok(m.evaluacionDiana);});
 await prueba('reevaluacion automatica',async()=>{const a=await Analisis.findById(analisis._id).lean();assert.equal(a.estado,'completo');assert.ok(a.desviacionEstandar>0);});
 await prueba('recuperar veinte validas y conservar exclusion',async()=>{assert.equal(await Medicion.countDocuments({...filtro,analisisId:analisis._id,estado:'valida'}),20);assert.equal(await Medicion.countDocuments({...filtro,analisisId:analisis._id,estado:'excluida'}),1);});
 await prueba('grafica inicial actualizada',async()=>{assert.equal((await preliminar(ciclo1)).total,20);});
 await prueba('activar parametros propios y seguimiento',async()=>{const d=solicitud([1],0);await assert.rejects(()=>capturar({datos:d,uid}),e=>{candidatos=e.candidatos;return e.codigo==='CONFIRMAR_INICIO_SEGUIMIENTO';});d.confirmacionSeguimiento=candidatos;const r=await capturar({datos:d,uid});assert.equal(r.tipoCorrida,'seguimiento');assert.equal(await Parametro.countDocuments({...filtro,nivelControl:'Nivel 1',activo:true}),1);});
 await prueba('conservar otro nivel y registros anteriores',async()=>{assert.deepEqual(await Analisis.findById(otro._id).lean(),otro);assert.equal((await preliminar(ciclo3)).total,20);for(const {m,ids} of existentes)assert.equal(await m.countDocuments({_id:{$in:ids}}),ids.length);});
 }finally{try{if(limpiar&&mongoose.connection.name===base){for(const m of [Medicion,Corrida,Analisis,Parametro])await m.collection.deleteMany(filtro);await Jornada.deleteMany({departamentoId:ids.departamento,creadoPor:uid});for(const m of [Diana,Ciclo,Reactivo])await m.collection.deleteMany(filtro);await Analito.deleteMany({_id:{$in:[ids.a,ids.b]},creadoPor:uid});await Equipo.deleteOne({_id:ids.equipo,creadoPor:uid});await Departamento.deleteOne({_id:ids.departamento,creadoPor:uid});await Ubicacion.deleteOne({_id:ids.ubicacion,creadoPor:uid});for(const m of [Medicion,Corrida,Analisis,Parametro,Diana,Ciclo,Reactivo])assert.equal(await m.countDocuments(filtro),0);assert.equal(await Jornada.countDocuments({departamentoId:ids.departamento}),0);console.log('Limpieza de datos propios completada');}}finally{fechas.obtenerFechaLaboratorio=fechaOriginal;await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}}
}
main().catch(e=>{console.error('Prueba detenida:',e.name,e.code??'',String(e.message).replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));process.exitCode=1;});
