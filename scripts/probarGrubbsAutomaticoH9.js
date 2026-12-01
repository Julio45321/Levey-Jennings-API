require("dotenv").config();

const mongoose = require("mongoose");
const assert = require("node:assert/strict");

const CorridaControl = require("../models/corridaControl");
const Medicion = require("../models/medicion");
const Analisis = require("../models/analisis");

const BASE_DATOS = "westgard_integracion_test";

const API = "http://localhost:3000";

const IDENTIFICADOR = new mongoose.Types.ObjectId().toString();

const FECHA_ACTUAL = new Date().toISOString().slice(0, 10);

const LOTE = "LOTE-H9-GRUBBS";

const EQUIPO = "Analizador Temporal";

// definir los valores normales de referencia

const valoresNormales = [

    98, 99, 100, 101, 102,
    98, 99, 100, 101, 102,
    98, 99, 100, 101, 102,
    98, 99, 100, 101, 102

];

// definir los escenarios de prueba

const escenarios = [

    {
        nombre: "Sin Atipicos",
        valores: [...valoresNormales],
        estadoEsperado: "completo",
        validasEsperadas: 20,
        esAtipico: false,
        requiereRevisionEmpate: false
    },

    {
        nombre: "Con Atipico",
        valores: [
            ...valoresNormales.slice(0, 19),
            150
        ],
        estadoEsperado: "pendiente_revision",
        validasEsperadas: 19,
        esAtipico: true,
        requiereRevisionEmpate: false
    },

    {
        nombre: "Empate",
        valores: [
            50,
            ...Array(18).fill(100),
            150
        ],
        estadoEsperado: "requiere_revision_empate",
        validasEsperadas: 0,
        esAtipico: false,
        requiereRevisionEmpate: true
    }

];

// inicializar los contadores

let pruebasExitosas = 0;
let pruebasFallidas = 0;
let corridasPrecargadas = 0;
let medicionesPrecargadas = 0;
let corridasVerificadas = 0;
let medicionesVerificadas = 0;
let analisisVerificados = 0;

const resultados = [];

// obtener una fecha anterior a la corrida actual

function obtenerFechaAnterior(dias) {

    const fecha = new Date(
        `${FECHA_ACTUAL}T12:00:00.000Z`
    );

    fecha.setUTCDate(
        fecha.getUTCDate() - dias
    );

    return fecha;

}

// precargar las primeras 19 corridas

async function prepararEscenario(escenario, prueba) {

    const session = await mongoose.startSession();

    try {

        await session.withTransaction(async () => {

            const corridas = [];
            const mediciones = [];

            for (let indice = 0; indice < 19; indice++) {

                const corridaId =
                    new mongoose.Types.ObjectId();

                const fecha = obtenerFechaAnterior(
                    19 - indice
                );

                corridas.push({

                    _id: corridaId,

                    prueba,

                    lote: LOTE,

                    equipo: EQUIPO,

                    fechaCorrida: fecha,

                    niveles: [
                        {
                            nombre: "Nivel 1",
                            tipo: "normal",
                            tipoMedicion: "inicial"
                        }
                    ],

                    tipoCorrida: "inicial",

                    medicionesPorNivel: 1,

                    N: 1,

                    estado: "registrada"

                });

                mediciones.push({

                    prueba,

                    nivelControl: "Nivel 1",

                    lote: LOTE,

                    equipo: EQUIPO,

                    corridaId,

                    fecha,

                    valor: escenario.valores[indice],

                    numeroMedicion: 1,

                    ordenAnalitico: 1,

                    tipoMedicion: "inicial",

                    estado: "valida"

                });

            }

            await CorridaControl.insertMany(
                corridas,
                { session }
            );

            await Medicion.insertMany(
                mediciones,
                { session }
            );

        });

        corridasPrecargadas += 19;
        medicionesPrecargadas += 19;

    } finally {

        await session.endSession();

    }

    // comprobar los registros iniciales

    assert.equal(
        await CorridaControl.countDocuments({ prueba }),
        19
    );

    assert.equal(
        await Medicion.countDocuments({
            prueba,
            tipoMedicion: "inicial",
            estado: "valida",
            analisisId: null
        }),
        19
    );

    assert.equal(
        await Analisis.countDocuments({ prueba }),
        0
    );

    console.log(
        "19 corridas y 19 mediciones precargadas."
    );

}

// registrar la medicion numero 20 mediante la api

async function registrarUltimaMedicion(
    escenario,
    prueba
) {

    const respuesta = await fetch(
        `${API}/api/control/registrar-corrida`,
        {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({

                prueba,

                lote: LOTE,

                equipo: EQUIPO,

                fechaCorrida: FECHA_ACTUAL,

                numeroNiveles: 1,

                medicionesPorNivel: 1,

                N: 1,

                mediciones: [
                    {
                        nivelControl: "Nivel 1",
                        tipoNivel: "normal",
                        numeroMedicion: 1,
                        fecha: FECHA_ACTUAL,
                        valor: escenario.valores[19]
                    }
                ]

            }),

            signal: AbortSignal.timeout(30000)

        }
    );

    const resultado = await respuesta.json();

    assert.equal(
        respuesta.status,
        201,
        JSON.stringify(resultado)
    );

    assert.equal(resultado.tipoCorrida, "inicial");

    assert.equal(resultado.aplicaGrubbs, true);

    assert.equal(resultado.aplicaWestgard, false);

    assert.equal(
        resultado.totalMedicionesGuardadas,
        1
    );

    const progreso =
        resultado.progresoGrubbsPorNivel[0];

    assert.equal(progreso.medicionesAcumuladas, 20);

    assert.equal(progreso.medicionesFaltantes, 0);

    assert.equal(progreso.conjuntoCompleto, true);

    const automatico = progreso.analisisAutomatico;

    assert.ok(automatico);

    assert.equal(automatico.creado, true);

    assert.equal(
        automatico.estado,
        escenario.estadoEsperado
    );

    assert.equal(
        automatico.esAtipico,
        escenario.esAtipico
    );

    assert.equal(
        automatico.requiereRevisionEmpate,
        escenario.requiereRevisionEmpate
    );

    console.log(
        "Analisis automatico generado mediante la API."
    );

    return automatico.analisisId;

}

// verificar la informacion almacenada en mongodb

async function verificarPersistencia(
    escenario,
    prueba,
    analisisId
) {

    const corridas = await CorridaControl.find({
        prueba
    }).lean();

    const mediciones = await Medicion.find({
        prueba
    }).sort({ fecha: 1 }).lean();

    const analisisEncontrados = await Analisis.find({
        prueba
    }).lean();

    assert.equal(corridas.length, 20);

    assert.equal(mediciones.length, 20);

    assert.equal(analisisEncontrados.length, 1);

    const analisis = analisisEncontrados[0];

    assert.equal(
        String(analisis._id),
        String(analisisId)
    );

    assert.equal(
        analisis.estado,
        escenario.estadoEsperado
    );

    assert.equal(analisis.totalMediciones, 20);

    assert.equal(analisis.medicionesRequeridas, 20);

    assert.equal(
        analisis.totalMedicionesValidas,
        escenario.validasEsperadas
    );

    assert.equal(analisis.mediciones.length, 20);

    assert.equal(
        analisis.parametrosUtilizados,
        null
    );

    // comprobar la vinculacion de las 20 mediciones

    const idsCorridas = new Set(
        corridas.map(corrida =>
            String(corrida._id)
        )
    );

    for (const medicion of mediciones) {

        assert.equal(
            String(medicion.analisisId),
            String(analisisId)
        );

        assert.ok(
            idsCorridas.has(
                String(medicion.corridaId)
            )
        );

        assert.equal(
            medicion.tipoMedicion,
            "inicial"
        );

        assert.equal(
            medicion.parametrosUtilizados,
            null
        );

        assert.equal(medicion.zScore, null);

    }

    assert.equal(
        new Set(
            mediciones.map(medicion =>
                String(medicion.corridaId)
            )
        ).size,
        20
    );

    assert.deepEqual(
        mediciones.map(medicion => medicion.valor),
        escenario.valores
    );

    // comprobar el resultado de grubbs

    const grubbs = analisis.analisisGrubbs;

    assert.ok(grubbs);

    assert.equal(grubbs.numeroMediciones, 20);

    assert.equal(
        grubbs.esAtipico,
        escenario.esAtipico
    );

    assert.equal(
        grubbs.requiereRevisionEmpate,
        escenario.requiereRevisionEmpate
    );

    // verificar las estadisticas definitivas

    if (escenario.estadoEsperado === "completo") {

        assert.equal(analisis.media, 100);

        assert.equal(
            analisis.desviacionEstandar,
            1.451
        );

        assert.equal(
            analisis.coeficienteVariacion,
            1.451
        );

        assert.ok(
            mediciones.every(
                medicion => medicion.estado === "valida"
            )
        );

    } else {

        assert.equal(analisis.media, null);

        assert.equal(
            analisis.desviacionEstandar,
            null
        );

        assert.equal(
            analisis.coeficienteVariacion,
            null
        );

    }

    // comprobar el valor atipico individual

    if (escenario.esAtipico) {

        const pendientes = mediciones.filter(
            medicion =>
                medicion.estado === "pendiente_revision"
        );

        assert.equal(pendientes.length, 1);

        assert.equal(pendientes[0].valor, 150);

        assert.equal(grubbs.valorSospechoso, 150);

        assert.equal(
            String(grubbs.medicionSospechosa.id),
            String(pendientes[0]._id)
        );

        assert.equal(
            mediciones.filter(
                medicion => medicion.estado === "valida"
            ).length,
            19
        );

    }

    // comprobar el empate entre extremos

    if (escenario.requiereRevisionEmpate) {

        assert.equal(grubbs.hayEmpate, true);

        assert.equal(grubbs.valorMinimo, 50);

        assert.equal(grubbs.valorMaximo, 150);

        assert.equal(grubbs.valorSospechoso, null);

        assert.equal(
            grubbs.superaValorCritico,
            true
        );

        assert.equal(
            mediciones.filter(
                medicion => medicion.estado === "excluida"
            ).length,
            0
        );

    }

    corridasVerificadas += corridas.length;

    medicionesVerificadas += mediciones.length;

    analisisVerificados++;

    resultados.push({

        escenario: escenario.nombre,

        prueba,

        analisisId: String(analisisId),

        estado: analisis.estado,

        totalMediciones: analisis.totalMediciones,

        totalMedicionesValidas:
            analisis.totalMedicionesValidas,

        valorSospechoso: grubbs.valorSospechoso,

        medicionSospechosaId:
            grubbs.medicionSospechosa?.id
                ? String(grubbs.medicionSospechosa.id)
                : null,

        pruebaExitosa: true

    });

}

// ejecutar todas las pruebas

async function ejecutarPruebas() {

    try {

        // verificar el modo de pruebas

        assert.equal(
            process.env.MODO_PRUEBAS,
            "true"
        );

        await mongoose.connect(
            process.env.MONGODB_URI,
            {
                dbName: BASE_DATOS,
                autoIndex: false,
                autoCreate: false
            }
        );

        assert.equal(
            mongoose.connection.name,
            BASE_DATOS
        );

        console.log(
            "Base de datos:", mongoose.connection.name
        );

        console.log(
            "Identificador de prueba:", IDENTIFICADOR
        );

        for (const escenario of escenarios) {

            const prueba =
                `Glucosa H9 ${escenario.nombre} ${IDENTIFICADOR}`;

            console.log(
                `\nINICIO: ${escenario.nombre}`
            );

            try {

                await prepararEscenario(
                    escenario,
                    prueba
                );

                const analisisId =
                    await registrarUltimaMedicion(
                        escenario,
                        prueba
                    );

                await verificarPersistencia(
                    escenario,
                    prueba,
                    analisisId
                );

                pruebasExitosas++;

                console.log(
                    `PRUEBA SUPERADA: ${escenario.nombre}`
                );

            } catch (error) {

                pruebasFallidas++;

                console.error(
                    `PRUEBA FALLIDA: ${escenario.nombre}`
                );

                console.error(error.message);

                break;

            }

        }

        console.log("\nRESULTADOS POR ESCENARIO");

        console.log(
            JSON.stringify(resultados, null, 2)
        );

        console.log("\nRESUMEN FINAL H9.2.3");

        console.log({

            baseDatos: mongoose.connection.name,

            identificadorPrueba: IDENTIFICADOR,

            totalPruebas: escenarios.length,

            pruebasExitosas,

            pruebasFallidas,

            pruebasNoEjecutadas:
                escenarios.length -
                pruebasExitosas -
                pruebasFallidas,

            corridasPrecargadas,

            medicionesPrecargadas,

            corridasVerificadas,

            medicionesVerificadas,

            analisisVerificados,

            validacionesExitosas:
                pruebasExitosas === escenarios.length &&
                pruebasFallidas === 0

        });

        if (pruebasExitosas !== escenarios.length) {

            process.exitCode = 1;

        }

    } catch (error) {

        console.error(
            "ERROR GENERAL:",
            error.message
        );

        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();

        console.log(
            "Conexion con MongoDB cerrada."
        );

    }

}

// iniciar las pruebas automatizadas

ejecutarPruebas();