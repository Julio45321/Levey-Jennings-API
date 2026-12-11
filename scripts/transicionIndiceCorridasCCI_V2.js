require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const conectarDB = require('../config/database');
const assert = require('node:assert/strict');
const Modelo = require('../models/corridaControl');
const nombre = 'corrida_diaria_unica';
const key = { prueba: 1, equipo: 1, fechaCorrida: 1 };
const anterior = { claveEstadistica: null, tipoCorrida: { $in: ['inicial', 'seguimiento', 'mixta'] } };
const nuevo = { claveEstadistica: null, registroDiarioId: null, tipoCorrida: anterior.tipoCorrida };
async function ejecutar() {
    try {
        const [campos, opciones] = Modelo.schema.indexes().find(([, o]) => o.name === nombre);
        assert.deepEqual(campos, key);
        assert.deepEqual(opciones.partialFilterExpression, nuevo);
        assert.equal(opciones.unique, true);
        await conectarDB();
        assert.equal(mongoose.connection.name, 'cci_v2_integracion_test');
        assert.equal(mongoose.connection.config.autoCreate, false);
        assert.equal(mongoose.connection.config.autoIndex, false);
        const c = mongoose.connection.db.collection('corridasControl');
        assert.equal(await c.countDocuments({}), 0);
        const iniciales = await c.listIndexes().toArray();
        assert.equal(iniciales.length, 4);
        const actual = iniciales.find(i => i.name === nombre);
        assert.ok(actual);
        assert.deepEqual(actual.key, key);
        assert.equal(actual.unique, true);
        const jornada = iniciales.find(i => i.name === 'cci_v2_corrida_unica_por_jornada');
        assert.equal(jornada.unique, true);
        assert.deepEqual(jornada.key, { registroDiarioId: 1, analitoId: 1 });
        assert.deepEqual(jornada.partialFilterExpression, { registroDiarioId: { $type: 'objectId' }, analitoId: { $type: 'objectId' } });
        if (actual.partialFilterExpression.registroDiarioId !== null) {
            assert.deepEqual(actual.partialFilterExpression, anterior);
            // sustituir solo el indice autorizado con la api detenida
            await c.dropIndex(nombre);
            try {
                await c.createIndex(key, { name: nombre, unique: true, partialFilterExpression: nuevo });
            } catch (error) {
                // intentar restaurar la proteccion anterior si falla la creacion
                const existentes = await c.listIndexes().toArray();
                if (!existentes.some(i => i.name === nombre)) {
                    await c.createIndex(key, { name: nombre, unique: true, partialFilterExpression: anterior });
                }
                throw error;
            }
        }
        const finales = await c.listIndexes().toArray();
        assert.equal(finales.length, 4);
        const final = finales.find(i => i.name === nombre);
        assert.deepEqual(final.key, key);
        assert.equal(final.unique, true);
        assert.deepEqual(final.partialFilterExpression, nuevo);
        for (const i of iniciales.filter(i => i.name !== nombre)) {
            assert.deepEqual(finales.find(f => f.name === i.name), i);
        }
        assert.equal(await c.countDocuments({}), 0);
        console.dir(finales, { depth: null });
        console.log({ baseDatos: mongoose.connection.name, totalIndices: 4, documentos: 0, transicionCorrecta: true });
    } catch (error) {
        console.error(error);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
}
ejecutar();
