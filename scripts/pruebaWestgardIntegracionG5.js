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

// ejecutar la prueba de integracion completa

async function ejecutarPruebas() {

    let corridasActualizadas = 0;

    try {

        console.log(
            "\nINICIO DEL BLOQUE G5 DE INTEGRACION WESTGARD\n"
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

        // definir la identidad del conjunto de control

        const identidad = {

            prueba: PRUEBA,

            lote: LOTE,

            equipo: EQUIPO

        };

        // recuperar los parametros objetivo activos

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

        // preparar los parametros para el motor estadistico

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

        // recuperar la corrida actual

        const corridaActual = await CorridaControl.findOne({

            ...identidad,

            fechaCorrida: new Date(
                `${FECHA_ACTUAL}T12:00:00.000Z`
            )

        });

        assert.ok(
            corridaActual,
            "No se encontro la corrida actual."
        );

        assert.equal(
            corridaActual.tipoCorrida,
            "seguimiento"
        );

        assert.equal(corridaActual.N, 2);

        assert.equal(
            corridaActual.medicionesPorNivel,
            1
        );

        // recuperar las corridas historicas

        const filtroHistorico = {

            ...identidad,

            fechaCorrida: {

                $lt: new Date(
                    `${FECHA_ACTUAL}T00:00:00.000Z`
                )

            }

        };

        const corridasHistoricasAntes =
            await CorridaControl.find(
                filtroHistorico
            )
            .sort({
                fechaCorrida: 1
            })
            .lean();

        assert.equal(
            corridasHistoricasAntes.length,
            4
        );

        for (
            const corrida of corridasHistoricasAntes
        ) {

            assert.equal(
                corrida.estado,
                "evaluacion_parcial"
            );

            assert.equal(
                corrida.evaluacionWestgard.estado,
                "evaluacion_parcial"
            );

            assert.equal(
                corrida.evaluacionWestgard.totalAlertas,
                0
            );

        }

        // conservar las mediciones originales para verificar su integridad

        const medicionesAntes = await Medicion.find(
            identidad
        )
        .sort({
            _id: 1
        })
        .lean();

        assert.equal(medicionesAntes.length, 10);

        console.log(
            "Corridas historicas verificadas correctamente."
        );

        // recuperar las mediciones actuales

        const medicionesActuales = await Medicion.find({

            ...identidad,

            corridaId: corridaActual._id,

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

        // recuperar el historial real desde mongodb

        const historialMultinivel =
            await recuperarHistorialMultinivelWestgard({

                parametrosPorNivel,

                fechaCorrida: FECHA_ACTUAL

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
            8
        );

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
                4
            );

        }

        console.log(
            "Historial multinivel recuperado correctamente."
        );

        // recuperar la cronologia de las corridas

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
            4
        );

        // verificar la continuidad historica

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
            8
        );

        console.log(
            "Continuidad historica comprobada correctamente."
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
            historialCombinado.totalCorridasCompatibles,
            4
        );

        assert.equal(
            historialCombinado.totalMedicionesHistoricas,
            8
        );

        assert.equal(
            historialCombinado.tieneInterrupcion,
            false
        );

        // comprobar la disponibilidad de la ventana 10x

        const ventana10x =
            historialCombinado.ventanas.find(

                ventana => ventana.regla === "10x"

            );

        assert.ok(
            ventana10x,
            "No se encontro la ventana de la regla 10x."
        );

        assert.equal(
            ventana10x.historialSuficiente,
            true
        );

        console.log(
            "Ventana historica de la regla 10x disponible."
        );

        // preparar las mediciones actuales

        const medicionesActualesPreparadas =
            prepararMedicionesActualesWestgard({

                medicionesActuales,

                parametrosPorNivel,

                corridaId: corridaActual._id,

                fechaCorrida: FECHA_ACTUAL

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

        // integrar los historiales con la corrida actual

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
            historialIntegrado.totalMedicionesHistoricasIndividuales,
            8
        );

        assert.equal(
            historialIntegrado.totalMedicionesHistoricasCombinadas,
            8
        );

        assert.equal(
            historialIntegrado.totalMedicionesCombinadas,
            10
        );

        assert.equal(
            historialIntegrado.medicionesCombinadas.length,
            10
        );

        // comprobar los diez resultados estandarizados

        const identificadores = new Set();

        for (
            const medicion of
            historialIntegrado.medicionesCombinadas
        ) {

            assert.equal(medicion.zScore, 0.5);

            assert.ok(medicion.zScore > 0);

            assert.equal(

                identificadores.has(
                    String(medicion.medicionId)
                ),

                false

            );

            identificadores.add(
                String(medicion.medicionId)
            );

        }

        assert.equal(identificadores.size, 10);

        // comprobar que la ventana termine en la corrida actual

        const ultimasMediciones =
            historialIntegrado.medicionesCombinadas.slice(-2);

        for (const medicion of ultimasMediciones) {

            assert.equal(
                medicion.esCorridaActual,
                true
            );

            assert.equal(

                String(medicion.corridaId),

                String(corridaActual._id)

            );

        }

        console.log(
            "Historial integrado correctamente."
        );

        // ejecutar el motor estadistico real

        const evaluacion =
            evaluarWestgardAutomatico({

                historialIntegrado

            });

        // comprobar la identidad de la evaluacion

        assert.equal(

            String(evaluacion.corridaId),

            String(corridaActual._id)

        );

        assert.equal(
            evaluacion.fechaCorrida,
            FECHA_ACTUAL
        );

        assert.equal(evaluacion.prueba, PRUEBA);

        assert.equal(evaluacion.equipo, EQUIPO);

        // comprobar el resultado general

        assert.equal(
            evaluacion.estado,
            "rechazo"
        );

        assert.equal(
            evaluacion.tieneRechazos,
            true
        );

        assert.equal(
            evaluacion.totalAlertas,
            1
        );

        assert.equal(
            evaluacion.totalRechazos,
            1
        );

        assert.equal(
            evaluacion.totalAdvertencias,
            0
        );

        assert.ok(
            evaluacion.reglasDetectadas.includes("10x")
        );

        assert.ok(
            evaluacion.reglasEvaluadas.includes("10x")
        );

        // localizar la alerta combinada

        const alerta10x = evaluacion.alertas.find(

            alerta =>

                alerta.regla === "10x" &&

                alerta.origen === "combinado" &&

                alerta.tipo === "rechazo"

        );

        assert.ok(
            alerta10x,
            "No se detecto la regla combinada 10x."
        );

       assert.equal(
    alerta10x.tipoError,
    "sistemático"
);

// mostrar la estructura real de la alerta

console.log(
    "\nESTRUCTURA ORIGINAL DE LA ALERTA 10x"
);

console.dir(alerta10x, {
    depth: null,
    colors: true
});

console.log(
    "\nPROPIEDADES DE LA ALERTA"
);

console.log(Object.keys(alerta10x));

        // validar la evidencia original de la regla 10x

assert.equal(
    alerta10x.totalCorridas,
    5
);

assert.equal(
    alerta10x.totalMediciones,
    10
);

assert.equal(
    alerta10x.lado,
    "superior"
);

assert.equal(
    alerta10x.limiteZ,
    0
);

assert.equal(
    alerta10x.limiteInclusivo,
    false
);

assert.equal(
    alerta10x.fechaInicial,
    "2026-11-22"
);

assert.equal(
    alerta10x.fechaFinal,
    FECHA_ACTUAL
);

// validar las corridas que forman la evidencia

assert.ok(
    Array.isArray(alerta10x.corridas)
);

assert.equal(
    alerta10x.corridas.length,
    5
);

// validar las mediciones que forman la evidencia

assert.ok(
    Array.isArray(alerta10x.mediciones)
);

assert.equal(
    alerta10x.mediciones.length,
    10
);

// comprobar que las mediciones sean las mismas del historial integrado

assert.deepEqual(

    alerta10x.mediciones.map(
        medicion => String(medicion.medicionId)
    ),

    historialIntegrado.medicionesCombinadas.map(
        medicion => String(medicion.medicionId)
    )

);

// comprobar los valores estandarizados

for (const medicion of alerta10x.mediciones) {

    assert.equal(
        medicion.zScore,
        0.5
    );

    assert.ok(
        medicion.zScore > 0
    );

}

// comprobar la cantidad de mediciones historicas y actuales

assert.equal(

    alerta10x.mediciones.filter(
        medicion => medicion.esCorridaActual === false
    ).length,

    8

);

assert.equal(

    alerta10x.mediciones.filter(
        medicion => medicion.esCorridaActual === true
    ).length,

    2

);

console.log(
    "Evidencia original de la regla 10x validada correctamente."
);

        // mostrar la evidencia generada por el motor

        console.log(
            "\nALERTA COMBINADA 10x DETECTADA"
        );

        console.dir(
            alerta10x,
            {
                depth: null,
                colors: true
            }
        );

        // preparar los parametros utilizados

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

        // preparar las mediciones evaluadas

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

        // adaptar las alertas al modelo de almacenamiento

const alertasParaGuardar = evaluacion.alertas.map(
    alerta => {

        const {

            numeroAlerta,

            regla,

            tipo,

            tipoError,

            origen,

            alcance,

            mensaje,

            ...evidencia

        } = alerta;

        return {

            numeroAlerta,

            regla,

            tipo,

            tipoError,

            origen,

            alcance,

            mensaje,

            evidencia: structuredClone(evidencia)

        };

    }
);

// localizar la alerta adaptada de la regla 10x

const alerta10xParaGuardar =
    alertasParaGuardar.find(

        alerta =>

            alerta.regla === "10x" &&

            alerta.origen === "combinado"

    );

assert.ok(
    alerta10xParaGuardar
);

assert.ok(
    alerta10xParaGuardar.evidencia
);

assert.equal(
    alerta10xParaGuardar.evidencia.totalCorridas,
    5
);

assert.equal(
    alerta10xParaGuardar.evidencia.totalMediciones,
    10
);

assert.deepEqual(

    alerta10xParaGuardar.evidencia.mediciones,

    alerta10x.mediciones

);

assert.deepEqual(

    alerta10xParaGuardar.evidencia.corridas,

    alerta10x.corridas

);

console.log(
    "Alertas adaptadas correctamente para MongoDB."
);

        // preparar el documento de evaluacion

        const evaluacionParaGuardar = {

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

      alertas: alertasParaGuardar,

            resumenPorOrigen:
                evaluacion.resumenPorOrigen,

            mensaje: evaluacion.mensaje,

            versionEvaluacion:
                evaluacion.versionEvaluacion

        };

        // comprobar si la corrida ya fue evaluada

        if (
            corridaActual.evaluacionWestgard.estado === null
        ) {

            assert.equal(
                corridaActual.estado,
                "registrada"
            );

            // almacenar la evaluacion generada

            corridaActual.evaluacionWestgard =
                evaluacionParaGuardar;

            corridaActual.estado = "rechazada";

            // ejecutar las validaciones originales

            await corridaActual.validate();

            // guardar la evaluacion en mongodb

            await corridaActual.save();

            corridasActualizadas++;

            console.log(
                "Evaluacion de rechazo guardada correctamente."
            );

        } else {

            // verificar la evaluacion previamente almacenada

            assert.equal(
                corridaActual.estado,
                "rechazada"
            );

            assert.equal(
                corridaActual.evaluacionWestgard.estado,
                "rechazo"
            );

            assert.equal(
                corridaActual.evaluacionWestgard.totalRechazos,
                1
            );

            await corridaActual.validate();

            console.log(
                "La corrida ya contiene una evaluacion de rechazo."
            );

        }

        // recuperar la evaluacion almacenada

        const corridaGuardada =
            await CorridaControl.findById(
                corridaActual._id
            ).lean();

        assert.ok(corridaGuardada);

        assert.equal(
            corridaGuardada.estado,
            "rechazada"
        );

        assert.equal(
            corridaGuardada.evaluacionWestgard.estado,
            "rechazo"
        );

        assert.equal(
            corridaGuardada.evaluacionWestgard.totalAlertas,
            1
        );

        assert.equal(
            corridaGuardada.evaluacionWestgard.totalRechazos,
            1
        );

        assert.equal(
            corridaGuardada.evaluacionWestgard.totalAdvertencias,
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

        // comprobar la alerta almacenada

        const alertaGuardada =
            corridaGuardada.evaluacionWestgard.alertas.find(

                alerta =>

                    alerta.regla === "10x" &&

                    alerta.origen === "combinado" &&

                    alerta.tipo === "rechazo"

            );

        assert.ok(alertaGuardada);

        assert.equal(
            alertaGuardada.tipoError,
            alerta10x.tipoError
        );

       // comprobar que la evidencia almacenada sea identica a la original adaptada

assert.deepEqual(

    alertaGuardada.evidencia,

    alerta10xParaGuardar.evidencia

);

// comprobar la cantidad de mediciones almacenadas

assert.equal(
    alertaGuardada.evidencia.mediciones.length,
    10
);

// comprobar la cantidad de corridas almacenadas

assert.equal(
    alertaGuardada.evidencia.corridas.length,
    5
);

// comprobar que no se perdieron las mediciones originales

assert.deepEqual(

    alertaGuardada.evidencia.mediciones,

    alerta10x.mediciones

);

console.log(
    "Evidencia completa recuperada correctamente desde MongoDB."
);

        // comprobar que las corridas historicas no cambiaron

        const corridasHistoricasDespues =
            await CorridaControl.find(
                filtroHistorico
            )
            .sort({
                fechaCorrida: 1
            })
            .lean();

        assert.deepEqual(

            corridasHistoricasDespues,

            corridasHistoricasAntes

        );

        // comprobar que las mediciones no cambiaron

        const medicionesDespues =
            await Medicion.find(identidad)
            .sort({
                _id: 1
            })
            .lean();

        assert.deepEqual(

            medicionesDespues,

            medicionesAntes

        );

        // comprobar que los parametros objetivo no cambiaron

        const parametrosDespues =
            await ParametroControl.find({

                ...identidad,

                estado: "validado",

                activo: true

            })
            .sort({
                nivelControl: 1
            })
            .lean();

        assert.deepEqual(

            parametrosDespues,

            parametros

        );

        // verificar la cantidad total de corridas

        const totalCorridas =
            await CorridaControl.countDocuments(
                identidad
            );

        assert.equal(totalCorridas, 5);

        // mostrar las diez mediciones integradas

        console.log(
            "\nMEDICIONES UTILIZADAS EN LA VENTANA COMBINADA"
        );

        console.table(

            historialIntegrado.medicionesCombinadas.map(

                (medicion, indice) => ({

                    numero: indice + 1,

                    fecha: new Date(medicion.fecha)
                        .toISOString()
                        .slice(0, 10),

                    nivel: medicion.nivelControl,

                    valor: medicion.valor,

                    media: medicion.mediaObjetivo,

                    DE:
                        medicion.desviacionEstandarObjetivo,

                    zScore: medicion.zScore,

                    clasificacion:
                        medicion.esCorridaActual
                            ? "Actual"
                            : "Historica"

                })

            )

        );

        // mostrar el resumen final

        console.log(
            "\nRESUMEN FINAL DEL BLOQUE G5"
        );

        console.log({

            baseDatos: mongoose.connection.name,

            identificadorPrueba: IDENTIFICADOR_PRUEBA,

            fechaCorrida: FECHA_ACTUAL,

            parametrosRecuperados: parametros.length,

            corridasHistoricas:
                cronologia.totalCorridasHistoricas,

            medicionesHistoricas:
                historialMultinivel.totalMedicionesHistoricas,

            medicionesActuales:
                medicionesActuales.length,

            medicionesCombinadas:
                historialIntegrado.totalMedicionesCombinadas,

            medicionesUnicas:
                identificadores.size,

            interrupcionesIndividuales:
                continuidadMultinivel.tieneInterrupciones,

            interrupcionCombinada:
                historialCombinado.tieneInterrupcion,

            regla10xDetectada: true,

            reglaDetectada: alerta10x.regla,

            origenAlerta: alerta10x.origen,

            tipoAlerta: alerta10x.tipo,

            tipoError: alerta10x.tipoError,

            totalAlertas: evaluacion.totalAlertas,

            totalRechazos: evaluacion.totalRechazos,

            totalAdvertencias:
                evaluacion.totalAdvertencias,

            evaluacionCompleta:
                evaluacion.evaluacionCompleta,

            evaluacionesPendientes:
                evaluacion.totalEvaluacionesPendientes,

            estadoEvaluacion:
                corridaGuardada.evaluacionWestgard.estado,

            estadoCorrida:
                corridaGuardada.estado,

            evidenciaAlmacenada: true,

            corridasHistoricasSinCambios: true,

            medicionesSinCambios: true,

            parametrosSinCambios: true,

            totalCorridas,

            totalMediciones:
                medicionesDespues.length,

            validacionesExitosas: true,

            registrosInsertados: 0,

            registrosModificados:
                corridasActualizadas,

            registrosEliminados: 0

        });

        console.log(
            "\nIntegracion completa de Westgard comprobada correctamente."
        );

        process.exitCode = 0;

    } catch (error) {

        console.error(
            "\nERROR EN EL BLOQUE G5:"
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