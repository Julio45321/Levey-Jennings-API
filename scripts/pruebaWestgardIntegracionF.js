const assert = require("node:assert/strict");

const mongoose = require("mongoose");

const {
    verificarContinuidadPorNivelWestgard,
    verificarContinuidadMultinivelWestgard,
    prepararHistorialCombinadoWestgard,
    prepararMedicionesActualesWestgard,
    integrarHistorialesWestgard
} = require("../utils/historialWestgard");

const {
    evaluarWestgardAutomatico
} = require("../utils/westgard");

const resultados = [];

// generar identificadores ficticios

function generarId() {

    return new mongoose.Types.ObjectId().toString();

}

// crear un escenario historico ficticio

function crearEscenario(
    totalNiveles = 2,
    totalCorridas = 3
) {

    const identidad = {

        prueba: "Glucosa Prueba Integracion Westgard F",

        lote: "LOTE-INTEGRACION-F",

        equipo: "Analizador Temporal",

        fechaCorrida: "2026-11-26"

    };

    const parametrosPorNivel = Array.from(

        { length: totalNiveles },

        (_, indice) => ({

            prueba: identidad.prueba,

            lote: identidad.lote,

            equipo: identidad.equipo,

            nivelControl: `Nivel ${indice + 1}`,

            parametroId: generarId(),

            version: 1,

            media: (indice + 1) * 100,

            desviacionEstandar: (indice + 1) * 2,

            estado: "validado",

            activo: true,

            fechaActivacion: new Date(
                "2026-11-01T12:00:00.000Z"
            )

        })

    );

    const historialesPorNivel =
        parametrosPorNivel.map(parametro => ({

            ...identidad,

            historialPreparado: true,

            nivelControl: parametro.nivelControl,

            parametroId: parametro.parametroId,

            version: parametro.version,

            limiteSolicitado: 9,

            mediciones: []

        }));

    const corridas = [];

    // generar las corridas historicas

    for (let i = 0; i < totalCorridas; i++) {

        const corridaId = generarId();

        const fecha = new Date(
            `${identidad.fechaCorrida}T12:00:00.000Z`
        );

        fecha.setUTCDate(

            fecha.getUTCDate() -
            (totalCorridas - i)

        );

        corridas.push({

            _id: corridaId,

            prueba: identidad.prueba,

            lote: identidad.lote,

            equipo: identidad.equipo,

            fechaCorrida: fecha,

            tipoCorrida: "seguimiento",

            medicionesPorNivel: 1,

            N: totalNiveles,

            niveles: parametrosPorNivel.map(
                parametro => ({

                    nombre: parametro.nivelControl,

                    tipoMedicion: "seguimiento"

                })
            )

        });

        // generar las mediciones de cada nivel

        parametrosPorNivel.forEach(
            (parametro, indice) => {

                historialesPorNivel[indice]
                    .mediciones.push({

                        medicionId: generarId(),

                        corridaId,

                        prueba: identidad.prueba,

                        lote: identidad.lote,

                        equipo: identidad.equipo,

                        nivelControl:
                            parametro.nivelControl,

                        fecha: fecha.toISOString(),

                        valor:
                            parametro.media +
                            parametro.desviacionEstandar,

                        parametroId:
                            parametro.parametroId,

                        versionParametros:
                            parametro.parametroId,

                        version: parametro.version,

                        mediaObjetivo:
                            parametro.media,

                        desviacionEstandarObjetivo:
                            parametro.desviacionEstandar,

                        zScore: 1,

                        tipoMedicion: "seguimiento",

                        esCorridaActual: false

                    });

            }
        );

    }

    // preparar el historial multinivel recuperado

    const historialMultinivel = {

        ...identidad,

        historialRecuperado: true,

        totalNiveles,

        totalMedicionesHistoricas:
            totalCorridas * totalNiveles,

        historialesPorNivel

    };

    // preparar la cronologia recuperada

    const cronologia = {

        cronologiaRecuperada: true,

        prueba: identidad.prueba,

        equipo: identidad.equipo,

        fechaCorridaActual:
            identidad.fechaCorrida,

        ordenEntreCorridasDeterminado: true,

        corridas

    };

    // preparar las mediciones actuales originales

    const corridaIdActual = generarId();

    const medicionesActuales =
        parametrosPorNivel.map(parametro => ({

            _id: generarId(),

            corridaId: corridaIdActual,

            prueba: identidad.prueba,

            lote: identidad.lote,

            equipo: identidad.equipo,

            nivelControl:
                parametro.nivelControl,

            fecha: new Date(
                `${identidad.fechaCorrida}T12:00:00.000Z`
            ),

            valor:
                parametro.media +
                parametro.desviacionEstandar,

            tipoMedicion: "seguimiento",

            estado: "valida"

        }));

    return {

        identidad,

        historialMultinivel,

        cronologia,

        parametrosPorNivel,

        medicionesActuales,

        corridaIdActual

    };

}

// actualizar el contador de mediciones recuperadas

function actualizarContadores(escenario) {

    escenario.historialMultinivel
        .totalMedicionesHistoricas =

        escenario.historialMultinivel
            .historialesPorNivel.reduce(

                (total, historial) =>

                    total + historial.mediciones.length,

                0

            );

}

// verificar la continuidad de un nivel

function verificarNivel(escenario, indice = 0) {

    return verificarContinuidadPorNivelWestgard({

        historialPorNivel:

            escenario.historialMultinivel
                .historialesPorNivel[indice],

        cronologia:

            escenario.cronologia

    });

}

// verificar la continuidad de todos los niveles

function verificarMultinivel(escenario) {

    actualizarContadores(escenario);

    return verificarContinuidadMultinivelWestgard({

        historialMultinivel:

            escenario.historialMultinivel,

        cronologia:

            escenario.cronologia

    });

}

// integrar las funciones reales de westgard

function evaluarEscenario(escenario) {

    const continuidadMultinivel =
        verificarMultinivel(escenario);

    const historialCombinado =
        prepararHistorialCombinadoWestgard({

            continuidadMultinivel,

            cronologia: escenario.cronologia

        });

    const medicionesActualesPreparadas =
        prepararMedicionesActualesWestgard({

            medicionesActuales:
                escenario.medicionesActuales,

            parametrosPorNivel:
                escenario.parametrosPorNivel,

            corridaId:
                escenario.corridaIdActual,

            fechaCorrida:
                escenario.identidad.fechaCorrida

        });

    const historialIntegrado =
        integrarHistorialesWestgard({

            medicionesActualesPreparadas,

            continuidadMultinivel,

            historialCombinado

        });

    const resultado =
        evaluarWestgardAutomatico({

            historialIntegrado

        });

    return {

        continuidadMultinivel,

        historialCombinado,

        historialIntegrado,

        resultado

    };

}

// comprobar la continuidad de varios niveles

function comprobarContinuidad(totalNiveles) {

    const escenario =
        crearEscenario(totalNiveles, 3);

    const resultado =
        verificarMultinivel(escenario);

    assert.equal(

        resultado.continuidadVerificada,

        true

    );

    assert.equal(

        resultado.totalNiveles,

        totalNiveles

    );

    assert.equal(

        resultado.totalMedicionesContinuas,

        totalNiveles * 3

    );

    assert.equal(

        resultado.totalNivelesConInterrupcion,

        0

    );

    assert.equal(

        resultado.tieneInterrupciones,

        false

    );

    resultado.continuidadPorNivel.forEach(
        nivel => {

            assert.equal(

                nivel.totalMedicionesContinuas,

                3

            );

            assert.equal(

                nivel.tieneInterrupcion,

                false

            );

        }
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

// iniciar las pruebas del bloque f

console.log(
    "\nINICIO DEL BLOQUE F DE INTEGRACION WESTGARD\n"
);

// prueba 1: continuidad de un nivel

ejecutarPrueba(
    1,
    "Continuidad correcta de un nivel",
    () => {

        comprobarContinuidad(1);

    }
);

// prueba 2: continuidad de dos niveles

ejecutarPrueba(
    2,
    "Continuidad correcta de dos niveles",
    () => {

        comprobarContinuidad(2);

    }
);

// prueba 3: continuidad de tres niveles

ejecutarPrueba(
    3,
    "Continuidad correcta de tres niveles",
    () => {

        comprobarContinuidad(3);

    }
);

// prueba 4: interrupcion por cambio de lote

ejecutarPrueba(
    4,
    "Interrupcion por cambio de lote",
    () => {

        const escenario = crearEscenario(2, 3);

        escenario.cronologia.corridas[1].lote =
            "LOTE-ANTERIOR";

        const resultado =
            verificarNivel(escenario);

        assert.equal(

            resultado.tieneInterrupcion,

            true

        );

        assert.equal(

            resultado.interrupcion.motivo,

            "cambio_de_lote"

        );

        assert.equal(

            resultado.totalMedicionesContinuas,

            1

        );

        assert.equal(

            resultado.totalMedicionesFueraDeSecuencia,

            2

        );

    }
);

// prueba 5: ausencia de una medicion compatible

ejecutarPrueba(
    5,
    "Interrupcion por medicion compatible no recuperada",
    () => {

        const escenario = crearEscenario(2, 3);

        escenario.historialMultinivel
            .historialesPorNivel[0]
            .mediciones.splice(1, 1);

        const resultado =
            verificarNivel(escenario);

        assert.equal(

            resultado.tieneInterrupcion,

            true

        );

        assert.equal(

            resultado.interrupcion.motivo,

            "medicion_compatible_no_recuperada"

        );

        assert.equal(

            resultado.totalMedicionesContinuas,

            1

        );

        assert.equal(

            resultado.totalMedicionesFueraDeSecuencia,

            1

        );

    }
);

// prueba 6: alternancia de niveles

ejecutarPrueba(
    6,
    "Permitir alternancia de niveles sin interrumpir continuidad",
    () => {

        const escenario = crearEscenario(2, 3);

        const corrida =
            escenario.cronologia.corridas[1];

        corrida.niveles =
            corrida.niveles.filter(

                nivel => nivel.nombre !== "Nivel 1"

            );

        corrida.N = 1;

        escenario.historialMultinivel
            .historialesPorNivel[0]
            .mediciones.splice(1, 1);

        const resultado =
            verificarNivel(escenario);

        assert.equal(

            resultado.tieneInterrupcion,

            false

        );

        assert.equal(

            resultado.totalMedicionesContinuas,

            2

        );

        assert.equal(

            resultado.totalCorridasOmitidas,

            1

        );

        assert.equal(

            resultado.corridasOmitidas[0].motivo,

            "nivel_no_registrado"

        );

    }
);

// prueba 7: cambio de etapa

ejecutarPrueba(
    7,
    "Interrupcion por medicion de etapa inicial",
    () => {

        const escenario = crearEscenario(2, 3);

        const corrida =
            escenario.cronologia.corridas[1];

        corrida.tipoCorrida = "mixta";

        corrida.niveles[0].tipoMedicion =
            "inicial";

        const resultado =
            verificarNivel(escenario);

        assert.equal(

            resultado.tieneInterrupcion,

            true

        );

        assert.equal(

            resultado.interrupcion.motivo,

            "medicion_de_etapa_inicial"

        );

        assert.equal(

            resultado.totalMedicionesContinuas,

            1

        );

    }
);

// prueba 8: continuidad independiente entre niveles

ejecutarPrueba(
    8,
    "Continuidad independiente entre niveles",
    () => {

        const escenario = crearEscenario(2, 3);

        escenario.historialMultinivel
            .historialesPorNivel[0]
            .mediciones.splice(1, 1);

        const resultado =
            verificarMultinivel(escenario);

        assert.equal(

            resultado.totalNivelesConInterrupcion,

            1

        );

        assert.equal(

            resultado.continuidadPorNivel[0]
                .totalMedicionesContinuas,

            1

        );

        assert.equal(

            resultado.continuidadPorNivel[1]
                .totalMedicionesContinuas,

            3

        );

        assert.equal(

            resultado.totalMedicionesContinuas,

            4

        );

        assert.equal(

            resultado.interrupciones[0].nivelControl,

            "Nivel 1"

        );

    }
);

// prueba 9: historial vacio

ejecutarPrueba(
    9,
    "Verificacion correcta de historial vacio",
    () => {

        const escenario = crearEscenario(2, 0);

        const resultado =
            verificarMultinivel(escenario);

        assert.equal(

            resultado.continuidadVerificada,

            true

        );

        assert.equal(

            resultado.totalMedicionesContinuas,

            0

        );

        assert.equal(

            resultado.tieneInterrupciones,

            false

        );

        assert.equal(

            resultado.historialCompleto,

            false

        );

    }
);

// prueba 10: limitar la ventana historica

ejecutarPrueba(
    10,
    "Recuperar solamente la ventana historica requerida",
    () => {

        const escenario = crearEscenario(1, 5);

        const historial =
            escenario.historialMultinivel
                .historialesPorNivel[0];

        historial.limiteSolicitado = 3;

        const resultado =
            verificarNivel(escenario);

        assert.equal(

            resultado.totalMedicionesContinuas,

            3

        );

        assert.equal(

            resultado.ventanaHistoricaCompleta,

            true

        );

        assert.deepEqual(

            resultado.mediciones.map(
                medicion => medicion.medicionId
            ),

            historial.mediciones.slice(-3).map(
                medicion => medicion.medicionId
            )

        );

    }
);

// prueba 11: evitar alertas despues de una interrupcion

ejecutarPrueba(
    11,
    "No generar falso rechazo despues de cambio de lote",
    () => {

        const escenario = crearEscenario(2, 1);

        escenario.cronologia.corridas[0].lote =
            "LOTE-ANTERIOR";

        const evaluacion =
            evaluarEscenario(escenario);

        assert.equal(

            evaluacion.continuidadMultinivel
                .totalMedicionesContinuas,

            0

        );

        assert.equal(

            evaluacion.historialIntegrado
                .totalMedicionesHistoricasCombinadas,

            0

        );

        assert.equal(

            evaluacion.resultado.tieneRechazos,

            false

        );

        assert.equal(

            evaluacion.resultado.totalAlertas,

            0

        );

    }
);

// prueba 12: integracion completa con el motor

ejecutarPrueba(
    12,
    "Integracion de continuidad con evaluacion westgard",
    () => {

        const escenario = crearEscenario(2, 1);

        const evaluacion =
            evaluarEscenario(escenario);

        assert.equal(

            evaluacion.continuidadMultinivel
                .totalMedicionesContinuas,

            2

        );

        assert.equal(

            evaluacion.historialIntegrado
                .totalMedicionesCombinadas,

            4

        );

        assert.ok(

            evaluacion.resultado.alertas.some(

                alerta =>

                    alerta.regla === "4-1s" &&

                    alerta.tipo === "rechazo" &&

                    alerta.origen === "combinado"

            )

        );

    }
);

// prueba 13: cronologia sin orden determinado

ejecutarPrueba(
    13,
    "Rechazo de cronologia con orden indeterminado",
    () => {

        const escenario = crearEscenario();

        escenario.cronologia
            .ordenEntreCorridasDeterminado = false;

        assert.throws(

            () => verificarNivel(escenario),

            /corridas duplicadas/

        );

    }
);

// prueba 14: niveles duplicados en una corrida

ejecutarPrueba(
    14,
    "Rechazo de niveles duplicados en una corrida",
    () => {

        const escenario = crearEscenario();

        escenario.cronologia.corridas[2]
            .niveles[1].nombre = "Nivel 1";

        assert.throws(

            () => verificarNivel(escenario),

            /niveles duplicados/

        );

    }
);

// prueba 15: corrida sin clasificacion

ejecutarPrueba(
    15,
    "Interrupcion por corrida sin clasificacion",
    () => {

        const escenario = crearEscenario();

        escenario.cronologia.corridas[1]
            .tipoCorrida = "desconocido";

        const resultado =
            verificarNivel(escenario);

        assert.equal(

            resultado.tieneInterrupcion,

            true

        );

        assert.equal(

            resultado.interrupcion.motivo,

            "corrida_sin_clasificacion"

        );

        assert.equal(

            resultado.totalMedicionesContinuas,

            1

        );

    }
);

// prueba 16: identidad incompatible

ejecutarPrueba(
    16,
    "Rechazo de cronologia perteneciente a otro equipo",
    () => {

        const escenario = crearEscenario();

        escenario.cronologia.equipo =
            "Analizador Diferente";

        assert.throws(

            () => verificarMultinivel(escenario),

            /no corresponde a la cronologia/

        );

    }
);

// calcular el resumen final

const totalPruebas = 16;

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
    "\nRESUMEN FINAL DEL BLOQUE F DE INTEGRACION"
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