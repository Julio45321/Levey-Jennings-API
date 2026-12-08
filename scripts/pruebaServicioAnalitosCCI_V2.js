const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const servicio = require('../services/analitos.service');
const Analito = require('../models/analito');
const Equipo = require('../models/equipo');
const Departamento = require('../models/departamento');
const d = '507f1f77bcf86cd799439011';
const e = '507f1f77bcf86cd799439012';
const a = '507f1f77bcf86cd799439013';
const datos = { departamentoId:d, equipoId:e, nombre:'Glucosa', codigo:'GLU-01', unidadMedida:'mg/dL', nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'}], medicionesPorNivel:2 };
const cambios=[];
let exitosas=0, fallidas=0;
function simular(obj, clave, valor) {
    const descriptor=Object.getOwnPropertyDescriptor(obj,clave);
    Object.defineProperty(obj,clave,{configurable:true,writable:true,value:valor});
    cambios.push(()=>descriptor?Object.defineProperty(obj,clave,descriptor):delete obj[clave]);
}
async function prueba(nombre,fn) {
    try { await fn(); exitosas++; console.log('Correcto:',nombre); }
    catch(error) { fallidas++; console.error('Fallido:',nombre,error.message); }
}
const rechazo=(fn,status)=>assert.rejects(fn,error=>error.status===status);
async function main(){
    assert.equal(mongoose.connection.readyState,0);
    const entorno={CCI_V2_ENABLED:'true',MODO_PRUEBAS:'true',ENTORNO_DEMO:'false',HOST:'127.0.0.1',FIREBASE_DEMO_ENABLED:'true',DEMO_AUTH_ENABLED:'false'};
    const anterior=Object.fromEntries([...Object.keys(entorno),'RENDER'].map(k=>[k,process.env[k]]));
    try {
        Object.assign(process.env,entorno); delete process.env.RENDER;
        await prueba('sin conexion',()=>rechazo(()=>servicio.listarAnalitos(),503));
        simular(mongoose.connection,'readyState',1);
        simular(mongoose.connection,'name','cci_v2_integracion_test');
        let departamento={activo:true}, equipo={activo:true,departamentoId:d}, analito={...datos,_id:a,activo:true}, escritura,filtro,errorCrear,resultadoNulo=false;
        simular(Departamento,'findById',()=>({select:()=>({lean:async()=>departamento})}));
        simular(Equipo,'findById',()=>({select:()=>({lean:async()=>equipo})}));
        simular(Analito,'create',async v=>{if(errorCrear)throw errorCrear; escritura=v;return v;});
        simular(Analito,'find',f=>{filtro=f;return {sort:()=>({lean:async()=>[analito]})};});
        simular(Analito,'findById',()=>({lean:async()=>analito}));
        simular(Analito,'findOneAndUpdate',async(f,u,o)=>{escritura={f,u,o};return resultadoNulo?null:analito;});
        const registrar=(v=datos,uid='uid')=>servicio.registrarAnalito(v,uid);
        await prueba('registro y auditoria',async()=>{await registrar(datos,' uid ');assert.deepEqual(escritura,{...datos,activo:true,creadoPor:'uid'});});
        await prueba('uid obligatorio',()=>rechazo(()=>registrar(datos,''),401));
        await prueba('auditoria protegida',()=>rechazo(()=>registrar({...datos,creadoPor:'otro'}),400));
        await prueba('campo ausente',()=>{const {nombre,...resto}=datos;return rechazo(()=>registrar(resto),400);});
        await prueba('departamento id invalido',()=>rechazo(()=>registrar({...datos,departamentoId:'x'}),400));
        await prueba('equipo id invalido',()=>rechazo(()=>registrar({...datos,equipoId:'x'}),400));
        await prueba('niveles duplicados',()=>rechazo(()=>registrar({...datos,nivelesControl:[datos.nivelesControl[0],datos.nivelesControl[0]]}),400));
        await prueba('tipo de nivel invalido',()=>rechazo(()=>registrar({...datos,nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'x'}]}),400));
        await prueba('mediciones tipo estricto',()=>rechazo(()=>registrar({...datos,medicionesPorNivel:'2'}),400));
        await prueba('orden invalido',()=>rechazo(()=>registrar({...datos,orden:1.5}),400));
        await prueba('departamento inexistente',async()=>{departamento=null;try{await rechazo(()=>registrar(),404);}finally{departamento={activo:true};}});
        await prueba('departamento inactivo',async()=>{departamento.activo=false;try{await rechazo(()=>registrar(),409);}finally{departamento.activo=true;}});
        await prueba('equipo inexistente',async()=>{equipo=null;try{await rechazo(()=>registrar(),404);}finally{equipo={activo:true,departamentoId:d};}});
        await prueba('equipo inactivo',async()=>{equipo.activo=false;try{await rechazo(()=>registrar(),409);}finally{equipo.activo=true;}});
        await prueba('equipo de otro departamento',async()=>{equipo.departamentoId=e;try{await rechazo(()=>registrar(),409);}finally{equipo.departamentoId=d;}});
        await prueba('duplicado simulado',async()=>{errorCrear={code:11000};try{await rechazo(()=>registrar(),409);}finally{errorCrear=null;}});
        await prueba('listado activos',async()=>{await servicio.listarAnalitos();assert.deepEqual(filtro,{activo:true});});
        await prueba('listado por departamento y equipo',async()=>{await servicio.listarAnalitos({departamentoId:d,equipoId:e,incluirInactivos:true});assert.deepEqual(filtro,{departamentoId:d,equipoId:e});});
        await prueba('filtro booleano estricto',()=>rechazo(()=>servicio.listarAnalitos({incluirInactivos:'true'}),400));
        await prueba('consulta individual',async()=>assert.equal(await servicio.consultarAnalito(a),analito));
        await prueba('consulta inexistente',async()=>{const previo=analito;analito=null;try{await rechazo(()=>servicio.consultarAnalito(a),404);}finally{analito=previo;}});
        await prueba('actualizacion y auditoria',async()=>{await servicio.actualizarAnalito(a,{nombre:' Nuevo '},'uid');assert.deepEqual(escritura.u.$set,{nombre:'Nuevo',actualizadoPor:'uid'});assert.equal(escritura.o.runValidators,true);});
        await prueba('codigo inmutable',()=>rechazo(()=>servicio.actualizarAnalito(a,{codigo:'OTRO'},'uid'),409));
        await prueba('equipo inmutable',()=>rechazo(()=>servicio.actualizarAnalito(a,{equipoId:d},'uid'),409));
        await prueba('departamento inmutable',()=>rechazo(()=>servicio.actualizarAnalito(a,{departamentoId:e},'uid'),409));
        await prueba('desactivacion',async()=>{await servicio.cambiarEstadoAnalito(a,false,'uid');assert.deepEqual(escritura.u.$set,{activo:false,actualizadoPor:'uid'});});
        await prueba('activacion',async()=>{await servicio.cambiarEstadoAnalito(a,true,'uid');assert.equal(escritura.u.$set.activo,true);});
        await prueba('activacion con equipo inactivo',async()=>{equipo.activo=false;try{await rechazo(()=>servicio.cambiarEstadoAnalito(a,true,'uid'),409);}finally{equipo.activo=true;}});
        await prueba('estado invalido',()=>rechazo(()=>servicio.cambiarEstadoAnalito(a,'true','uid'),400));
        await prueba('actualizacion sin coincidencia',async()=>{resultadoNulo=true;try{await rechazo(()=>servicio.actualizarAnalito(a,{nombre:'Nuevo'},'uid'),409);}finally{resultadoNulo=false;}});
    } finally {
        cambios.reverse().forEach(fn=>fn());
        for(const [k,v] of Object.entries(anterior)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
    }
    console.log('RESUMEN FINAL SERVICIO ANALITOS CCI V2 (SIMULADO)');
    console.log({totalPruebas:exitosas+fallidas,pruebasExitosas:exitosas,pruebasFallidas:fallidas});
    if(fallidas)process.exitCode=1;
}
main().catch(error=>{console.error(error);process.exitCode=1;});