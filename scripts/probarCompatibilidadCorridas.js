require("dotenv").config();

const mongoose = require("mongoose");

const CorridaControl = require(
    "../models/corridaControl"
);

// ejecutar la prueba de compatibilidad
async function probarCompatibilidad() {

    try {

        // obtener la cadena de conexion
        const uri =
            process.env.MONGODB_URI ||
            process.env.MONGO_URI;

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

        // verificar la base de datos
        if (
            mongoose.connection.name !==
            "levey_jennings"
        ) {
            throw new Error(
                "La base de datos no es levey_jennings."
            );
        }

        console.log(
            "Conexion establecida correctamente."
        );

        // consultar las corridas anteriores
        const corridas = await CorridaControl.find({
            tipoCorrida: null
        });

        let compatibles = 0;
        let incompatibles = 0;

        console.log(
            `\nCorridas encontradas: ${corridas.length}\n`
        );

        // validar cada documento sin guardarlo
        for (const corrida of corridas) {

            try {

                await corrida.validate();

                compatibles++;

                console.log(
                    `[correcto] ${corrida._id} | ${corrida.prueba}`
                );

            } catch (error) {

                incompatibles++;

                console.log(
                    `[error] ${corrida._id} | ${corrida.prueba}`
                );

                console.log(error.message);
            }
        }

        // mostrar el resumen de las pruebas
        console.log("\n==============================");
        console.log("resumen de compatibilidad");
        console.log("==============================");

        console.table({
            totalCorridas: corridas.length,
            compatibles,
            incompatibles,
            documentosModificados: 0,
            pruebaExitosa:
                corridas.length > 0 &&
                incompatibles === 0
        });

        if (
            corridas.length === 0 ||
            incompatibles > 0
        ) {
            process.exitCode = 1;
        }

    } catch (error) {

        console.error(
            "Error durante la prueba:",
            error.message
        );

        process.exitCode = 1;

    } finally {

        // cerrar la conexion
        await mongoose.disconnect();

        console.log("\nConexion cerrada.");
    }
}

// iniciar la prueba
probarCompatibilidad();