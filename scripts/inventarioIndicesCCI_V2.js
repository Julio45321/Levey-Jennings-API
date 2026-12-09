
require("dotenv").config({
    quiet: true
});

const mongoose = require("mongoose");

const conectarDB = require("../config/database");

// consultar los indices existentes sin modificar la base

async function ejecutarInventario() {

    try {

        await conectarDB();

        // verificar las condiciones de seguridad

        if (
            mongoose.connection.name !==
                "cci_v2_integracion_test" ||

            mongoose.connection.config.autoCreate !== false ||

            mongoose.connection.config.autoIndex !== false
        ) {

            throw new Error(
                "La configuracion de seguridad no es correcta."
            );
        }

        const db = mongoose.connection.db;

        const colecciones = await db
            .listCollections()
            .toArray();

        let totalIndices = 0;

        const resumen = [];

        // recorrer las colecciones existentes

        for (const coleccion of colecciones) {

            if (coleccion.type !== "collection") {

                continue;
            }

            const nombre = coleccion.name;

            const referencia = db.collection(nombre);

            const indices = await referencia
                .listIndexes()
                .toArray();

            const totalDocumentos = await referencia
                .countDocuments({});

            totalIndices += indices.length;

            console.log(
                "\n===================================="
            );

            console.log(
                "COLECCION:", nombre
            );

            console.log(
                "DOCUMENTOS:", totalDocumentos
            );

            console.log(
                "TOTAL INDICES:", indices.length
            );

            console.log(
                "====================================\n"
            );

            // mostrar las definiciones completas

            console.dir(indices, {

                depth: null
            });

            resumen.push({

                coleccion: nombre,

                documentos: totalDocumentos,

                indices: indices.length
            });
        }

        // mostrar el resumen del inventario

        console.log(
            "\n===================================="
        );

        console.log(
            "RESUMEN INVENTARIO INDICES CCI V2"
        );

        console.log(
            "====================================\n"
        );

        console.table(resumen);

        console.log({

            baseDatos: mongoose.connection.name,

            totalColecciones: resumen.length,

            totalIndices,

            autoCreate:
                mongoose.connection.config.autoCreate,

            autoIndex:
                mongoose.connection.config.autoIndex,

            modificacionesRealizadas: false
        });

    } catch (error) {

        console.error(

            "ERROR:",

            error.message
        );

        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();

        console.log(

            "Conexion cerrada:",

            mongoose.connection.readyState === 0
        );
    }
}

// ejecutar el inventario

ejecutarInventario();
