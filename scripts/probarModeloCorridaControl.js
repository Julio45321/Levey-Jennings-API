const assert = require("node:assert/strict");

const CorridaControl = require(
    "../models/corridaControl"
);

let exitosas = 0;
let fallidas = 0;

// generar una corrida inicial de prueba
function crearDatosBase() {

    return {
        prueba: "Glucosa Prueba Modelo Corrida",
        lote: "LOTE-PRUEBA-001",
        equipo: "Analizador 01",
        fechaCorrida: new Date(
            "2026-11-26T12:00:00.000Z"
        ),
        tipoCorrida: "inicial",
        niveles: [
            {
                nombre: "Nivel 1",
                tipo: "normal",
                tipoMedicion: "inicial"
            }
        ],
        medicionesPorNivel: 1,
        N: 1,
        estado: "registrada"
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

// verificar que una corrida sea valida
async function validarCorrida(datos) {

    const corrida = new CorridaControl(datos);

    await corrida.validate();

    return corrida;
}

// verificar que una corrida sea rechazada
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
                `Se esperaba un error en ${campo}`
            );

            return true;
        }
    );
}

// ejecutar las pruebas del bloque a
async function ejecutarPruebas() {

    console.log(
        "\npruebas del modelo corridacontrol"
    );

    console.log(
        "bloque a: estructura y clasificacion\n"
    );

    // prueba 1
    await probar(
        "Corrida inicial con un nivel",
        async () => {

            await validarCorrida(crearDatosBase());
        }
    );

    // prueba 2
    await probar(
        "Corrida inicial con dos niveles",
        async () => {

            const datos = crearDatosBase();

            datos.niveles.push({
                nombre: "Nivel 2",
                tipo: "alto",
                tipoMedicion: "inicial"
            });

            datos.N = 2;

            await validarCorrida(datos);
        }
    );

    // prueba 3
    await probar(
        "Corrida inicial con tres niveles",
        async () => {

            const datos = crearDatosBase();

            datos.niveles = [
                {
                    nombre: "Nivel 1",
                    tipo: "bajo",
                    tipoMedicion: "inicial"
                },
                {
                    nombre: "Nivel 2",
                    tipo: "normal",
                    tipoMedicion: "inicial"
                },
                {
                    nombre: "Nivel 3",
                    tipo: "alto",
                    tipoMedicion: "inicial"
                }
            ];

            datos.N = 3;

            await validarCorrida(datos);
        }
    );

    // prueba 4
    await probar(
        "Rechazar corrida sin niveles",
        async () => {

            const datos = crearDatosBase();

            datos.niveles = [];

            await rechazarCorrida(datos, "niveles");
        }
    );

    // prueba 5
    await probar(
        "Rechazar niveles duplicados",
        async () => {

            const datos = crearDatosBase();

            datos.niveles.push({
                nombre: "Nivel 1",
                tipo: "normal",
                tipoMedicion: "inicial"
            });

            datos.N = 2;

            await rechazarCorrida(datos, "niveles");
        }
    );

    // prueba 6
    await probar(
        "Rechazar cantidad incorrecta de resultados",
        async () => {

            const datos = crearDatosBase();

            datos.N = 2;

            await rechazarCorrida(datos, "N");
        }
    );

    // prueba 7
    await probar(
        "Rechazar dos mediciones por nivel diario",
        async () => {

            const datos = crearDatosBase();

            datos.medicionesPorNivel = 2;

            datos.N = 2;

            await rechazarCorrida(
                datos,
                "medicionesPorNivel"
            );
        }
    );

    // prueba 8
    await probar(
        "Corrida de seguimiento pendiente de evaluacion",
        async () => {

            const datos = crearDatosBase();

            datos.tipoCorrida = "seguimiento";

            datos.niveles[0].tipoMedicion =
                "seguimiento";

            datos.estado = "pendiente_evaluacion";

            await validarCorrida(datos);
        }
    );

    // prueba 9
    await probar(
        "Corrida mixta pendiente de evaluacion",
        async () => {

            const datos = crearDatosBase();

            datos.tipoCorrida = "mixta";

            datos.niveles.push({
                nombre: "Nivel 2",
                tipo: "alto",
                tipoMedicion: "seguimiento"
            });

            datos.N = 2;

            datos.estado = "pendiente_evaluacion";

            await validarCorrida(datos);
        }
    );

    // prueba 10
    await probar(
        "Rechazar clasificacion incorrecta",
        async () => {

            const datos = crearDatosBase();

            datos.tipoCorrida = "seguimiento";

            await rechazarCorrida(
                datos,
                "tipoCorrida"
            );
        }
    );

    // prueba 11
    await probar(
        "Rechazar nivel sin etapa estadistica",
        async () => {

            const datos = crearDatosBase();

            datos.niveles[0].tipoMedicion = null;

            await rechazarCorrida(datos, "niveles");
        }
    );

    // prueba 12
    await probar(
        "Normalizar fecha de corrida diaria",
        async () => {

            const datos = crearDatosBase();

            datos.fechaCorrida = new Date(
                "2026-11-26T18:35:20.123Z"
            );

            const corrida = await validarCorrida(
                datos
            );

            assert.equal(
                corrida.fechaCorrida.toISOString(),
                "2026-11-26T12:00:00.000Z"
            );
        }
    );

    // prueba 13
    await probar(
        "Conservar fecha de una corrida anterior",
        async () => {

            const datos = crearDatosBase();

            datos.tipoCorrida = null;

            datos.niveles[0].tipoMedicion = null;

            datos.fechaCorrida = new Date(
                "2026-11-26T18:35:20.123Z"
            );

            const corrida = await validarCorrida(
                datos
            );

            assert.equal(
                corrida.fechaCorrida.toISOString(),
                "2026-11-26T18:35:20.123Z"
            );
        }
    );

    // prueba 14
    await probar(
        "Rechazar corrida inicial aceptada",
        async () => {

            const datos = crearDatosBase();

            datos.estado = "aceptada";

            await rechazarCorrida(datos, "estado");
        }
    );

    // prueba 15
    await probar(
        "Rechazar seguimiento aceptado sin westgard",
        async () => {

            const datos = crearDatosBase();

            datos.tipoCorrida = "seguimiento";

            datos.niveles[0].tipoMedicion =
                "seguimiento";

            datos.estado = "aceptada";

            await rechazarCorrida(datos, "estado");
        }
    );

    // mostrar el resumen de resultados
    console.log("\n==============================");
    console.log("resumen del bloque a");
    console.log("==============================");

    console.table({
        totalPruebas: exitosas + fallidas,
        exitosas,
        fallidas,
        pruebaExitosa:
            exitosas === 15 && fallidas === 0
    });

    if (fallidas > 0 || exitosas !== 15) {
        process.exitCode = 1;
    }
}

// iniciar las pruebas
ejecutarPruebas().catch(error => {

    console.error(error);

    process.exitCode = 1;
});