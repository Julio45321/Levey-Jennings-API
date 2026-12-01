
require('dotenv').config();

const mongoose = require('mongoose');
const ParametroControl = require('../models/parametroControl');

// crear los indices de los parametros objetivo

async function crearIndicesParametrosControl() {

    try {

        // obtener la cadena de conexion

        const uri = process.env.MONGODB_URI ||
                    process.env.MONGO_URI;

        if (!uri) {
            throw new Error(
                'No se encontro la cadena de conexion a MongoDB.'
            );
        }

        // conectar con mongodb

        await mongoose.connect(uri, {
            autoIndex: false,
            autoCreate: false
        });

        console.log('Conexion establecida con MongoDB.');

        const coleccion = ParametroControl.collection;

        // consultar los indices existentes

        const indicesAntes = await coleccion.indexes();

        console.log('\nINDICES ANTES DE LA ACTUALIZACION:');

        console.table(
            indicesAntes.map(indice => ({
                nombre: indice.name,
                unico: indice.unique === true ||
                       indice.name === '_id_',
                parcial: !!indice.partialFilterExpression
            }))
        );

        // verificar que todos los documentos tengan version

        const documentosPendientes =
            await coleccion.countDocuments({
                $or: [
                    { version: { $exists: false } },
                    { activo: { $exists: false } }
                ]
            });

        if (documentosPendientes > 0) {
            throw new Error(
                'Existen documentos pendientes de migracion.'
            );
        }

        // crear el indice unico por version

        await coleccion.createIndex(
            {
                prueba: 1,
                nivelControl: 1,
                lote: 1,
                equipo: 1,
                version: 1
            },
            {
                unique: true,
                name: 'parametros_version_unica'
            }
        );

        console.log(
            'Indice unico por version creado correctamente.'
        );

        // crear el indice unico parcial

        await coleccion.createIndex(
            {
                prueba: 1,
                nivelControl: 1,
                lote: 1,
                equipo: 1
            },
            {
                unique: true,
                partialFilterExpression: {
                    activo: true
                },
                name: 'parametros_activos_unicos'
            }
        );

        console.log(
            'Indice unico parcial creado correctamente.'
        );

        // consultar los indices despues de la actualizacion

        const indicesDespues = await coleccion.indexes();

        console.log('\nINDICES DESPUES DE LA ACTUALIZACION:');

        console.table(
            indicesDespues.map(indice => ({
                nombre: indice.name,
                unico: indice.unique === true ||
                       indice.name === '_id_',
                parcial: !!indice.partialFilterExpression
            }))
        );

        // verificar el indice original

        const indiceOriginalConservado =
            indicesDespues.some(indice =>
                indice.name ===
                'prueba_1_nivelControl_1_lote_1_equipo_1' &&
                indice.unique === true
            );

        // verificar el indice unico por version

        const indiceVersionCreado =
            indicesDespues.some(indice =>
                indice.name === 'parametros_version_unica' &&
                indice.unique === true &&
                JSON.stringify(indice.key) === JSON.stringify({
                    prueba: 1,
                    nivelControl: 1,
                    lote: 1,
                    equipo: 1,
                    version: 1
                })
            );

        // verificar el indice unico parcial

        const indiceActivoCreado =
            indicesDespues.some(indice =>
                indice.name === 'parametros_activos_unicos' &&
                indice.unique === true &&
                JSON.stringify(indice.key) === JSON.stringify({
                    prueba: 1,
                    nivelControl: 1,
                    lote: 1,
                    equipo: 1
                }) &&
                indice.partialFilterExpression?.activo === true
            );

        // verificar los documentos existentes

        const totalDocumentos =
            await coleccion.countDocuments({});

        // generar el resumen de la actualizacion

        const resumen = {
            totalIndicesAntes: indicesAntes.length,
            totalIndicesDespues: indicesDespues.length,
            totalDocumentos,
            documentosPendientes,
            indiceOriginalConservado,
            indiceVersionCreado,
            indiceActivoCreado,
            actualizacionExitosa:
                indiceOriginalConservado &&
                indiceVersionCreado &&
                indiceActivoCreado &&
                documentosPendientes === 0 &&
                totalDocumentos === 5
        };

        console.log('\nRESUMEN DE ACTUALIZACION DE INDICES:');

        console.log(
            JSON.stringify(resumen, null, 2)
        );

        if (!resumen.actualizacionExitosa) {
            process.exitCode = 1;
        }

    } catch (error) {

        console.error(
            'Error durante la creacion de indices:',
            error.message
        );

        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();

        console.log('\nConexion con MongoDB cerrada.');
    }
}

crearIndicesParametrosControl();
