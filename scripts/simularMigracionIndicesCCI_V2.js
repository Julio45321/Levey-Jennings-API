
require("dotenv").config({
    quiet: true
});

const mongoose = require("mongoose");

const conectarDB = require("../config/database");

// ejecutar una simulacion de migracion de indices

async function simularMigracion() {

    try {

        // conectar exclusivamente con cci v2

        await conectarDB();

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

        // cargar los modelos actuales

        const modelos = [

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

        const db = mongoose.connection.db;

        const colecciones = await db
            .listCollections()
            .toArray();

        const nombresExistentes = new Set(

            colecciones.map(
                coleccion => coleccion.name
            )
        );

        const resumen = [];

        let totalPorEliminar = 0;

        let totalPorCrear = 0;

        let totalColeccionesNuevas = 0;

        // comparar cada modelo con la base de datos

        for (const Modelo of modelos) {

            const nombre =
                Modelo.collection.name;

            const existe =
                nombresExistentes.has(nombre);

            // verificar que el modelo no active creaciones automaticas

            if (
                Modelo.schema.options.autoCreate === true ||

                Modelo.schema.options.autoIndex === true
            ) {

                throw new Error(
                    `El modelo ${Modelo.modelName} activa creaciones automaticas.`
                );
            }

            console.log(
                "\n===================================="
            );

            console.log(
                "MODELO:", Modelo.modelName
            );

            console.log(
                "COLECCION:", nombre
            );

            console.log(
                "EXISTE:", existe
            );

            console.log(
                "====================================\n"
            );

            let porEliminar = [];

            let porCrear = [];

            if (existe) {

                // consultar las diferencias sin aplicar cambios

                const diferencias =
                    await Modelo.diffIndexes({

                        indexOptionsToCreate: true
                    });

                porEliminar =
                    diferencias.toDrop;

                porCrear =
                    diferencias.toCreate;

            } else {

                // consultar las definiciones de la nueva coleccion

                totalColeccionesNuevas++;

                porCrear =
                    Modelo.schema.indexes().map(

                        ([campos, opciones]) => ({

                            campos,

                            opciones
                        })
                    );
            }

            console.log(
                "INDICES POR ELIMINAR:"
            );

            console.dir(porEliminar, {

                depth: null
            });

            console.log(
                "INDICES POR CREAR:"
            );

            console.dir(porCrear, {

                depth: null
            });

            totalPorEliminar +=
                porEliminar.length;

            totalPorCrear +=
                porCrear.length;

            resumen.push({

                modelo: Modelo.modelName,

                coleccion: nombre,

                existe,

                eliminar: porEliminar.length,

                crear: porCrear.length
            });
        }

        // mostrar el resumen de la simulacion

        console.log(
            "\n===================================="
        );

        console.log(
            "RESUMEN SIMULACION MIGRACION CCI V2"
        );

        console.log(
            "====================================\n"
        );

        console.table(resumen);

        console.log({

            baseDatos:
                mongoose.connection.name,

            totalModelos:
                modelos.length,

            coleccionesNuevas:
                totalColeccionesNuevas,

            indicesPorEliminar:
                totalPorEliminar,

            indicesPorCrear:
                totalPorCrear,

            autoCreate:
                mongoose.connection.config.autoCreate,

            autoIndex:
                mongoose.connection.config.autoIndex,

            migracionEjecutada: false,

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

// ejecutar exclusivamente la simulacion

simularMigracion();
