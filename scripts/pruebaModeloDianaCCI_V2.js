const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Modelo = require('../models/parametroDiana');
const { generarIdentidadEstadistica } = require('../utils/identidadEstadisticaCCI_V2');
const identidad = generarIdentidadEstadistica({departamentoId:'1'.repeat(24),analitoId:'2'.repeat(24),equipoId:'3'.repeat(24),cicloEstadisticoId:'4'.repeat(24),loteControl:'CONTROL-001',versionConfiguracion:1});
const { esquema, ...campos } = identidad;
const base = {...campos,nivelControl:'Nivel 1',minimo:90,media:100,maximo:110,unidadMedida:'mg/dL',fechaCaducidad:new Date('2027-12-31T00:00:00Z'),version:1,creadoPor:'usuario-prueba'};
async function main(){
    let total=0, correctas=0;
    async function probar(nombre,fn){total++;try{await fn();correctas++;console.log('CORRECTO:',nombre);}catch(e){console.error('ERROR:',nombre,e.message);}}
    await probar('modelo valido',()=>new Modelo(base).validate());
    for(const campo of Object.keys(base)) await probar(`campo obligatorio ${campo}`,()=>assert.rejects(async()=>new Modelo({...base,[campo]:undefined}).validate()));
    for(const cambio of [{minimo:110},{media:111},{media:89},{maximo:Infinity},{version:0},{version:1.5},{nivelControl:'Nivel 4'},{loteControl:'OTRO'},{claveEstadistica:'a'.repeat(64)},{activo:false},{fechaDesactivacion:new Date()}]) await probar(`rechazar ${JSON.stringify(cambio)}`,()=>assert.rejects(async()=>new Modelo({...base,...cambio}).validate()));
    await probar('desactivacion documentada',()=>new Modelo({...base,activo:false,desactivadoPor:'usuario-prueba',fechaDesactivacion:new Date()}).validate());
    await probar('indices unicos',()=>{const indices=Modelo.schema.indexes();assert.equal(indices.filter(([,o])=>o.unique).length,2);assert.ok(indices.some(([,o])=>o.unique&&o.partialFilterExpression?.activo===true));});
    await probar('coleccion y seguridad',()=>{assert.equal(Modelo.collection.name,'parametrosDiana');assert.equal(Modelo.schema.options.autoCreate,false);assert.equal(Modelo.schema.options.autoIndex,false);assert.equal(mongoose.connection.readyState,0);});
    console.log({totalPruebas:total,pruebasExitosas:correctas,pruebasFallidas:total-correctas,conexionMongoDB:mongoose.connection.readyState});process.exitCode=total===correctas?0:1;
}
main().catch(e=>{console.error(e);process.exitCode=1;});
