const assert = require('node:assert/strict');
const { validarSolicitudCaptura } = require('../services/capturaRegistroDiario.service');
const base = { referencia:'REF', lote:'L1', fechaCaducidad:'2027-12-31' };
const datos = { registroDiarioId:'a'.repeat(24), analitoId:'b'.repeat(24), controles:[{nivelControl:'Nivel 1',loteControl:'L1',cantidadMediciones:1}], mediciones:[{nivelControl:'Nivel 1',numeroMedicion:1,valor:100}], materialesPorNivel:[{control:{...base,nivelControl:'Nivel 1',minimo:90,media:100,maximo:110},calibrador:{...base,valorAsignado:100},reactivo:{...base}}] };
let ok=0, fallos=0;
function prueba(nombre, fn){try{fn();ok++;console.log('CORRECTO:',nombre);}catch(e){fallos++;console.error('ERROR:',nombre,e.message);}}
function rechazo(nombre, cambio){prueba(nombre,()=>{const d=structuredClone(datos);cambio(d);assert.throws(()=>validarSolicitudCaptura(d),{status:400});});}
prueba('nuevo formato sin DE',()=>assert.deepEqual(validarSolicitudCaptura(datos).materialesPorNivel,datos.materialesPorNivel));
rechazo('mezcla con codigo anterior',d=>d.codigoReactivo='R1');
rechazo('mezcla con ids anteriores',d=>d.reactivoIds=['c'.repeat(24)]);
rechazo('DIANA duplicada',d=>d.controles[0].parametrosDiana={desviacionEstandarDiana:2});
rechazo('lote incompatible',d=>d.materialesPorNivel[0].control.lote='L2');
rechazo('cantidad incompatible',d=>d.controles[0].cantidadMediciones=2);
rechazo('materiales nulos',d=>d.materialesPorNivel=null);
prueba('formato anterior compatible',()=>{const d=structuredClone(datos);delete d.materialesPorNivel;d.codigoReactivo='R1';d.controles[0].parametrosDiana={desviacionEstandarDiana:2};assert.equal(validarSolicitudCaptura(d).codigoReactivo,'R1');});
prueba('formato anterior conserva requisito DE',()=>{const d=structuredClone(datos);delete d.materialesPorNivel;d.codigoReactivo='R1';d.controles[0].parametrosDiana={};assert.throws(()=>validarSolicitudCaptura(d),{status:400});});
console.log('RESUMEN FINAL',{totalPruebas:ok+fallos,pruebasExitosas:ok,pruebasFallidas:fallos});if(fallos)process.exitCode=1;
