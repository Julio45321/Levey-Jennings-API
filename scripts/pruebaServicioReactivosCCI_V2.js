const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const servicio = require('../services/reactivos.service');
const Reactivo = require('../models/reactivo');
const Analito = require('../models/analito');
const Equipo = require('../models/equipo');
const Departamento = require('../models/departamento');
const { obtenerFechaLaboratorio, normalizarFechaLaboratorio } = require('../utils/fechasLaboratorio');
const a = '507f1f77bcf86cd799439011', d = '507f1f77bcf86cd799439012', e = '507f1f77bcf86cd799439013', r = '507f1f77bcf86cd799439014';
const hoy = obtenerFechaLaboratorio();
const fecha = dias => { const f = normalizarFechaLaboratorio(hoy); f.setUTCDate(f.getUTCDate()+dias); return f.toISOString().slice(0,10); };
const datos = { analitoId:a, nombre:'Glucosa', codigoReactivo:'GLU', fechaCaducidad:fecha(90) };
const cambios=[];
let exitosas=0, fallidas=0;
function simular(obj, clave, valor) {
    const descriptor=Object.getOwnPropertyDescriptor(obj,clave);
    Object.defineProperty(obj,clave,{configurable:true,writable:true,value:valor});
    cambios.push(()=>descriptor?Object.defineProperty(obj,clave,descriptor):delete obj[clave]);
}
async function prueba(nombre,fn){try{await fn();exitosas++;console.log('Correcto:',nombre);}catch(error){fallidas++;console.error('Fallido:',nombre,error.message);}}
const rechazo=(fn,status)=>assert.rejects(fn,error=>error.status===status);
async function main(){
    assert.equal(mongoose.connection.readyState,0);
    const entorno={CCI_V2_ENABLED:'true',MODO_PRUEBAS:'true',ENTORNO_DEMO:'false',HOST:'127.0.0.1',FIREBASE_DEMO_ENABLED:'true',DEMO_AUTH_ENABLED:'false'};
    const anterior=Object.fromEntries([...Object.keys(entorno),'RENDER'].map(k=>[k,process.env[k]]));
    try{
        Object.assign(process.env,entorno);delete process.env.RENDER;
        await prueba('sin conexion',()=>rechazo(()=>servicio.listarReactivos(),503));
        simular(mongoose.connection,'readyState',1);simular(mongoose.connection,'name','cci_v2_integracion_test');
        const base={...datos,_id:r,fechaCaducidad:normalizarFechaLaboratorio(datos.fechaCaducidad),activo:false,creadoPor:'uid',fechaActivacion:null,fechaDesactivacion:null};
        let reactivo={...base}, analito={activo:true,departamentoId:d,equipoId:e}, departamento={activo:true}, equipo={activo:true,departamentoId:d}, escritura,filtro,errorCrear,nulo=false;
        simular(Analito,'findById',()=>({lean:async()=>analito}));
        simular(Departamento,'findById',()=>({lean:async()=>departamento}));
        simular(Equipo,'findById',()=>({lean:async()=>equipo}));
        simular(Reactivo,'create',async v=>{if(errorCrear)throw errorCrear;await new Reactivo(v).validate();escritura=v;return v;});
        simular(Reactivo,'find',f=>{filtro=f;return {sort:()=>({lean:async()=>[reactivo]})};});
        simular(Reactivo,'findById',()=>({lean:async()=>reactivo}));
        simular(Reactivo,'findByIdAndUpdate',async(id,u,o)=>{escritura={id,u,o};return nulo?null:reactivo;});
        simular(Reactivo,'findOneAndUpdate',async(f,u,o)=>{escritura={f,u,o};return nulo?null:reactivo;});
        const registrar=(v=datos,uid='uid')=>servicio.registrarReactivo(v,uid);
        const estado=(v)=>servicio.cambiarEstadoReactivo(r,v,'uid');
        const conReactivo=async(v,fn)=>{const previo=reactivo;reactivo=v;try{await fn();}finally{reactivo=previo;}};
        await prueba('registro inactivo y auditoria',async()=>{await registrar(datos,' uid ');assert.equal(escritura.activo,false);assert.equal(escritura.creadoPor,'uid');assert.equal(escritura.fechaCaducidad.toISOString().slice(0,10),datos.fechaCaducidad);});
        await prueba('lote de reactivo no permitido en registro',()=>rechazo(()=>registrar({...datos,loteReactivo:'L1'}),400));
        await prueba('uid obligatorio',()=>rechazo(()=>registrar(datos,''),401));
        await prueba('auditoria protegida',()=>rechazo(()=>registrar({...datos,creadoPor:'otro'}),400));
        await prueba('campo ausente',()=>{const {nombre,...resto}=datos;return rechazo(()=>registrar(resto),400);});
        await prueba('analito id invalido',()=>rechazo(()=>registrar({...datos,analitoId:'x'}),400));
        await prueba('fecha invalida',()=>rechazo(()=>registrar({...datos,fechaCaducidad:'2026-02-30'}),400));
        await prueba('apertura futura',()=>rechazo(()=>registrar({...datos,fechaApertura:fecha(1)}),400));
        await prueba('apertura posterior a caducidad',()=>rechazo(()=>registrar({...datos,fechaCaducidad:fecha(-2),fechaApertura:fecha(-1)}),400));
        await prueba('analito inexistente',async()=>{const p=analito;analito=null;try{await rechazo(()=>registrar(),404);}finally{analito=p;}});
        await prueba('analito inactivo',async()=>{analito.activo=false;try{await rechazo(()=>registrar(),409);}finally{analito.activo=true;}});
        await prueba('departamento inactivo',async()=>{departamento.activo=false;try{await rechazo(()=>registrar(),409);}finally{departamento.activo=true;}});
        await prueba('equipo inactivo',async()=>{equipo.activo=false;try{await rechazo(()=>registrar(),409);}finally{equipo.activo=true;}});
        await prueba('equipo de otro departamento',async()=>{equipo.departamentoId=e;try{await rechazo(()=>registrar(),409);}finally{equipo.departamentoId=d;}});
        await prueba('duplicado simulado',async()=>{errorCrear={code:11000};try{await rechazo(()=>registrar(),409);}finally{errorCrear=null;}});
        await prueba('listado activos',async()=>{await servicio.listarReactivos();assert.deepEqual(filtro,{activo:true});});
        await prueba('listado por analito',async()=>{await servicio.listarReactivos({analitoId:a,incluirInactivos:true});assert.deepEqual(filtro,{analitoId:a});});
        await prueba('filtro booleano estricto',()=>rechazo(()=>servicio.listarReactivos({incluirInactivos:'true'}),400));
        await prueba('consulta individual',async()=>assert.equal(await servicio.consultarReactivo(r),reactivo));
        await prueba('consulta inexistente',()=>conReactivo(null,()=>rechazo(()=>servicio.consultarReactivo(r),404)));
        await prueba('actualizacion observaciones',async()=>{await servicio.actualizarReactivo(r,{observaciones:' Nota '},'uid');assert.deepEqual(escritura.u.$set,{observaciones:'Nota',actualizadoPor:'uid'});assert.equal(escritura.o.runValidators,true);});
        await prueba('lote de reactivo no permitido en actualizacion',()=>rechazo(()=>servicio.actualizarReactivo(r,{loteReactivo:'OTRO'},'uid'),400));
        await prueba('caducidad protegida',()=>rechazo(()=>servicio.actualizarReactivo(r,{fechaCaducidad:fecha(100)},'uid'),400));
        await prueba('activacion vigente',async()=>{await estado(true);assert.equal(escritura.u.$set.activo,true);assert.ok(escritura.u.$set.fechaActivacion instanceof Date);assert.equal(escritura.f.activo,false);assert.equal(escritura.f.fechaActivacion,null);});
        await prueba('caducado rechazado',()=>conReactivo({...base,fechaCaducidad:normalizarFechaLaboratorio(fecha(-1))},()=>rechazo(()=>estado(true),409)));
        await prueba('caducidad hoy rechazada',()=>conReactivo({...base,fechaCaducidad:normalizarFechaLaboratorio(hoy)},()=>rechazo(()=>estado(true),409)));
        const activo={...base,activo:true,fechaActivacion:new Date(Date.now()-60000)};
        await prueba('desactivacion',()=>conReactivo(activo,async()=>{await estado(false);assert.equal(escritura.u.$set.activo,false);assert.ok(escritura.u.$set.fechaDesactivacion instanceof Date);assert.equal(escritura.f.activo,true);}));
        await prueba('reactivacion rechazada',()=>conReactivo({...activo,activo:false,fechaDesactivacion:new Date()},()=>rechazo(()=>estado(true),409)));
        await prueba('estado repetido',()=>rechazo(()=>estado(false),409));
        await prueba('estado tipo estricto',()=>rechazo(()=>estado('true'),400));
        await prueba('conflicto de actualizacion simulado',async()=>{nulo=true;try{await rechazo(()=>estado(true),409);}finally{nulo=false;}});
    }finally{
        cambios.reverse().forEach(fn=>fn());
        for(const [k,v] of Object.entries(anterior)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
    }
    console.log('RESUMEN FINAL SERVICIO REACTIVOS CCI V2 (SIMULADO)');
    console.log({totalPruebas:exitosas+fallidas,pruebasExitosas:exitosas,pruebasFallidas:fallidas});
    if(fallidas)process.exitCode=1;
}
main().catch(error=>{console.error(error);process.exitCode=1;});
