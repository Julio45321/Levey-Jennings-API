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


// crear un historial integrado sin mediciones historicas

function crearHistorialIntegrado(valores) {

    const corridaIdActual =
        new mongoose.Types.ObjectId().toString();

    const prueba =
        "Glucosa Prueba Integracion Westgard A";

    const lote =
        "LOTE-INTEGRACION-A";

    const equipo =
        "Analizador Temporal";

    const fechaCorrida =
        "2026-11-26";

    const totalNiveles =
        valores.length;


    // preparar las mediciones actuales

    const medicionesIntracorrida =
        valores.map((valor, indice) => {

            const numeroNivel =
                indice + 1;

            const mediaObjetivo =
                numeroNivel * 100;

            const desviacionEstandarObjetivo =
                numeroNivel * 2;

            const parametroId =
                new mongoose.Types.ObjectId()
                    .toString();

            const medicionId =
                new mongoose.Types.ObjectId()
                    .toString();

            const zScore =
                calcularZScoreDecimal(

                    valor,

                    mediaObjetivo,

                    desviacionEstandarObjetivo

                ).toNumber();

            return {

                medicionId,

                corridaId:
                    corridaIdActual,

                prueba,

                nivelControl:
                    `Nivel ${numeroNivel}`,

                lote,

                equipo,

                fecha:
                    `${fechaCorrida}T12:00:00.000Z`,

                valor,

                parametroId,

                versionParametros:
                    parametroId,

                version: 1,

                mediaObjetivo,

                desviacionEstandarObjetivo,

                zScore,

                tipoMedicion:
                    "seguimiento",

                esCorridaActual:
                    true

            };

        });


    // determinar si aplica la evaluacion combinada

    const aplicaEvaluacionCombinada =
        totalNiveles > 1;


    // preparar las mediciones individuales

    const medicionesIndividuales =
        structuredClone(
            medicionesIntracorrida
        );


    // preparar las mediciones combinadas

    const medicionesCombinadas =
        aplicaEvaluacionCombinada

            ? structuredClone(
                medicionesIntracorrida
            )

            : [];


    // devolver el historial integrado ficticio

    return {

        metodo:
            "Integracion de historiales de Westgard",

        historialIntegrado:
            true,

        corridaIdActual,

        prueba,

        lote,

        equipo,

        fechaCorrida,

        totalNiveles,

        nivelesControl:
            medicionesIntracorrida.map(

                medicion =>
                    medicion.nivelControl

            ),

        aplicaEvaluacionCombinada,

        totalMedicionesActuales:
            medicionesIntracorrida.length,

        totalMedicionesHistoricasIndividuales:
            0,

        totalMedicionesHistoricasCombinadas:
            0,

        totalMedicionesIndividuales:
            medicionesIndividuales.length,

        totalMedicionesCombinadas:
            medicionesCombinadas.length,

        interrupcionesIndividuales:
            [],

        interrupcionCombinada:
            null,

        ventanasCombinadas:
            [],

        medicionesIntracorrida,

        medicionesIndividuales,

        medicionesCombinadas

    };

}


// evaluar un conjunto de valores ficticios

function evaluarValores(valores) {

    const historialIntegrado =
        crearHistorialIntegrado(
            valores
        );

    const resultado =
        evaluarWestgardAutomatico({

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


    // comprobar la cantidad de niveles

    assert.equal(

        resultado.totalNiveles,

        valores.length

    );


    // comprobar la cantidad de mediciones

    assert.equal(

        resultado.totalMediciones,

        valores.length

    );

    assert.equal(

        resultado.medicionesEvaluadas.length,

        valores.length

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


    // comprobar que existan evaluaciones pendientes

    assert.equal(

        resultado.evaluacionCompleta,

        false

    );

    assert.ok(

        resultado.totalEvaluacionesPendientes > 0,

        "deben existir reglas pendientes sin historial"

    );


    // devolver el resultado de la evaluacion

    return resultado;

}


// comprobar una alerta especifica

function comprobarAlerta({

    resultado,

    regla,

    tipo,

    origen

}) {

    const alerta =
        resultado.alertas.find(

            elemento =>

                elemento.regla === regla &&

                elemento.tipo === tipo &&

                elemento.origen === origen

        );

    assert.ok(

        alerta,

        `no se encontro la alerta ${regla} de origen ${origen}`

    );

    assert.ok(

        resultado.reglasDetectadas.includes(
            regla
        )

    );

    assert.ok(

        resultado.reglasEvaluadas.includes(
            regla
        )

    );

    return alerta;

}


// ejecutar una prueba independiente

function ejecutarPrueba(

    numero,

    nombre,

    funcion

) {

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

        console.error(
            error.stack
        );

    }

}


// iniciar las pruebas

console.log(
    "\nINICIO DEL BLOQUE A DE INTEGRACION WESTGARD\n"
);


// prueba 1: medicion ubicada en la media

ejecutarPrueba(

    1,

    "Medicion en la media objetivo",

    () => {

        const resultado =
            evaluarValores([100]);

        assert.equal(

            resultado.estado,

            "evaluacion_parcial"

        );

        assert.equal(

            resultado.totalAlertas,

            0

        );

        assert.equal(

            resultado.tieneRechazos,

            false

        );

        assert.equal(

            resultado.tieneAdvertencias,

            false

        );

        assert.equal(

            resultado.evaluacionCombinada.estado,

            "no_aplica"

        );

    }

);


// prueba 2: advertencia superior

ejecutarPrueba(

    2,

    "Advertencia superior 1-2s",

    () => {

        const resultado =
            evaluarValores([104]);

        comprobarAlerta({

            resultado,

            regla: "1-2s",

            tipo: "advertencia",

            origen: "intracorrida"

        });

        assert.equal(

            resultado.estado,

            "advertencia"

        );

        assert.equal(

            resultado.tieneRechazos,

            false

        );

    }

);


// prueba 3: advertencia inferior

ejecutarPrueba(

    3,

    "Advertencia inferior 1-2s",

    () => {

        const resultado =
            evaluarValores([96]);

        comprobarAlerta({

            resultado,

            regla: "1-2s",

            tipo: "advertencia",

            origen: "intracorrida"

        });

        assert.equal(

            resultado.estado,

            "advertencia"

        );

        assert.equal(

            resultado.tieneRechazos,

            false

        );

    }

);


// prueba 4: rechazo superior

ejecutarPrueba(

    4,

    "Rechazo superior 1-3s",

    () => {

        const resultado =
            evaluarValores([106]);

        comprobarAlerta({

            resultado,

            regla: "1-3s",

            tipo: "rechazo",

            origen: "intracorrida"

        });

        assert.equal(

            resultado.estado,

            "rechazo"

        );

        assert.equal(

            resultado.tieneRechazos,

            true

        );

    }

);


// prueba 5: rechazo inferior

ejecutarPrueba(

    5,

    "Rechazo inferior 1-3s",

    () => {

        const resultado =
            evaluarValores([94]);

        comprobarAlerta({

            resultado,

            regla: "1-3s",

            tipo: "rechazo",

            origen: "intracorrida"

        });

        assert.equal(

            resultado.estado,

            "rechazo"

        );

        assert.equal(

            resultado.tieneRechazos,

            true

        );

    }

);


// prueba 6: rechazo sistematico superior

ejecutarPrueba(

    6,

    "Rechazo superior 2-2s",

    () => {

        const resultado =
            evaluarValores([104, 208]);

        comprobarAlerta({

            resultado,

            regla: "2-2s",

            tipo: "rechazo",

            origen: "intracorrida"

        });

        assert.equal(

            resultado.estado,

            "rechazo"

        );

    }

);


// prueba 7: rechazo sistematico inferior

ejecutarPrueba(

    7,

    "Rechazo inferior 2-2s",

    () => {

        const resultado =
            evaluarValores([96, 192]);

        comprobarAlerta({

            resultado,

            regla: "2-2s",

            tipo: "rechazo",

            origen: "intracorrida"

        });

        assert.equal(

            resultado.estado,

            "rechazo"

        );

    }

);


// prueba 8: rechazo por error aleatorio

ejecutarPrueba(

    8,

    "Rechazo R-4s",

    () => {

        const resultado =
            evaluarValores([104, 192]);

        comprobarAlerta({

            resultado,

            regla: "R-4s",

            tipo: "rechazo",

            origen: "intracorrida"

        });

        assert.equal(

            resultado.estado,

            "rechazo"

        );

    }

);


// prueba 9: rechazo con tres niveles

ejecutarPrueba(

    9,

    "Rechazo 2de3-2s",

    () => {

        const resultado =
            evaluarValores([104, 208, 300]);

        comprobarAlerta({

            resultado,

            regla: "2de3-2s",

            tipo: "rechazo",

            origen: "intracorrida"

        });

        assert.equal(

            resultado.estado,

            "rechazo"

        );

    }

);


// prueba 10: evaluacion combinada actual

ejecutarPrueba(

    10,

    "Rechazo combinado 3-1s",

    () => {

        const resultado =
            evaluarValores([102, 204, 306]);

        comprobarAlerta({

            resultado,

            regla: "3-1s",

            tipo: "rechazo",

            origen: "combinado"

        });

        assert.equal(

            resultado.estado,

            "rechazo"

        );

    }

);


// calcular el resumen final

const totalPruebas = 10;

const pruebasExitosas =
    resultados.filter(

        resultado =>
            resultado.estado === "correcto"

    ).length;

const pruebasFallidas =
    resultados.filter(

        resultado =>
            resultado.estado === "fallido"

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
    "\nRESUMEN FINAL DEL BLOQUE A DE INTEGRACION"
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

                resultado =>
                    resultado.estado === "fallido"

            )

            .map(resultado => ({

                prueba:
                    resultado.prueba,

                nombre:
                    resultado.nombre,

                error:
                    resultado.error

            }))

    );

}


// establecer el codigo de salida

process.exitCode =
    pruebaExitosa ? 0 : 1;