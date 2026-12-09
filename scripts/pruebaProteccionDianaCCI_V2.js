'use strict';
const assert = require('node:assert/strict');
const { protegerTrazabilidadDiana } = require('../utils/protegerTrazabilidadDiana');
// simular el registro de middleware sin conexion a mongodb
const hooks = {};
protegerTrazabilidadDiana({pre(ops, fn) { for (const op of [].concat(ops)) hooks[op] = fn; }}, ['evaluacionDiana','valor','resumenDiana','minimo']);
let exitos = 0, fallos = 0;
function prueba(nombre, fn) { try { fn(); exitos++; console.log('CORRECTO:', nombre); } catch(e) { fallos++; console.error('ERROR:', nombre,e.message); } }
function ejecutar(op, update, opciones = {}) { hooks[op].call({getUpdate:()=>update,getOptions:()=>opciones}); }
function rechazar(op, update, opciones) { assert.throws(()=>ejecutar(op,update,opciones), {codigo:'TRAZABILIDAD_DIANA_INMUTABLE'}); }
for (const op of ['updateOne','updateMany','findOneAndUpdate']) {
    prueba(op+' evaluacion',()=>rechazar(op,{$set:{'evaluacionDiana.valor':10}}));
    prueba(op+' estado permitido',()=>ejecutar(op,{$set:{estado:'excluida',analisisId:null}}));
}
for (const [nombre, update] of Object.entries({unset:{$unset:{resumenDiana:1}},rename:{$rename:{estado:'evaluacionDiana'}},renameOrigen:{$rename:{valor:'otro'}},directo:{valor:1},inc:{$inc:{minimo:1}},pipeline:[{$set:{valor:1}}],desconocido:{$foo:{estado:1}}})) prueba(nombre,()=>rechazar('updateOne',update));
prueba('upsert',()=>rechazar('updateOne',{$set:{estado:'valida'}},{upsert:true}));
for (const op of ['replaceOne','findOneAndReplace','bulkWrite']) prueba(op,()=>rechazar(op,{}));
prueba('save historico',()=>assert.throws(()=>hooks.save.call({isNew:false,modifiedPaths:()=>['evaluacionDiana.valor']}),{codigo:'TRAZABILIDAD_DIANA_INMUTABLE'}));
prueba('save revision',()=>hooks.save.call({isNew:false,modifiedPaths:()=>['estado','investigacion']}));
prueba('save nuevo',()=>hooks.save.call({isNew:true,modifiedPaths:()=>['valor','evaluacionDiana']}));
console.log({totalPruebas:exitos+fallos,pruebasExitosas:exitos,pruebasFallidas:fallos});
process.exitCode=fallos?1:0;
