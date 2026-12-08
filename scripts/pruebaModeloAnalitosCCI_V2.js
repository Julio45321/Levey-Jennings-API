const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Analito = require('../models/analito');

const datos = () => ({
    departamentoId: new mongoose.Types.ObjectId(),
    equipoId: new mongoose.Types.ObjectId(),
    nombre: 'Glucosa ficticia', codigo: ' test-glu ', unidadMedida: 'mg/dL',
    nivelesControl: [{ nivelControl: 'Nivel 1', tipoNivel: 'bajo' }, { nivelControl: 'Nivel 2', tipoNivel: 'alto' }],
    medicionesPorNivel: 2, creadoPor: 'uid-prueba'
});
let totalPruebas = 0, pruebasExitosas = 0, pruebasFallidas = 0;
async function prueba(nombre, fn) {
    totalPruebas++;
    try { await fn(); pruebasExitosas++; console.log('Correcto:', nombre); }
    catch (error) { pruebasFallidas++; console.error('Error:', nombre, error.message); }
}
async function invalido(cambios) {
    await assert.rejects(async () => new Analito({ ...datos(), ...cambios }).validate(), { name: 'ValidationError' });
}
async function ejecutar() {
    await prueba('documento valido', async () => new Analito(datos()).validate());
    await prueba('codigo normalizado', () => assert.equal(new Analito(datos()).codigo, 'TEST-GLU'));
    await prueba('valores por defecto', () => { const a = new Analito(datos()); assert.equal(a.activo, true); assert.equal(a.orden, 0); assert.equal(a.actualizadoPor, null); });
    for (const campo of ['departamentoId', 'equipoId', 'nombre', 'codigo', 'unidadMedida', 'nivelesControl', 'medicionesPorNivel', 'creadoPor']) {
        await prueba(campo + ' obligatorio', () => invalido({ [campo]: undefined }));
    }
    await prueba('departamento invalido', () => invalido({ departamentoId: 'incorrecto' }));
    await prueba('equipo invalido', () => invalido({ equipoId: 'incorrecto' }));
    await prueba('codigo invalido', () => invalido({ codigo: 'A B!' }));
    await prueba('niveles vacios', () => invalido({ nivelesControl: [] }));
    await prueba('cuatro niveles rechazados', () => invalido({ nivelesControl: [...datos().nivelesControl, ...datos().nivelesControl] }));
    await prueba('nivel repetido', () => invalido({ nivelesControl: [datos().nivelesControl[0], datos().nivelesControl[0]] }));
    await prueba('tipo invalido', () => invalido({ nivelesControl: [{ nivelControl: 'Nivel 1', tipoNivel: 'otro' }] }));
    await prueba('nivel invalido', () => invalido({ nivelesControl: [{ nivelControl: 'Nivel 4', tipoNivel: 'alto' }] }));
    await prueba('tres mediciones rechazadas', () => invalido({ medicionesPorNivel: 3 }));
    await prueba('una medicion permitida', async () => new Analito({ ...datos(), medicionesPorNivel: 1 }).validate());
    await prueba('orden fraccionario rechazado', () => invalido({ orden: 1.5 }));
    await prueba('campo desconocido rechazado', () => assert.throws(() => new Analito({ ...datos(), desconocido: true }), { name: 'StrictModeError' }));
    await prueba('indice unico declarado', () => assert.ok(Analito.schema.indexes().some(([campos, opciones]) => campos.codigo === 1 && opciones.unique === true)));
    await prueba('referencias correctas', () => { assert.equal(Analito.schema.path('departamentoId').options.ref, 'Departamento'); assert.equal(Analito.schema.path('equipoId').options.ref, 'Equipo'); });
    await prueba('coleccion correcta', () => assert.equal(Analito.collection.name, 'analitos'));
    await prueba('sin conexion a mongodb', () => assert.equal(mongoose.connection.readyState, 0));
    console.log('RESUMEN FINAL MODELO ANALITOS CCI V2');
    console.log({ totalPruebas, pruebasExitosas, pruebasFallidas });
    if (pruebasFallidas) process.exitCode = 1;
}
ejecutar().catch(error => { console.error(error); process.exitCode = 1; });