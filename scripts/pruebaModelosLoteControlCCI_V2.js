
const assert = require("node:assert/strict");

const mongoose = require("mongoose");

process.env.CCI_V2_ENABLED = "true";

const Medicion = require("../models/medicion");

const CorridaControl = require("../models/corridaControl");

const Analisis = require("../models/analisis");

const ParametroControl = require("../models/parametroControl");

const {
    generarIdentidadEstadistica
} = require("../utils/identidadEstadisticaCCI_V2");

const {
    construirConsultaEstadistica
} = require("../utils/consultasEstadisticasCCI_V2");

// preparar los identificadores de prueba

const datosBase = {

    departamentoId: "aaaaaaaaaaaaaaaaaaaaaaaa",

    analitoId: "bbbbbbbbbbbbbbbbbbbbbbbb",

    equipoId: "cccccccccccccccccccccccc",

    cicloEstadisticoId: "dddddddddddddddddddddddd",

    loteControl: "CONTROL-001",

    versionConfiguracion: 1
};

// generar la identidad estadistica

const identidad = generarIdentidadEstadistica(datosBase);

// preparar los campos utilizados por los modelos

const campos = {

    departamentoId: identidad.departamentoId,

    analitoId: identidad.analitoId,

    equipoId: identidad.equipoId,

    cicloEstadisticoId: identidad.cicloEstadisticoId,

    versionConfiguracion: identidad.versionConfiguracion,

    claveEstadistica: identidad.claveEstadistica,

    prueba: "Glucosa",

    lote: identidad.loteControl,

    equipo: "Analizador de prueba",

    nivelControl: "Nivel 1"
};

let exitosas = 0;

let fallidas = 0;

// ejecutar una prueba individual

async function prueba(nombre, ejecutar) {

    try {

        await ejecutar();

        exitosas++;

        console.log("Correcto: " + nombre);

    } catch (error) {

        fallidas++;

        console.error("Error: " + nombre);

        console.error(error.message);
    }
}

// comprobar exclusivamente la validacion de identidad

async function comprobarIdentidad(modelo, datos, debeAceptar) {

    const documento = new modelo(datos);

    let errorValidacion = null;

    try {

        await documento.validate();

    } catch (error) {

        if (!(error instanceof mongoose.Error.ValidationError)) {

            throw error;
        }

        errorValidacion = error;
    }

    const errorIdentidad =
        errorValidacion?.errors?.claveEstadistica;

    if (debeAceptar) {

        assert.equal(
            errorIdentidad,
            undefined,
            errorIdentidad?.message
        );

    } else {

        assert.ok(
            errorIdentidad,
            "Debio rechazar la identidad estadistica."
        );
    }
}

// ejecutar las pruebas de los modelos

async function ejecutar() {

    const modelos = [

        ["Medicion", Medicion],

        ["CorridaControl", CorridaControl],

        ["Analisis", Analisis],

        ["ParametroControl", ParametroControl]
    ];

    for (const [nombre, modelo] of modelos) {

        await prueba(
            nombre + " acepta identidad sin reactivos",
            async () => {

                await comprobarIdentidad(
                    modelo,
                    campos,
                    true
                );
            }
        );

        await prueba(
            nombre + " rechaza lote incompatible",
            async () => {

                await comprobarIdentidad(
                    modelo,
                    {
                        ...campos,
                        lote: "CONTROL-002"
                    },
                    false
                );
            }
        );

        await prueba(
            nombre + " rechaza ciclo incompatible",
            async () => {

                await comprobarIdentidad(
                    modelo,
                    {
                        ...campos,
                        cicloEstadisticoId:
                            "eeeeeeeeeeeeeeeeeeeeeeee"
                    },
                    false
                );
            }
        );

        await prueba(
            nombre + " rechaza version incompatible",
            async () => {

                await comprobarIdentidad(
                    modelo,
                    {
                        ...campos,
                        versionConfiguracion: 2
                    },
                    false
                );
            }
        );

        await prueba(
            nombre + " rechaza clave incorrecta",
            async () => {

                await comprobarIdentidad(
                    modelo,
                    {
                        ...campos,
                        claveEstadistica: "f".repeat(64)
                    },
                    false
                );
            }
        );

        await prueba(
            nombre + " rechaza identidad incompleta",
            async () => {

                await comprobarIdentidad(
                    modelo,
                    {
                        ...campos,
                        cicloEstadisticoId: null
                    },
                    false
                );
            }
        );
    }

    // verificar las consultas estadisticas

    await prueba(
        "Consulta conserva clave estadistica",
        () => {

            const consulta =
                construirConsultaEstadistica(campos);

            assert.equal(
                consulta.claveEstadistica,
                identidad.claveEstadistica
            );
        }
    );

    await prueba(
        "Consulta conserva ciclo estadistico",
        () => {

            const consulta =
                construirConsultaEstadistica(campos);

            assert.equal(
                String(consulta.cicloEstadisticoId),
                identidad.cicloEstadisticoId
            );
        }
    );

    await prueba(
        "Consulta conserva nivel de control",
        () => {

            const consulta =
                construirConsultaEstadistica(campos);

            assert.equal(
                consulta.nivelControl,
                "Nivel 1"
            );
        }
    );

    await prueba(
        "Consulta general sin nivel de control",
        () => {

            const consulta =
                construirConsultaEstadistica(
                    campos,
                    { porNivel: false }
                );

            assert.equal(
                Object.hasOwn(consulta, "nivelControl"),
                false
            );
        }
    );

    await prueba(
        "Consulta independiente del reactivo",
        () => {

            const consulta1 =
                construirConsultaEstadistica(campos);

            const consulta2 =
                construirConsultaEstadistica({
                    ...campos,
                    reactivoIds: [
                        "eeeeeeeeeeeeeeeeeeeeeeee"
                    ]
                });

            assert.deepEqual(
                consulta1,
                consulta2
            );
        }
    );

    await prueba(
        "Consulta rechaza lote incompatible",
        () => {

            assert.throws(() => {

                construirConsultaEstadistica({
                    ...campos,
                    lote: "CONTROL-002"
                });
            });
        }
    );

    // mostrar el resumen final

    console.log(
        "\n========================================"
    );

    console.log(
        "RESUMEN MODELOS LOTE CONTROL CCI V2"
    );

    console.log(
        "========================================\n"
    );

    console.log({

        totalPruebas: exitosas + fallidas,

        pruebasExitosas: exitosas,

        pruebasFallidas: fallidas,

        porcentajeExito:
            exitosas / (exitosas + fallidas) * 100
    });

    process.exitCode = fallidas === 0 ? 0 : 1;
}

ejecutar().catch(error => {

    console.error(error);

    process.exitCode = 1;
});
