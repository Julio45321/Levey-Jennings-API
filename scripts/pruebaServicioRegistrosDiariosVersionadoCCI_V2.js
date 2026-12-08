const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const servicio = require('../services/registrosDiarios.service');
const Registro = require('../models/registroDiario');
const Departamento = require('../models/departamento');
const Equipo = require('../models/equipo');
const Analito = require('../models/analito');
const { obtenerFechaLaboratorio } = require('../utils/fechasLaboratorio');
const d='507f1f77bcf86cd799439011', e='507f1f77bcf86cd799439012', a='507f1f77bcf86cd799439013', r='507f1f77bcf86cd799439014';
const cambios=[];
let exitosas=0, fallidas=0;
function simular(obj,k,v){const previo=Object.getOwnPropertyDescriptor(obj,k);Object.defineProperty(obj,k,{configurable:true,writable:true,value:v});cambios.push(()=>previo?Object.defineProperty(obj,k,previo):delete obj[k]);}
async function prueba(nombre,fn){try{await fn();exitosas++;console.log('Correcto:',nombre);}catch(error){fallidas++;console.error('Fallido:',nombre,error.message);}}
const rechazo=(fn,status)=>assert.rejects(fn,error=>error.status===status);
async function main(){
    assert.equal(mongoose.connection.readyState,0);
    const entorno={CCI_V2_ENABLED:'true',MODO_PRUEBAS:'true',ENTORNO_DEMO:'false',HOST:'127.0.0.1',FIREBASE_DEMO_ENABLED:'true',DEMO_AUTH_ENABLED:'false'};
    const anterior=Object.fromEntries([...Object.keys(entorno),'RENDER'].map(k=>[k,process.env[k]]));
    try{
        Object.assign(process.env,entorno);delete process.env.RENDER;
        const abrir=(id=d,uid='uid')=>servicio.abrirRegistroDiario(id,uid);
        const consultar=(fecha=obtenerFechaLaboratorio())=>servicio.consultarRegistroDiario(d,fecha);
        const cerrar=(id=r,uid='uid')=>servicio.cerrarRegistroDiario(id,uid);
        await prueba('sin conexion',()=>rechazo(()=>abrir(),503));
        simular(mongoose.connection,'readyState',1);simular(mongoose.connection,'name','cci_v2_integracion_test');
        const dept={nombre:'Quimica Clinica',activo:true};
        const eq={_id:e,nombre:'Analizador',codigo:'EQ1',numeroSerie:'SN1',modelo:'M1',marca:'Demo',ubicacion:'Area 1'};
        const an={_id:a,equipoId:e,nombre:'Glucosa',codigo:'GLU',unidadMedida:'mg/dL',nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'}],medicionesPorNivel:2,versionConfiguracion:1};
        let departamento=dept,equipos=[eq],analitos=[an],existente=null,documento=null,errorGuardar=null,guardado=null,filtro=null,opciones=null,fin=0,transacciones=0;
        const session={withTransaction:async fn=>{transacciones++;return fn();},endSession:async()=>{fin++;}};
        const consulta=v=>({session:s=>{assert.equal(s,session);return consulta(v);},sort:()=>consulta(v),lean:async()=>v});
        simular(mongoose,'startSession',async()=>session);
        simular(Registro,'findOne',f=>{filtro=f;return consulta(existente);});
        simular(Departamento,'findById',()=>consulta(departamento));
        simular(Analito,'find',()=>consulta(analitos));
        simular(Equipo,'find',()=>consulta(equipos));
        simular(Registro,'findById',async()=>documento);
        simular(Registro.prototype,'save',async function(o){if(errorGuardar)throw errorGuardar;await this.validate();guardado=this.toObject();opciones=o;return this;});
        await prueba('id invalido',()=>rechazo(()=>abrir('x'),400));
        await prueba('uid obligatorio',()=>rechazo(()=>abrir(d,''),401));
        await prueba('apertura valida',async()=>{const v=await abrir(d,' uid ');assert.equal(v.creadoPor,'uid');assert.equal(v.estado,'abierto');assert.equal(v.totalAnalitos,1);assert.equal(v.totalRegistrados,0);assert.equal(opciones.session,session);});
        await prueba('fecha normalizada',async()=>{await abrir();assert.equal(filtro.fechaRegistro.toISOString(),obtenerFechaLaboratorio()+'T00:00:00.000Z');});
        await prueba('copia historica',async()=>{const v=await abrir();assert.equal(v.analitos[0].equipo.numeroSerie,'SN1');assert.equal(v.analitos[0].nombre,'Glucosa');assert.equal(v.analitos[0].medicionesPorNivel,2);});
        // comprobar la version historica de cada fila
        await prueba('conservar version inicial',async()=>{const v=await abrir();assert.equal(v.analitos[0].versionConfiguracion,1);});
        await prueba('conservar version posterior',async()=>{analitos=[{...an,versionConfiguracion:3}];try{const v=await abrir();assert.equal(v.analitos[0].versionConfiguracion,3);}finally{analitos=[an];}});
        await prueba('rechazar version ausente',async()=>{analitos=[{...an,versionConfiguracion:undefined}];try{await rechazo(()=>abrir(),409);}finally{analitos=[an];}});
        await prueba('rechazar version cero',async()=>{analitos=[{...an,versionConfiguracion:0}];try{await rechazo(()=>abrir(),409);}finally{analitos=[an];}});
        await prueba('rechazar version decimal',async()=>{analitos=[{...an,versionConfiguracion:1.5}];try{await rechazo(()=>abrir(),409);}finally{analitos=[an];}});
        await prueba('no sobrescribir version de jornada existente',async()=>{existente={_id:r,estado:'abierto',analitos:[{versionConfiguracion:1}]};analitos=[{...an,versionConfiguracion:2}];guardado=null;try{const v=await abrir();assert.equal(v.analitos[0].versionConfiguracion,1);assert.equal(guardado,null);}finally{existente=null;analitos=[an];}});
        await prueba('recupera existente',async()=>{existente={_id:r,estado:'abierto'};guardado=null;try{assert.equal(await abrir(),existente);assert.equal(guardado,null);}finally{existente=null;}});
        await prueba('recupera cerrado sin reabrir',async()=>{existente={_id:r,estado:'cerrado'};try{assert.equal((await abrir()).estado,'cerrado');}finally{existente=null;}});
        await prueba('departamento inexistente',async()=>{departamento=null;try{await rechazo(()=>abrir(),404);}finally{departamento=dept;}});
        await prueba('departamento inactivo',async()=>{departamento={...dept,activo:false};try{await rechazo(()=>abrir(),409);}finally{departamento=dept;}});
        await prueba('sin analitos',async()=>{analitos=[];try{await rechazo(()=>abrir(),409);}finally{analitos=[an];}});
        await prueba('equipo incompatible o ausente',async()=>{equipos=[];try{await rechazo(()=>abrir(),409);}finally{equipos=[eq];}});
        await prueba('duplicado simulado',async()=>{errorGuardar={code:11000};try{await rechazo(()=>abrir(),409);}finally{errorGuardar=null;}});
        await prueba('sesion cerrada incluso ante error',async()=>{const antes=fin,t=transacciones;departamento=null;try{await rechazo(()=>abrir(),404);assert.equal(fin,antes+1);assert.equal(transacciones,t+1);}finally{departamento=dept;}});
        await prueba('consulta valida',async()=>{existente={_id:r};try{assert.equal(await consultar(),existente);assert.equal(filtro.departamentoId,d);}finally{existente=null;}});
        await prueba('consulta inexistente',()=>rechazo(()=>consultar(),404));
        await prueba('fecha invalida',()=>rechazo(()=>consultar('2026-02-30'),400));
        await prueba('cierre id invalido',()=>rechazo(()=>cerrar('x'),400));
        await prueba('cierre uid obligatorio',()=>rechazo(()=>cerrar(r,''),401));
        await prueba('cierre inexistente',()=>rechazo(()=>cerrar(),404));
        await prueba('cierre sin corridas',async()=>{documento={estado:'abierto',analitos:[{estado:'pendiente'}]};try{await rechazo(()=>cerrar(),409);}finally{documento=null;}});
        await prueba('cierre repetido',async()=>{documento={estado:'cerrado'};try{await rechazo(()=>cerrar(),409);}finally{documento=null;}});
        function registrado(){return {estado:'abierto',analitos:[{estado:'registrado'},{estado:'pendiente'}],save:async function(){},toObject(){return {...this};}};}
        await prueba('cierre parcial y auditoria',async()=>{documento=registrado();try{const v=await cerrar(r,' supervisor ');assert.equal(v.estado,'cerrado');assert.equal(v.cerradoPor,'supervisor');assert.equal(v.actualizadoPor,'supervisor');assert.ok(v.fechaCierre instanceof Date);assert.equal(v.analitos[1].estado,'pendiente');}finally{documento=null;}});
        await prueba('conflicto de version simulado',async()=>{documento=registrado();documento.save=async()=>{throw Object.assign(new Error('conflicto'),{name:'VersionError'});};try{await rechazo(()=>cerrar(),409);}finally{documento=null;}});
    }finally{cambios.reverse().forEach(fn=>fn());for(const [k,v] of Object.entries(anterior)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
    console.log('RESUMEN FINAL SERVICIO REGISTROS DIARIOS CCI V2 (SIMULADO)');
    console.log({totalPruebas:exitosas+fallidas,pruebasExitosas:exitosas,pruebasFallidas:fallidas});if(fallidas)process.exitCode=1;
}
main().catch(error=>{console.error(error);process.exitCode=1;});