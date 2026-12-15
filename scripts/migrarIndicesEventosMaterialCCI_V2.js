require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const assert = require('node:assert/strict');
const conectarDB = require('../config/database');
const EventoMaterial = require('../models/eventoMaterial');
const indices = [
    { key: { analitoId: 1, equipoId: 1, fechaEvento: -1 }, name: 'historial_eventos_material' },
    { key: { departamentoId: 1, analitoId: 1, equipoId: 1, nivelControl: 1, material: 1, corridaOrigenId: 1 }, name: 'cci_v2_finalizacion_lote_unica', unique: true, partialFilterExpression: { tipo: 'lote', corridaOrigenId: { $type: 'objectId' } } }
];
// verificar la conexion exclusiva de pruebas
function verificarConexion() {
    assert.equal(mongoose.connection.name, 'cci_v2_integracion_test');
    assert.equal(mongoose.connection.readyState, 1);
    assert.equal(mongoose.connection.config.autoCreate, false);
    assert.equal(mongoose.connection.config.autoIndex, false);
}
// verificar la definicion exacta del indice
function verificarIndice(actual, esperado) {
    assert.ok(actual, `Indice faltante: ${esperado.name}`);
    assert.deepEqual(actual.key, esperado.key);
    assert.deepEqual(Object.keys(actual.key), Object.keys(esperado.key));
    assert.equal(Boolean(actual.unique), Boolean(esperado.unique));
    assert.deepEqual(actual.partialFilterExpression, esperado.partialFilterExpression);
    assert.equal(Boolean(actual.sparse), false);
    assert.equal(actual.expireAfterSeconds, undefined);
    assert.equal(Boolean(actual.hidden), false);
}
async function ejecutar() {
    let migracionIniciada = false;
    let indicesCreados = 0;
    let indicesExistentes = 0;
    try {
        assert.ok(process.argv.includes('--confirmar-materiales'), 'Falta la confirmacion --confirmar-materiales');
        await conectarDB();
        verificarConexion();
        assert.equal(EventoMaterial.collection.name, 'eventosMaterial');
        const declarados = EventoMaterial.schema.indexes();
        assert.equal(declarados.length, indices.length);
        for (const esperado of indices) {
            const declarado = declarados.find(([, opciones]) => opciones.name === esperado.name);
            assert.ok(declarado);
            verificarIndice({ key: declarado[0], ...declarado[1] }, esperado);
        }
        console.log('CORRECTO: indices declarados en el modelo');
        const db = mongoose.connection.db;
        assert.equal(await db.listCollections({ name: 'eventosMaterial' }).hasNext(), true);
        const coleccion = db.collection('eventosMaterial');
        assert.equal(await coleccion.countDocuments({}), 0, 'La coleccion contiene documentos');
        const iniciales = await coleccion.listIndexes().toArray();
        console.dir(iniciales, { depth: null });
        const primario = iniciales.find(i => i.name === '_id_');
        assert.ok(primario);
        assert.deepEqual(primario.key, { _id: 1 });
        for (const actual of iniciales) {
            if (actual.name === '_id_') continue;
            const esperado = indices.find(i => i.name === actual.name);
            assert.ok(esperado, `Indice no autorizado: ${actual.name}`);
            verificarIndice(actual, esperado);
        }
        verificarConexion();
        assert.equal(await coleccion.countDocuments({}), 0);
        migracionIniciada = true;
        // crear exclusivamente los indices autorizados
        for (const esperado of indices) {
            if (iniciales.some(i => i.name === esperado.name)) {
                indicesExistentes++;
                continue;
            }
            const { key, ...opciones } = esperado;
            await coleccion.createIndex(key, opciones);
            indicesCreados++;
            console.log('CORRECTO: indice creado', esperado.name);
        }
        const finales = await coleccion.listIndexes().toArray();
        assert.equal(finales.length, 3);
        for (const esperado of indices) verificarIndice(finales.find(i => i.name === esperado.name), esperado);
        for (const inicial of iniciales) assert.deepEqual(finales.find(i => i.name === inicial.name), inicial);
        const diferencias = await EventoMaterial.diffIndexes({ indexOptionsToCreate: true });
        assert.equal(diferencias.toDrop.length, 0);
        assert.equal(diferencias.toCreate.length, 0);
        const totalDocumentos = await coleccion.countDocuments({});
        assert.equal(totalDocumentos, 0);
        verificarConexion();
        console.dir(finales, { depth: null });
        console.log({ baseDatos: mongoose.connection.name, coleccion: 'eventosMaterial', indicesIniciales: iniciales.length, indicesCreados, indicesExistentes, indicesEliminados: 0, indicesFinales: finales.length, totalDocumentos, diferenciasPendientes: 0, migracionCompletada: true });
    } catch (error) {
        console.error('ERROR DE MIGRACION:', error.message);
        console.error({ migracionIniciada, migracionCompletada: false, indicesCreados, indicesExistentes });
        if (migracionIniciada) console.error('Revisar el inventario antes de continuar.');
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
        console.log('Conexion cerrada:', mongoose.connection.readyState === 0);
    }
}
ejecutar();
