const assert = require("node:assert/strict");

const mongoose = require("mongoose");

const {
    evaluarWestgardAutomatico
} = require("../utils/westgard");

const {
    calcularZScoreDecimal
} = require("../utils/precisionEstadistica");

// preparar los resultados de las pruebas

const resultados = [];

// generar identificadores ficticios

function generarId() {
    return new mongoose.Types.ObjectId().toString();
}

// crear un historial integrado de un nivel

function crearHistorialIntegrado(valores) {

    const prueba = "Glucosa Prueba Integracion Westgard B";

    const lote = "LOTE-INTEGRACION-B";

    const equipo = "Analizador Temporal";

    const nivelControl = "Nivel 1";

    const mediaObjetivo = 100;

    const desviacionEstandarObjetivo = 2;

    const parametroId = generarId();

    const corridaIdActual = generarId();

    const fechaCorrida = "2026-11-26";

    // preparar las mediciones historicas y actuales

    const medicionesIndividuales = valores.map(
        (valor, indice) => {

            const esCorridaActual =
                indice === valores.length - 1;

            const fecha = new Date(
                `${fechaCorrida}T12:00:00.000Z`
            );

            fecha.setUTCDate(
                fecha.getUTCDate() -
                (valores.length - 1 - indice)
            );

            const zScore = calcularZScoreDecimal(
                valor,
                mediaObjetivo,
                desviacionEstandarObjetivo
            ).toNumber();

            return {

                medicionId: generarId(),

                corridaId: esCorridaActual
                    ? corridaIdActual
                    : generarId(),

                prueba,

                nivelControl,

                lote,

                equipo,

                fecha: fecha.toISOString(),

                valor,

                parametroId,

                versionParametros: parametroId,

                version: 1,

                mediaObjetivo,

                desviacionEstandarObjetivo,

                zScore,

                tipoMedicion: "seguimiento",

                esCorridaActual

            };

        }
    );

    // obtener exclusivamente la medicion actual

    const medicionesIntracorrida = structuredClone(
        medicionesIndividuales.filter(
            medicion => medicion.esCorridaActual
        )
    );

    // devolver el historial integrado ficticio

    return {

        metodo: "Integracion de historiales de Westgard",

        historialIntegrado: true,

        corridaIdActual,

        prueba,

        lote,

        equipo,

        fechaCorrida,

        totalNiveles: 1,

        nivelesControl: [nivelControl],

        aplicaEvaluacionCombinada: false,

        totalMedicionesActuales: 1,

        totalMedicionesHistoricasIndividuales:
            valores.length - 1,

        totalMedicionesHistoricasCombinadas: 0,

        totalMedicionesIndividuales:
            medicionesIndividuales.length,

        totalMedicionesCombinadas: 0,

        interrupcionesIndividuales: [],

        interrupcionCombinada: null,

        ventanasCombinadas: [],

        medicionesIntracorrida,

        medicionesIndividuales,

        medicionesCombinadas: []

    };

}

// evaluar un historial ficticio

function evaluarValores(valores) {

    const historialIntegrado =
        crearHistorialIntegrado(valores);

    const resultado = evaluarWestgardAutomatico({

        historialIntegrado

    });

    // comprobar la identidad de la corrida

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

    // comprobar las cantidades de mediciones

    assert.equal(
        resultado.totalNiveles,
        1
    );

    assert.equal(
        resultado.totalMediciones,
        1
    );

    assert.equal(
        resultado.medicionesEvaluadas.length,
        1
    );

    assert.equal(
        resultado.totalMedicionesHistoricas,
        valores.length
    );

    assert.equal(
        resultado.totalCorridasHistoricas,
        valores.length
    );

    // comprobar que la evaluacion combinada no aplica

    assert.equal(
        resultado.evaluacionCombinada.estado,
        "no_aplica"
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

// comprobar una alerta historica individual

function comprobarAlertaHistorica(resultado, regla) {

    const alerta = resultado.alertas.find(
        elemento =>
            elemento.regla === regla &&
            elemento.tipo === "rechazo" &&
            elemento.origen === "historico_por_nivel"
    );

    assert.ok(
        alerta,
        `no se encontro la alerta historica ${regla}`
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

// comprobar la ausencia de una regla

function comprobarAusenciaRegla(resultado, regla) {

    const existeAlerta = resultado.alertas.some(
        alerta => alerta.regla === regla
    );

    assert.equal(
        existeAlerta,
        false,
        `no debe detectarse la regla ${regla}`
    );

}

// ejecutar una prueba independiente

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

// iniciar las pruebas

console.log(
    "\nINICIO DEL BLOQUE B DE INTEGRACION WESTGARD\n"
);

// prueba 1: historial sin desviaciones

ejecutarPrueba(
    1,
    "Historial sin desviaciones",
    () => {

        const resultado = evaluarValores([
            100, 100, 100
        ]);

        assert.equal(
            resultado.totalAlertas,
            0
        );

        assert.equal(
            resultado.tieneRechazos,
            false
        );

        assert.equal(
            resultado.estado,
            "evaluacion_parcial"
        );

    }
);

// prueba 2: rechazo historico superior 2-2s

ejecutarPrueba(
    2,
    "Rechazo historico superior 2-2s",
    () => {

        const resultado = evaluarValores([
            104, 104
        ]);

        const alerta = comprobarAlertaHistorica(
            resultado,
            "2-2s"
        );

        assert.equal(
            alerta.lado,
            "superior"
        );

    }
);

// prueba 3: rechazo historico inferior 2-2s

ejecutarPrueba(
    3,
    "Rechazo historico inferior 2-2s",
    () => {

        const resultado = evaluarValores([
            96, 96
        ]);

        const alerta = comprobarAlertaHistorica(
            resultado,
            "2-2s"
        );

        assert.equal(
            alerta.lado,
            "inferior"
        );

    }
);

// prueba 4: rechazo historico superior 4-1s

ejecutarPrueba(
    4,
    "Rechazo historico superior 4-1s",
    () => {

        const resultado = evaluarValores([
            102, 102, 102, 102
        ]);

        comprobarAlertaHistorica(
            resultado,
            "4-1s"
        );

        comprobarAusenciaRegla(
            resultado,
            "2-2s"
        );

    }
);

// prueba 5: rechazo historico inferior 4-1s

ejecutarPrueba(
    5,
    "Rechazo historico inferior 4-1s",
    () => {

        const resultado = evaluarValores([
            98, 98, 98, 98
        ]);

        comprobarAlertaHistorica(
            resultado,
            "4-1s"
        );

        comprobarAusenciaRegla(
            resultado,
            "2-2s"
        );

    }
);

// prueba 6: rechazo historico superior 10x

ejecutarPrueba(
    6,
    "Rechazo historico superior 10x",
    () => {

        const resultado = evaluarValores(
            Array(10).fill(101)
        );

        comprobarAlertaHistorica(
            resultado,
            "10x"
        );

        comprobarAusenciaRegla(
            resultado,
            "4-1s"
        );

        assert.equal(
            resultado.evaluacionCompleta,
            true
        );

        assert.equal(
            resultado.totalEvaluacionesPendientes,
            0
        );

    }
);

// prueba 7: rechazo historico inferior 10x

ejecutarPrueba(
    7,
    "Rechazo historico inferior 10x",
    () => {

        const resultado = evaluarValores(
            Array(10).fill(99)
        );

        comprobarAlertaHistorica(
            resultado,
            "10x"
        );

        comprobarAusenciaRegla(
            resultado,
            "4-1s"
        );

        assert.equal(
            resultado.evaluacionCompleta,
            true
        );

    }
);

// prueba 8: interrupcion de una secuencia

ejecutarPrueba(
    8,
    "Interrupcion de secuencia historica",
    () => {

        const resultado = evaluarValores([
            102, 102, 100, 102
        ]);

        comprobarAusenciaRegla(
            resultado,
            "4-1s"
        );

        assert.ok(
            resultado.reglasEvaluadas.includes("4-1s")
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

// prueba 9: historial insuficiente

ejecutarPrueba(
    9,
    "Historial insuficiente para evaluar reglas",
    () => {

        const resultado = evaluarValores([100]);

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

        assert.equal(
            resultado.totalEvaluacionesPendientes,
            3
        );

        for (const regla of [
            "2-2s",
            "4-1s",
            "10x"
        ]) {

            assert.ok(
                resultado.reglasPendientes.includes(regla)
            );

        }

    }
);

// prueba 10: evitar repetir un rechazo anterior

ejecutarPrueba(
    10,
    "No repetir rechazos de corridas anteriores",
    () => {

        const resultado = evaluarValores([
            104, 104, 100
        ]);

        comprobarAusenciaRegla(
            resultado,
            "2-2s"
        );

        assert.ok(
            resultado.reglasEvaluadas.includes("2-2s")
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

const totalPruebas = 10;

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
    "\nRESUMEN FINAL DEL BLOQUE B DE INTEGRACION"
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
        resultados
            .filter(
                resultado => resultado.estado === "fallido"
            )
            .map(resultado => ({

                prueba: resultado.prueba,

                nombre: resultado.nombre,

                error: resultado.error

            }))
    );

}

// establecer el codigo de salida

process.exitCode = pruebaExitosa ? 0 : 1;