require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const assert = require('node:assert/strict');
const conectarDB = require('../config/database');

const BASE = 'cci_v2_integracion_test';
const ANTERIOR = 'analitoId_1_codigoReactivo_1_loteReactivo_1';
const NUEVO = 'analitoId_1_codigoReactivo_1';
const CAMPOS = { analitoId: 1, codigoReactivo: 1 };
const nombres = ['departamento', 'equipo', 'analito', 'reactivo', 'registroDiario', 'cicloEstadistico', 'corridaControl', 'medicion', 'analisis', 'parametroControl'];

// verificar la conexion y las condiciones de seguridad
function verificarConexion() {
    assert.equal(mongoose.connection.name, BASE);
    assert.equal(mongoose.connection.readyState, 1);
    assert.equal(mongoose.connection.config.autoCreate, false);
    assert.equal(mongoose.connection.config.autoIndex, false);
}

// comprobar todas las colecciones y sus indices
async function verificarEstado(db, modelos, fase) {
    verificarConexion();
    const colecciones = await db.listCollections().toArray();
    assert.deepEqual(colecciones.map(c => c.name).sort(), modelos.map(m => m.collection.name).sort());
    let total = 0;
    for (const modelo of modelos) {
        const nombre = modelo.collection.name;
        assert.notEqual(modelo.schema.options.autoCreate, true);
        assert.notEqual(modelo.schema.options.autoIndex, true);
        const col = db.collection(nombre);
        assert.equal(await col.countDocuments({}), 0, `Coleccion no vacia: ${nombre}`);
        const indices = await col.listIndexes().toArray();
        total += indices.length;
        const diff = await modelo.diffIndexes({ indexOptionsToCreate: true });
        const reactivos = nombre === 'reactivos';
        assert.deepEqual(diff.toDrop, reactivos && fase !== 'final' ? [ANTERIOR] : []);
        if (reactivos && fase === 'inicial') {
            assert.equal(diff.toCreate.length, 1);
            const [campos, opciones] = diff.toCreate[0];
            assert.deepEqual(Object.entries(campos), Object.entries(CAMPOS));
            assert.equal(opciones.unique, true);
            assert.ok(Object.keys(opciones).every(k => ['unique', 'name', 'background'].includes(k)));
            assert.ok(!opciones.name || opciones.name === NUEVO);
        } else {
            assert.equal(diff.toCreate.length, 0);
        }
        if (reactivos) {
            const viejo = indices.find(i => i.name === ANTERIOR);
            const nuevo = indices.find(i => i.name === NUEVO);
            if (fase !== 'final') {
                assert.ok(viejo);
                assert.equal(viejo.unique, true);
                assert.deepEqual(Object.entries(viejo.key), Object.entries({ ...CAMPOS, loteReactivo: 1 }));
            } else assert.equal(viejo, undefined);
            if (fase !== 'inicial') {
                assert.ok(nuevo);
                assert.equal(nuevo.unique, true);
                assert.deepEqual(Object.entries(nuevo.key), Object.entries(CAMPOS));
                assert.ok(!nuevo.partialFilterExpression && !nuevo.sparse);
            } else assert.equal(nuevo, undefined);
        }
    }
    assert.equal(total, fase === 'intermedia' ? 46 : 45);
    return total;
}

// ejecutar exclusivamente la sustitucion autorizada
async function ejecutar() {
    let fase = 'sin cambios';
    try {
        assert.ok(process.argv.includes('--confirmar-indice-reactivos'), 'Falta confirmacion explicita');
        await conectarDB();
        verificarConexion();
        const modelos = nombres.map(nombre => require(`../models/${nombre}`));
        const db = mongoose.connection.db;
        await verificarEstado(db, modelos, 'inicial');
        console.log('Plan autorizado verificado: 10 colecciones vacias y 45 indices');
        const col = db.collection('reactivos');
        fase = 'creacion solicitada';
        assert.equal(await col.createIndex(CAMPOS, { name: NUEVO, unique: true }), NUEVO);
        fase = 'indice nuevo creado';
        await verificarEstado(db, modelos, 'intermedia');
        console.log('Indice nuevo verificado; indice anterior conservado hasta este momento');
        fase = 'eliminacion solicitada';
        await col.dropIndex(ANTERIOR);
        fase = 'indice anterior eliminado';
        const totalIndicesFisicos = await verificarEstado(db, modelos, 'final');
        fase = 'completada';
        console.log({ baseDatos: BASE, totalColecciones: 10, coleccionesCreadas: 0, indicesCreados: 1, indicesEliminados: 1, totalIndicesFisicos, totalDocumentos: 0, diferenciasPendientes: 0, migracionCompletada: true });
    } catch (error) {
        console.error('ERROR:', error.message);
        console.error({ fase, migracionCompletada: false });
        console.error('No reiniciar la api ni repetir la migracion sin revisar el inventario.');
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
        console.log('Conexion cerrada:', mongoose.connection.readyState === 0);
    }
}

ejecutar();