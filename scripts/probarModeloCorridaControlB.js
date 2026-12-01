const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const CorridaControl = require(
    "../models/corridaControl"
);

const {
    calcularZScoreDecimal
} = require("../utils/precisionEstadistica");

let exitosas = 0;
let fallidas = 0;

// generar una corrida de seguimiento con datos ficticios
function crearDatosBase() {

    const corridaId = new mongoose.Types.ObjectId();
    const parametroId = new mongoose.Types.ObjectId();
    const medicionId = new mongoose.Types.ObjectId();

    const fechaCorrida = new Date(
        "2026-11-26T12:00:00.000Z"
    );

    return {
        _id: corridaId,

        prueba: "Glucosa Prueba Bloque B",
        lote: "LOTE-PRUEBA-B",
        equipo: "Analizador 01",
        fechaCorrida,

        tipoCorrida: "seguimiento",

        niveles: [
            {
                nombre: "Nivel 1",
                tipo: "normal",
                tipoMedicion: "seguimiento"
            }
        ],

        medicionesPorNivel: 1,
        N: 1,

        estado: "evaluacion_parcial",

        evaluacionWestgard: {

            fechaEvaluacion: new Date(),
            estado: "evaluacion_parcial",
            evaluacionCompleta: false,

            totalAlertas: 0,
            totalRechazos: 0,
            totalAdvertencias: 0,
            totalEvaluacionesPendientes: 3,

            reglasConfiguradas: [
                "1-3s",
                "2-2s",
                "4-1s",
                "10x"
            ],

            reglasEvaluadas: [
                "1-2s",
                "1-3s"
            ],

            reglasDetectadas: [],

            reglasPendientes: [
                "2-2s",
                "4-1s",
                "10x"
            ],

            reglasNoEvaluadas: [
                "2-2s",
                "4-1s",
                "10x"
            ],

            parametrosUtilizados: [
                {
                    parametroId,
                    nivelControl: "Nivel 1",
                    lote: "LOTE-PRUEBA-B",
                    version: 1,
                    media: 100,
                    desviacionEstandar: 2,

                    fechaValidacion: new Date(
                        "2026-11-24T12:00:00.000Z"
                    ),

                    validadoPor: "Usuario Prueba",

                    fechaActivacion: new Date(
                        "2026-11-25T12:00:00.000Z"
                    ),

                    activadoPor: "Usuario Prueba"
                }
            ],

            medicionesEvaluadas: [
                {
                    medicionId,
                    corridaId,
                    nivelControl: "Nivel 1",
                    lote: "LOTE-PRUEBA-B",
                    fecha: fechaCorrida,
                    valor: 102,
                    parametroId,
                    version: 1,
                    mediaObjetivo: 100,
                    desviacionEstandarObjetivo: 2,
                    zScore: 1,
                    esCorridaActual: true
                }
            ],

            alertas: [],

            versionEvaluacion: "1.0.0"
        }
    };
}

// ejecutar una prueba individual
async function probar(nombre, funcion) {

    try {

        await funcion();

        exitosas++;

        console.log(`[correcto] ${nombre}`);

    } catch (error) {

        fallidas++;

        console.error(`[error] ${nombre}`);
        console.error(error.message);
    }
}

// validar una corrida
async function validarCorrida(datos) {

    const corrida = new CorridaControl(datos);

    await corrida.validate();

    return corrida;
}

// verificar el rechazo de una corrida
async function rechazarCorrida(datos, campo) {

    const corrida = new CorridaControl(datos);

    await assert.rejects(
        () => corrida.validate(),
        error => {

            assert.equal(
                error.name,
                "ValidationError"
            );

            assert.ok(
                error.errors?.[campo],
                `Se esperaba un error en ${campo}. ` +
                `Errores encontrados: ${error.message}`
            );

            return true;
        }
    );
}

// ejecutar las pruebas del bloque b
async function ejecutarPruebas() {

    console.log("\npruebas del modelo corridacontrol");
    console.log("bloque b: parametros y mediciones\n");

    const rutaParametros =
        "evaluacionWestgard.parametrosUtilizados";

    const rutaMediciones =
        "evaluacionWestgard.medicionesEvaluadas";

    // prueba 1
    await probar(
        "Corrida con parametros y mediciones validas",
        async () => {

            await validarCorrida(crearDatosBase());
        }
    );

    // prueba 2
    await probar(
        "Rechazar evaluacion sin parametros",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .parametrosUtilizados = [];

            await rechazarCorrida(
                datos,
                rutaParametros
            );
        }
    );

    // prueba 3
    await probar(
        "Rechazar evaluacion sin mediciones",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .medicionesEvaluadas = [];

            await rechazarCorrida(
                datos,
                rutaMediciones
            );
        }
    );

    // prueba 4
    await probar(
        "Rechazar parametros duplicados",
        async () => {

            const datos = crearDatosBase();

            const parametros = datos.evaluacionWestgard
                .parametrosUtilizados;

            parametros.push({
                ...parametros[0]
            });

            await rechazarCorrida(
                datos,
                `${rutaParametros}.1.nivelControl`
            );
        }
    );

    // prueba 5
    await probar(
        "Rechazar mediciones duplicadas",
        async () => {

            const datos = crearDatosBase();

            const mediciones = datos.evaluacionWestgard
                .medicionesEvaluadas;

            mediciones.push({
                ...mediciones[0]
            });

            await rechazarCorrida(
                datos,
                `${rutaMediciones}.1.medicionId`
            );
        }
    );

    // prueba 6
    await probar(
        "Rechazar parametros de otro nivel",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .parametrosUtilizados[0]
                .nivelControl = "Nivel 2";

            await rechazarCorrida(
                datos,
                `${rutaParametros}.0.nivelControl`
            );
        }
    );

    // prueba 7
    await probar(
        "Rechazar parametros de otro lote",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .parametrosUtilizados[0]
                .lote = "LOTE-DIFERENTE";

            await rechazarCorrida(
                datos,
                `${rutaParametros}.0.lote`
            );
        }
    );

    // prueba 8
    await probar(
        "Rechazar identificador de parametros diferente",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .medicionesEvaluadas[0]
                .parametroId =
                    new mongoose.Types.ObjectId();

            await rechazarCorrida(
                datos,
                `${rutaMediciones}.0.parametroId`
            );
        }
    );

    // prueba 9
    await probar(
        "Rechazar version diferente de parametros",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .medicionesEvaluadas[0]
                .version = 2;

            await rechazarCorrida(
                datos,
                `${rutaMediciones}.0.version`
            );
        }
    );

    // prueba 10
    await probar(
        "Rechazar media objetivo diferente",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .medicionesEvaluadas[0]
                .mediaObjetivo = 105;

            await rechazarCorrida(
                datos,
                `${rutaMediciones}.0.mediaObjetivo`
            );
        }
    );

    // prueba 11
    await probar(
        "Rechazar desviacion estandar diferente",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .medicionesEvaluadas[0]
                .desviacionEstandarObjetivo = 3;

            await rechazarCorrida(
                datos,
                `${rutaMediciones}.0.desviacionEstandarObjetivo`
            );
        }
    );

    // prueba 12
    await probar(
        "Rechazar desviacion estandar igual a cero",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .parametrosUtilizados[0]
                .desviacionEstandar = 0;

            await rechazarCorrida(
                datos,
                `${rutaParametros}.0.desviacionEstandar`
            );
        }
    );

    // prueba 13
    await probar(
        "Rechazar valor z incorrecto",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .medicionesEvaluadas[0]
                .zScore = 2.5;

            await rechazarCorrida(
                datos,
                `${rutaMediciones}.0.zScore`
            );
        }
    );

    // prueba 14
    await probar(
        "Aceptar valor z igual a cero",
        async () => {

            const datos = crearDatosBase();

            const medicion = datos.evaluacionWestgard
                .medicionesEvaluadas[0];

            medicion.valor = 100;
            medicion.zScore = 0;

            await validarCorrida(datos);
        }
    );

    // prueba 15
    await probar(
        "Aceptar valor z negativo",
        async () => {

            const datos = crearDatosBase();

            const medicion = datos.evaluacionWestgard
                .medicionesEvaluadas[0];

            medicion.valor = 98;
            medicion.zScore = -1;

            await validarCorrida(datos);
        }
    );

    // prueba 16
    await probar(
        "Aceptar valor z con precision decimal",
        async () => {

            const datos = crearDatosBase();

            const parametro = datos.evaluacionWestgard
                .parametrosUtilizados[0];

            const medicion = datos.evaluacionWestgard
                .medicionesEvaluadas[0];

            parametro.desviacionEstandar = 3;

            medicion.valor = 101;
            medicion.desviacionEstandarObjetivo = 3;

            medicion.zScore = calcularZScoreDecimal(
                101,
                100,
                3
            ).toNumber();

            await validarCorrida(datos);
        }
    );

    // prueba 17
    await probar(
        "Rechazar indicador de corrida actual incorrecto",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .medicionesEvaluadas[0]
                .esCorridaActual = false;

            await rechazarCorrida(
                datos,
                `${rutaMediciones}.0.esCorridaActual`
            );
        }
    );

    // prueba 18
    await probar(
        "Rechazar fecha de medicion actual diferente",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .medicionesEvaluadas[0]
                .fecha = new Date(
                    "2026-11-25T12:00:00.000Z"
                );

            await rechazarCorrida(
                datos,
                `${rutaMediciones}.0.fecha`
            );
        }
    );

    // prueba 19
    await probar(
        "Rechazar medicion historica posterior",
        async () => {

            const datos = crearDatosBase();

            const mediciones = datos.evaluacionWestgard
                .medicionesEvaluadas;

            mediciones.push({
                ...mediciones[0],
                medicionId:
                    new mongoose.Types.ObjectId(),
                corridaId:
                    new mongoose.Types.ObjectId(),
                fecha: new Date(
                    "2026-11-27T12:00:00.000Z"
                ),
                esCorridaActual: false
            });

            await rechazarCorrida(
                datos,
                `${rutaMediciones}.1.fecha`
            );
        }
    );

    // prueba 20
    await probar(
        "Rechazar activacion anterior a validacion",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .parametrosUtilizados[0]
                .fechaActivacion = new Date(
                    "2026-11-23T12:00:00.000Z"
                );

            await rechazarCorrida(
                datos,
                `${rutaParametros}.0.fechaActivacion`
            );
        }
    );

    // mostrar el resumen de resultados
    console.log("\n==============================");
    console.log("resumen del bloque b");
    console.log("==============================");

    console.table({
        totalPruebas: exitosas + fallidas,
        exitosas,
        fallidas,
        pruebaExitosa:
            exitosas === 20 && fallidas === 0
    });

    if (fallidas > 0 || exitosas !== 20) {

        process.exitCode = 1;
    }
}

// iniciar las pruebas
ejecutarPruebas().catch(error => {

    console.error(error);

    process.exitCode = 1;
});
