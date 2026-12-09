const assert = require('node:assert/strict');
const { generarIdentidadEstadistica: generar } = require('../utils/identidadEstadisticaCCI_V2');

// datos ficticios de prueba
const base = {
    departamentoId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
    analitoId: 'bbbbbbbbbbbbbbbbbbbbbbbb',
    equipoId: 'cccccccccccccccccccccccc',
    reactivoIds: ['dddddddddddddddddddddddd', 'eeeeeeeeeeeeeeeeeeeeeeee'],
    loteControl: 'CTRL-001',
    versionConfiguracion: 1,
    cicloEstadisticoId: 'ffffffffffffffffffffffff'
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
prueba('cambio de reactivo conserva identidad', () => assert.equal(clave({...base, reactivoIds: ['ffffffffffffffffffffffff', base.reactivoIds[1]]}), original));
prueba('cambio de lote de control', () => assert.notEqual(clave({...base, loteControl: 'CTRL-002'}), original));
prueba('cambio de version', () => assert.notEqual(clave({...base, versionConfiguracion: 2}), original));
prueba('orden de reactivos independiente', () => assert.equal(clave({...base, reactivoIds: [...base.reactivoIds].reverse()}), original));
prueba('normalizacion de identificadores', () => assert.equal(clave({...base, departamentoId: base.departamentoId.toUpperCase(), cicloEstadisticoId: base.cicloEstadisticoId.toUpperCase()}), original));
prueba('normalizacion del lote de control', () => assert.equal(clave({...base, loteControl: ' CTRL-001 '}), original));
prueba('identificador invalido', () => assert.throws(() => generar({...base, equipoId: 'incorrecto'})));
prueba('reactivos ausentes no alteran identidad', () => assert.equal(clave({...base, reactivoIds: undefined}), original));
prueba('ciclo ausente rechazado', () => assert.throws(() => generar({...base, cicloEstadisticoId: undefined}), /cicloEstadisticoId/));
prueba('ciclo invalido rechazado', () => assert.throws(() => generar({...base, cicloEstadisticoId: 'incorrecto'}), /cicloEstadisticoId/));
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

prueba('cambio de ciclo', () => assert.notEqual(clave({...base, cicloEstadisticoId: '111111111111111111111111'}), original));
prueba('esquema actualizado sin reactivos', () => {
    const identidad = generar(base);
    assert.equal(identidad.esquema, 'cci-v2-3');
    assert.equal(Object.hasOwn(identidad, 'reactivoIds'), false);
});
prueba('regreso al lote anterior con nuevo ciclo', () => {
    const nuevo = {...base, cicloEstadisticoId: '222222222222222222222222'};
    assert.notEqual(clave(nuevo), original);
});
prueba('version fuera del rango seguro', () => assert.throws(() => generar({...base, versionConfiguracion: Number.MAX_SAFE_INTEGER + 1})));

console.log('RESUMEN FINAL IDENTIDAD ESTADISTICA CCI V2');
console.log({ totalPruebas: exitosas + fallidas, pruebasExitosas: exitosas, pruebasFallidas: fallidas });
if (fallidas > 0) process.exitCode = 1;
