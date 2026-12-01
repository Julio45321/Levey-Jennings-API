const mongoose = require("mongoose");

require("dotenv").config();

const assert = require("node:assert/strict");

// importar los modelos reales

const ParametroControl = require("../models/parametroControl");

const CorridaControl = require("../models/corridaControl");

// definir la base de datos exclusiva para pruebas

const NOMBRE_BASE_PRUEBAS = "westgard_integracion_test";

// identificar los parametros registrados anteriormente

const IDENTIFICADOR_PRUEBA = "6b088ea305d5706d3b5ce175";

const PRUEBA = `Glucosa Integracion G ${IDENTIFICADOR_PRUEBA}`;

const LOTE = "LOTE-INTEGRACION-G";

const EQUIPO = "Analizador Temporal";

// definir las fechas de las corridas ficticias

const FECHAS_CORRIDAS = [

    "2026-11-22",

    "2026-11-23",

    "2026-11-24",

    "2026-11-25",

    "2026-11-26"

];

// construir los datos de una corrida

function construirCorrida(fecha) {

    return {

        prueba: PRUEBA,

        lote: LOTE,

        equipo: EQUIPO,

        fechaCorrida: new Date(
            `${fecha}T12:00:00.000Z`
        ),

        niveles: [

            {
                nombre: "Nivel 1",
                tipo: "normal",
                tipoMedicion: "seguimiento"
            },

            {
                nombre: "Nivel 2",
                tipo: "alto",
                tipoMedicion: "seguimiento"
            }

        ],

        tipoCorrida: "seguimiento",

        medicionesPorNivel: 1,

        N: 2,

        estado: "registrada"

    };

}

// ejecutar las pruebas de persistencia

async function ejecutarPruebas() {

    let corridasInsertadas = 0;

    let corridasExistentes = 0;

    let duplicadoRechazado = false;

    try {

        console.log(
            "\nINICIO DEL BLOQUE G2 DE INTEGRACION WESTGARD\n"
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
            NOMBRE_BASE_PRUEBAS
        );

        assert.equal(
            mongoose.connection.readyState,
            1
        );

        console.log(
            "Conexion aislada comprobada correctamente."
        );

        // preparar los indices del modelo de corridas

        await CorridaControl.createIndexes();

        console.log(
            "Indices de corridas preparados correctamente."
        );

        // recuperar los parametros objetivo existentes

        const parametros =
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

        // comprobar los parametros recuperados

        assert.equal(
            parametros.length,
            2,
            "No se encontraron los dos parametros objetivo."
        );

        assert.equal(
            parametros[0].nivelControl,
            "Nivel 1"
        );

        assert.equal(
            parametros[0].media,
            100
        );

        assert.equal(
            parametros[0].desviacionEstandar,
            2
        );

        assert.equal(
            parametros[1].nivelControl,
            "Nivel 2"
        );

        assert.equal(
            parametros[1].media,
            200
        );

        assert.equal(
            parametros[1].desviacionEstandar,
            4
        );

        for (const parametro of parametros) {

            assert.equal(parametro.version, 1);

            assert.equal(parametro.activo, true);

            assert.equal(parametro.estado, "validado");

        }

        console.log(
            "\nParametros objetivo recuperados correctamente."
        );

        // registrar las cinco corridas ficticias

        for (const fecha of FECHAS_CORRIDAS) {

            const datosCorrida =
                construirCorrida(fecha);

            // comprobar si la corrida ya existe

            const corridaExistente =
                await CorridaControl.findOne({

                    prueba: PRUEBA,

                    equipo: EQUIPO,

                    fechaCorrida: datosCorrida.fechaCorrida

                });

            // evitar registros duplicados al repetir el script

            if (corridaExistente) {

                assert.equal(
                    corridaExistente.lote,
                    LOTE
                );

                assert.equal(
                    corridaExistente.tipoCorrida,
                    "seguimiento"
                );

                assert.equal(
                    corridaExistente.N,
                    2
                );

                corridasExistentes++;

                console.log(
                    `Corrida existente: ${fecha}`
                );

                continue;

            }

            // registrar la corrida en mongodb

            const corrida =
                await CorridaControl.create(
                    datosCorrida
                );

            // verificar el identificador generado

            assert.ok(
                mongoose.isValidObjectId(corrida._id)
            );

            corridasInsertadas++;

            console.log(
                `Corrida registrada: ${fecha}`
            );

        }

        // recuperar las corridas desde mongodb

        const corridas =
            await CorridaControl.find({

                prueba: PRUEBA,

                lote: LOTE,

                equipo: EQUIPO

            })
            .sort({

                fechaCorrida: 1

            })
            .lean();

        // verificar la cantidad de corridas

        assert.equal(

            corridas.length,

            5,

            "Deben existir exactamente cinco corridas."

        );

        // validar individualmente las corridas recuperadas

        for (
            let indice = 0;
            indice < corridas.length;
            indice++
        ) {

            const corrida = corridas[indice];

            assert.equal(corrida.prueba, PRUEBA);

            assert.equal(corrida.lote, LOTE);

            assert.equal(corrida.equipo, EQUIPO);

            assert.equal(
                corrida.tipoCorrida,
                "seguimiento"
            );

            assert.equal(
                corrida.medicionesPorNivel,
                1
            );

            assert.equal(corrida.N, 2);

            assert.equal(
                corrida.estado,
                "registrada"
            );

            assert.equal(
                corrida.niveles.length,
                2
            );

            // verificar los niveles de control

            assert.equal(
                corrida.niveles[0].nombre,
                "Nivel 1"
            );

            assert.equal(
                corrida.niveles[0].tipo,
                "normal"
            );

            assert.equal(
                corrida.niveles[1].nombre,
                "Nivel 2"
            );

            assert.equal(
                corrida.niveles[1].tipo,
                "alto"
            );

            for (const nivel of corrida.niveles) {

                assert.equal(
                    nivel.tipoMedicion,
                    "seguimiento"
                );

            }

            // verificar la fecha y el orden cronologico

            assert.equal(

                corrida.fechaCorrida.toISOString(),

                `${FECHAS_CORRIDAS[indice]}T12:00:00.000Z`

            );

            // verificar que todavia no exista evaluacion

            assert.equal(
                corrida.evaluacionWestgard.estado,
                null
            );

            assert.equal(
                corrida.evaluacionWestgard.totalAlertas,
                0
            );

        }

        console.log(
            "\nCorridas recuperadas y validadas correctamente."
        );

        // comprobar el indice de corridas diarias unicas

        const corridaDuplicada =
            construirCorrida("2026-11-26");

        // utilizar otra hora para comprobar la normalizacion

        corridaDuplicada.fechaCorrida = new Date(
            "2026-11-26T08:00:00.000Z"
        );

        try {

            await CorridaControl.create(
                corridaDuplicada
            );

        } catch (error) {

            // verificar que mongodb rechace la clave duplicada

            if (error.code === 11000) {

                duplicadoRechazado = true;

                console.log(
                    "\nCorrida duplicada rechazada correctamente."
                );

            } else {

                throw error;

            }

        }

        assert.equal(

            duplicadoRechazado,

            true,

            "MongoDB permitio registrar una corrida duplicada."

        );

        // verificar que permanezcan solamente cinco corridas

        const totalCorridas =
            await CorridaControl.countDocuments({

                prueba: PRUEBA,

                lote: LOTE,

                equipo: EQUIPO

            });

        assert.equal(
            totalCorridas,
            5
        );

        // mostrar las corridas recuperadas

        console.table(

            corridas.map((corrida, indice) => ({

                fecha: corrida.fechaCorrida
                    .toISOString()
                    .slice(0, 10),

                niveles: corrida.niveles.length,

                medicionesPorNivel:
                    corrida.medicionesPorNivel,

                N: corrida.N,

                tipoCorrida: corrida.tipoCorrida,

                estado: corrida.estado,

                clasificacion:
                    indice === corridas.length - 1
                        ? "Actual"
                        : "Historica"

            }))

        );

        // mostrar los identificadores de las corridas

        console.log(
            "\nIDENTIFICADORES DE LAS CORRIDAS"
        );

        for (const corrida of corridas) {

            console.log({

                fecha: corrida.fechaCorrida
                    .toISOString()
                    .slice(0, 10),

                corridaId: corrida._id.toString()

            });

        }

        // mostrar el resumen final

        console.log(
            "\nRESUMEN DE PERSISTENCIA DE CORRIDAS"
        );

        console.log({

            baseDatos: mongoose.connection.name,

            coleccion: CorridaControl.collection.name,

            identificadorPrueba: IDENTIFICADOR_PRUEBA,

            parametrosRecuperados: parametros.length,

            corridasInsertadas,

            corridasExistentes,

            corridasRecuperadas: corridas.length,

            corridasHistoricas: corridas.length - 1,

            corridasActuales: 1,

            totalCorridas,

            duplicadoRechazado,

            validacionesExitosas: true,

            registrosModificados: 0,

            registrosEliminados: 0

        });

        console.log(
            "\nPersistencia de corridas comprobada correctamente."
        );

        process.exitCode = 0;

    } catch (error) {

        console.error(
            "\nERROR EN EL BLOQUE G2:"
        );

        console.error(error);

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