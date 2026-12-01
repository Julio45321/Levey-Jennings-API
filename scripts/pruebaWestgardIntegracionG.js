const mongoose = require("mongoose");

require("dotenv").config();

const assert = require("node:assert/strict");

// importar el modelo real de parametros objetivo

const ParametroControl = require("../models/parametroControl");

// definir la base de datos exclusiva para pruebas

const NOMBRE_BASE_PRUEBAS = "westgard_integracion_test";

// generar un identificador unico para cada ejecucion

const IDENTIFICADOR_PRUEBA =
    new mongoose.Types.ObjectId().toString();

// definir la identidad de los registros ficticios

const PRUEBA =
    `Glucosa Integracion G ${IDENTIFICADOR_PRUEBA}`;

const LOTE = "LOTE-INTEGRACION-G";

const EQUIPO = "Analizador Temporal";

// ejecutar las pruebas de persistencia

async function ejecutarPruebas() {

    try {

        console.log(
            "\nINICIO DEL BLOQUE G DE INTEGRACION WESTGARD\n"
        );

        // verificar la variable de entorno

        assert.ok(
            process.env.MONGODB_URI,
            "No se encontro la variable MONGODB_URI."
        );

        // establecer la conexion aislada

        await mongoose.connect(
            process.env.MONGODB_URI,
            {
                dbName: NOMBRE_BASE_PRUEBAS,
                autoIndex: false,
                autoCreate: false,
                serverSelectionTimeoutMS: 10000
            }
        );

        // verificar la base de datos antes de escribir

        assert.equal(
            mongoose.connection.name,
            NOMBRE_BASE_PRUEBAS,
            "La conexion no corresponde a la base de pruebas."
        );

        assert.equal(
            mongoose.connection.readyState,
            1
        );

        console.log(
            "Conexion aislada comprobada correctamente."
        );

        // crear los indices definidos en el modelo

        await ParametroControl.createIndexes();

        console.log(
            "Indices de parametros objetivo preparados."
        );

        // definir las fechas de validacion y activacion

        const fechaValidacion = new Date(
            "2026-11-01T12:00:00.000Z"
        );

        const fechaActivacion = new Date(
            "2026-11-02T12:00:00.000Z"
        );

        // definir los parametros ficticios

        const datosParametros = [

            {
                prueba: PRUEBA,
                nivelControl: "Nivel 1",
                lote: LOTE,
                equipo: EQUIPO,
                media: 100,
                desviacionEstandar: 2,
                version: 1,
                estado: "validado",
                activo: true,
                fechaValidacion,
                validadoPor: "Usuario de pruebas G",
                fechaActivacion,
                activadoPor: "Usuario de pruebas G"
            },

            {
                prueba: PRUEBA,
                nivelControl: "Nivel 2",
                lote: LOTE,
                equipo: EQUIPO,
                media: 200,
                desviacionEstandar: 4,
                version: 1,
                estado: "validado",
                activo: true,
                fechaValidacion,
                validadoPor: "Usuario de pruebas G",
                fechaActivacion,
                activadoPor: "Usuario de pruebas G"
            }

        ];

        // registrar los parametros en mongodb

        const parametrosRegistrados =
            await ParametroControl.create(
                datosParametros
            );

        assert.equal(
            parametrosRegistrados.length,
            2
        );

        console.log(
            "\nParametros objetivo registrados correctamente."
        );

        // recuperar los parametros directamente desde mongodb

        const parametrosRecuperados =
            await ParametroControl.find({

                prueba: PRUEBA,

                lote: LOTE,

                equipo: EQUIPO,

                estado: "validado",

                activo: true

            })
            .sort({
                nivelControl: 1
            })
            .lean();

        // verificar la cantidad de parametros recuperados

        assert.equal(
            parametrosRecuperados.length,
            2
        );

        // verificar los parametros del nivel 1

        assert.equal(
            parametrosRecuperados[0].nivelControl,
            "Nivel 1"
        );

        assert.equal(
            parametrosRecuperados[0].media,
            100
        );

        assert.equal(
            parametrosRecuperados[0].desviacionEstandar,
            2
        );

        // verificar los parametros del nivel 2

        assert.equal(
            parametrosRecuperados[1].nivelControl,
            "Nivel 2"
        );

        assert.equal(
            parametrosRecuperados[1].media,
            200
        );

        assert.equal(
            parametrosRecuperados[1].desviacionEstandar,
            4
        );

        // verificar la version y vigencia de los parametros

        for (const parametro of parametrosRecuperados) {

            assert.equal(parametro.version, 1);

            assert.equal(parametro.estado, "validado");

            assert.equal(parametro.activo, true);

            assert.ok(
                mongoose.isValidObjectId(parametro._id)
            );

        }

        // mostrar los parametros recuperados

        console.table(

            parametrosRecuperados.map(parametro => ({

                nivelControl: parametro.nivelControl,

                media: parametro.media,

                desviacionEstandar:
                    parametro.desviacionEstandar,

                version: parametro.version,

                estado: parametro.estado,

                activo: parametro.activo

            }))

        );

        // mostrar el resumen de persistencia

        console.log(
            "\nRESUMEN DE PERSISTENCIA DE PARAMETROS"
        );

        console.log({

            baseDatos: mongoose.connection.name,

            coleccion: ParametroControl.collection.name,

            identificadorPrueba: IDENTIFICADOR_PRUEBA,

            prueba: PRUEBA,

            parametrosRegistrados:
                parametrosRegistrados.length,

            parametrosRecuperados:
                parametrosRecuperados.length,

            validacionesExitosas: true,

            registrosModificados: 0,

            registrosEliminados: 0

        });

        console.log(
            "\nPersistencia de parametros comprobada correctamente."
        );

        process.exitCode = 0;

    } catch (error) {

        console.error(
            "\nERROR EN EL BLOQUE G:"
        );

        console.error(error.message);

        process.exitCode = 1;

    } finally {

        // cerrar la conexion con mongodb

        await mongoose.disconnect();

        console.log(
            "\nConexion con MongoDB cerrada."
        );

    }

}

// ejecutar las pruebas

ejecutarPruebas();