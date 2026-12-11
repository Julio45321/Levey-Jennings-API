require('dotenv').config({ quiet: true });

const mongoose = require('mongoose');
const conectarDB = require('../config/database');
const assert = require('node:assert/strict');

async function ejecutar() {

    try {

        await conectarDB();

        // verificar el entorno de pruebas

        assert.equal(mongoose.connection.name, 'cci_v2_integracion_test');
        assert.equal(mongoose.connection.config.autoCreate, false);
        assert.equal(mongoose.connection.config.autoIndex, false);

        const coleccion = mongoose.connection.db.collection(
            'ciclosEstadisticos'
        );

        assert.equal(await coleccion.countDocuments({}), 0);

        const anteriores = [
            'cci_v2_numero_ciclo_unico',
            'cci_v2_ciclo_activo_unico'
        ];

        const nuevos = [
            {
                key: {
                    analitoId: 1,
                    nivelControl: 1,
                    numeroCiclo: 1
                },
                name: 'cci_v2_numero_ciclo_nivel_unico',
                unique: true
            },
            {
                key: {
                    analitoId: 1,
                    nivelControl: 1
                },
                name: 'cci_v2_ciclo_activo_nivel_unico',
                unique: true,
                partialFilterExpression: {
                    activo: true
                }
            }
        ];

        const iniciales = await coleccion.listIndexes().toArray();

        // crear los indices nuevos

        for (const indice of nuevos) {

            const { key, ...opciones } = indice;

            await coleccion.createIndex(key, opciones);

            console.log('CORRECTO: indice creado', indice.name);
        }

        // verificar los indices nuevos antes de eliminar los anteriores

        const intermedios = await coleccion.listIndexes().toArray();

        for (const indice of nuevos) {

            const encontrado = intermedios.find(
                i => i.name === indice.name
            );

            assert.ok(encontrado);
            assert.deepEqual(encontrado.key, indice.key);
            assert.equal(encontrado.unique, true);

            assert.deepEqual(
                encontrado.partialFilterExpression,
                indice.partialFilterExpression
            );
        }

        assert.equal(await coleccion.countDocuments({}), 0);

        // eliminar exclusivamente los indices autorizados

        for (const nombre of anteriores) {

            if (intermedios.some(i => i.name === nombre)) {

                await coleccion.dropIndex(nombre);

                console.log('CORRECTO: indice eliminado', nombre);
            }
        }

        // verificar el resultado final

        const finales = await coleccion.listIndexes().toArray();

        for (const nombre of anteriores) {

            assert.ok(!finales.some(i => i.name === nombre));
        }

        for (const indice of nuevos) {

            assert.ok(finales.some(i => i.name === indice.name));
        }

        for (const indice of iniciales) {

            if (!anteriores.includes(indice.name)) {

                assert.deepEqual(
                    finales.find(i => i.name === indice.name),
                    indice
                );
            }
        }

        assert.equal(finales.length, 5);
        assert.equal(await coleccion.countDocuments({}), 0);

        console.dir(finales, { depth: null });

        console.log({
            baseDatos: mongoose.connection.name,
            totalIndices: finales.length,
            documentos: 0,
            transicionCorrecta: true
        });

    } catch (error) {

        console.error(error);
        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();
    }
}

ejecutar();