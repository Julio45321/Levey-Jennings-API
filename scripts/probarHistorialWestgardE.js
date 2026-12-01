require("dotenv").config();

const assert = require("node:assert/strict");

const mongoose = require("mongoose");

const Medicion = require("../models/medicion");

const CorridaControl = require("../models/corridaControl");

const {

    obtenerParametrosVigentes

} = require("../utils/parametrosControl");

const {

    obtenerHistorialCompatibleWestgard,

    prepararHistorialPorNivelWestgard,

    recuperarHistorialMultinivelWestgard

} = require("../utils/historialWestgard");

// preparar los contadores
let totalPruebas = 0;

let pruebasExitosas = 0;

let pruebasFallidas = 0;

// ejecutar una prueba asincrona
async function ejecutarPrueba(nombre, prueba) {

    totalPruebas++;

    try {

        await prueba();

        pruebasExitosas++;

        console.log(`CORRECTO: ${nombre}`);

    } catch (error) {

        pruebasFallidas++;

        console.error(`ERROR: ${nombre}`);

        console.error(error.message);
    }
}

// ejecutar las pruebas de integracion
async function ejecutarPruebas() {

    try {

        console.log(
            "\nBLOQUE E1: CONEXION Y CONSULTAS A MONGODB\n"
        );

        // recuperar la cadena de conexion
        const uri =
            process.env.MONGODB_URI ||
            process.env.MONGO_URI;

        if (!uri) {

            throw new Error(
                "No se encontro la cadena de conexion a MongoDB."
            );
        }

        // conectar sin crear colecciones ni indices
        await mongoose.connect(uri, {

            autoIndex: false,

            autoCreate: false

        });

        // comprobar la base de datos
        assert.equal(

            mongoose.connection.name,

            "levey_jennings"

        );

        console.log(
            "Conexion establecida correctamente."
        );

        // recuperar la coleccion de parametros
        const coleccionParametros =
            mongoose.connection.db.collection(
                "parametrocontrols"
            );

        // preparar las variables de las pruebas
        let parametrosVigentes = null;

        const fechaCorrida =
            new Date().toISOString().slice(0, 10);

        // recuperar los conteos iniciales
        const conteosIniciales = {

            mediciones:
                await Medicion.countDocuments(),

            corridas:
                await CorridaControl.countDocuments(),

            parametros:
                await coleccionParametros.countDocuments()

        };

        console.log(
            "\nESTADO INICIAL DE MONGODB\n"
        );

        console.log(conteosIniciales);

        // prueba 1
        await ejecutarPrueba(

            "Comprobar la conexion con la base de datos correcta",

            async () => {

                assert.equal(
                    mongoose.connection.readyState,
                    1
                );

                assert.equal(
                    mongoose.connection.name,
                    "levey_jennings"
                );
            }

        );

        // prueba 2
        await ejecutarPrueba(

            "Recuperar los parametros vigentes desde mongodb",

            async () => {

                parametrosVigentes =
                    await obtenerParametrosVigentes({

                        prueba:
                            "Glucosa Prueba Versionado 01",

                        nivelControl:
                            "Nivel 1",

                        lote:
                            "LOTE-VERSIONADO-001",

                        equipo:
                            "Analizador 01"

                    });

                assert.ok(parametrosVigentes);

                assert.equal(
                    parametrosVigentes.activo,
                    true
                );

                assert.equal(
                    parametrosVigentes.estado,
                    "validado"
                );

                assert.equal(
                    parametrosVigentes.version,
                    2
                );

                assert.equal(
                    parametrosVigentes.media,
                    102
                );

                assert.equal(
                    parametrosVigentes.desviacionEstandar,
                    2.5
                );
            }

        );

        // prueba 3
        await ejecutarPrueba(

            "Recuperar un historial compatible vacio",

            async () => {

                assert.ok(parametrosVigentes);

                const resultado =
                    await obtenerHistorialCompatibleWestgard({

                        prueba:
                            parametrosVigentes.prueba,

                        nivelControl:
                            parametrosVigentes.nivelControl,

                        lote:
                            parametrosVigentes.lote,

                        equipo:
                            parametrosVigentes.equipo,

                        parametroId:
                            parametrosVigentes.parametroId,

                        version:
                            parametrosVigentes.version,

                        fechaCorrida,

                        limite: 9

                    });

                assert.equal(
                    resultado.totalMedicionesHistoricas,
                    0
                );

                assert.deepEqual(
                    resultado.mediciones,
                    []
                );
            }

        );

        // prueba 4
        await ejecutarPrueba(

            "Preparar un historial individual sin mediciones previas",

            async () => {

                assert.ok(parametrosVigentes);

                const resultado =
                    await prepararHistorialPorNivelWestgard({

                        parametros:
                            parametrosVigentes,

                        fechaCorrida,

                        limite: 9

                    });

                assert.equal(
                    resultado.historialPreparado,
                    true
                );

                assert.equal(
                    resultado.totalMedicionesHistoricas,
                    0
                );

                assert.equal(
                    resultado.totalCorridasHistoricas,
                    0
                );

                assert.deepEqual(
                    resultado.mediciones,
                    []
                );
            }

        );

        // prueba 5
        await ejecutarPrueba(

            "Recuperar un historial multinivel desde mongodb",

            async () => {

                assert.ok(parametrosVigentes);

                const resultado =
                    await recuperarHistorialMultinivelWestgard({

                        parametrosPorNivel: [

                            parametrosVigentes

                        ],

                        fechaCorrida

                    });

                assert.equal(
                    resultado.historialRecuperado,
                    true
                );

                assert.equal(
                    resultado.totalNiveles,
                    1
                );

                assert.equal(
                    resultado.totalMedicionesHistoricas,
                    0
                );

                assert.equal(
                    resultado.limiteHistoricoPorNivel,
                    9
                );

                assert.equal(
                    resultado.historialesPorNivel.length,
                    1
                );
            }

        );

        // prueba 6
        await ejecutarPrueba(

            "Comprobar que no se modificaron los conteos",

            async () => {

                const conteosFinales = {

                    mediciones:
                        await Medicion.countDocuments(),

                    corridas:
                        await CorridaControl.countDocuments(),

                    parametros:
                        await coleccionParametros.countDocuments()

                };

                assert.deepEqual(

                    conteosFinales,

                    conteosIniciales

                );

                console.log(
                    "\nESTADO FINAL DE MONGODB\n"
                );

                console.log(conteosFinales);
            }

        );

    } catch (error) {

        console.error(
            "ERROR GENERAL:",
            error.message
        );

        process.exitCode = 1;

    } finally {

        // cerrar la conexion
        await mongoose.disconnect();

        console.log(
            "\nConexion con MongoDB cerrada."
        );

        // mostrar el resumen
        console.log("\nRESUMEN DEL BLOQUE E1\n");

        console.log({

            totalPruebas,

            pruebasExitosas,

            pruebasFallidas,

            porcentajeExitoso:

                totalPruebas > 0

                    ? Number(

                        (
                            pruebasExitosas /
                            totalPruebas * 100
                        ).toFixed(2)

                    )

                    : 0,

            pruebaExitosa:

                totalPruebas === 6 &&
                pruebasFallidas === 0 &&
                process.exitCode !== 1

        });

        if (
            pruebasFallidas > 0 ||
            totalPruebas !== 6
        ) {

            process.exitCode = 1;
        }
    }
}

// iniciar las pruebas
ejecutarPruebas();