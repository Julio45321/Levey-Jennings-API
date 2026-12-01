const mongoose = require("mongoose");

require("dotenv").config();

const assert = require("node:assert/strict");

// importar los modelos reales

const ParametroControl = require("../models/parametroControl");

const CorridaControl = require("../models/corridaControl");

const Medicion = require("../models/medicion");

// importar las funciones reales de recuperacion historica

const {
    obtenerHistorialCompatibleWestgard,
    validarMedicionesHistoricasWestgard
} = require("../utils/historialWestgard");

// definir la base de datos exclusiva para pruebas

const NOMBRE_BASE_PRUEBAS = "westgard_integracion_test";

// identificar los registros de los bloques anteriores

const IDENTIFICADOR_PRUEBA = "6b088ea305d5706d3b5ce175";

const PRUEBA = `Glucosa Integracion G ${IDENTIFICADOR_PRUEBA}`;

const LOTE = "LOTE-INTEGRACION-G";

const EQUIPO = "Analizador Temporal";

const FECHA_ACTUAL = "2026-11-26";

// definir las fechas historicas esperadas

const FECHAS_HISTORICAS = [
    "2026-11-22",
    "2026-11-23",
    "2026-11-24",
    "2026-11-25"
];

// ejecutar las pruebas de recuperacion historica

async function ejecutarPruebas() {

    try {

        console.log(
            "\nINICIO DEL BLOQUE G4.1 DE INTEGRACION WESTGARD\n"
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

        // comprobar la base de datos conectada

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

        // recuperar los parametros objetivo activos

        const parametros = await ParametroControl.find({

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

        assert.equal(
            parametros.length,
            2
        );

        console.log(
            "Parametros objetivo recuperados correctamente."
        );

        // recuperar la corrida actual

        const corridaActual = await CorridaControl.findOne({

            prueba: PRUEBA,

            lote: LOTE,

            equipo: EQUIPO,

            fechaCorrida: new Date(
                `${FECHA_ACTUAL}T12:00:00.000Z`
            )

        }).lean();

        assert.ok(
            corridaActual,
            "No se encontro la corrida actual."
        );

        assert.equal(
            corridaActual.tipoCorrida,
            "seguimiento"
        );

        assert.equal(
            corridaActual.N,
            2
        );

        console.log(
            "Corrida actual recuperada correctamente."
        );

        // recuperar las mediciones actuales

        const medicionesActuales = await Medicion.find({

            prueba: PRUEBA,

            lote: LOTE,

            equipo: EQUIPO,

            corridaId: corridaActual._id,

            tipoMedicion: "seguimiento",

            estado: "valida"

        }).lean();

        assert.equal(
            medicionesActuales.length,
            2
        );

        // identificar las mediciones actuales

        const identificadoresActuales = new Set(

            medicionesActuales.map(
                medicion => String(medicion._id)
            )

        );

        // preparar los resultados de las pruebas

        const resultados = [];

        const medicionesHistoricas = [];

        const identificadoresHistoricos = new Set();

        const corridasHistoricas = new Set();

        let totalMedicionesValidadas = 0;

        let totalZScoresCorrectos = 0;

        // recuperar el historial real de cada nivel

        for (const parametro of parametros) {

            console.log(
                `\nRECUPERANDO HISTORIAL: ${parametro.nivelControl}`
            );

            // preparar los parametros utilizados por el motor

            const parametrosObjetivo = {

                prueba: parametro.prueba,

                nivelControl: parametro.nivelControl,

                lote: parametro.lote,

                equipo: parametro.equipo,

                parametroId: parametro._id,

                version: parametro.version,

                media: parametro.media,

                desviacionEstandar:
                    parametro.desviacionEstandar

            };

            // consultar el historial mediante la funcion real

            const historial =
                await obtenerHistorialCompatibleWestgard({

                    prueba: PRUEBA,

                    nivelControl: parametro.nivelControl,

                    lote: LOTE,

                    equipo: EQUIPO,

                    parametroId: parametro._id,

                    version: parametro.version,

                    fechaCorrida: FECHA_ACTUAL,

                    limite: 11

                });

            // verificar la cantidad de mediciones recuperadas

            assert.equal(
                historial.totalMedicionesHistoricas,
                4
            );

            assert.equal(
                historial.mediciones.length,
                4
            );

            assert.equal(
                historial.fechaCorrida,
                FECHA_ACTUAL
            );

            assert.equal(
                historial.parametroId,
                String(parametro._id)
            );

            assert.equal(
                historial.version,
                1
            );

            // verificar las fechas y el orden cronologico

            const fechasRecuperadas =
                historial.mediciones.map(

                    medicion =>
                        medicion.fecha
                            .toISOString()
                            .slice(0, 10)

                );

            assert.deepEqual(
                fechasRecuperadas,
                FECHAS_HISTORICAS
            );

            // validar estadisticamente el historial recuperado

            const historialValidado =
                validarMedicionesHistoricasWestgard({

                    historial,

                    parametros: parametrosObjetivo

                });

            assert.equal(
                historialValidado.historialValidado,
                true
            );

            assert.equal(
                historialValidado.totalMedicionesValidadas,
                4
            );

            assert.equal(
                historialValidado.totalCorridasIdentificadas,
                4
            );

            // verificar las mediciones historicas

            for (
                const medicion of historialValidado.mediciones
            ) {

                const medicionId = String(medicion._id);

                // comprobar que no pertenezca a la corrida actual

                assert.equal(

                    identificadoresActuales.has(medicionId),

                    false

                );

                assert.notEqual(

                    String(medicion.corridaId),

                    String(corridaActual._id)

                );

                // comprobar que no existan mediciones duplicadas

                assert.equal(

                    identificadoresHistoricos.has(medicionId),

                    false

                );

                identificadoresHistoricos.add(medicionId);

                corridasHistoricas.add(
                    String(medicion.corridaId)
                );

                // verificar el z-score esperado

                assert.equal(
                    medicion.zScore,
                    0.5
                );

                totalZScoresCorrectos++;

                // conservar la medicion para el resumen

                medicionesHistoricas.push(medicion);

            }

            totalMedicionesValidadas +=
                historialValidado.totalMedicionesValidadas;

            // conservar el resultado individual del nivel

            resultados.push({

                nivelControl: parametro.nivelControl,

                media: parametro.media,

                desviacionEstandar:
                    parametro.desviacionEstandar,

                version: parametro.version,

                recuperadas:
                    historial.totalMedicionesHistoricas,

                validadas:
                    historialValidado.totalMedicionesValidadas,

                historialValidado:
                    historialValidado.historialValidado

            });

            console.log(
                `Historial de ${parametro.nivelControl} validado correctamente.`
            );

        }

        // verificar los resultados globales

        assert.equal(
            resultados.length,
            2
        );

        assert.equal(
            medicionesHistoricas.length,
            8
        );

        assert.equal(
            totalMedicionesValidadas,
            8
        );

        assert.equal(
            identificadoresHistoricos.size,
            8
        );

        assert.equal(
            corridasHistoricas.size,
            4
        );

        assert.equal(
            totalZScoresCorrectos,
            8
        );

        // ordenar las mediciones para mostrarlas en consola

        medicionesHistoricas.sort(

            (a, b) =>

                a.fecha.getTime() - b.fecha.getTime() ||

                a.nivelControl.localeCompare(b.nivelControl)

        );

        // mostrar los resultados por nivel

        console.log(
            "\nRESULTADOS DEL HISTORIAL POR NIVEL"
        );

        console.table(resultados);

        // mostrar las mediciones historicas recuperadas

        console.log(
            "\nMEDICIONES HISTORICAS RECUPERADAS"
        );

        console.table(

            medicionesHistoricas.map(medicion => ({

                fecha: medicion.fecha
                    .toISOString()
                    .slice(0, 10),

                nivel: medicion.nivelControl,

                valor: medicion.valor,

                media:
                    medicion.parametrosUtilizados.media,

                DE:
                    medicion.parametrosUtilizados
                        .desviacionEstandar,

                zScore: medicion.zScore,

                version:
                    medicion.parametrosUtilizados.version,

                estado: medicion.estado

            }))

        );

        // mostrar el resumen final

        console.log(
            "\nRESUMEN DE RECUPERACION HISTORICA G4.1"
        );

        console.log({

            baseDatos: mongoose.connection.name,

            identificadorPrueba: IDENTIFICADOR_PRUEBA,

            fechaCorridaActual: FECHA_ACTUAL,

            parametrosRecuperados: parametros.length,

            nivelesEvaluados: resultados.length,

            corridasHistoricasIdentificadas:
                corridasHistoricas.size,

            medicionesHistoricasRecuperadas:
                medicionesHistoricas.length,

            medicionesHistoricasValidadas:
                totalMedicionesValidadas,

            medicionesActuales:
                medicionesActuales.length,

            zScoresCorrectos:
                totalZScoresCorrectos,

            medicionesHistoricasUnicas:
                identificadoresHistoricos.size,

            medicionesActualesExcluidasDelHistorial: true,

            ordenCronologicoCorrecto: true,

            validacionesExitosas: true,

            registrosInsertados: 0,

            registrosModificados: 0,

            registrosEliminados: 0

        });

        console.log(
            "\nRecuperacion historica G4.1 comprobada correctamente."
        );

        process.exitCode = 0;

    } catch (error) {

        console.error(
            "\nERROR EN EL BLOQUE G4.1:"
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