require('dotenv').config();
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { randomBytes } = require('node:crypto');
const { validarEntornoCCI_V2 } = require('../config/entornoCCI_V2');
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
const Ubicacion = require('../models/ubicacion');
const { abrirRegistroDiario } = require('../services/registrosDiarios.service');
const { registrarCapturaTransaccional: capturar } = require('../services/capturaRegistroDiario.service');
const marca = randomBytes(6).toString('hex').toUpperCase();
const uid = `prueba-flexible-${marca}`;
const id = () => new mongoose.Types.ObjectId();
const ubicacion = id(), departamento = id(), equipo = id();
const casos = [[1],[2],[3],[1,3],[1,2],[2,3],[1,2,3],[]].map((niveles,i)=>({niveles,a:id(),r:id(),i}));
const filtro = {analitoId:{$in:casos.map(c=>c.a)}};
const caducidad = new Date(Date.now()+365*86400000).toISOString().slice(0,10);
const modelos = [Medicion,Corrida,Analisis,Parametro,Diana,Ciclo,Reactivo];
let total=0, exitos=0, fallos=0, limpiar=false, jornada;
async function prueba(nombre,fn){total++;try{await fn();exitos++;console.log('CORRECTO:',nombre);}catch(e){fallos++;console.error('ERROR:',nombre,e.name,String(e.message).replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));throw e;}}
function solicitud(c){return {registroDiarioId:String(jornada._id),analitoId:String(c.a),reactivoIds:[String(c.r)],controles:c.niveles.map((n,i)=>({cantidadMediciones:(c.i+i)%2+1,nivelControl:`Nivel ${n}`,loteControl:`L-${marca}-${n}`,parametrosDiana:{nivelControl:`Nivel ${n}`,minimo:n*100-10,media:n*100,maximo:n*100+10,desviacionEstandarDiana:2*n,fechaCaducidad:caducidad}})),mediciones:c.niveles.flatMap((n,i)=>Array.from({length:(c.i+i)%2+1},(_,j)=>({nivelControl:`Nivel ${n}`,numeroMedicion:j+1,valor:n*100+j}))) };}
async function main(){
 if(process.argv.slice(2).join(' ')!=='--confirmar-captura-flexible')throw new Error('Se requiere confirmacion explicita.');
 const base=validarEntornoCCI_V2();assert.equal(base,'cci_v2_integracion_test');assert.ok(process.env.MONGODB_URI_CCI_V2);
 try{
 await mongoose.connect(process.env.MONGODB_URI_CCI_V2,{dbName:base,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000});assert.equal(mongoose.connection.name,base);
 const db=mongoose.connection.db;
 const existentes=await Promise.all([Ubicacion,Departamento,Equipo,Analito,Jornada].map(async m=>({m,ids:(await m.find({}, {_id:1}).lean()).map(d=>d._id)})));
 limpiar=true;
 await prueba('crear catalogos aislados y jornada',async()=>{
 await Ubicacion.create({_id:ubicacion,nombre:`Prueba ${marca}`,creadoPor:uid});
 await Departamento.create({_id:departamento,ubicacionId:ubicacion,nombre:`Quimica ${marca}`,codigo:`D-${marca}`,creadoPor:uid});
 await Equipo.create({_id:equipo,departamentoId:departamento,nombre:'Analizador ficticio',codigo:`E-${marca}`,numeroSerie:marca,modelo:'Prueba',marca:'Ficticia',ubicacion:'Pruebas',creadoPor:uid});
 for(const c of casos){await Analito.create({_id:c.a,departamentoId:departamento,equipoId:equipo,nombre:`Analito ${c.i}`,codigo:`A-${marca}-${c.i}`,unidadMedida:'mg/dL',nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'},{nivelControl:'Nivel 2',tipoNivel:'normal'}],medicionesPorNivel:2,versionConfiguracion:1,creadoPor:uid});await Reactivo.create({_id:c.r,analitoId:c.a,nombre:'Reactivo ficticio',codigoReactivo:`R-${marca}-${c.i}`,fechaCaducidad:new Date(caducidad+'T12:00:00Z'),activo:true,fechaActivacion:new Date(),creadoPor:uid});}
 jornada=await abrirRegistroDiario(String(departamento),uid);assert.equal(jornada.analitos.length,8);
 });
 for(const c of casos.filter(c=>c.niveles.length))await prueba(`niveles ${c.niveles.join(',')} y cantidades independientes`,async()=>{
 const datos=solicitud(c);const r=await capturar({datos,uid});const ms=await Medicion.find({analitoId:c.a}).lean();assert.equal(ms.length,datos.mediciones.length);assert.deepEqual([...new Set(ms.map(m=>m.nivelControl))].sort(),c.niveles.map(n=>`Nivel ${n}`).sort());assert.ok(ms.every(m=>m.evaluacionDiana?.dentroRango===true));assert.equal(await Ciclo.countDocuments({analitoId:c.a}),c.niveles.length);assert.equal(await Corrida.countDocuments({analitoId:c.a}),1);assert.ok(r.corridaId);const j=await Jornada.findById(jornada._id).lean();const f=j.analitos.find(f=>String(f.analitoId)===String(c.a));assert.equal(f.estado,'registrado');assert.equal(f.nivelesCapturados.length,c.niveles.length);for(const n of f.nivelesCapturados)assert.equal(n.cantidadMediciones,datos.mediciones.filter(m=>m.nivelControl===n.nivelControl).length);const a=await Analito.findById(c.a).lean();assert.equal(a.medicionesPorNivel,2);assert.equal(a.nivelesControl.length,2);
 });
 const c=casos[7];
 await prueba('rechazar captura sin niveles',async()=>{await assert.rejects(()=>capturar({datos:solicitud(c),uid}),e=>e.status===400);});
 await prueba('rechazar nivel sin mediciones y no persistir',async()=>{const d=solicitud({...c,niveles:[1,3]});d.mediciones=d.mediciones.filter(m=>m.nivelControl==='Nivel 1');await assert.rejects(()=>capturar({datos:d,uid}),e=>e.status===400);for(const m of modelos.filter(m=>m!==Reactivo))assert.equal(await m.countDocuments({analitoId:c.a}),0);const j=await Jornada.findById(jornada._id).lean();assert.equal(j.totalRegistrados,7);});
 await prueba('conservar identificadores de catalogos y jornadas anteriores',async()=>{for(const {m,ids} of existentes)assert.equal(await m.countDocuments({_id:{$in:ids}}),ids.length);});
 }finally{try{if(limpiar&&mongoose.connection.name===base){for(const m of modelos)await m.deleteMany(filtro);await Jornada.deleteMany({departamentoId:departamento,creadoPor:uid});await Analito.deleteMany({_id:{$in:casos.map(c=>c.a)},creadoPor:uid});await Equipo.deleteOne({_id:equipo,creadoPor:uid});await Departamento.deleteOne({_id:departamento,creadoPor:uid});await Ubicacion.deleteOne({_id:ubicacion,creadoPor:uid});for(const m of modelos)assert.equal(await m.countDocuments(filtro),0);console.log('Limpieza de datos propios completada');}}finally{await mongoose.disconnect();console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}}
}
main().catch(e=>{console.error('Prueba detenida:',e.name,String(e.message).replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));process.exitCode=1;});
