require('dotenv').config();
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const {randomBytes} = require('node:crypto');
const {validarEntornoCCI_V2} = require('../config/entornoCCI_V2');
const Ubicacion = require('../models/ubicacion');
const s = require('../services/ubicaciones.service');
const uid = 'prueba-servicio-ubicacion-' + randomBytes(8).toString('hex');
let total=0, exitos=0, fallos=0, limpiar=false, id;
const rechaza = (fn,status) => assert.rejects(fn,e=>e.status===status);
async function prueba(nombre,fn){total++;try{await fn();exitos++;console.log('CORRECTO:',nombre);}catch(e){fallos++;console.error('ERROR:',nombre,e.name,e.status||'',e.code||'');throw e;}}
async function main(){
 assert.equal(process.argv.slice(2).join(' '),'--confirmar-servicio-ubicaciones');
 const base=validarEntornoCCI_V2(); assert.equal(base,'cci_v2_integracion_test'); assert.ok(process.env.MONGODB_URI_CCI_V2);
 try{
 await mongoose.connect(process.env.MONGODB_URI_CCI_V2,{dbName:base,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000});
 assert.equal(mongoose.connection.name,base);
 const cols=await mongoose.connection.db.listCollections({},{nameOnly:true}).toArray(); assert.equal(cols.length,12);
 for(const c of cols)assert.equal(await mongoose.connection.db.collection(c.name).countDocuments({}),0);
 limpiar=true;
 await prueba('registro y trazabilidad',async()=>{const u=await s.registrarUbicacion({nombre:' Laboratorio A '},uid);id=String(u._id);assert.equal(u.nombre,'Laboratorio A');assert.equal(u.creadoPor,uid);assert.equal(u.activo,true);});
 await prueba('duplicado sin distinguir mayusculas',()=>rechaza(()=>s.registrarUbicacion({nombre:'laboratorio a'},uid),409));
 await prueba('datos invalidos',async()=>{for(const datos of [{nombre:' '},{nombre:'A',activo:true},{nombre:12},{}])await rechaza(()=>s.registrarUbicacion(datos,uid),400);});
 await prueba('usuario no autenticado',()=>rechaza(()=>s.registrarUbicacion({nombre:'Laboratorio B'},''),401));
 await prueba('consulta y listado',async()=>{assert.equal(String((await s.consultarUbicacion(id))._id),id);assert.equal((await s.listarUbicaciones()).length,1);});
 await prueba('identificador y filtro invalidos',async()=>{await rechaza(()=>s.consultarUbicacion('abc'),400);await rechaza(()=>s.listarUbicaciones('true'),400);});
 await prueba('ubicacion inexistente',()=>rechaza(()=>s.consultarUbicacion(String(new mongoose.Types.ObjectId())),404));
 await prueba('actualizacion y trazabilidad',async()=>{const u=await s.actualizarUbicacion(id,{nombre:'Laboratorio B'},uid);assert.equal(u.nombre,'Laboratorio B');assert.equal(u.actualizadoPor,uid);assert.equal((await s.consultarUbicacion(id)).nombre,'Laboratorio B');});
 await prueba('desactivacion y filtros',async()=>{await s.cambiarEstadoUbicacion(id,false,uid);assert.equal((await s.listarUbicaciones()).length,0);assert.equal((await s.listarUbicaciones(true)).length,1);});
 await prueba('reactivacion y persistencia',async()=>{await rechaza(()=>s.cambiarEstadoUbicacion(id,'true',uid),400);await s.cambiarEstadoUbicacion(id,true,uid);assert.equal((await s.consultarUbicacion(id)).activo,true);assert.equal(await Ubicacion.countDocuments({creadoPor:uid}),1);});
 }finally{try{if(limpiar&&mongoose.connection.name===base){await Ubicacion.deleteMany({creadoPor:uid});let n=0;for(const c of await mongoose.connection.db.listCollections({},{nameOnly:true}).toArray())n+=await mongoose.connection.db.collection(c.name).countDocuments({});console.log('Documentos finales:',n);assert.equal(n,0);}}finally{await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}}
}
main().catch(e=>{console.error('Prueba detenida:',e.name,e.code||'');process.exitCode=1;});
