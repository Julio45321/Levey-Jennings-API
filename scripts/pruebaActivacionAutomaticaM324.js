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
const Evento = require('../models/eventoMaterial');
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
// cargar el servicio despues de simular la fecha del laboratorio
const { finalizarMaterial } = require('../services/finalizacionMateriales.service');
const { abrirRegistroDiario, cerrarRegistroDiario } = require('../services/registrosDiarios.service');
const { registrarCapturaTransaccional: capturar } = require('../services/capturaRegistroDiario.service');
const { generarGraficaCiclo } = require('../services/graficasCCI_V2.service');
const ids = Object.fromEntries(['ubicacion','departamento','equipo','a','b','ra','rb'].map(k=>[k,new mongoose.Types.ObjectId()]));
const marca = randomBytes(6).toString('hex').toUpperCase();
const uid = `prueba-captura-${marca}`;
const filtro = {departamentoId:ids.departamento,analitoId:{$in:[ids.a,ids.b]}};
const caducidad = new Date(Date.now()+365*86400000).toISOString().slice(0,10);
let total=0, exitos=0, fallos=0, limpiar=false, jornada, resultado;
const resultadosSeguimiento=[];
async function prueba(nombre,fn){total++;try{await fn();exitos++;console.log('CORRECTO:',nombre);}catch(e){fallos++;console.error('ERROR:',nombre,e.name,e.message?.replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));throw e;}}
function solicitud(niveles,i){
 const delta=[-1,0,1,0,1,-1,0,1,-1,0][i%10];
 const base={referencia:'REF-PRUEBA',fechaCaducidad:caducidad};
 return {registroDiarioId:String(jornada._id),analitoId:String(ids.a),controles:niveles.map(n=>({nivelControl:`Nivel ${n}`,cantidadMediciones:n===1?2:1,loteControl:`CONTROL00${n}`})),materialesPorNivel:niveles.map(n=>({control:{...base,lote:`CONTROL00${n}`,nivelControl:`Nivel ${n}`,minimo:n*90,media:n*100,maximo:n*110},calibrador:{...base,lote:`CAL-${n}`,valorAsignado:n*100},reactivo:{...base,lote:`REACT-${n}`}})),mediciones:niveles.flatMap(n=>(n===1?[99+delta,101+delta]:[300+delta]).map((valor,j)=>({nivelControl:`Nivel ${n}`,numeroMedicion:j+1,valor})))};
}
async function estado(){return {jornada:await Jornada.findById(jornada._id).lean(),ciclos:await Ciclo.find(filtro).sort({_id:1}).lean(),diana:await Diana.find(filtro).sort({_id:1}).lean(),corridas:await Corrida.find(filtro).sort({_id:1}).lean(),mediciones:await Medicion.find(filtro).sort({_id:1}).lean(),analisis:await Analisis.find(filtro).sort({_id:1}).lean(),parametros:await Parametro.find(filtro).sort({_id:1}).lean()};}
async function main(){
 if(process.argv.slice(2).join(' ')!=='--confirmar-m324')throw new Error('Se requiere confirmacion explicita.');
 assert.equal(process.env.MODO_PRUEBAS,'true');const base=validarEntornoCCI_V2();assert.equal(base,'cci_v2_integracion_test');assert.ok(process.env.MONGODB_URI_CCI_V2);
 try{
 await mongoose.connect(process.env.MONGODB_URI_CCI_V2,{dbName:base,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000});assert.equal(mongoose.connection.name,base);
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
 let analisis,atipico,otro;
 await prueba('veinte dias reales de captura por nivel',async()=>{
   for(let i=0;i<20;i++){await dia(i-20);const d=solicitud([1,3],i);if(i===19)d.mediciones[1].valor=150;await capturar({datos:d,uid});if(i<19)assert.equal(await Analisis.countDocuments(filtro),0);await cerrarRegistroDiario(String(jornada._id),uid);}
   assert.equal(await Medicion.countDocuments(filtro),60);
   assert.equal(await Analisis.countDocuments({...filtro,nivelControl:'Nivel 1'}),1);
   otro=await Analisis.findOne({...filtro,nivelControl:'Nivel 3'}).lean();assert.equal(otro.estado,'completo');assert.equal(otro.medicionesRequeridas,20);
 });
 await prueba('crear analisis de 40 automaticamente en captura ordinaria',async()=>{
   analisis=await Analisis.findOne({...filtro,nivelControl:'Nivel 1'}).lean();assert.ok(analisis);assert.equal(analisis.medicionesRequeridas,40);assert.equal(analisis.estado,'pendiente_revision');assert.equal(analisis.totalMedicionesValidas,39);
   atipico=await Medicion.findOne({...filtro,nivelControl:'Nivel 1',valor:150}).lean();assert.equal(atipico.estado,'pendiente_revision');assert.equal(String(atipico.analisisId),String(analisis._id));assert.equal(await Medicion.countDocuments({...filtro,analisisId:analisis._id}),40);
 });
 await prueba('activacion inmediata de 20 y bloqueo del nivel pendiente',async()=>{
   const ps=await Parametro.find(filtro).lean();
   assert.equal(ps.filter(p=>p.activo).length,1);
   const p=ps.find(p=>p.activo);assert.equal(p.nivelControl,'Nivel 3');assert.equal(p.estado,'validado');assert.equal(String(p.analisisOrigenId),String(otro._id));
   const g=await generarGraficaCiclo(String(otro.cicloEstadisticoId), undefined, 'seguimiento');assert.equal(g.total,20);
   const cs=await Corrida.find(filtro).lean();assert.ok(cs.length>0);
   for(const c of cs){
     assert.equal(c.tipoCorrida,'inicial');
     assert.equal(c.evaluacionWestgardInicial??null,null);
     const w=c.evaluacionWestgard;
     if(w!=null){
       for(const k of ['fechaEvaluacion','estado','evaluacionCompleta','resumenPorOrigen','versionEvaluacion']) assert.equal(w[k]??null,null,k);
       for(const k of ['alertas','medicionesEvaluadas','parametrosUtilizados','reglasConfiguradas','reglasDetectadas','reglasEvaluadas','reglasNoEvaluadas','reglasPendientes']) assert.deepEqual(w[k],[],k);
       for(const k of ['totalAdvertencias','totalAlertas','totalEvaluacionesPendientes','totalRechazos']) assert.equal(w[k],0,k);
       assert.equal(w.mensaje,'');
     }
   }
 });
 const params={analisisId:String(analisis._id)};
 await prueba('exclusion documentada',async()=>{await solicitar('patch','/api/control/revisar-medicion/:id',{id:String(atipico._id)},{decision:'excluir',observaciones:'Investigacion ficticia',motivo:'Error simulado'},200);const m=await Medicion.findById(atipico._id).lean();assert.equal(m.estado,'excluida');assert.equal(m.valor,150);assert.ok(m.exclusion);const a=await Analisis.findById(analisis._id).lean();assert.equal(a.estado,'requiere_reemplazo');assert.equal(a.totalMedicionesValidas,39);});
 await prueba('reevaluacion incompleta bloqueada',()=>solicitar('get','/api/control/reevaluar-grubbs/:analisisId',params,{},409));
 await prueba('reemplazo y reevaluacion automatica',async()=>{await solicitar('post','/api/control/agregar-reemplazo/:analisisId',params,{fecha:hoy,valor:100},201);const a=await Analisis.findById(analisis._id).lean();assert.equal(a.estado,'completo');assert.equal(a.totalMedicionesValidas,40);assert.ok(a.desviacionEstandar>0);const m=await Medicion.findOne({...filtro,reemplazaMedicionId:atipico._id}).lean();assert.ok(m);assert.equal(m.fecha.toISOString().slice(0,10),hoy);assert.equal(m.claveEstadistica,atipico.claveEstadistica);});
 await prueba('activacion inmediata de 40 tras reemplazo',async()=>{
   const ps=await Parametro.find({...filtro,activo:true}).lean();assert.equal(ps.length,2);
   const p=ps.find(p=>p.nivelControl==='Nivel 1');assert.equal(p.estado,'validado');assert.equal(String(p.analisisOrigenId),String(analisis._id));
   const g=await generarGraficaCiclo(String(analisis.cicloEstadisticoId), undefined, 'seguimiento');assert.equal(g.total,40);
 });
 await prueba('reintento idempotente sin duplicar',async()=>{await solicitar('post','/api/control/agregar-reemplazo/:analisisId',params,{fecha:hoy,valor:100},200);assert.equal(await Medicion.countDocuments({...filtro,analisisId:analisis._id}),41);});
 await prueba('reevaluacion de consulta sin escrituras',async()=>{const antes=await estado();const r=await solicitar('get','/api/control/reevaluar-grubbs/:analisisId',params,{},200);assert.equal(r.totalCandidatas,40);assert.equal(r.totalExcluidas,1);assert.equal(r.resultadoGrubbs.esAtipico,false);assert.deepEqual(await estado(),antes);});
 await prueba('captura conjunta no uniforme y rollback de entrada invalida',async()=>{
   await dia(1);const d=solicitud([1,3],0);
   const invalida=structuredClone(d);invalida.mediciones.pop();
   const antes=await estado();
   await assert.rejects(()=>capturar({datos:invalida,uid}));
   assert.deepEqual(await estado(),antes);
   const ps=await Parametro.find(filtro).sort({_id:1}).lean();
   const r=await capturar({datos:d,uid});
   assert.equal(r.tipoCorrida,'seguimiento');
   const c=await Corrida.findById(r.corridaId).lean();
   assert.equal(c.N,3);assert.equal(c.medicionesPorNivel,null);
   assert.deepEqual(c.niveles.map(n=>n.cantidadMediciones),[2,1]);
   assert.ok(c.evaluacionWestgard.fechaEvaluacion);
   const ms=c.evaluacionWestgard.medicionesEvaluadas.filter(m=>m.esCorridaActual);
   assert.equal(ms.length,3);
   assert.equal(ms.filter(m=>m.nivelControl==='Nivel 1').length,2);
   assert.equal(ms.filter(m=>m.nivelControl==='Nivel 3').length,1);
   assert.equal(new Set(ms.map(m=>String(m.medicionId))).size,3);
   assert.deepEqual(await Parametro.find(filtro).sort({_id:1}).lean(),ps);
   await cerrarRegistroDiario(String(jornada._id),uid);
 });
 await prueba('segunda captura conjunta conserva historial y parametros',async()=>{
   await dia(2);const ps=await Parametro.find(filtro).sort({_id:1}).lean();
   const r=await capturar({datos:solicitud([1,3],1),uid});
   const c=await Corrida.findById(r.corridaId).lean();
   const evidencia=c.evaluacionWestgard.medicionesEvaluadas;
   assert.equal(evidencia.filter(m=>m.esCorridaActual).length,3);
   assert.equal(evidencia.filter(m=>!m.esCorridaActual).length,3);
   assert.equal(new Set(evidencia.map(m=>String(m.medicionId))).size,6);
   assert.ok(c.evaluacionWestgard.reglasEvaluadas.includes('4-1s'));
   assert.deepEqual(await Parametro.find(filtro).sort({_id:1}).lean(),ps);
   await cerrarRegistroDiario(String(jornada._id),uid);
 });
 for(const [nivel,diaOffset,cantidad] of [[1,3,40],[3,4,20]]) await prueba(`seguimiento automatico de ${cantidad} mediciones`,async()=>{
   await dia(diaOffset);const d=solicitud([nivel],0);
   resultado=await capturar({datos:d,uid});
   assert.equal(resultado.tipoCorrida,'seguimiento');assert.ok(resultado.evaluacionWestgard?.fechaEvaluacion);assert.ok(resultado.evaluacionWestgard?.estado);assert.ok(resultado.evaluacionWestgard.medicionesEvaluadas.length>0);
   resultadosSeguimiento.push(resultado.corridaId);await cerrarRegistroDiario(String(jornada._id),uid);
 });
 await prueba('parametros activos vinculados a ambos analisis',async()=>{
   const ps=await Parametro.find(filtro).lean();assert.equal(ps.length,2);
   for(const p of ps){const a=await Analisis.findById(p.analisisOrigenId).lean();assert.equal(p.activo,true);assert.equal(p.media,a.media);assert.equal(p.desviacionEstandar,a.desviacionEstandar);assert.equal(p.nivelControl,a.nivelControl);assert.equal(a.totalMedicionesValidas,p.nivelControl==='Nivel 1'?40:20);}
   const ms=await Medicion.find({...filtro,corridaId:{$in:resultadosSeguimiento}}).lean();assert.equal(ms.length,3);
   for(const m of ms){const p=ps.find(p=>p.nivelControl===m.nivelControl);assert.equal(m.tipoMedicion,'seguimiento');assert.equal(String(m.parametrosUtilizados.parametroId),String(p._id));assert.equal(m.parametrosUtilizados.media,p.media);assert.equal(m.parametrosUtilizados.desviacionEstandar,p.desviacionEstandar);}
 });
 const fijos=await Parametro.find(filtro).sort({_id:1}).lean();
 const derivados=p=>({media:p.media,de:p.desviacionEstandar,cv:100*p.desviacionEstandar/p.media,limites:[-3,-2,-1,0,1,2,3].map(k=>p.media+k*p.desviacionEstandar)});
 for(const [nivel,offset,material] of [[1,5,'control'],[3,6,'calibrador'],[1,7,'reactivo']]) await prueba(`conservar parametros tras vial ${material} nivel ${nivel}`,async()=>{
   await dia(offset);const d=solicitud([nivel],0);
   const evento=await finalizarMaterial({jornadaId:d.registroDiarioId,analitoId:String(ids.a),nivelControl:`Nivel ${nivel}`,material,tipo:'vial',uid});
   assert.equal(evento.tipo,'vial');
   d.mediciones.forEach(m=>{m.valor=nivel*100+8;});
   const r=await capturar({datos:d,uid});assert.equal(r.tipoCorrida,'seguimiento');
   const actuales=await Parametro.find(filtro).sort({_id:1}).lean();assert.deepEqual(actuales,fijos);
   const p=fijos.find(p=>p.nivelControl===`Nivel ${nivel}`);
   assert.deepEqual(derivados(actuales.find(x=>String(x._id)===String(p._id))),derivados(p));
   const ms=await Medicion.find({...filtro,corridaId:r.corridaId}).lean();assert.equal(ms.length,nivel===1?2:1);
   for(const m of ms){assert.equal(String(m.parametrosUtilizados.parametroId),String(p._id));assert.equal(m.parametrosUtilizados.media,p.media);assert.equal(m.parametrosUtilizados.desviacionEstandar,p.desviacionEstandar);}
   await cerrarRegistroDiario(String(jornada._id),uid);
 });
 const objetivo=fijos.find(p=>p.nivelControl==='Nivel 1');
 const propio={...filtro,_id:objetivo._id};
 const bloqueado=e=>e.codigo==='TRAZABILIDAD_DIANA_INMUTABLE';
 for(const [nombre,operacion] of [
   ['bloquear cambio de media',()=>Parametro.updateOne(propio,{$set:{media:999}})],
   ['bloquear incremento de de',()=>Parametro.updateMany(propio,{$inc:{desviacionEstandar:1}})],
   ['bloquear cambio de origen',()=>Parametro.findOneAndUpdate(propio,{$unset:{analisisOrigenId:1}})],
   ['bloquear cambio de identidad',()=>Parametro.updateOne(propio,{$set:{nivelControl:'Nivel 2'}})],
   ['bloquear reemplazo',()=>Parametro.replaceOne(propio,{...objetivo,media:999})],
   ['bloquear actualizacion por pipeline',()=>Parametro.updateOne(propio,[{$set:{media:999}}],{updatePipeline:true})],
   ['bloquear guardado alterado',async()=>{const p=await Parametro.findOne(propio);p.media=999;await p.save();}]
 ]) await prueba(nombre,async()=>{await assert.rejects(operacion,bloqueado);assert.deepEqual(await Parametro.find(filtro).sort({_id:1}).lean(),fijos);});
 }finally{try{if(limpiar&&mongoose.connection.name===base){for(const m of [Evento,Medicion,Corrida,Analisis,Parametro])await m.collection.deleteMany(filtro);await Jornada.deleteMany({departamentoId:ids.departamento,creadoPor:uid});for(const m of [Diana,Ciclo])await m.collection.deleteMany(filtro);await Reactivo.deleteMany({_id:{$in:[ids.ra,ids.rb]},creadoPor:uid});await Analito.deleteMany({_id:{$in:[ids.a,ids.b]},creadoPor:uid});await Equipo.deleteOne({_id:ids.equipo,creadoPor:uid});await Departamento.deleteOne({_id:ids.departamento,creadoPor:uid});await Ubicacion.deleteOne({_id:ids.ubicacion,creadoPor:uid});for(const m of [Evento,Medicion,Corrida,Analisis,Parametro,Diana,Ciclo])assert.equal(await m.countDocuments(filtro),0);assert.equal(await Jornada.countDocuments({departamentoId:ids.departamento}),0);console.log('Limpieza de datos propios completada');}}finally{fechas.obtenerFechaLaboratorio=fechaOriginal;await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}}
}
main().catch(e=>{console.error('Prueba detenida:',e.name,e.code??'',String(e.message).replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));process.exitCode=1;});
