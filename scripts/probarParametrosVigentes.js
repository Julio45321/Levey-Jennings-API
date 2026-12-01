
require("dotenv").config();

const mongoose = require("mongoose");
const assert = require("node:assert/strict");

const {
    obtenerParametrosVigentes
} = require("../utils/parametrosControl");

// contadores de pruebas
let pruebasExitosas = 0;
let pruebasFallidas = 0;

// ejecutar una prueba individual
async function ejecutarPrueba(nombre, prueba) {

    try {

        await prueba();

        pruebasExitosas++;

        console.log(`[correcto] ${nombre}`);

    } catch (error) {

        pruebasFallidas++;

        console.error(`[error] ${nombre}`);
        console.error(error.message);

    }

}

// ejecutar las pruebas de parametros vigentes
async function ejecutarPruebas() {

    try {

        // obtener la cadena de conexion
        const uri = process.env.MONGODB_URI
            || process.env.MONGO_URI;

        if (!uri) {

            throw new Error(
                "No se encontro la cadena de conexion."
            );

        }

        // conectar sin crear colecciones ni indices
        await mongoose.connect(uri, {
            autoIndex: false,
            autoCreate: false
        });

        console.log("MongoDB conectado correctamente.");

        // verificar la base de datos
        assert.equal(
            mongoose.connection.name,
            "levey_jennings"
        );

        console.log("\nIniciando pruebas de parametros vigentes...\n");

        // definir el conjunto de control de prueba
        const conjuntoControl = {
            prueba: "Glucosa Prueba Versionado 01",
            nivelControl: "Nivel 1",
            lote: "LOTE-VERSIONADO-001",
            equipo: "Analizador 01"
        };

        // prueba 1: recuperar la version vigente
        await ejecutarPrueba(
            "recuperar exclusivamente la version 2",
            async () => {

                const resultado =
                    await obtenerParametrosVigentes(conjuntoControl);

                assert.equal(resultado.version, 2);
                assert.equal(resultado.activo, true);
                assert.equal(resultado.estado, "validado");

            }
        );

        // prueba 2: recuperar la media objetivo
        await ejecutarPrueba(
            "recuperar la media objetivo correcta",
            async () => {

                const resultado =
                    await obtenerParametrosVigentes(conjuntoControl);

                assert.equal(resultado.media, 102);

            }
        );

        // prueba 3: recuperar la desviacion estandar
        await ejecutarPrueba(
            "recuperar la desviacion estandar correcta",
            async () => {

                const resultado =
                    await obtenerParametrosVigentes(conjuntoControl);

                assert.equal(
                    resultado.desviacionEstandar,
                    2.5
                );

            }
        );

        // prueba 4: verificar el identificador de parametros
        await ejecutarPrueba(
            "recuperar el identificador de la version activa",
            async () => {

                const resultado =
                    await obtenerParametrosVigentes(conjuntoControl);

                assert.equal(
                    String(resultado.parametroId),
                    "6b0731daa95ecd5acded611a"
                );

                assert.equal(
                    String(resultado.versionParametros),
                    "6b0731daa95ecd5acded611a"
                );

            }
        );

        // prueba 5: consultar un conjunto sin version activa
        await ejecutarPrueba(
            "rechazar un conjunto sin parametros activos",
            async () => {

                await assert.rejects(
                    () => obtenerParametrosVigentes({
                        prueba: "Glucosa",
                        nivelControl: "Nivel 1",
                        lote: "LOTE-001",
                        equipo: "Analizador 01"
                    }),
                    {
                        status: 409,
                        codigo: "PARAMETROS_NO_ACTIVOS"
                    }
                );

            }
        );

        // prueba 6: consultar un conjunto inexistente
        await ejecutarPrueba(
            "rechazar un conjunto de control inexistente",
            async () => {

                await assert.rejects(
                    () => obtenerParametrosVigentes({
                        prueba: "Prueba Inexistente 999",
                        nivelControl: "Nivel 1",
                        lote: "LOTE-INEXISTENTE-999",
                        equipo: "Analizador 01"
                    }),
                    {
                        status: 409,
                        codigo: "PARAMETROS_NO_ACTIVOS"
                    }
                );

            }
        );

        // prueba 7: consultar con datos incompletos
        await ejecutarPrueba(
            "rechazar una consulta con datos incompletos",
            async () => {

                await assert.rejects(
                    () => obtenerParametrosVigentes({
                        prueba: "Glucosa Prueba Versionado 01",
                        nivelControl: "Nivel 1",
                        lote: "LOTE-VERSIONADO-001"
                    }),
                    {
                        status: 400
                    }
                );

            }
        );

        // mostrar el resumen de las pruebas
        console.log("\n========================================");
        console.log("resumen de pruebas de parametros vigentes");
        console.log("========================================");

        console.log({
            totalPruebas: pruebasExitosas + pruebasFallidas,
            pruebasExitosas,
            pruebasFallidas,
            todasLasPruebasCorrectas:
                pruebasExitosas === 7 && pruebasFallidas === 0
        });

        // establecer el codigo de salida si existen errores
        if (pruebasFallidas > 0) {

            process.exitCode = 1;

        }

    } catch (error) {

        console.error("Error general:", error.message);

        process.exitCode = 1;

    } finally {

        // cerrar la conexion con mongodb
        await mongoose.disconnect();

        console.log("\nConexion con MongoDB cerrada.");

    }

}

// iniciar las pruebas
ejecutarPruebas();
