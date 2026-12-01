const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const CorridaControl = require(
    "../models/corridaControl"
);

let exitosas = 0;
let fallidas = 0;

// generar una corrida de seguimiento ficticia
function crearDatosBase() {

    const corridaId = new mongoose.Types.ObjectId();
    const parametroId = new mongoose.Types.ObjectId();
    const medicionId = new mongoose.Types.ObjectId();

    const fechaCorrida = new Date(
        "2026-11-26T12:00:00.000Z"
    );

    return {
        _id: corridaId,

        prueba: "Glucosa Prueba Bloque C",
        lote: "LOTE-PRUEBA-C",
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
                    lote: "LOTE-PRUEBA-C",
                    version: 1,
                    media: 100,
                    desviacionEstandar: 2,

                    fechaValidacion: new Date(
                        "2026-11-01T12:00:00.000Z"
                    ),

                    validadoPor: "Usuario Prueba",

                    fechaActivacion: new Date(
                        "2026-11-02T12:00:00.000Z"
                    ),

                    activadoPor: "Usuario Prueba"
                }
            ],

            medicionesEvaluadas: [
                {
                    medicionId,
                    corridaId,
                    nivelControl: "Nivel 1",
                    lote: "LOTE-PRUEBA-C",
                    fecha: fechaCorrida,
                    valor: 100,
                    parametroId,
                    version: 1,
                    mediaObjetivo: 100,
                    desviacionEstandarObjetivo: 2,
                    zScore: 0,
                    esCorridaActual: true
                }
            ],

            alertas: [],

            versionEvaluacion: "1.0.0"
        }
    };
}

// generar una alerta ficticia
function crearAlerta(datos, regla, numeroAlerta) {

    const medicion = datos.evaluacionWestgard
        .medicionesEvaluadas[0];

    return {
        numeroAlerta,
        regla,

        tipo: regla === "1-2s"
            ? "advertencia"
            : "rechazo",

        tipoError: regla === "1-3s"
            ? "aleatorio"
            : null,

        origen: "intracorrida",
        alcance: "Nivel 1",

        mensaje: `Regla ${regla} detectada.`,

        evidencia: {
            medicionId: medicion.medicionId,
            nivelControl: medicion.nivelControl,
            valor: medicion.valor,
            zScore: medicion.zScore
        }
    };
}

// generar una corrida con advertencia
function crearCorridaAdvertencia() {

    const datos = crearDatosBase();

    const evaluacion = datos.evaluacionWestgard;

    evaluacion.medicionesEvaluadas[0].valor = 105;
    evaluacion.medicionesEvaluadas[0].zScore = 2.5;

    evaluacion.alertas = [
        crearAlerta(datos, "1-2s", 1)
    ];

    evaluacion.totalAlertas = 1;
    evaluacion.totalAdvertencias = 1;

    evaluacion.reglasDetectadas = ["1-2s"];

    evaluacion.estado = "advertencia";

    datos.estado = "advertencia";

    return datos;
}

// generar una corrida con rechazo
function crearCorridaRechazo() {

    const datos = crearDatosBase();

    const evaluacion = datos.evaluacionWestgard;

    evaluacion.medicionesEvaluadas[0].valor = 107;
    evaluacion.medicionesEvaluadas[0].zScore = 3.5;

    evaluacion.alertas = [
        crearAlerta(datos, "1-3s", 1)
    ];

    evaluacion.totalAlertas = 1;
    evaluacion.totalRechazos = 1;

    evaluacion.reglasDetectadas = ["1-3s"];

    evaluacion.estado = "rechazo";

    datos.estado = "rechazada";

    return datos;
}

// generar una evaluacion completa sin alertas
function crearCorridaCompleta() {

    const datos = crearDatosBase();

    const evaluacion = datos.evaluacionWestgard;

    const medicionActual =
        evaluacion.medicionesEvaluadas[0];

    // agregar nueve mediciones historicas ficticias
    for (let dia = 17; dia <= 25; dia++) {

        const valor = dia % 2 === 0 ? 101 : 99;

        evaluacion.medicionesEvaluadas.push({
            ...medicionActual,

            medicionId:
                new mongoose.Types.ObjectId(),

            corridaId:
                new mongoose.Types.ObjectId(),

            fecha: new Date(
                `2026-11-${dia}T12:00:00.000Z`
            ),

            valor,

            zScore: (valor - 100) / 2,

            esCorridaActual: false
        });
    }

    // ordenar las mediciones cronologicamente
    evaluacion.medicionesEvaluadas.sort(
        (a, b) => a.fecha - b.fecha
    );

    evaluacion.evaluacionCompleta = true;

    evaluacion.totalEvaluacionesPendientes = 0;

    evaluacion.reglasEvaluadas = [
        "1-2s",
        "1-3s",
        "2-2s",
        "4-1s",
        "10x"
    ];

    evaluacion.reglasPendientes = [];
    evaluacion.reglasNoEvaluadas = [];

    evaluacion.estado = "sin_alertas";

    datos.estado = "aceptada";

    return datos;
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

// verificar una corrida valida
async function validarCorrida(datos) {

    const corrida = new CorridaControl(datos);

    await corrida.validate();

    return corrida;
}

// verificar una corrida invalida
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

// ejecutar las pruebas del bloque c
async function ejecutarPruebas() {

    console.log("\npruebas del modelo corridacontrol");
    console.log("bloque c: alertas y estados de westgard\n");

    const ruta = "evaluacionWestgard";

    // prueba 1
    await probar(
        "Aceptar evaluacion parcial sin alertas",
        async () => {

            await validarCorrida(crearDatosBase());
        }
    );

    // prueba 2
    await probar(
        "Aceptar evaluacion con advertencia",
        async () => {

            await validarCorrida(
                crearCorridaAdvertencia()
            );
        }
    );

    // prueba 3
    await probar(
        "Aceptar evaluacion con rechazo",
        async () => {

            await validarCorrida(
                crearCorridaRechazo()
            );
        }
    );

    // prueba 4
    await probar(
        "Aceptar evaluacion completa sin alertas",
        async () => {

            await validarCorrida(
                crearCorridaCompleta()
            );
        }
    );

    // prueba 5
    await probar(
        "Conservar prioridad del rechazo sobre advertencia",
        async () => {

            const datos = crearCorridaRechazo();

            const evaluacion = datos.evaluacionWestgard;

            evaluacion.alertas.push(
                crearAlerta(datos, "1-2s", 2)
            );

            evaluacion.totalAlertas = 2;
            evaluacion.totalAdvertencias = 1;

            evaluacion.reglasDetectadas = [
                "1-3s",
                "1-2s"
            ];

            await validarCorrida(datos);
        }
    );

    // prueba 6
    await probar(
        "Rechazar contador incorrecto de alertas",
        async () => {

            const datos = crearCorridaAdvertencia();

            datos.evaluacionWestgard.totalAlertas = 5;

            await rechazarCorrida(
                datos,
                `${ruta}.totalAlertas`
            );
        }
    );

    // prueba 7
    await probar(
        "Rechazar contador incorrecto de rechazos",
        async () => {

            const datos = crearCorridaRechazo();

            datos.evaluacionWestgard.totalRechazos = 0;

            await rechazarCorrida(
                datos,
                `${ruta}.totalRechazos`
            );
        }
    );

    // prueba 8
    await probar(
        "Rechazar contador incorrecto de advertencias",
        async () => {

            const datos = crearCorridaAdvertencia();

            datos.evaluacionWestgard.totalAdvertencias = 0;

            await rechazarCorrida(
                datos,
                `${ruta}.totalAdvertencias`
            );
        }
    );

    // prueba 9
    await probar(
        "Rechazar contador negativo de pendientes",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .totalEvaluacionesPendientes = -1;

            await rechazarCorrida(
                datos,
                `${ruta}.totalEvaluacionesPendientes`
            );
        }
    );

    // prueba 10
    await probar(
        "Rechazar numeracion incorrecta de alerta",
        async () => {

            const datos = crearCorridaAdvertencia();

            datos.evaluacionWestgard
                .alertas[0].numeroAlerta = 3;

            await rechazarCorrida(
                datos,
                `${ruta}.alertas.0.numeroAlerta`
            );
        }
    );

    // prueba 11
    await probar(
        "Rechazar regla 1-2s clasificada como rechazo",
        async () => {

            const datos = crearCorridaAdvertencia();

            datos.evaluacionWestgard
                .alertas[0].tipo = "rechazo";

            await rechazarCorrida(
                datos,
                `${ruta}.alertas.0.tipo`
            );
        }
    );

    // prueba 12
    await probar(
        "Rechazar regla 1-3s clasificada como advertencia",
        async () => {

            const datos = crearCorridaRechazo();

            datos.evaluacionWestgard
                .alertas[0].tipo = "advertencia";

            await rechazarCorrida(
                datos,
                `${ruta}.alertas.0.tipo`
            );
        }
    );

    // prueba 13
    await probar(
        "Rechazar alerta con origen invalido",
        async () => {

            const datos = crearCorridaAdvertencia();

            datos.evaluacionWestgard
                .alertas[0].origen = "desconocido";

            await rechazarCorrida(
                datos,
                `${ruta}.alertas.0.origen`
            );
        }
    );

    // prueba 14
    await probar(
        "Rechazar alerta sin evidencia",
        async () => {

            const datos = crearCorridaAdvertencia();

            datos.evaluacionWestgard
                .alertas[0].evidencia = {};

            await rechazarCorrida(
                datos,
                `${ruta}.alertas.0.evidencia`
            );
        }
    );

    // prueba 15
    await probar(
        "Rechazar regla configurada desconocida",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .reglasConfiguradas.push("99x");

            await rechazarCorrida(
                datos,
                `${ruta}.reglasConfiguradas`
            );
        }
    );

    // prueba 16
    await probar(
        "Rechazar reglas configuradas duplicadas",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .reglasConfiguradas.push("1-3s");

            await rechazarCorrida(
                datos,
                `${ruta}.reglasConfiguradas`
            );
        }
    );

    // prueba 17
    await probar(
        "Rechazar regla evaluada no configurada",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .reglasEvaluadas.push("R-4s");

            await rechazarCorrida(
                datos,
                `${ruta}.reglasEvaluadas`
            );
        }
    );

    // prueba 18
    await probar(
        "Rechazar regla pendiente no configurada",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .reglasPendientes.push("12x");

            await rechazarCorrida(
                datos,
                `${ruta}.reglasPendientes`
            );
        }
    );

    // prueba 19
    await probar(
        "Rechazar reglas detectadas sin alertas",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .reglasDetectadas = ["1-3s"];

            await rechazarCorrida(
                datos,
                `${ruta}.reglasDetectadas`
            );
        }
    );

    // prueba 20
    await probar(
        "Rechazar estado estadistico incoherente",
        async () => {

            const datos = crearCorridaRechazo();

            datos.evaluacionWestgard.estado =
                "sin_alertas";

            await rechazarCorrida(
                datos,
                `${ruta}.estado`
            );
        }
    );

    // prueba 21
   // prueba 21
await probar(
    "Rechazar evaluacion completa con pendientes",
    async () => {

        const datos = crearDatosBase();

        datos.evaluacionWestgard
            .evaluacionCompleta = true;

        // verificar el rechazo por evaluaciones pendientes
        await rechazarCorrida(
            datos,
            `${ruta}.totalEvaluacionesPendientes`
        );

        // verificar el rechazo por reglas pendientes
        await rechazarCorrida(
            datos,
            `${ruta}.reglasPendientes`
        );

        // verificar el rechazo por estado incoherente
        await rechazarCorrida(
            datos,
            `${ruta}.estado`
        );
    }
);

    // prueba 22
    await probar(
        "Rechazar evaluacion sin version",
        async () => {

            const datos = crearDatosBase();

            datos.evaluacionWestgard
                .versionEvaluacion = null;

            await rechazarCorrida(
                datos,
                `${ruta}.versionEvaluacion`
            );
        }
    );

    // prueba 23
    await probar(
        "Rechazar westgard en corrida inicial",
        async () => {

            const datos = crearDatosBase();

            datos.tipoCorrida = "inicial";

            datos.niveles[0].tipoMedicion =
                "inicial";

            datos.estado = "registrada";

            await rechazarCorrida(
                datos,
                ruta
            );
        }
    );

    // prueba 24
    await probar(
        "Aceptar corrida mixta con evaluacion parcial",
        async () => {

            const datos = crearDatosBase();

            datos.tipoCorrida = "mixta";

            datos.niveles.push({
                nombre: "Nivel 2",
                tipo: "alto",
                tipoMedicion: "inicial"
            });

            datos.N = 2;

            await validarCorrida(datos);
        }
    );

    // prueba 25
    await probar(
        "Rechazar aceptacion global de corrida mixta",
        async () => {

            const datos = crearCorridaCompleta();

            datos.tipoCorrida = "mixta";

            datos.niveles.push({
                nombre: "Nivel 2",
                tipo: "alto",
                tipoMedicion: "inicial"
            });

            datos.N = 2;

            datos.estado = "aceptada";

            await rechazarCorrida(
                datos,
                "estado"
            );
        }
    );

    // mostrar el resumen de resultados
    console.log("\n==============================");
    console.log("resumen del bloque c");
    console.log("==============================");

    console.table({
        totalPruebas: exitosas + fallidas,
        exitosas,
        fallidas,
        pruebaExitosa:
            exitosas === 25 && fallidas === 0
    });

    if (fallidas > 0 || exitosas !== 25) {

        process.exitCode = 1;
    }
}

// iniciar las pruebas
ejecutarPruebas().catch(error => {

    console.error(error);

    process.exitCode = 1;
});