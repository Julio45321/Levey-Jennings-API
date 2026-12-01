
require("dotenv").config();

const mongoose = require("mongoose");
const assert = require("node:assert/strict");

const CorridaControl = require("../models/corridaControl");
const Medicion = require("../models/medicion");
const ParametroControl = require("../models/parametroControl");

const {
    clasificarNivelesControl,
    ejecutarEvaluacionWestgard
} = require("../utils/integracionWestgard");

const {
    obtenerFechaLaboratorio,
    normalizarFechaLaboratorio
} = require("../utils/fechasLaboratorio");

const {
    calcularZScoreDecimal
} = require("../utils/precisionEstadistica");

const BASE_DATOS = "westgard_integracion_test";
const API = "http://localhost:3000";

const IDENTIFICADOR =
    new mongoose.Types.ObjectId().toString();

const FECHA_ACTUAL = obtenerFechaLaboratorio();

const identidad = {
    prueba: `Glucosa I8 Aceptada ${IDENTIFICADOR}`,
    lote: "LOTE-PRUEBAS-I8",
    equipo: "Analizador Temporal I8"
};

const NIVELES = [
    {
        nombre: "Nivel 1",
        tipo: "normal"
    }
];

const VALORES = [
    99, 101, 99, 101, 99,
    101, 99, 101, 99, 101
];

const resultados = [];

// obtener una fecha anterior

function obtenerFechaAnterior(dias) {

    const fecha =
        normalizarFechaLaboratorio(FECHA_ACTUAL);

    fecha.setUTCDate(
        fecha.getUTCDate() - dias
    );

    return fecha.toISOString().slice(0, 10);

}

// preparar los parametros ficticios

async function prepararParametros() {

    const parametro = await ParametroControl.create({

        ...identidad,

        nivelControl: "Nivel 1",

        media: 100,

        desviacionEstandar: 3,

        version: 1,

        estado: "validado",

        activo: true,

        fechaValidacion:
            normalizarFechaLaboratorio(
                obtenerFechaAnterior(11)
            ),

        validadoPor: "Usuario ficticio I8",

        fechaActivacion:
            normalizarFechaLaboratorio(
                obtenerFechaAnterior(10)
            ),

        activadoPor: "Usuario ficticio I8"

    });

    assert.equal(parametro.activo, true);
    assert.equal(parametro.estado, "validado");
    assert.equal(parametro.media, 100);
    assert.equal(parametro.desviacionEstandar, 3);

    console.log(
        "Parametros ficticios registrados correctamente."
    );

    return parametro;

}

// generar una corrida historica evaluada

async function generarCorridaHistorica(
    fechaCorrida,
    valor
) {

    const session = await mongoose.startSession();

    let resultadoGuardado;

    try {

        await session.withTransaction(async () => {

            // clasificar el nivel de control

            const clasificacion =
                await clasificarNivelesControl({

                    ...identidad,

                    fechaCorrida,

                    niveles: NIVELES,

                    session

                });

            assert.equal(
                clasificacion.tipoCorrida,
                "seguimiento"
            );

            assert.equal(
                clasificacion.aplicaWestgard,
                true
            );

            const corridaId =
                new mongoose.Types.ObjectId();

            const medicionId =
                new mongoose.Types.ObjectId();

            const fechaNormalizada =
                normalizarFechaLaboratorio(
                    fechaCorrida
                );

            // preparar la medicion actual

            const medicion = {

                _id: medicionId,

                ...identidad,

                nivelControl: "Nivel 1",

                valor,

                fecha: fechaNormalizada,

                corridaId,

                numeroMedicion: 1,

                ordenAnalitico: 1,

                fechaHoraMedicion: null,

                tipoMedicion: "seguimiento",

                estado: "valida"

            };

            // ejecutar el motor estadistico real

            const resultado =
                await ejecutarEvaluacionWestgard({

                    corridaId,

                    fechaCorrida,

                    clasificacion,

                    medicionesActuales: [medicion],

                    session

                });

            assert.equal(
                resultado.aplicaWestgard,
                true
            );

            assert.ok(
                resultado.evaluacionParaGuardar
            );

            assert.equal(
                resultado.evaluacion.totalAlertas,
                0
            );

            assert.equal(
                resultado.evaluacion.totalRechazos,
                0
            );

            // recuperar los parametros utilizados

            const parametro =
                clasificacion.parametrosPorNivel[0];

            medicion.parametrosUtilizados = {

                parametroId: parametro.parametroId,

                version: parametro.version,

                media: parametro.media,

                desviacionEstandar:
                    parametro.desviacionEstandar

            };

            // calcular el resultado estandarizado

            medicion.zScore =
                calcularZScoreDecimal(

                    medicion.valor,

                    parametro.media,

                    parametro.desviacionEstandar

                ).toNumber();

            medicion.fechaEvaluacion =
                resultado.evaluacionParaGuardar
                    .fechaEvaluacion;

            medicion.versionEvaluacion =
                resultado.evaluacionParaGuardar
                    .versionEvaluacion;

            // guardar la corrida con su evaluacion real

            await CorridaControl.create([{

                _id: corridaId,

                ...identidad,

                fechaCorrida: fechaNormalizada,

                niveles: clasificacion.niveles,

                tipoCorrida:
                    clasificacion.tipoCorrida,

                medicionesPorNivel: 1,

                N: 1,

                estado: resultado.estadoCorrida,

                evaluacionWestgard:
                    resultado.evaluacionParaGuardar

            }], { session });

            // guardar la medicion relacionada

            await Medicion.create(
                [medicion],
                { session }
            );

            resultadoGuardado = {

                fecha: fechaCorrida,

                valor,

                estado: resultado.estadoCorrida,

                alertas:
                    resultado.evaluacion.totalAlertas,

                pendientes:
                    resultado.evaluacion
                        .totalEvaluacionesPendientes,

                evaluacionCompleta:
                    resultado.evaluacion
                        .evaluacionCompleta

            };

        });

        return resultadoGuardado;

    } finally {

        await session.endSession();

    }

}

// registrar la decima corrida mediante la api

async function registrarCorridaActual() {

    const respuesta = await fetch(

        `${API}/api/control/registrar-corrida`,

        {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({

                ...identidad,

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

                        valor: VALORES[9]

                    }

                ]

            }),

            signal: AbortSignal.timeout(30000)

        }

    );

    const datos = await respuesta.json();

    assert.equal(
        respuesta.status,
        201,
        JSON.stringify(datos)
    );

    console.log("\nRESPUESTA DE LA API");

    console.dir(datos, {
        depth: null,
        colors: true
    });

    assert.equal(
        datos.tipoCorrida,
        "seguimiento"
    );

    assert.equal(datos.aplicaWestgard, true);

    assert.equal(datos.aplicaGrubbs, false);

    assert.equal(datos.estado, "aceptada");

    assert.equal(
        datos.totalMedicionesGuardadas,
        1
    );

    return datos;

}

// verificar la informacion almacenada

async function verificarPersistencia(datos) {

    const corridas = await CorridaControl.find(
        identidad
    ).sort({
        fechaCorrida: 1
    }).lean();

    const mediciones = await Medicion.find(
        identidad
    ).sort({
        fecha: 1
    }).lean();

    assert.equal(corridas.length, 10);

    assert.equal(mediciones.length, 10);

    assert.deepEqual(
        mediciones.map(medicion => medicion.valor),
        VALORES
    );

    const corridaActual = corridas[9];

    assert.equal(
        String(corridaActual._id),
        String(datos.corridaId)
    );

    assert.equal(
        corridaActual.estado,
        "aceptada"
    );

    const evaluacion =
        corridaActual.evaluacionWestgard;

    assert.ok(evaluacion);

    assert.equal(
        evaluacion.estado,
        "sin_alertas"
    );

    assert.equal(
        evaluacion.evaluacionCompleta,
        true
    );

    assert.equal(evaluacion.totalAlertas, 0);

    assert.equal(evaluacion.totalRechazos, 0);

    assert.equal(evaluacion.totalAdvertencias, 0);

    assert.equal(
        evaluacion.totalEvaluacionesPendientes,
        0
    );

    assert.equal(
        evaluacion.reglasPendientes.length,
        0
    );

    // comprobar las reglas configuradas

   const reglasEsperadas = [
    "1-2s",
    "1-3s",
    "2-2s",
    "4-1s",
    "10x"
];

    for (const regla of reglasEsperadas) {

        assert.ok(
            evaluacion.reglasEvaluadas.includes(regla),
            `No se evaluo la regla ${regla}`
        );

    }

    // comprobar la trazabilidad de las mediciones

    for (let indice = 0; indice < 10; indice++) {

        const corrida = corridas[indice];

        const medicion = mediciones[indice];

        assert.equal(
            String(medicion.corridaId),
            String(corrida._id)
        );

        assert.equal(
            medicion.tipoMedicion,
            "seguimiento"
        );

        assert.equal(
            medicion.estado,
            "valida"
        );

        assert.equal(
            medicion.parametrosUtilizados.version,
            1
        );

        assert.equal(
            medicion.parametrosUtilizados.media,
            100
        );

        assert.equal(
            medicion.parametrosUtilizados
                .desviacionEstandar,
            3
        );

        assert.ok(
            Math.abs(medicion.zScore) < 1
        );

    }

    resultados.push({

        fecha: FECHA_ACTUAL,

        valor: VALORES[9],

        estado: corridaActual.estado,

        alertas: evaluacion.totalAlertas,

        pendientes:
            evaluacion.totalEvaluacionesPendientes,

        evaluacionCompleta:
            evaluacion.evaluacionCompleta

    });

    console.log("\nRESULTADOS DE LAS DIEZ CORRIDAS");

    console.table(resultados);

    console.log("\nRESUMEN FINAL I8.9");

    console.log({

        baseDatos: mongoose.connection.name,

        identificadorPrueba: IDENTIFICADOR,

        corridaId: String(corridaActual._id),

        corridasHistoricas: 9,

        corridasRegistradasPorAPI: 1,

        totalCorridas: corridas.length,

        totalMediciones: mediciones.length,

        estadoCorrida: corridaActual.estado,

        estadoEvaluacion: evaluacion.estado,

        evaluacionCompleta:
            evaluacion.evaluacionCompleta,

        reglasEvaluadas:
            evaluacion.reglasEvaluadas,

        totalAlertas: evaluacion.totalAlertas,

        totalRechazos: evaluacion.totalRechazos,

        totalAdvertencias:
            evaluacion.totalAdvertencias,

        totalEvaluacionesPendientes:
            evaluacion.totalEvaluacionesPendientes,

        pruebaExitosa: true

    });

}

// ejecutar el procedimiento completo

async function ejecutarPrueba() {

    try {

        // verificar el modo de pruebas

        assert.equal(
            process.env.MODO_PRUEBAS,
            "true",
            "El modo de pruebas debe estar activado."
        );

        await mongoose.connect(

            process.env.MONGODB_URI,

            {

                dbName: BASE_DATOS,

                autoIndex: false,

                autoCreate: false,

                serverSelectionTimeoutMS: 10000

            }

        );

        assert.equal(
            mongoose.connection.name,
            BASE_DATOS
        );

        console.log(
            "Base de datos:",
            mongoose.connection.name
        );

        console.log(
            "Identificador:",
            IDENTIFICADOR
        );

        await prepararParametros();

        // generar las nueve corridas en orden cronologico

        for (let indice = 0; indice < 9; indice++) {

            const fecha =
                obtenerFechaAnterior(9 - indice);

            const resultado =
                await generarCorridaHistorica(

                    fecha,

                    VALORES[indice]

                );

            resultados.push(resultado);

            console.log(

                "Corrida historica:",

                fecha,

                resultado.estado

            );

        }

        assert.equal(

            await CorridaControl.countDocuments(
                identidad
            ),

            9

        );

        assert.equal(

            await Medicion.countDocuments(
                identidad
            ),

            9

        );

        // registrar la corrida actual

        const datos =
            await registrarCorridaActual();

        // verificar la persistencia

        await verificarPersistencia(datos);

        process.exitCode = 0;

    } catch (error) {

        console.error("\nERROR EN I8.9:");

        console.error(error);

        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();

        console.log(
            "\nConexion con MongoDB cerrada."
        );

    }

}

ejecutarPrueba();
