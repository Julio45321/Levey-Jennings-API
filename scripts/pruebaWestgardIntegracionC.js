const assert = require("node:assert/strict");

const mongoose = require("mongoose");

const {
    evaluarWestgardAutomatico
} = require("../utils/westgard");

const {
    calcularZScoreDecimal
} = require("../utils/precisionEstadistica");

const {
    prepararHistorialCombinadoWestgard,
    integrarHistorialesWestgard
} = require("../utils/historialWestgard");

// almacenar los resultados de las pruebas

const resultados = [];

// generar identificadores ficticios

function generarId() {

    return new mongoose.Types.ObjectId().toString();

}

// preparar las corridas ficticias

function crearHistorialIntegrado(corridasValores) {

    const prueba = "Glucosa Prueba Integracion Westgard C";

    const lote = "LOTE-INTEGRACION-C";

    const equipo = "Analizador Temporal";

    const fechaCorrida = "2026-11-26";

    const totalNiveles =
        corridasValores[0].length;

    const nivelesControl = Array.from(
        { length: totalNiveles },
        (_, indice) => `Nivel ${indice + 1}`
    );

    // asignar parametros independientes por nivel

    const parametrosPorNivel = nivelesControl.map(
        (nivelControl, indice) => ({

            nivelControl,

            parametroId: generarId(),

            version: 1,

            media: (indice + 1) * 100,

            desviacionEstandar: (indice + 1) * 2

        })
    );

    const corridasHistoricas = [];

    const medicionesHistoricas = [];

    let medicionesActuales = [];

    let corridaIdActual = null;

    // generar las corridas en orden cronologico

    corridasValores.forEach((valores, indiceCorrida) => {

        assert.equal(
            valores.length,
            totalNiveles
        );

        const corridaId = generarId();

        const esCorridaActual =
            indiceCorrida === corridasValores.length - 1;

        const fecha = new Date(
            `${fechaCorrida}T12:00:00.000Z`
        );

        fecha.setUTCDate(
            fecha.getUTCDate() -
            (corridasValores.length - 1 - indiceCorrida)
        );

        // generar las mediciones de cada nivel

        const mediciones = valores.map(
            (valor, indiceNivel) => {

                const parametros =
                    parametrosPorNivel[indiceNivel];

                const zScore = calcularZScoreDecimal(
                    valor,
                    parametros.media,
                    parametros.desviacionEstandar
                ).toNumber();

                return {

                    medicionId: generarId(),

                    corridaId,

                    prueba,

                    nivelControl:
                        parametros.nivelControl,

                    lote,

                    equipo,

                    fecha: fecha.toISOString(),

                    valor,

                    parametroId:
                        parametros.parametroId,

                    versionParametros:
                        parametros.parametroId,

                    version:
                        parametros.version,

                    mediaObjetivo:
                        parametros.media,

                    desviacionEstandarObjetivo:
                        parametros.desviacionEstandar,

                    zScore,

                    tipoMedicion: "seguimiento",

                    tipoCorrida: "seguimiento",

                    esCorridaActual

                };

            }
        );

        // separar la corrida actual del historial

        if (esCorridaActual) {

            corridaIdActual = corridaId;

            medicionesActuales = mediciones;

        } else {

            corridasHistoricas.push({

                _id: corridaId,

                prueba,

                lote,

                equipo,

                fechaCorrida: fecha,

                tipoCorrida: "seguimiento",

                medicionesPorNivel: 1,

                N: totalNiveles,

                niveles: nivelesControl.map(nombre => ({

                    nombre,

                    tipoMedicion: "seguimiento"

                }))

            });

            medicionesHistoricas.push(
                ...mediciones
            );

        }

    });

    // preparar la identidad compartida

    const identidad = {

        prueba,

        lote,

        equipo,

        fechaCorrida,

        totalNiveles,

        nivelesControl

    };

    // simular la continuidad individual validada

    const continuidadMultinivel = {

        ...identidad,

        continuidadVerificada: true,

        interrupciones: [],

        mediciones: medicionesHistoricas

    };

    // simular la cronologia recuperada

    const cronologia = {

        cronologiaRecuperada: true,

        prueba,

        equipo,

        fechaCorridaActual: fechaCorrida,

        ordenEntreCorridasDeterminado: true,

        corridas: corridasHistoricas

    };

    // utilizar la preparacion real del historial combinado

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

    // preparar las mediciones actuales simuladas

    const medicionesActualesPreparadas = {

        ...identidad,

        medicionesActualesPreparadas: true,

        corridaId: corridaIdActual,

        mediciones: medicionesActuales

    };

    // utilizar la integracion real de los historiales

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
        totalNiveles
    );

    assert.equal(
        historialIntegrado.totalMedicionesIndividuales,
        corridasValores.length * totalNiveles
    );

    assert.equal(
        historialIntegrado.totalMedicionesCombinadas,
        historialCombinado.totalMedicionesHistoricas +
        totalNiveles
    );

    return historialIntegrado;

}

// evaluar el historial integrado

function evaluarCorridas(corridasValores) {

    const historialIntegrado =
        crearHistorialIntegrado(corridasValores);

    const resultado = evaluarWestgardAutomatico({

        historialIntegrado

    });

    // comprobar la identidad de la corrida evaluada

    assert.equal(
        resultado.corridaId,
        historialIntegrado.corridaIdActual
    );

    assert.equal(
        resultado.prueba,
        historialIntegrado.prueba
    );

    assert.equal(
        resultado.equipo,
        historialIntegrado.equipo
    );

    assert.equal(
        resultado.totalNiveles,
        historialIntegrado.totalNiveles
    );

    assert.equal(
        resultado.totalMediciones,
        historialIntegrado.totalNiveles
    );

    assert.equal(
        resultado.medicionesEvaluadas.length,
        historialIntegrado.totalNiveles
    );

    // comprobar los contadores de alertas

    assert.equal(
        resultado.totalAlertas,
        resultado.alertas.length
    );

    assert.equal(
        resultado.totalAlertas,
        resultado.totalRechazos +
        resultado.totalAdvertencias
    );

    return resultado;

}

// comprobar una alerta combinada

function comprobarAlertaCombinada(resultado, regla) {

    const alerta = resultado.alertas.find(
        elemento =>
            elemento.regla === regla &&
            elemento.tipo === "rechazo" &&
            elemento.origen === "combinado"
    );

    assert.ok(
        alerta,
        `no se encontro la alerta combinada ${regla}`
    );

    assert.ok(
        resultado.reglasDetectadas.includes(regla)
    );

    assert.ok(
        resultado.reglasEvaluadas.includes(regla)
    );

    assert.equal(
        resultado.estado,
        "rechazo"
    );

    assert.equal(
        resultado.tieneRechazos,
        true
    );

    return alerta;

}

// comprobar la ausencia de una alerta combinada

function comprobarAusenciaCombinada(resultado, regla) {

    const existeAlerta = resultado.alertas.some(
        alerta =>
            alerta.regla === regla &&
            alerta.origen === "combinado"
    );

    assert.equal(
        existeAlerta,
        false,
        `no debe detectarse la regla combinada ${regla}`
    );

}

// ejecutar cada prueba de manera independiente

function ejecutarPrueba(numero, nombre, funcion) {

    try {

        funcion();

        resultados.push({

            prueba: numero,

            nombre,

            estado: "correcto",

            error: ""

        });

        console.log(
            `CORRECTO ${numero}: ${nombre}`
        );

    } catch (error) {

        resultados.push({

            prueba: numero,

            nombre,

            estado: "fallido",

            error: error.message

        });

        console.error(
            `ERROR ${numero}: ${nombre}`
        );

        console.error(error.stack);

    }

}

// iniciar las pruebas del bloque c

console.log(
    "\nINICIO DEL BLOQUE C DE INTEGRACION WESTGARD\n"
);

// prueba 1: historial combinado sin desviaciones

ejecutarPrueba(
    1,
    "Historial combinado sin desviaciones",
    () => {

        const resultado = evaluarCorridas(
            Array.from(
                { length: 5 },
                () => [100, 200]
            )
        );

        assert.equal(
            resultado.totalAlertas,
            0
        );

        assert.equal(
            resultado.tieneRechazos,
            false
        );

    }
);

// prueba 2: rechazo combinado superior 4-1s

ejecutarPrueba(
    2,
    "Rechazo combinado superior 4-1s",
    () => {

        const resultado = evaluarCorridas([

            [102, 204],

            [102, 204]

        ]);

        comprobarAlertaCombinada(
            resultado,
            "4-1s"
        );

    }
);

// prueba 3: rechazo combinado inferior 4-1s

ejecutarPrueba(
    3,
    "Rechazo combinado inferior 4-1s",
    () => {

        const resultado = evaluarCorridas([

            [98, 196],

            [98, 196]

        ]);

        comprobarAlertaCombinada(
            resultado,
            "4-1s"
        );

    }
);

// prueba 4: rechazo combinado superior 10x

ejecutarPrueba(
    4,
    "Rechazo combinado superior 10x",
    () => {

        const resultado = evaluarCorridas(
            Array.from(
                { length: 5 },
                () => [101, 202]
            )
        );

        comprobarAlertaCombinada(
            resultado,
            "10x"
        );

        comprobarAusenciaCombinada(
            resultado,
            "4-1s"
        );

    }
);

// prueba 5: rechazo combinado inferior 10x

ejecutarPrueba(
    5,
    "Rechazo combinado inferior 10x",
    () => {

        const resultado = evaluarCorridas(
            Array.from(
                { length: 5 },
                () => [99, 198]
            )
        );

        comprobarAlertaCombinada(
            resultado,
            "10x"
        );

    }
);

// prueba 6: rechazo combinado superior 3-1s

ejecutarPrueba(
    6,
    "Rechazo combinado superior 3-1s",
    () => {

        const resultado = evaluarCorridas([

            [102, 204, 306]

        ]);

        comprobarAlertaCombinada(
            resultado,
            "3-1s"
        );

    }
);

// prueba 7: rechazo combinado inferior 3-1s

ejecutarPrueba(
    7,
    "Rechazo combinado inferior 3-1s",
    () => {

        const resultado = evaluarCorridas([

            [98, 196, 294]

        ]);

        comprobarAlertaCombinada(
            resultado,
            "3-1s"
        );

    }
);

// prueba 8: rechazo combinado superior 12x

ejecutarPrueba(
    8,
    "Rechazo combinado superior 12x",
    () => {

        const resultado = evaluarCorridas(
            Array.from(
                { length: 4 },
                () => [101, 202, 303]
            )
        );

        comprobarAlertaCombinada(
            resultado,
            "12x"
        );

        comprobarAusenciaCombinada(
            resultado,
            "3-1s"
        );

    }
);

// prueba 9: rechazo combinado inferior 12x

ejecutarPrueba(
    9,
    "Rechazo combinado inferior 12x",
    () => {

        const resultado = evaluarCorridas(
            Array.from(
                { length: 4 },
                () => [99, 198, 297]
            )
        );

        comprobarAlertaCombinada(
            resultado,
            "12x"
        );

    }
);

// prueba 10: interrupcion estadistica de una secuencia

ejecutarPrueba(
    10,
    "Interrupcion de secuencia combinada",
    () => {

        const resultado = evaluarCorridas([

            [102, 204],

            [100, 204]

        ]);

        comprobarAusenciaCombinada(
            resultado,
            "4-1s"
        );

        assert.equal(
            resultado.totalAlertas,
            0
        );

        assert.equal(
            resultado.tieneRechazos,
            false
        );

    }
);

// prueba 11: historial combinado insuficiente

ejecutarPrueba(
    11,
    "Historial combinado insuficiente",
    () => {

        const resultado = evaluarCorridas([

            [100, 200]

        ]);

        assert.equal(
            resultado.evaluacionCompleta,
            false
        );

        assert.equal(
            resultado.estado,
            "evaluacion_parcial"
        );

        assert.equal(
            resultado.totalAlertas,
            0
        );

        assert.ok(
            resultado.totalEvaluacionesPendientes > 0
        );

        assert.ok(
            resultado.reglasPendientes.includes("4-1s")
        );

        assert.ok(
            resultado.reglasPendientes.includes("10x")
        );

    }
);

// prueba 12: evitar repetir un rechazo anterior

ejecutarPrueba(
    12,
    "No repetir rechazos combinados anteriores",
    () => {

        const resultado = evaluarCorridas([

            [102, 204],

            [102, 204],

            [100, 200]

        ]);

        comprobarAusenciaCombinada(
            resultado,
            "4-1s"
        );

        assert.equal(
            resultado.totalAlertas,
            0
        );

        assert.equal(
            resultado.tieneRechazos,
            false
        );

    }
);

// calcular el resumen final

const totalPruebas = 12;

const pruebasExitosas = resultados.filter(
    resultado => resultado.estado === "correcto"
).length;

const pruebasFallidas = resultados.filter(
    resultado => resultado.estado === "fallido"
).length;

const pruebasNoEjecutadas =
    totalPruebas - resultados.length;

const porcentajeExitoso =
    (pruebasExitosas / totalPruebas) * 100;

const pruebaExitosa =
    pruebasExitosas === totalPruebas &&
    pruebasFallidas === 0 &&
    pruebasNoEjecutadas === 0;

// mostrar el resumen final

console.log(
    "\nRESUMEN FINAL DEL BLOQUE C DE INTEGRACION"
);

console.log({

    totalPruebas,

    pruebasExitosas,

    pruebasFallidas,

    pruebasNoEjecutadas,

    porcentajeExitoso,

    pruebaExitosa

});

// mostrar los errores encontrados

if (pruebasFallidas > 0) {

    console.log(
        "\nDETALLE DE ERRORES"
    );

    console.table(
        resultados.filter(
            resultado => resultado.estado === "fallido"
        )
    );

}

// establecer el codigo de salida

process.exitCode = pruebaExitosa ? 0 : 1;