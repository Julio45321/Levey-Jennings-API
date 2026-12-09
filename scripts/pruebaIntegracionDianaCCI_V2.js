const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const path = require('node:path');
// cargar el coordinador real con dependencias simuladas y sin conexion
const archivo = require.resolve('../services/integracionDiana.service');
const id = 'a'.repeat(24);
const base = 'cci_v2_integracion_test';
const niveles = ['Nivel 1','Nivel 2'];
const datos = niveles.map(nivelControl => ({nivelControl,minimo:90,media:100,maximo:110,fechaCaducidad:'2099-12-31'}));
let estado, llamadas, fallo, conexion, activo, transaccion, cierre;
const session = {inTransaction:()=>transaccion, async withTransaction(fn){const anterior=structuredClone(estado);transaccion=true;try{return await fn();}catch(e){estado=anterior;throw e;}finally{transaccion=false;}},async endSession(){cierre++;}};
const mongoose = {connection:{get readyState(){return conexion?1:0;},name:base},async startSession(){return session;}};
const analito = {_id:id,departamentoId:'b'.repeat(24),equipoId:'c'.repeat(24),versionConfiguracion:1,nivelesControl:niveles.map(nivelControl=>({nivelControl}))};
const deps = {
'mongoose':mongoose,
'../models/analito':{findById(){return {session(s){assert.equal(s,session);return {async lean(){return {...analito,activo};}};}};}},
'../config/entornoCCI_V2':{validarEntornoCCI_V2:()=>base},
'./ciclosEstadisticos.service':{async obtenerOCrearCicloEstadistico({datos:d,session:s}){assert.equal(s,session);llamadas.push('ciclo');const previo=estado.ciclos.at(-1);const nuevo=!previo||previo.loteControl!==d.loteControl;const ciclo=nuevo?{...d,_id:String(estado.ciclos.length+1).padStart(24,'0')}:previo;if(nuevo)estado.ciclos.push(ciclo);return {ciclo,cicloCreado:nuevo};}},
'./parametrosDiana.service':{validarDatosDiana(d){if(!d||!Number.isFinite(d.media))throw Error('datos invalidos');return d;},async registrarParametrosDiana({cicloId,datos:d,session:s}){assert.equal(s,session);llamadas.push('registrar');if(d.nivelControl===fallo)throw Error('fallo simulado');const p={...d,cicloId};estado.parametros.push(p);return p;},async obtenerParametrosDiana({cicloId,nivelControl,session:s}){assert.equal(s,session);llamadas.push('consultar');const p=estado.parametros.find(x=>x.cicloId===cicloId&&x.nivelControl===nivelControl);if(!p)throw Error('parametro ausente');return p;}}
};
const mod=new Module(archivo,module);mod.filename=archivo;mod.paths=Module._nodeModulePaths(path.dirname(archivo));mod.require=n=>{if(!Object.hasOwn(deps,n))throw Error('dependencia no simulada: '+n);return deps[n];};mod._compile(fs.readFileSync(archivo,'utf8'),archivo);
const {prepararCicloDiana,prepararCicloDianaTransaccional: ejecutar}=mod.exports;
const entrada={analitoId:id,loteControl:'LOTE-A',uid:'usuario-prueba',parametrosDiana:datos};
function reset(){estado={ciclos:[],parametros:[]};llamadas=[];fallo=null;conexion=true;activo=true;transaccion=false;cierre=0;}
async function main(){let ok=0,fail=0;async function probar(nombre,fn){reset();try{await fn();ok++;console.log('CORRECTO:',nombre);}catch(e){fail++;console.error('ERROR:',nombre,e.message);}}
await probar('primer ciclo y dos niveles',async()=>{const r=await ejecutar(entrada);assert.equal(r.cicloCreado,true);assert.equal(r.parametrosDiana.length,2);assert.equal(estado.parametros.length,2);assert.equal(cierre,1);});
await probar('mismo lote conserva parametros',async()=>{await ejecutar(entrada);const r=await ejecutar({...entrada,parametrosDiana:[]});assert.equal(r.cicloCreado,false);assert.equal(estado.ciclos.length,1);assert.equal(estado.parametros.length,2);});
await probar('nuevo lote crea ciclo',async()=>{await ejecutar(entrada);await ejecutar({...entrada,loteControl:'LOTE-B'});assert.equal(estado.ciclos.length,2);assert.equal(estado.parametros.length,4);});
await probar('regreso a lote anterior crea otro ciclo',async()=>{await ejecutar(entrada);await ejecutar({...entrada,loteControl:'LOTE-B'});await ejecutar(entrada);assert.equal(estado.ciclos.length,3);});
await probar('nivel faltante revierte ciclo simulado',async()=>{await assert.rejects(ejecutar({...entrada,parametrosDiana:[datos[0]]}));assert.equal(estado.ciclos.length,0);});
await probar('fallo segundo nivel revierte ambos cambios simulados',async()=>{await ejecutar(entrada);const anterior=structuredClone(estado);fallo='Nivel 2';await assert.rejects(ejecutar({...entrada,loteControl:'LOTE-B'}),/fallo simulado/);assert.deepEqual(estado,anterior);assert.equal(cierre,2);});
await probar('rechazar sustitucion vigente',async()=>{await ejecutar(entrada);await assert.rejects(ejecutar(entrada));assert.equal(estado.parametros.length,2);});
await probar('rechazar nivel duplicado',async()=>{await assert.rejects(ejecutar({...entrada,parametrosDiana:[datos[0],datos[0]]}));assert.equal(llamadas.length,0);});
await probar('rechazar nivel no configurado',async()=>{await assert.rejects(ejecutar({...entrada,parametrosDiana:[{...datos[0],nivelControl:'Nivel 3'}]}));});
await probar('rechazar dato invalido',async()=>{await assert.rejects(ejecutar({...entrada,parametrosDiana:[{...datos[0],media:null}]}));});
await probar('rechazar analito inactivo',async()=>{activo=false;await assert.rejects(ejecutar(entrada),{status:409});});
await probar('rechazar base desconectada',async()=>{conexion=false;await assert.rejects(ejecutar(entrada),{status:503});});
await probar('rechazar ausencia de transaccion',async()=>{await assert.rejects(prepararCicloDiana({...entrada,session}),{status:500});});
await probar('rechazar usuario invalido',async()=>{await assert.rejects(ejecutar({...entrada,uid:''}),{status:401});});
await probar('rechazar lote vacio',async()=>{await assert.rejects(ejecutar({...entrada,loteControl:' '}),{status:400});});
console.log({totalPruebas:ok+fail,pruebasExitosas:ok,pruebasFallidas:fail,conexionMongoDB:0,operacionesSimuladas:true});process.exitCode=fail?1:0;}
main().catch(e=>{console.error(e);process.exitCode=1;});
