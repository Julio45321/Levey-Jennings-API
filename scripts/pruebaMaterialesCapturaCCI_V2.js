const assert = require('node:assert/strict');
const { validarMaterialesCaptura } = require('../utils/validarMaterialesCaptura');
const base = { referencia: 'REF-01', lote: 'LOTE-01', fechaCaducidad: '2027-12-31' };
const fila = { control: { ...base, nivelControl: 'Nivel 1', minimo: 90, media: 100, maximo: 110 }, calibrador: { ...base, valorAsignado: 100 }, reactivo: { ...base } };
const controles = [{ nivelControl: 'Nivel 1', loteControl: 'LOTE-01' }];
let exitosas = 0, fallidas = 0;
function prueba(nombre, fn) {
    try { fn(); exitosas++; console.log('CORRECTO:', nombre); }
    catch (e) { fallidas++; console.error('ERROR:', nombre, e.message); }
}
function rechazar(nombre, modificar) {
    prueba(nombre, () => { const datos = structuredClone([fila]); modificar(datos); assert.throws(() => validarMaterialesCaptura(datos, controles), { status: 400 }); });
}
prueba('captura completa sin DE DIANA', () => assert.deepEqual(validarMaterialesCaptura([fila], controles), [fila]));
prueba('dos niveles independientes', () => { const segunda = structuredClone(fila); segunda.control.nivelControl = 'Nivel 3'; segunda.control.lote = 'LOTE-03'; assert.equal(validarMaterialesCaptura([fila, segunda], [...controles, { nivelControl: 'Nivel 3', loteControl: 'LOTE-03' }]).length, 2); });
rechazar('material faltante', d => delete d[0].calibrador);
rechazar('referencia vacia', d => d[0].reactivo.referencia = ' ');
rechazar('lote incompatible', d => d[0].control.lote = 'OTRO');
rechazar('nivel incompatible', d => d[0].control.nivelControl = 'Nivel 2');
rechazar('limites DIANA incoherentes', d => d[0].control.media = 120);
rechazar('valor numerico como texto', d => d[0].control.media = '100');
rechazar('DE DIANA no admitida en nuevo formato', d => d[0].control.desviacionEstandarDiana = 2);
rechazar('valor asignado faltante', d => delete d[0].calibrador.valorAsignado);
rechazar('fecha inexistente', d => d[0].reactivo.fechaCaducidad = '2027-02-30');
rechazar('campo desconocido', d => d[0].reactivo.extra = true);
rechazar('nivel sin materiales', d => d.pop());
console.log('RESUMEN FINAL', { totalPruebas: exitosas + fallidas, pruebasExitosas: exitosas, pruebasFallidas: fallidas });
if (fallidas) process.exitCode = 1;
