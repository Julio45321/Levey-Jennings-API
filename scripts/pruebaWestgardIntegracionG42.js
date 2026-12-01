const mongoose = require("mongoose");

require("dotenv").config();

const assert = require("node:assert/strict");

// importar los modelos reales

const ParametroControl = require("../models/parametroControl");
const CorridaControl = require("../models/corridaControl");
const Medicion = require("../models/medicion");

// importar las funciones de recuperacion e integracion

const {
    recuperarHistorialMultinivelWestgard,
    obtenerCronologiaCorridasWestgard,
    verificarContinuidadMultinivelWestgard,
    prepararHistorialCombinadoWestgard,
    prepararMedicionesActualesWestgard,
    integrarHistorialesWestgard
} = require("../utils/historialWestgard");

// importar el motor estadistico

const {
    evaluarWestgardAutomatico
} = require("../utils/westgard");

// definir la base de datos exclusiva para pruebas

const NOMBRE_BASE_PRUEBAS = "westgard_integracion_test";

// identificar los registros ficticios existentes

const IDENTIFICADOR_PRUEBA = "6b088ea305d5706d3b5ce175";

const PRUEBA = `Glucosa Integracion G ${IDENTIFICADOR_PRUEBA}`;

const LOTE = "LOTE-INTEGRACION-G";

const EQUIPO = "Analizador Temporal";

const FECHA_ACTUAL = "2026-11-26";

// definir las fechas historicas

const FECHAS_HISTORICAS = [
    "2026-11-22",
    "2026-11-23",
    "2026-11-24",
    "2026-11-25"
];

// ejecutar las pruebas de evaluacion cronologica

async function ejecutarPruebas() {

    let corridasActualizadas = 0;

    const resultados = [];

    try {

        console.log(
            "\nINICIO DEL BLOQUE G4.2 DE INTEGRACION WESTGARD\n"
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

        // verificar la base de datos antes de continuar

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

        // definir la identidad del conjunto de control

        const identidad = {

            prueba: PRUEBA,

            lote: LOTE,

            equipo: EQUIPO

        };

        // recuperar los parametros objetivo

        const parametros = await ParametroControl.find({

            ...identidad,

            estado: "validado",

            activo: true

        })
        .sort({
            nivelControl: 1
        })
        .lean();

        assert.equal(parametros.length, 2);

        assert.equal(
            parametros[0].nivelControl,
            "Nivel 1"
        );

        assert.equal(parametros[0].media, 100);

        assert.equal(
            parametros[0].desviacionEstandar,
            2
        );

        assert.equal(
            parametros[1].nivelControl,
            "Nivel 2"
        );

        assert.equal(parametros[1].media, 200);

        assert.equal(
            parametros[1].desviacionEstandar,
            4
        );

        // preparar los parametros para las funciones westgard

        const parametrosPorNivel = parametros.map(
            parametro => ({

                prueba: parametro.prueba,

                nivelControl: parametro.nivelControl,

                lote: parametro.lote,

                equipo: parametro.equipo,

                parametroId: parametro._id,

                version: parametro.version,

                media: parametro.media,

                desviacionEstandar:
                    parametro.desviacionEstandar,

                estado: parametro.estado,

                activo: parametro.activo,

                fechaValidacion:
                    parametro.fechaValidacion,

                validadoPor: parametro.validadoPor,

                fechaActivacion:
                    parametro.fechaActivacion,

                activadoPor: parametro.activadoPor

            })
        );

        for (const parametro of parametrosPorNivel) {

            assert.equal(parametro.version, 1);

            assert.equal(parametro.estado, "validado");

            assert.equal(parametro.activo, true);

        }

        console.log(
            "Parametros objetivo recuperados correctamente."
        );

        // recuperar las cuatro corridas historicas

        const corridas = await CorridaControl.find({

            ...identidad,

            fechaCorrida: {

                $in: FECHAS_HISTORICAS.map(
                    fecha => new Date(
                        `${fecha}T12:00:00.000Z`
                    )
                )

            }

        })
        .sort({
            fechaCorrida: 1
        });

        assert.equal(corridas.length, 4);

        // comprobar que la corrida final siga sin evaluacion

        const corridaFinal = await CorridaControl.findOne({

            ...identidad,

            fechaCorrida: new Date(
                `${FECHA_ACTUAL}T12:00:00.000Z`
            )

        }).lean();

        assert.ok(corridaFinal);

        assert.equal(
            corridaFinal.estado,
            "registrada"
        );

        assert.equal(
            corridaFinal.evaluacionWestgard.estado,
            null
        );

        console.log(
            "Corridas historicas recuperadas correctamente."
        );

        // evaluar las corridas en orden cronologico

        for (
            let indice = 0;
            indice < corridas.length;
            indice++
        ) {

            const corrida = corridas[indice];

            const fechaCorrida =
                corrida.fechaCorrida
                    .toISOString()
                    .slice(0, 10);

            assert.equal(
                fechaCorrida,
                FECHAS_HISTORICAS[indice]
            );

            assert.equal(
                corrida.tipoCorrida,
                "seguimiento"
            );

            assert.equal(corrida.N, 2);

            console.log(
                `\nEVALUANDO CORRIDA: ${fechaCorrida}`
            );

            // recuperar las mediciones de la corrida evaluada

            const medicionesActuales = await Medicion.find({

                ...identidad,

                corridaId: corrida._id,

                tipoMedicion: "seguimiento",

                estado: "valida"

            })
            .sort({
                nivelControl: 1
            })
            .lean();

            assert.equal(
                medicionesActuales.length,
                2
            );

            // recuperar el historial compatible real

            const historialMultinivel =
                await recuperarHistorialMultinivelWestgard({

                    parametrosPorNivel,

                    fechaCorrida

                });

            assert.equal(
                historialMultinivel.historialRecuperado,
                true
            );

            assert.equal(
                historialMultinivel.totalNiveles,
                2
            );

            assert.equal(

                historialMultinivel.totalMedicionesHistoricas,

                indice * 2

            );

            // comprobar los historiales individuales

            for (
                const historial of
                historialMultinivel.historialesPorNivel
            ) {

                assert.equal(
                    historial.historialPreparado,
                    true
                );

                assert.equal(
                    historial.totalMedicionesHistoricas,
                    indice
                );

            }

            // recuperar la cronologia real de mongodb

            const cronologia =
                await obtenerCronologiaCorridasWestgard({

                    historialMultinivel

                });

            assert.equal(
                cronologia.cronologiaRecuperada,
                true
            );

            assert.equal(
                cronologia.ordenEntreCorridasDeterminado,
                true
            );

            assert.equal(
                cronologia.totalCorridasHistoricas,
                indice
            );

            // verificar la continuidad por nivel

            const continuidadMultinivel =
                verificarContinuidadMultinivelWestgard({

                    historialMultinivel,

                    cronologia

                });

            assert.equal(
                continuidadMultinivel.continuidadVerificada,
                true
            );

            assert.equal(
                continuidadMultinivel.tieneInterrupciones,
                false
            );

            assert.equal(

                continuidadMultinivel.totalMedicionesContinuas,

                indice * 2

            );

            // preparar el historial combinado

            const historialCombinado =
                prepararHistorialCombinadoWestgard({

                    continuidadMultinivel,

                    cronologia

                });

            assert.equal(
                historialCombinado.historialCombinadoPreparado,
                true
            );

            assert.equal(
                historialCombinado.aplicaEvaluacionCombinada,
                true
            );

            assert.equal(
                historialCombinado.tieneInterrupcion,
                false
            );

            assert.equal(

                historialCombinado.totalMedicionesHistoricas,

                indice * 2

            );

            // preparar las mediciones actuales

            const medicionesActualesPreparadas =
                prepararMedicionesActualesWestgard({

                    medicionesActuales,

                    parametrosPorNivel,

                    corridaId: corrida._id,

                    fechaCorrida

                });

            assert.equal(
                medicionesActualesPreparadas
                    .medicionesActualesPreparadas,
                true
            );

            assert.equal(
                medicionesActualesPreparadas.mediciones.length,
                2
            );

            // integrar los historiales y las mediciones actuales

            const historialIntegrado =
                integrarHistorialesWestgard({

                    medicionesActualesPreparadas,

                    continuidadMultinivel,

                    historialCombinado

                });

            assert.equal(
                historialIntegrado.historialIntegrado,
                true
            );

            assert.equal(
                historialIntegrado.totalMedicionesActuales,
                2
            );

            assert.equal(

                historialIntegrado.totalMedicionesCombinadas,

                (indice + 1) * 2

            );

            // ejecutar el motor estadistico real

            const evaluacion =
                evaluarWestgardAutomatico({

                    historialIntegrado

                });

            // verificar la identidad de la evaluacion

            assert.equal(
                String(evaluacion.corridaId),
                String(corrida._id)
            );

            assert.equal(
                evaluacion.fechaCorrida,
                fechaCorrida
            );

            assert.equal(
                evaluacion.prueba,
                PRUEBA
            );

            assert.equal(
                evaluacion.equipo,
                EQUIPO
            );

            // verificar el resultado estadistico esperado

            assert.equal(
                evaluacion.estado,
                "evaluacion_parcial"
            );

            assert.equal(
                evaluacion.evaluacionCompleta,
                false
            );

            assert.equal(
                evaluacion.totalAlertas,
                0
            );

            assert.equal(
                evaluacion.totalRechazos,
                0
            );

            assert.equal(
                evaluacion.totalAdvertencias,
                0
            );

            assert.ok(
                evaluacion.totalEvaluacionesPendientes > 0
            );

            assert.equal(
                evaluacion.reglasDetectadas.includes("10x"),
                false
            );

            // preparar los parametros para almacenar la evaluacion

            const parametrosUtilizados =
                parametrosPorNivel.map(
                    parametro => ({

                        parametroId:
                            parametro.parametroId,

                        nivelControl:
                            parametro.nivelControl,

                        lote: parametro.lote,

                        version: parametro.version,

                        media: parametro.media,

                        desviacionEstandar:
                            parametro.desviacionEstandar,

                        fechaValidacion:
                            parametro.fechaValidacion,

                        validadoPor:
                            parametro.validadoPor,

                        fechaActivacion:
                            parametro.fechaActivacion,

                        activadoPor:
                            parametro.activadoPor

                    })
                );

            // preparar las mediciones evaluadas para el modelo

            const medicionesEvaluadas =
                evaluacion.medicionesEvaluadas.map(
                    medicion => ({

                        medicionId:
                            medicion.medicionId,

                        corridaId:
                            medicion.corridaId,

                        nivelControl:
                            medicion.nivelControl,

                        lote: medicion.lote,

                        fecha: new Date(medicion.fecha),

                        valor: medicion.valor,

                        parametroId:
                            medicion.parametroId,

                        version: medicion.version,

                        mediaObjetivo:
                            medicion.mediaObjetivo,

                        desviacionEstandarObjetivo:
                            medicion.desviacionEstandarObjetivo,

                        zScore: medicion.zScore,

                        esCorridaActual:
                            medicion.esCorridaActual

                    })
                );

            assert.equal(
                medicionesEvaluadas.length,
                2
            );

            // evitar actualizar nuevamente una corrida evaluada

            if (corrida.evaluacionWestgard.estado !== null) {

                assert.equal(
                    corrida.estado,
                    "evaluacion_parcial"
                );

                assert.equal(
                    corrida.evaluacionWestgard.estado,
                    evaluacion.estado
                );

                assert.equal(
                    corrida.evaluacionWestgard.totalAlertas,
                    evaluacion.totalAlertas
                );

                assert.equal(
                    corrida.evaluacionWestgard
                        .totalEvaluacionesPendientes,
                    evaluacion.totalEvaluacionesPendientes
                );

                await corrida.validate();

                console.log(
                    "La corrida ya contiene una evaluacion valida."
                );

            } else {

                // comprobar el estado previo de la corrida

                assert.equal(
                    corrida.estado,
                    "registrada"
                );

                // almacenar el resultado generado por el motor

                corrida.evaluacionWestgard = {

                    fechaEvaluacion: new Date(),

                    estado: evaluacion.estado,

                    evaluacionCompleta:
                        evaluacion.evaluacionCompleta,

                    totalAlertas:
                        evaluacion.totalAlertas,

                    totalRechazos:
                        evaluacion.totalRechazos,

                    totalAdvertencias:
                        evaluacion.totalAdvertencias,

                    totalEvaluacionesPendientes:
                        evaluacion.totalEvaluacionesPendientes,

                    reglasConfiguradas:
                        evaluacion.reglasConfiguradas,

                    reglasEvaluadas:
                        evaluacion.reglasEvaluadas,

                    reglasNoEvaluadas:
                        evaluacion.reglasNoEvaluadas,

                    reglasDetectadas:
                        evaluacion.reglasDetectadas,

                    reglasPendientes:
                        evaluacion.reglasPendientes,

                    parametrosUtilizados,

                    medicionesEvaluadas,

                    alertas: evaluacion.alertas,

                    resumenPorOrigen:
                        evaluacion.resumenPorOrigen,

                    mensaje: evaluacion.mensaje,

                    versionEvaluacion:
                        evaluacion.versionEvaluacion

                };

                // actualizar el estado de la corrida

                corrida.estado = "evaluacion_parcial";

                // ejecutar las validaciones originales del modelo

                await corrida.validate();

                // guardar la evaluacion antes de continuar

                await corrida.save();

                corridasActualizadas++;

                console.log(
                    "Evaluacion guardada correctamente."
                );

            }

            // recuperar la corrida evaluada desde mongodb

            const corridaGuardada =
                await CorridaControl.findById(
                    corrida._id
                ).lean();

            assert.ok(corridaGuardada);

            assert.equal(
                corridaGuardada.estado,
                "evaluacion_parcial"
            );

            assert.equal(
                corridaGuardada.evaluacionWestgard.estado,
                evaluacion.estado
            );

            assert.equal(
                corridaGuardada.evaluacionWestgard.totalAlertas,
                0
            );

            assert.equal(

                corridaGuardada.evaluacionWestgard
                    .parametrosUtilizados.length,

                2

            );

            assert.equal(

                corridaGuardada.evaluacionWestgard
                    .medicionesEvaluadas.length,

                2

            );

            // conservar el resultado de la corrida

            resultados.push({

                fecha: fechaCorrida,

                medicionesHistoricas:
                    historialMultinivel.totalMedicionesHistoricas,

                medicionesActuales:
                    medicionesActuales.length,

                medicionesCombinadas:
                    historialIntegrado.totalMedicionesCombinadas,

                estado: evaluacion.estado,

                alertas: evaluacion.totalAlertas,

                evaluacionCompleta:
                    evaluacion.evaluacionCompleta,

                evaluacionesPendientes:
                    evaluacion.totalEvaluacionesPendientes

            });

            console.log(
                `Corrida ${fechaCorrida} evaluada correctamente.`
            );

        }

        // recuperar el historial de la corrida final

        const historialFinal =
            await recuperarHistorialMultinivelWestgard({

                parametrosPorNivel,

                fechaCorrida: FECHA_ACTUAL

            });

        assert.equal(
            historialFinal.historialRecuperado,
            true
        );

        assert.equal(
            historialFinal.totalMedicionesHistoricas,
            8
        );

        // recuperar la cronologia historica final

        const cronologiaFinal =
            await obtenerCronologiaCorridasWestgard({

                historialMultinivel: historialFinal

            });

        assert.equal(
            cronologiaFinal.totalCorridasHistoricas,
            4
        );

        assert.equal(
            cronologiaFinal.ordenEntreCorridasDeterminado,
            true
        );

        // comprobar la continuidad final

        const continuidadFinal =
            verificarContinuidadMultinivelWestgard({

                historialMultinivel: historialFinal,

                cronologia: cronologiaFinal

            });

        assert.equal(
            continuidadFinal.continuidadVerificada,
            true
        );

        assert.equal(
            continuidadFinal.tieneInterrupciones,
            false
        );

        assert.equal(
            continuidadFinal.totalMedicionesContinuas,
            8
        );

        // preparar el historial combinado final

        const combinadoFinal =
            prepararHistorialCombinadoWestgard({

                continuidadMultinivel: continuidadFinal,

                cronologia: cronologiaFinal

            });

        assert.equal(
            combinadoFinal.totalCorridasCompatibles,
            4
        );

        assert.equal(
            combinadoFinal.totalMedicionesHistoricas,
            8
        );

        assert.equal(
            combinadoFinal.tieneInterrupcion,
            false
        );

        // comprobar que la corrida final permanezca sin evaluar

        const corridaFinalVerificada =
            await CorridaControl.findById(
                corridaFinal._id
            ).lean();

        assert.equal(
            corridaFinalVerificada.estado,
            "registrada"
        );

        assert.equal(
            corridaFinalVerificada.evaluacionWestgard.estado,
            null
        );

        // comprobar que no se hayan agregado mediciones

        const totalMediciones =
            await Medicion.countDocuments(identidad);

        assert.equal(totalMediciones, 10);

        assert.equal(resultados.length, 4);

        // mostrar los resultados cronologicos

        console.log(
            "\nRESULTADOS DE EVALUACION CRONOLOGICA"
        );

        console.table(resultados);

        // mostrar el resumen final

        console.log(
            "\nRESUMEN DE EVALUACION CRONOLOGICA G4.2"
        );

        console.log({

            baseDatos: mongoose.connection.name,

            identificadorPrueba: IDENTIFICADOR_PRUEBA,

            corridasHistoricasEvaluadas:
                resultados.length,

            corridasActualizadas,

            corridasConEvaluacionParcial:
                resultados.filter(
                    resultado =>
                        resultado.estado === "evaluacion_parcial"
                ).length,

            totalAlertasHistoricas:
                resultados.reduce(
                    (total, resultado) =>
                        total + resultado.alertas,
                    0
                ),

            medicionesHistoricasRecuperadas:
                historialFinal.totalMedicionesHistoricas,

            corridasHistoricasValidadas:
                cronologiaFinal.totalCorridasHistoricas,

            medicionesHistoricasContinuas:
                continuidadFinal.totalMedicionesContinuas,

            medicionesHistoricasCombinadas:
                combinadoFinal.totalMedicionesHistoricas,

            interrupcionesIndividuales:
                continuidadFinal.tieneInterrupciones,

            interrupcionCombinada:
                combinadoFinal.tieneInterrupcion,

            totalMediciones,

            corridaFinalSinEvaluar: true,

            validacionesExitosas: true,

            registrosInsertados: 0,

            registrosModificados: corridasActualizadas,

            registrosEliminados: 0

        });

        console.log(
            "\nEvaluacion cronologica G4.2 comprobada correctamente."
        );

        process.exitCode = 0;

    } catch (error) {

        console.error(
            "\nERROR EN EL BLOQUE G4.2:"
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