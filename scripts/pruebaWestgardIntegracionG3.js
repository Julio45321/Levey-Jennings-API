const mongoose = require("mongoose");

require("dotenv").config();

const assert = require("node:assert/strict");

// importar los modelos reales

const ParametroControl = require("../models/parametroControl");

const CorridaControl = require("../models/corridaControl");

const Medicion = require("../models/medicion");

// importar la funcion de precision estadistica

const {
    calcularZScoreDecimal
} = require("../utils/precisionEstadistica");

// definir la base de datos exclusiva para pruebas

const NOMBRE_BASE_PRUEBAS = "westgard_integracion_test";

// identificar los registros de los bloques anteriores

const IDENTIFICADOR_PRUEBA = "6b088ea305d5706d3b5ce175";

const PRUEBA = `Glucosa Integracion G ${IDENTIFICADOR_PRUEBA}`;

const LOTE = "LOTE-INTEGRACION-G";

const EQUIPO = "Analizador Temporal";

const FECHA_ACTUAL = "2026-11-26";

const VERSION_EVALUACION = "prueba-integracion-g";

// definir los valores ficticios por nivel

const VALORES_POR_NIVEL = {

    "Nivel 1": 101,

    "Nivel 2": 202

};

// definir las fechas esperadas

const FECHAS_ESPERADAS = [

    "2026-11-22",

    "2026-11-23",

    "2026-11-24",

    "2026-11-25",

    "2026-11-26"

];

// ejecutar las pruebas de persistencia

async function ejecutarPruebas() {

    let medicionesInsertadas = 0;

    let medicionesExistentes = 0;

    try {

        console.log(
            "\nINICIO DEL BLOQUE G3 DE INTEGRACION WESTGARD\n"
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

        // preparar los indices del modelo de mediciones

        await Medicion.createIndexes();

        console.log(
            "Indices de mediciones preparados correctamente."
        );

        // recuperar los parametros objetivo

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

        assert.equal(
            parametros.length,
            2
        );

        // verificar los parametros objetivo esperados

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

        for (const parametro of parametros) {

            assert.equal(parametro.version, 1);

            assert.equal(parametro.estado, "validado");

            assert.equal(parametro.activo, true);

        }

        console.log(
            "Parametros objetivo recuperados correctamente."
        );

        // organizar los parametros por nivel de control

        const parametrosPorNivel = new Map(

            parametros.map(parametro => [

                parametro.nivelControl,

                parametro

            ])

        );

        // recuperar las corridas de control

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

        assert.equal(
            corridas.length,
            5
        );

        // verificar las fechas y configuracion de las corridas

        for (
            let indice = 0;
            indice < corridas.length;
            indice++
        ) {

            const corrida = corridas[indice];

            assert.equal(
                corrida.fechaCorrida.toISOString(),
                `${FECHAS_ESPERADAS[indice]}T12:00:00.000Z`
            );

            assert.equal(
                corrida.tipoCorrida,
                "seguimiento"
            );

            assert.equal(
                corrida.medicionesPorNivel,
                1
            );

            assert.equal(corrida.N, 2);

            assert.equal(corrida.niveles.length, 2);

            assert.equal(
                corrida.niveles[0].nombre,
                "Nivel 1"
            );

            assert.equal(
                corrida.niveles[1].nombre,
                "Nivel 2"
            );

        }

        console.log(
            "Corridas de control recuperadas correctamente."
        );

        // registrar las mediciones de cada corrida

        for (const corrida of corridas) {

            const fechaCorrida =
                corrida.fechaCorrida
                    .toISOString()
                    .slice(0, 10);

            for (
                let indice = 0;
                indice < corrida.niveles.length;
                indice++
            ) {

                const nivel = corrida.niveles[indice];

                const nivelControl = nivel.nombre;

                assert.equal(
                    nivel.tipoMedicion,
                    "seguimiento"
                );

                // recuperar los parametros del nivel

                const parametro =
                    parametrosPorNivel.get(
                        nivelControl
                    );

                assert.ok(
                    parametro,
                    `No existen parametros para ${nivelControl}.`
                );

                // obtener el valor ficticio

                const valor =
                    VALORES_POR_NIVEL[nivelControl];

                assert.ok(
                    Number.isFinite(valor)
                );

                // calcular el z-score con precision decimal

                const zScore =
                    calcularZScoreDecimal(

                        valor,

                        parametro.media,

                        parametro.desviacionEstandar

                    ).toNumber();

                assert.equal(zScore, 0.5);

                // generar una clave de idempotencia

                const claveIdempotencia =
                    `integracion-g-${corrida._id}-${nivelControl}`;

                // comprobar si la medicion ya existe

                const medicionExistente =
                    await Medicion.findOne({

                        corridaId: corrida._id,

                        nivelControl,

                        tipoMedicion: "seguimiento"

                    })
                    .lean();

                if (medicionExistente) {

                    assert.equal(
                        medicionExistente.valor,
                        valor
                    );

                    assert.equal(
                        medicionExistente.zScore,
                        zScore
                    );

                    medicionesExistentes++;

                    console.log(
                        `Medicion existente: ${fechaCorrida} - ${nivelControl}`
                    );

                    continue;

                }

                // construir la medicion de seguimiento

                const datosMedicion = {

                    prueba: PRUEBA,

                    nivelControl,

                    valor,

                    fecha: new Date(
                        `${fechaCorrida}T12:00:00.000Z`
                    ),

                    lote: LOTE,

                    equipo: EQUIPO,

                    tipoMedicion: "seguimiento",

                    corridaId: corrida._id,

                    numeroMedicion: 1,

                    ordenAnalitico: indice + 1,

                    fechaHoraMedicion: new Date(
                        `${fechaCorrida}T12:00:00.000Z`
                    ),

                    parametrosUtilizados: {

                        parametroId: parametro._id,

                        version: parametro.version,

                        media: parametro.media,

                        desviacionEstandar:
                            parametro.desviacionEstandar

                    },

                    zScore,

                    fechaEvaluacion: new Date(),

                    versionEvaluacion:
                        VERSION_EVALUACION,

                    claveIdempotencia,

                    estado: "valida"

                };

                // registrar la medicion en mongodb

                const medicion =
                    await Medicion.create(
                        datosMedicion
                    );

                assert.ok(
                    mongoose.isValidObjectId(
                        medicion._id
                    )
                );

                medicionesInsertadas++;

                console.log(
                    `Medicion registrada: ${fechaCorrida} - ${nivelControl} - Valor: ${valor}`
                );

            }

        }

        // recuperar todas las mediciones registradas

        const mediciones =
            await Medicion.find({

                prueba: PRUEBA,

                lote: LOTE,

                equipo: EQUIPO

            })
            .sort({

                fecha: 1,

                ordenAnalitico: 1

            })
            .lean();

        assert.equal(

            mediciones.length,

            10,

            "Deben existir exactamente diez mediciones."

        );

        // organizar las corridas por identificador

        const corridasPorId = new Map(

            corridas.map(corrida => [

                corrida._id.toString(),

                corrida

            ])

        );

        // preparar los contadores de validacion

        let medicionesHistoricas = 0;

        let medicionesActuales = 0;

        let relacionesCorridaCorrectas = 0;

        let relacionesParametroCorrectas = 0;

        let zScoresCorrectos = 0;

        const clavesVerificadas = new Set();

        // validar las mediciones recuperadas

        for (const medicion of mediciones) {

            assert.equal(medicion.prueba, PRUEBA);

            assert.equal(medicion.lote, LOTE);

            assert.equal(medicion.equipo, EQUIPO);

            assert.equal(
                medicion.tipoMedicion,
                "seguimiento"
            );

            assert.equal(
                medicion.estado,
                "valida"
            );

            assert.equal(
                medicion.numeroMedicion,
                1
            );

            assert.equal(
                medicion.versionEvaluacion,
                VERSION_EVALUACION
            );

            // verificar la relacion con la corrida

            const corrida =
                corridasPorId.get(
                    medicion.corridaId.toString()
                );

            assert.ok(
                corrida,
                "La medicion no tiene una corrida compatible."
            );

            assert.equal(

                medicion.fecha.toISOString(),

                corrida.fechaCorrida.toISOString()

            );

            const nivelCorrida =
                corrida.niveles.find(
                    nivel =>
                        nivel.nombre === medicion.nivelControl
                );

            assert.ok(nivelCorrida);

            assert.equal(
                nivelCorrida.tipoMedicion,
                "seguimiento"
            );

            relacionesCorridaCorrectas++;

            // verificar la relacion con los parametros objetivo

            const parametro =
                parametrosPorNivel.get(
                    medicion.nivelControl
                );

            assert.ok(parametro);

            assert.equal(

                medicion.parametrosUtilizados
                    .parametroId.toString(),

                parametro._id.toString()

            );

            assert.equal(

                medicion.parametrosUtilizados.version,

                parametro.version

            );

            assert.equal(

                medicion.parametrosUtilizados.media,

                parametro.media

            );

            assert.equal(

                medicion.parametrosUtilizados
                    .desviacionEstandar,

                parametro.desviacionEstandar

            );

            relacionesParametroCorrectas++;

            // verificar el valor registrado

            assert.equal(

                medicion.valor,

                VALORES_POR_NIVEL[
                    medicion.nivelControl
                ]

            );

            // recalcular y comprobar el z-score

            const zScoreCalculado =
                calcularZScoreDecimal(

                    medicion.valor,

                    parametro.media,

                    parametro.desviacionEstandar

                ).toNumber();

            assert.equal(
                medicion.zScore,
                zScoreCalculado
            );

            assert.equal(
                medicion.zScore,
                0.5
            );

            zScoresCorrectos++;

            // verificar la clave de idempotencia

            const claveEsperada =
                `integracion-g-${medicion.corridaId}-${medicion.nivelControl}`;

            assert.equal(

                medicion.claveIdempotencia,

                claveEsperada

            );

            assert.equal(

                clavesVerificadas.has(
                    medicion.claveIdempotencia
                ),

                false,

                "Se encontro una medicion duplicada."

            );

            clavesVerificadas.add(
                medicion.claveIdempotencia
            );

            // clasificar las mediciones por fecha

            const fecha =
                medicion.fecha
                    .toISOString()
                    .slice(0, 10);

            if (fecha === FECHA_ACTUAL) {

                medicionesActuales++;

            } else {

                assert.ok(
                    fecha < FECHA_ACTUAL
                );

                medicionesHistoricas++;

            }

        }

        // comprobar que cada corrida tenga sus dos mediciones

        for (const corrida of corridas) {

            const medicionesCorrida =
                mediciones.filter(

                    medicion =>
                        medicion.corridaId.toString() ===
                        corrida._id.toString()

                );

            assert.equal(
                medicionesCorrida.length,
                2
            );

            assert.deepEqual(

                medicionesCorrida
                    .map(medicion => medicion.nivelControl)
                    .sort(),

                ["Nivel 1", "Nivel 2"]

            );

        }

        // verificar los resultados finales

        assert.equal(medicionesHistoricas, 8);

        assert.equal(medicionesActuales, 2);

        assert.equal(relacionesCorridaCorrectas, 10);

        assert.equal(relacionesParametroCorrectas, 10);

        assert.equal(zScoresCorrectos, 10);

        assert.equal(clavesVerificadas.size, 10);

        // mostrar las mediciones recuperadas

        console.log(
            "\nMEDICIONES RECUPERADAS DESDE MONGODB"
        );

        console.table(

            mediciones.map(medicion => ({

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

                estado: medicion.estado,

                clasificacion:
                    medicion.fecha
                        .toISOString()
                        .slice(0, 10) === FECHA_ACTUAL
                        ? "Actual"
                        : "Historica"

            }))

        );

        // mostrar el resumen final

        console.log(
            "\nRESUMEN DE PERSISTENCIA DE MEDICIONES"
        );

        console.log({

            baseDatos: mongoose.connection.name,

            coleccion: Medicion.collection.name,

            identificadorPrueba: IDENTIFICADOR_PRUEBA,

            parametrosRecuperados: parametros.length,

            corridasRecuperadas: corridas.length,

            medicionesInsertadas,

            medicionesExistentes,

            medicionesRecuperadas: mediciones.length,

            medicionesHistoricas,

            medicionesActuales,

            relacionesCorridaCorrectas,

            relacionesParametroCorrectas,

            zScoresCorrectos,

            clavesUnicas: clavesVerificadas.size,

            validacionesExitosas: true,

            registrosModificados: 0,

            registrosEliminados: 0

        });

        console.log(
            "\nPersistencia de mediciones comprobada correctamente."
        );

        process.exitCode = 0;

    } catch (error) {

        console.error(
            "\nERROR EN EL BLOQUE G3:"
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