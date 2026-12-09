const assert = require('node:assert/strict');
const mongoose = require('mongoose');
Object.assign(process.env, {CCI_V2_ENABLED:'true', MODO_PRUEBAS:'true', ENTORNO_DEMO:'false', HOST:'127.0.0.1', FIREBASE_DEMO_ENABLED:'true', DEMO_AUTH_ENABLED:'false'});
delete process.env.RENDER;
const Registro = require('../models/registroDiario');
const Analito = require('../models/analito');
const Equipo = require('../models/equipo');
const Departamento = require('../models/departamento');
const Reactivo = require('../models/reactivo');
const {obtenerFechaLaboratorio} = require('../utils/fechasLaboratorio');
const {prepararCapturaRegistroDiario: preparar} = require('../services/capturaRegistroDiario.service');
const id = () => new mongoose.Types.ObjectId().toString();
const hoy = obtenerFechaLaboratorio();
const ids = {registro:id(), analito:id(), equipo:id(), departamento:id(), reactivo:id()};
const cliente = {};
const session = {client:cliente, inTransaction:()=>true};
let datos, registro, analito, equipo, departamento, reactivos, consultas, aprobadas=0;
const restaurar=[];
function sustituir(obj,k,v) {const d=Object.getOwnPropertyDescriptor(obj,k); restaurar.push(()=>d?Object.defineProperty(obj,k,d):delete obj[k]); Object.defineProperty(obj,k,{configurable:true,writable:true,value:v});}
function reset() {
 consultas=[];
 datos={registroDiarioId:ids.registro,analitoId:ids.analito,reactivoIds:[ids.reactivo],loteControl:' LOTE-001 ',mediciones:[{nivelControl:'Nivel 1',numeroMedicion:1,valor:99},{nivelControl:'Nivel 1',numeroMedicion:2,valor:101}]};
 registro={departamentoId:ids.departamento,estado:'abierto',fechaRegistro:new Date(hoy+'T00:00:00Z'),analitos:[{analitoId:ids.analito,equipoId:ids.equipo,estado:'pendiente',versionConfiguracion:1,nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'}],medicionesPorNivel:2}]};
 analito={activo:true,departamentoId:ids.departamento,equipoId:ids.equipo,versionConfiguracion:1};
 equipo={activo:true,departamentoId:ids.departamento}; departamento={activo:true};
 reactivos=[{_id:ids.reactivo,fechaCaducidad:new Date('2099-01-01T00:00:00Z')}];
}
function consulta(nombre,valor,filtro) {consultas.push({nombre,filtro});return {session(s){assert.equal(s,session);return {lean:async()=>valor,then:(ok,fail)=>Promise.resolve(valor).then(ok,fail)};}};}
const ejecutar=(extra={})=>preparar({datos,uid:' usuario-prueba ',session,...extra});
async function prueba(nombre,fn){reset();await fn();aprobadas++;console.log('CORRECTO: '+nombre);}
async function rechazo(nombre,status,cambio,extra={}){await prueba(nombre,async()=>{cambio();await assert.rejects(()=>ejecutar(extra),e=>e.status===status);});}
async function main(){
 assert.equal(mongoose.connection.readyState,0);
 try {
 sustituir(mongoose.connection,'readyState',1); sustituir(mongoose.connection,'name','cci_v2_integracion_test'); sustituir(mongoose.connection,'getClient',()=>cliente);
 sustituir(Registro,'findById',f=>consulta('registro',registro,f)); sustituir(Analito,'findById',f=>consulta('analito',analito,f)); sustituir(Equipo,'findById',f=>consulta('equipo',equipo,f)); sustituir(Departamento,'findById',f=>consulta('departamento',departamento,f)); sustituir(Reactivo,'find',f=>consulta('reactivos',reactivos,f));
 await prueba('contexto valido y filtros',async()=>{const r=await ejecutar();assert.equal(r.uid,'usuario-prueba');assert.equal(r.fechaCorrida,hoy);assert.equal(r.solicitud.loteControl,'LOTE-001');assert.deepEqual(r.niveles,[{nombre:'Nivel 1',tipo:'bajo',cantidadMediciones:2}]);assert.deepEqual(consultas.map(c=>c.nombre),['registro','analito','departamento','equipo','reactivos']);assert.deepEqual(consultas[4].filtro,{_id:{$in:[ids.reactivo]},analitoId:ids.analito,activo:true});});
 await rechazo('sin sesion',400,()=>{},{session:null});
 await rechazo('transaccion inactiva',400,()=>{},{session:{client:cliente,inTransaction:()=>false}});
 await rechazo('cliente ajeno',400,()=>{},{session:{client:{},inTransaction:()=>true}});
 await rechazo('sin usuario',401,()=>{},{uid:''});
 await rechazo('jornada inexistente',404,()=>registro=null);
 await rechazo('jornada cerrada',409,()=>registro.estado='cerrado');
 await rechazo('jornada anterior',409,()=>registro.fechaRegistro=new Date('2000-01-01'));
 await rechazo('analito ausente',409,()=>registro.analitos=[]);
 await rechazo('analito registrado',409,()=>registro.analitos[0].estado='registrado');
 await rechazo('analito inactivo',409,()=>analito.activo=false);
 await rechazo('departamento incompatible',409,()=>analito.departamentoId=id());
 await rechazo('equipo incompatible',409,()=>analito.equipoId=id());
 await rechazo('version incompatible',409,()=>analito.versionConfiguracion=2);
 await rechazo('departamento inactivo',409,()=>departamento.activo=false);
 await rechazo('equipo inactivo',409,()=>equipo.activo=false);
 await rechazo('equipo de otro departamento',409,()=>equipo.departamentoId=id());
 await rechazo('cantidad insuficiente',400,()=>datos.mediciones.pop());
 await rechazo('nivel no configurado',400,()=>datos.mediciones[1].nivelControl='Nivel 2');
 await rechazo('reactivo no recuperado',409,()=>reactivos=[]);
 await rechazo('reactivo caducado',409,()=>reactivos[0].fechaCaducidad=new Date('2000-01-01'));
 await rechazo('reactivo caduca hoy',409,()=>reactivos[0].fechaCaducidad=new Date(hoy+'T00:00:00Z'));
 await prueba('base incorrecta antes de consultar',async()=>{mongoose.connection.name='otra_base';try{await assert.rejects(ejecutar,e=>e.status===503);assert.equal(consultas.length,0);}finally{mongoose.connection.name='cci_v2_integracion_test';}});
 } finally {for(const fn of restaurar.reverse())fn();}
 assert.equal(mongoose.connection.readyState,0);aprobadas++;console.log('CORRECTO: sin conexion real');
 console.log({totalPruebas:24,pruebasExitosas:aprobadas,pruebasFallidas:24-aprobadas});
}
main().catch(e=>{console.error(e);process.exitCode=1;});
