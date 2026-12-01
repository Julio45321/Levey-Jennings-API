require("dotenv").config();

const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const CorridaControl = require(
    "../models/corridaControl"
);

let exitosas = 0;
let fallidas = 0;

// ejecutar una prueba individual
async function probar(nombre, funcion) {

    try {

        await funcion();

        exitosas++;

        console.log(`[correcto] ${nombre}`);

    } catch (error) {

        fallidas++;

        console.error(`[error] ${nombre}`);
        console.error(error.message);
    }
}

// ejecutar las pruebas del indice
async function ejecutarPruebas() {

    console.log("\npruebas del modelo corridacontrol");
    console.log("bloque d: verificacion del indice\n");

    try {

        // obtener la cadena de conexion
        const uri = process.env.MONGODB_URI
            || process.env.MONGO_URI;

        assert.ok(
            uri,
            "No se encontro la cadena de conexion."
        );

        // conectar sin crear ni modificar indices
        await mongoose.connect(uri, {
            autoIndex: false,
            autoCreate: false
        });

        console.log("conexion establecida");

        // verificar la base de datos
        assert.equal(
            mongoose.connection.name,
            "levey_jennings"
        );

        console.log(
            "base de datos:",
            mongoose.connection.name
        );

        // consultar los indices existentes
        const indices =
            await CorridaControl.collection.indexes();

        // localizar el indice de corridas diarias
        const indice = indices.find(
            elemento =>
                elemento.name === "corrida_diaria_unica"
        );

        console.log("\nconfiguracion del indice:");

        console.dir(indice, {
            depth: null
        });

        console.log("\nresultados de las pruebas:\n");

        // prueba 1
        await probar(
            "Existe el indice de corridas diarias",
            async () => {

                assert.ok(indice);
            }
        );

        // prueba 2
        await probar(
            "El indice es unico",
            async () => {

                assert.equal(
                    indice?.unique,
                    true
                );
            }
        );

        // prueba 3
        await probar(
            "El indice contiene los campos correctos",
            async () => {

                assert.deepEqual(
                    Object.entries(indice?.key || {}),
                    [
                        ["prueba", 1],
                        ["equipo", 1],
                        ["fechaCorrida", 1]
                    ]
                );
            }
        );

        // prueba 4
        await probar(
            "El indice contiene un filtro parcial",
            async () => {

                assert.ok(
                    indice?.partialFilterExpression
                );
            }
        );

        // prueba 5
        await probar(
            "El filtro parcial utiliza tipoCorrida",
            async () => {

                assert.ok(
                    indice?.partialFilterExpression
                        ?.tipoCorrida
                );
            }
        );

        // prueba 6
        await probar(
            "El filtro reconoce las tres etapas",
            async () => {

                const tipos =
                    indice?.partialFilterExpression
                        ?.tipoCorrida?.$in;

                assert.ok(Array.isArray(tipos));

                assert.deepEqual(
                    [...tipos].sort(),
                    [
                        "inicial",
                        "seguimiento",
                        "mixta"
                    ].sort()
                );
            }
        );

        // mostrar el resumen de resultados
        console.log("\n==============================");
        console.log("resumen del bloque d - parte 1");
        console.log("==============================");

        console.table({
            totalPruebas: exitosas + fallidas,
            exitosas,
            fallidas,
            documentosModificados: 0,
            pruebaExitosa:
                exitosas === 6 && fallidas === 0
        });

        if (fallidas > 0 || exitosas !== 6) {

            process.exitCode = 1;
        }

    } finally {

        // cerrar la conexion con mongodb
        await mongoose.disconnect();

        console.log("\nconexion cerrada");
    }
}

// iniciar las pruebas
ejecutarPruebas().catch(error => {

    console.error(error.message);

    process.exitCode = 1;
});