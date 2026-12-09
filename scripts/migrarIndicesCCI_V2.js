
require("dotenv").config({
    quiet: true
});

const mongoose = require("mongoose");

const assert = require("node:assert/strict");

const conectarDB = require("../config/database");

// definir la base exclusiva de pruebas

const BASE_PERMITIDA =
    "cci_v2_integracion_test";

// definir los cambios autorizados

const PLAN_AUTORIZADO = {

    departamentos: {
        existe: true,
        eliminar: [],
        crear: 0
    },

    equipos: {
        existe: false,
        eliminar: [],
        crear: 2
    },

    analitos: {
        existe: false,
        eliminar: [],
        crear: 3
    },

    reactivos: {
        existe: false,
        eliminar: [],
        crear: 2
    },

    registrosDiarios: {
        existe: false,
        eliminar: [],
        crear: 3
    },

    ciclosEstadisticos: {
        existe: false,
        eliminar: [],
        crear: 4
    },

    corridasControl: {
        existe: true,
        eliminar: [
            "corrida_diaria_unica"
        ],
        crear: 3
    },

    mediciones: {
        existe: true,
        eliminar: [],
        crear: 2
    },

    analisis: {
        existe: true,
        eliminar: [
            "unico_analisis_activo_v2"
        ],
        crear: 3
    },

    parametrocontrols: {
        existe: true,
        eliminar: [
            "parametros_version_unica",
            "parametros_activos_unicos"
        ],
        crear: 4
    }
};

// verificar las condiciones de seguridad

function verificarConexion() {

    assert.equal(
        mongoose.connection.name,
        BASE_PERMITIDA
    );

    assert.equal(
        mongoose.connection.readyState,
        1
    );

    assert.equal(
        mongoose.connection.config.autoCreate,
        false
    );

    assert.equal(
        mongoose.connection.config.autoIndex,
        false
    );
}

// cargar exclusivamente los modelos autorizados

function cargarModelos() {

    return [

        require("../models/departamento"),

        require("../models/equipo"),

        require("../models/analito"),

        require("../models/reactivo"),

        require("../models/registroDiario"),

        require("../models/cicloEstadistico"),

        require("../models/corridaControl"),

        require("../models/medicion"),

        require("../models/analisis"),

        require("../models/parametroControl")
    ];
}

// verificar que la base permanezca vacia

async function verificarBaseVacia(db) {

    const colecciones = await db
        .listCollections()
        .toArray();

    for (const coleccion of colecciones) {

        assert.ok(

            Object.hasOwn(
                PLAN_AUTORIZADO,
                coleccion.name
            ),

            `Coleccion no autorizada: ${coleccion.name}`
        );

        assert.equal(
            coleccion.type,
            "collection"
        );

        const documentos = await db
            .collection(coleccion.name)
            .countDocuments({});

        assert.equal(

            documentos,

            0,

            `La coleccion ${coleccion.name} contiene documentos.`
        );
    }

    return new Set(

        colecciones.map(
            coleccion => coleccion.name
        )
    );
}

// preparar y validar el plan completo

async function prepararPlan(
    modelos,
    existentes
) {

    const plan = [];

    for (const Modelo of modelos) {

        const nombre =
            Modelo.collection.name;

        const autorizado =
            PLAN_AUTORIZADO[nombre];

        assert.ok(autorizado);

        assert.notEqual(
            Modelo.schema.options.autoCreate,
            true
        );

        assert.notEqual(
            Modelo.schema.options.autoIndex,
            true
        );

        const existe =
            existentes.has(nombre);

        assert.equal(

            existe,

            autorizado.existe,

            `Cambio inesperado en ${nombre}`
        );

        let eliminar = [];

        let crear = [];

        if (existe) {

            const diferencias =
                await Modelo.diffIndexes({

                    indexOptionsToCreate: true
                });

            eliminar =
                diferencias.toDrop;

            crear =
                diferencias.toCreate;

        } else {

            crear =
                Modelo.schema.indexes();
        }

        assert.deepEqual(

            [...eliminar].sort(),

            [...autorizado.eliminar].sort(),

            `Eliminaciones no autorizadas en ${nombre}`
        );

        assert.equal(

            crear.length,

            autorizado.crear,

            `Cantidad inesperada de indices en ${nombre}`
        );

        plan.push({

            Modelo,

            nombre,

            existe,

            eliminar,

            crear
        });
    }

    assert.equal(plan.length, 10);

    assert.equal(

        plan.reduce(
            (total, item) =>
                total + item.eliminar.length,
            0
        ),

        4
    );

    assert.equal(

        plan.reduce(
            (total, item) =>
                total + item.crear.length,
            0
        ),

        26
    );

    return plan;
}

// ejecutar la migracion controlada

async function ejecutarMigracion() {

    let migracionIniciada = false;

    let migracionCompletada = false;

    let coleccionesCreadas = 0;

    let indicesEliminados = 0;

    let indicesCreados = 0;

    try {

        // exigir una confirmacion explicita

        assert.ok(

            process.argv.includes(
                "--confirmar-cci-v2"
            ),

            "Falta la confirmacion --confirmar-cci-v2"
        );

        await conectarDB();

        verificarConexion();

        const db =
            mongoose.connection.db;

        const modelos =
            cargarModelos();

        const existentes =
            await verificarBaseVacia(db);

        assert.equal(
            existentes.size,
            5
        );

        const plan = await prepararPlan(
            modelos,
            existentes
        );

        console.log(
            "\nPLAN AUTORIZADO VERIFICADO\n"
        );

        console.table(

            plan.map(item => ({

                coleccion: item.nombre,

                existe: item.existe,

                eliminar: item.eliminar.length,

                crear: item.crear.length
            }))
        );

        // volver a comprobar la base antes de modificarla

        verificarConexion();

        await verificarBaseVacia(db);

        migracionIniciada = true;

        // crear las nuevas colecciones

        for (const item of plan) {

            if (!item.existe) {

                await item.Modelo
                    .createCollection();

                coleccionesCreadas++;

                console.log(

                    "COLECCION CREADA:",

                    item.nombre
                );
            }
        }

        // crear primero los indices nuevos que no sustituyen otros

        for (const item of plan) {

            const coleccion =
                db.collection(item.nombre);

            for (const [campos, opciones] of item.crear) {

                if (
                    opciones.name &&
                    item.eliminar.includes(opciones.name)
                ) {

                    continue;
                }

                const nombreIndice =
                    await coleccion.createIndex(
                        campos,
                        opciones
                    );

                indicesCreados++;

                console.log(

                    "INDICE CREADO:",

                    item.nombre,

                    nombreIndice
                );
            }
        }

        // sustituir exclusivamente los indices autorizados

        for (const item of plan) {

            const coleccion =
                db.collection(item.nombre);

            for (const nombreIndice of item.eliminar) {

                const reemplazo =
                    item.crear.find(

                        ([campos, opciones]) =>

                            opciones.name === nombreIndice
                    );

                assert.ok(

                    reemplazo,

                    `No existe reemplazo para ${nombreIndice}`
                );

                await coleccion.dropIndex(
                    nombreIndice
                );

                indicesEliminados++;

                console.log(

                    "INDICE ANTERIOR ELIMINADO:",

                    item.nombre,

                    nombreIndice
                );

                await coleccion.createIndex(

                    reemplazo[0],

                    reemplazo[1]
                );

                indicesCreados++;

                console.log(

                    "INDICE SUSTITUIDO:",

                    item.nombre,

                    nombreIndice
                );
            }
        }

        // verificar el resultado final

        verificarConexion();

        const coleccionesFinales =
            await verificarBaseVacia(db);

        assert.equal(
            coleccionesFinales.size,
            10
        );

        let totalIndicesFisicos = 0;

        const resumen = [];

        for (const Modelo of modelos) {

            const diferencias =
                await Modelo.diffIndexes({

                    indexOptionsToCreate: true
                });

            assert.equal(

                diferencias.toDrop.length,

                0,

                `Indices adicionales en ${Modelo.modelName}`
            );

            assert.equal(

                diferencias.toCreate.length,

                0,

                `Indices faltantes en ${Modelo.modelName}`
            );

            const indices = await db

                .collection(Modelo.collection.name)

                .listIndexes()

                .toArray();

            totalIndicesFisicos +=
                indices.length;

            resumen.push({

                coleccion: Modelo.collection.name,

                indices: indices.length,

                documentos: 0,

                diferencias: 0
            });
        }

        assert.equal(coleccionesCreadas, 5);

        assert.equal(indicesEliminados, 4);

        assert.equal(indicesCreados, 26);

        assert.equal(totalIndicesFisicos, 45);

        migracionCompletada = true;

        console.log(
            "\n===================================="
        );

        console.log(
            "RESUMEN FINAL MIGRACION INDICES CCI V2"
        );

        console.log(
            "====================================\n"
        );

        console.table(resumen);

        console.log({

            baseDatos: mongoose.connection.name,

            totalColecciones: coleccionesFinales.size,

            coleccionesCreadas,

            indicesEliminados,

            indicesCreados,

            totalIndicesFisicos,

            totalDocumentos: 0,

            diferenciasPendientes: 0,

            migracionCompletada
        });

    } catch (error) {

        console.error(
            "\nERROR DE MIGRACION:",
            error.message
        );

        console.error({

            migracionIniciada,

            migracionCompletada,

            coleccionesCreadas,

            indicesEliminados,

            indicesCreados
        });

        if (migracionIniciada) {

            console.error(

                "No reiniciar la api ni repetir la migracion sin revisar el inventario."
            );
        }

        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();

        console.log(

            "Conexion cerrada:",

            mongoose.connection.readyState === 0
        );
    }
}

// ejecutar la migracion

ejecutarMigracion();
