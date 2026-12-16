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
const Evento = require('../models/eventoMaterial');
const fechas = require('../utils/fechasLaboratorio');
const original = fechas.obtenerFechaLaboratorio;
const hoy = original();
let fecha = hoy;
fechas.obtenerFechaLaboratorio = f => f === undefined ? fecha : original(f);
const { abrirRegistroDiario } = require('../services/registrosDiarios.service');
const { registrarCapturaTransaccional: capturar } = require('../services/capturaRegistroDiario.service');
const { finalizarMaterial } = require('../services/finalizacionMateriales.service');
const { contarDiasGrubbs } = require('../utils/conteoDiasGrubbsCCI_V2');
const { generarGraficaCiclo } = require('../services/graficasCCI_V2.service');
const marca = randomBytes(8).toString('hex');
const uid = `prueba-graficas-${marca}`;
const oid = () => new mongoose.Types.ObjectId();
const ubicacionId = oid(), departamentoId = oid(), equipoId = oid(), analitoId = oid();
const filtro = { departamentoId, analitoId, equipoId };
const caducidad = new Date(Date.parse(hoy+'T12:00:00Z')+365*86400000).toISOString().slice(0,10);
let total=0, exitos=0, fallos=0, conectado=false;
async function prueba(nombre,fn){total++;try{await fn();exitos++;console.log('CORRECTO:',nombre);}catch(e){fallos++;console.error('ERROR:',nombre);throw e;}}
async function datos(d,valor){
 fecha=new Date(Date.parse(hoy+'T12:00:00Z')+d*86400000).toISOString().slice(0,10);
 const j=await abrirRegistroDiario(String(departamentoId),uid);
 const base={referencia:'REF-PRUEBA',fechaCaducidad:caducidad};
 return {registroDiarioId:String(j._id),analitoId:String(analitoId),controles:[{nivelControl:'Nivel 1',loteControl:'CONTROL-1',cantidadMediciones:1}],materialesPorNivel:[{control:{...base,lote:'CONTROL-1',nivelControl:'Nivel 1',minimo:90,media:100,maximo:110},calibrador:{...base,lote:'CAL-1',valorAsignado:100},reactivo:{...base,lote:'REACT-1'}}],mediciones:[{nivelControl:'Nivel 1',numeroMedicion:1,valor}]};
}
async function historico(){return {parametros:await Parametro.find(filtro).sort({_id:1}).lean(),analisis:await Analisis.find(filtro).sort({_id:1}).lean(),diana:await Diana.find(filtro).sort({_id:1}).lean()};}
async function main(){
 assert.equal(process.argv.slice(2).join(' '),'--confirmar-graficas-m283');
 const base=validarEntornoCCI_V2();assert.equal(base,'cci_v2_integracion_test');assert.ok(process.env.MONGODB_URI_CCI_V2);
 try{
 await mongoose.connect(process.env.MONGODB_URI_CCI_V2,{dbName:base,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000});assert.equal(mongoose.connection.name,base);conectado=true;
 await Ubicacion.create({_id:ubicacionId,nombre:`Viales ${marca}`,creadoPor:uid});
 await Departamento.create({_id:departamentoId,ubicacionId,nombre:`Viales ${marca}`,codigo:`D-${marca}`,creadoPor:uid});
 await Equipo.create({_id:equipoId,departamentoId,nombre:'Analizador ficticio',codigo:`E-${marca}`,numeroSerie:marca,modelo:'Prueba',marca:'Ficticia',ubicacion:'Pruebas',creadoPor:uid});
 await Analito.create({_id:analitoId,departamentoId,equipoId,nombre:`Viales ${marca}`,codigo:`A-${marca}`,unidadMedida:'mg/dL',nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'}],medicionesPorNivel:1,versionConfiguracion:1,creadoPor:uid});
 await prueba('recopilar veinte dias distintos',async()=>{
 for(let i=0;i<20;i++){const r=await capturar({datos:await datos(i-20,99+i%3),uid});assert.equal(r.tipoCorrida,'inicial');}
 const ms=await Medicion.find(filtro).lean();const c=contarDiasGrubbs(ms,1);assert.equal(c.diasCompletos,20);assert.equal(c.totalSeleccionadas,20);
 const a=await Analisis.find(filtro).lean();assert.equal(a.length,1);assert.equal(a[0].estado,'completo');assert.equal(a[0].totalMedicionesValidas,20);assert.ok(a[0].desviacionEstandar>0);assert.equal(await Parametro.countDocuments(filtro),0);
 });
 let candidatos, r;
 await prueba('sin grafica definitiva antes del seguimiento',async()=>{const c=await Ciclo.findOne(filtro).lean();await assert.rejects(()=>generarGraficaCiclo(String(c._id)),e=>e.status===404);});
 const solicitud=await datos(0,102);
 await prueba('confirmar inicio del seguimiento',async()=>{
 await assert.rejects(()=>capturar({datos:solicitud,uid}),e=>{candidatos=e.candidatos;return e.status===409&&e.codigo==='CONFIRMAR_INICIO_SEGUIMIENTO';});assert.equal(candidatos.length,1);
 r=await capturar({datos:{...solicitud,confirmacionSeguimiento:candidatos},uid});assert.equal(r.tipoCorrida,'seguimiento');assert.equal(r.seguimientoIniciado.length,1);
 });
 const inicial=await historico();assert.equal(inicial.parametros.length,1);const p=inicial.parametros[0];assert.equal(p.activo,true);assert.equal(p.estado,'validado');
 const ciclo=await Ciclo.findOne(filtro).lean();assert.ok(ciclo.activo);assert.equal(ciclo.cantidadMedicionesDiarias,1);
 const primera=await Corrida.findById(r.corridaId).lean();assert.ok(primera.evaluacionWestgard?.fechaEvaluacion);
 const limites=()=>({cv:100*p.desviacionEstandar/p.media,limites:[-3,-2,-1,0,1,2,3].map(k=>p.media+k*p.desviacionEstandar)});
 const estadisticos=limites();
 const comprobarGrafica=async(total,corridaId)=>{const g=await generarGraficaCiclo(String(ciclo._id),corridaId);assert.equal(g.total,total);assert.ok(Buffer.isBuffer(g.imagen));assert.equal(g.imagen.subarray(0,8).toString('hex'),'89504e470d0a1a0a');};
 await prueba('grafica definitiva primer punto',()=>comprobarGrafica(1));
 for(const [i,material] of ['control','calibrador','reactivo'].entries()){
 const d=await datos(1+i,102);const anterior=await Corrida.findById(r.corridaId).lean();const antes=await Ciclo.findById(ciclo._id).lean();
 await prueba(`finalizar vial de ${material} sin cerrar ciclo`,async()=>{
 const e=await finalizarMaterial({jornadaId:d.registroDiarioId,analitoId:String(analitoId),nivelControl:'Nivel 1',material,tipo:'vial',uid});assert.equal(e.tipo,'vial');assert.equal(String(e.corridaOrigenId),String(anterior._id));assert.deepEqual(e.anterior,e.nuevo);assert.deepEqual(await Ciclo.findById(ciclo._id).lean(),antes);assert.deepEqual(await historico(),inicial);
 });
 await prueba(`captura de seguimiento despues de vial de ${material}`,async()=>{
 r=await capturar({datos:d,uid});assert.equal(r.tipoCorrida,'seguimiento');assert.equal(r.seguimientoIniciado.length,0);
 const c=await Corrida.findById(r.corridaId).lean();assert.equal(String(c.controles[0].cicloEstadisticoId),String(ciclo._id));assert.equal(c.controles[0].claveEstadistica,ciclo.claveEstadistica);assert.deepEqual(c.materialesPorNivel,anterior.materialesPorNivel);assert.ok(c.evaluacionWestgard?.fechaEvaluacion);
 const m=await Medicion.findOne({corridaId:c._id,...filtro}).lean();assert.equal(m.tipoMedicion,'seguimiento');assert.equal(String(m.parametrosUtilizados.parametroId),String(p._id));assert.equal(m.parametrosUtilizados.version,p.version);assert.equal(m.parametrosUtilizados.media,p.media);assert.equal(m.parametrosUtilizados.desviacionEstandar,p.desviacionEstandar);assert.ok(Math.abs(m.zScore-(m.valor-p.media)/p.desviacionEstandar)<1e-8);assert.equal(String(m.evaluacionDiana.parametroDianaId),String(inicial.diana[0]._id));
 assert.deepEqual(await historico(),inicial);assert.deepEqual(await Corrida.findById(anterior._id).lean(),anterior);
 const actual=await Ciclo.findById(ciclo._id).lean();assert.equal(actual.activo,true);assert.equal(actual.cantidadMedicionesDiarias,1);assert.equal(actual.numeroCiclo,ciclo.numeroCiclo);assert.equal(await Ciclo.countDocuments(filtro),1);
 });
 await prueba(`grafica definitiva ${i+2} puntos despues de vial de ${material}`,()=>comprobarGrafica(i+2,String(r.corridaId)));
 }
 await prueba('ventana historica 4-1s atraviesa los tres cambios de vial',async()=>{
 const c=await Corrida.findById(r.corridaId).lean();assert.ok(c.evaluacionWestgard.alertas.some(a=>a.regla==='4-1s'&&a.origen==='historico_por_nivel'));assert.equal(await Medicion.countDocuments({...filtro,tipoMedicion:'seguimiento'}),4);assert.equal(await Evento.countDocuments({...filtro,tipo:'vial'}),3);
 });
 await prueba('estadisticos derivados y parametros definitivos conservados',async()=>{
 const actual=await historico();assert.deepEqual(actual,inicial);const q=actual.parametros[0];assert.deepEqual({cv:100*q.desviacionEstandar/q.media,limites:[-3,-2,-1,0,1,2,3].map(k=>q.media+k*q.desviacionEstandar)},estadisticos);assert.deepEqual(await Corrida.findById(primera._id).lean(),primera);
 });
 const estadoCompleto=async()=>({historico:await historico(),ciclos:await Ciclo.find(filtro).sort({_id:1}).lean(),corridas:await Corrida.find(filtro).sort({_id:1}).lean(),mediciones:await Medicion.find(filtro).sort({_id:1}).lean(),eventos:await Evento.find(filtro).sort({_id:1}).lean(),jornadas:await Jornada.find({departamentoId}).sort({_id:1}).lean()});
 await prueba('consulta grafica sin modificar datos',async()=>{const antes=await estadoCompleto();await comprobarGrafica(4);await comprobarGrafica(4,String(primera._id));assert.deepEqual(await estadoCompleto(),antes);});
 }finally{
 try{if(conectado){for(const m of [Evento,Medicion,Corrida,Analisis,Parametro,Diana,Ciclo]){await m.collection.deleteMany(filtro);assert.equal(await m.countDocuments(filtro),0);}await Jornada.deleteMany({departamentoId,creadoPor:uid});await Analito.deleteOne({_id:analitoId,creadoPor:uid});await Equipo.deleteOne({_id:equipoId,creadoPor:uid});await Departamento.deleteOne({_id:departamentoId,creadoPor:uid});await Ubicacion.deleteOne({_id:ubicacionId,creadoPor:uid});console.log('Limpieza de datos propios completada');}}finally{fechas.obtenerFechaLaboratorio=original;await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}}
}
main().catch(e=>{console.error('Prueba detenida:',e.name,String(e.message).replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));process.exitCode=1;});
