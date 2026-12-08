const assert = require('node:assert/strict');
const { generarIdentidadEstadistica: generar } = require('../utils/identidadEstadisticaCCI_V2');

// datos ficticios de prueba
const base = {
    departamentoId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
    analitoId: 'bbbbbbbbbbbbbbbbbbbbbbbb',
    equipoId: 'cccccccccccccccccccccccc',
    reactivoIds: ['dddddddddddddddddddddddd', 'eeeeeeeeeeeeeeeeeeeeeeee'],
    loteControl: 'CTRL-001',
    versionConfiguracion: 1
};
const clave = datos => generar(datos).claveEstadistica;
const original = clave(base);
let exitosas = 0;
let fallidas = 0;

// ejecutar cada prueba de manera independiente
function prueba(nombre, ejecutar) {
    try {
        ejecutar();
        exitosas++;
        console.log(`Correcto: ${nombre}`);
    } catch (error) {
        fallidas++;
        console.error(`Error: ${nombre}: ${error.message}`);
    }
}

prueba('identidad valida', () => assert.match(original, /^[a-f0-9]{64}$/));
prueba('identidad determinista', () => assert.equal(clave(structuredClone(base)), original));
prueba('cambio de departamento', () => assert.notEqual(clave({...base, departamentoId: '111111111111111111111111'}), original));
prueba('cambio de analito', () => assert.notEqual(clave({...base, analitoId: '111111111111111111111111'}), original));
prueba('cambio de equipo', () => assert.notEqual(clave({...base, equipoId: '111111111111111111111111'}), original));
prueba('cambio de lote de reactivo', () => assert.notEqual(clave({...base, reactivoIds: ['ffffffffffffffffffffffff', base.reactivoIds[1]]}), original));
prueba('cambio de lote de control', () => assert.notEqual(clave({...base, loteControl: 'CTRL-002'}), original));
prueba('cambio de version', () => assert.notEqual(clave({...base, versionConfiguracion: 2}), original));
prueba('orden de reactivos independiente', () => assert.equal(clave({...base, reactivoIds: [...base.reactivoIds].reverse()}), original));
prueba('normalizacion de identificadores', () => assert.equal(clave({...base, departamentoId: base.departamentoId.toUpperCase(), reactivoIds: base.reactivoIds.map(id => id.toUpperCase())}), original));
prueba('normalizacion del lote de control', () => assert.equal(clave({...base, loteControl: ' CTRL-001 '}), original));
prueba('identificador invalido', () => assert.throws(() => generar({...base, equipoId: 'incorrecto'})));
prueba('reactivos vacios', () => assert.throws(() => generar({...base, reactivoIds: []})));
prueba('reactivo invalido', () => assert.throws(() => generar({...base, reactivoIds: ['incorrecto']})));
prueba('reactivos duplicados normalizados', () => assert.throws(() => generar({...base, reactivoIds: [base.reactivoIds[0], base.reactivoIds[0].toUpperCase()]})));
prueba('lote vacio', () => assert.throws(() => generar({...base, loteControl: ' '})));
prueba('lote demasiado largo', () => assert.throws(() => generar({...base, loteControl: 'X'.repeat(101)})));
prueba('version cero', () => assert.throws(() => generar({...base, versionConfiguracion: 0})));
prueba('version fraccionaria', () => assert.throws(() => generar({...base, versionConfiguracion: 1.5})));
prueba('conservacion de identidad anterior y datos originales', () => {
    const copia = structuredClone(base);
    generar({...base, reactivoIds: [...base.reactivoIds].reverse()});
    generar({...base, reactivoIds: ['ffffffffffffffffffffffff']});
    assert.deepEqual(base, copia);
    assert.equal(clave(base), original);
});

console.log('RESUMEN FINAL IDENTIDAD ESTADISTICA CCI V2');
console.log({ totalPruebas: exitosas + fallidas, pruebasExitosas: exitosas, pruebasFallidas: fallidas });
if (fallidas > 0) process.exitCode = 1;