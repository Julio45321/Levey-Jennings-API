const assert = require("node:assert/strict");

const mongoose = require("mongoose");

const {
    calcularZScoreDecimal
} = require("../utils/precisionEstadistica");

const {
    prepararHistorialCombinadoWestgard,
    integrarHistorialesWestgard
} = require("../utils/historialWestgard");

const {
    evaluarWestgardAutomatico
} = require("../utils/westgard");

// almacenar los resultados de las pruebas

const resultados = [];

// generar identificadores ficticios

function generarId() {

    return new mongoose.Types.ObjectId().toString();

}

// preparar un escenario base de dos niveles

function crearEscenario() {

    const identidad = {

        prueba: "Glucosa Prueba Integracion Westgard D",

        lote: "LOTE-INTEGRACION-D",

        equipo: "Analizador Temporal",

        fechaCorrida: "2026-11-26",

        totalNiveles: 2,

        nivelesControl: ["Nivel 1", "Nivel 2"]

    };

    const corridaIdActual = generarId();

    const corridaIdHistorica = generarId();

    const parametros = [

        {

            nivelControl: "Nivel 1",

            parametroId: generarId(),

            media: 100,

            desviacionEstandar: 2

        },

        {

            nivelControl: "Nivel 2",

            parametroId: generarId(),

            media: 200,

            desviacionEstandar: 4

        }

    ];

    // generar las mediciones de una corrida

    function crearMediciones(
        corridaId,
        fecha,
        esCorridaActual
    ) {

        return parametros.map(parametro => {

            const valor =
                parametro.media +
                parametro.desviacionEstandar;

            return {

                medicionId: generarId(),

                corridaId,

                prueba: identidad.prueba,

                lote: identidad.lote,

                equipo: identidad.equipo,

                nivelControl: parametro.nivelControl,

                fecha,

                valor,

                parametroId: parametro.parametroId,

                versionParametros: parametro.parametroId,

                version: 1,

                mediaObjetivo: parametro.media,

                desviacionEstandarObjetivo:
                    parametro.desviacionEstandar,

                zScore: calcularZScoreDecimal(

                    valor,

                    parametro.media,

                    parametro.desviacionEstandar

                ).toNumber(),

                tipoMedicion: "seguimiento",

                tipoCorrida: "seguimiento",

                esCorridaActual

            };

        });

    }

    // preparar las mediciones actuales

    const medicionesActualesPreparadas = {

        ...identidad,

        medicionesActualesPreparadas: true,

        corridaId: corridaIdActual,

        mediciones: crearMediciones(

            corridaIdActual,

            "2026-11-26T12:00:00.000Z",

            true

        )

    };

    // preparar las mediciones historicas

    const continuidadMultinivel = {

        ...identidad,

        continuidadVerificada: true,

        interrupciones: [],

        mediciones: crearMediciones(

            corridaIdHistorica,

            "2026-11-25T12:00:00.000Z",

            false

        )

    };

    // preparar la cronologia de corridas

    const cronologia = {

        cronologiaRecuperada: true,

        prueba: identidad.prueba,

        equipo: identidad.equipo,

        fechaCorridaActual: identidad.fechaCorrida,

        ordenEntreCorridasDeterminado: true,

        corridas: [

            {

                _id: corridaIdHistorica,

                prueba: identidad.prueba,

                lote: identidad.lote,

                equipo: identidad.equipo,

                fechaCorrida: new Date(
                    "2026-11-25T12:00:00.000Z"
                ),

                tipoCorrida: "seguimiento",

                medicionesPorNivel: 1,

                N: 2,

                niveles: [

                    {

                        nombre: "Nivel 1",

                        tipoMedicion: "seguimiento"

                    },

                    {

                        nombre: "Nivel 2",

                        tipoMedicion: "seguimiento"

                    }

                ]

            }

        ]

    };

    return {

        medicionesActualesPreparadas,

        continuidadMultinivel,

        cronologia

    };

}

// preparar el historial combinado

function prepararCombinado(escenario) {

    return prepararHistorialCombinadoWestgard({

        continuidadMultinivel:
            escenario.continuidadMultinivel,

        cronologia:
            escenario.cronologia

    });

}

// integrar los historiales preparados

function integrarEscenario(escenario) {

    const historialCombinado =
        prepararCombinado(escenario);

    return integrarHistorialesWestgard({

        medicionesActualesPreparadas:
            escenario.medicionesActualesPreparadas,

        continuidadMultinivel:
            escenario.continuidadMultinivel,

        historialCombinado

    });

}

// comprobar una interrupcion del historial combinado

function comprobarInterrupcion(escenario, motivo) {

    const historial = prepararCombinado(escenario);

    assert.equal(
        historial.historialCombinadoPreparado,
        true
    );

    assert.equal(
        historial.tieneInterrupcion,
        true
    );

    assert.ok(
        historial.interrupcion
    );

    assert.equal(
        historial.interrupcion.motivo,
        motivo
    );

    assert.equal(
        historial.totalCorridasCompatibles,
        0
    );

    assert.equal(
        historial.totalMedicionesHistoricas,
        0
    );

    assert.equal(
        historial.mediciones.length,
        0
    );

    const ventana = historial.ventanas.find(

        elemento => elemento.regla === "4-1s"

    );

    assert.ok(ventana);

    assert.equal(
        ventana.historialSuficiente,
        false
    );

    assert.equal(
        ventana.estado,
        "historial_insuficiente"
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

// iniciar las pruebas del bloque d

console.log(
    "\nINICIO DEL BLOQUE D DE INTEGRACION WESTGARD\n"
);

// prueba 1: cambio de lote

ejecutarPrueba(
    1,
    "Interrupcion por cambio de lote",
    () => {

        const escenario = crearEscenario();

        escenario.cronologia.corridas[0].lote =
            "LOTE-ANTERIOR";

        comprobarInterrupcion(

            escenario,

            "cambio_de_lote"

        );

    }
);

// prueba 2: cambio de version de parametros

ejecutarPrueba(
    2,
    "Rechazo por version de parametros incompatible",
    () => {

        const escenario = crearEscenario();

        escenario.continuidadMultinivel
            .mediciones[0].version = 2;

        assert.throws(

            () => integrarEscenario(escenario),

            /Los parametros historicos/

        );

    }
);

// prueba 3: cambio de media objetivo

ejecutarPrueba(
    3,
    "Rechazo por media objetivo incompatible",
    () => {

        const escenario = crearEscenario();

        escenario.continuidadMultinivel
            .mediciones[0].mediaObjetivo = 105;

        assert.throws(

            () => integrarEscenario(escenario),

            /Los parametros historicos/

        );

    }
);

// prueba 4: cambio de desviacion estandar

ejecutarPrueba(
    4,
    "Rechazo por desviacion estandar incompatible",
    () => {

        const escenario = crearEscenario();

        escenario.continuidadMultinivel
            .mediciones[0]
            .desviacionEstandarObjetivo = 3;

        assert.throws(

            () => integrarEscenario(escenario),

            /Los parametros historicos/

        );

    }
);

// prueba 5: cambio de equipo

ejecutarPrueba(
    5,
    "Rechazo por equipo incompatible",
    () => {

        const escenario = crearEscenario();

        escenario.continuidadMultinivel
            .mediciones[0].equipo =
                "Analizador Diferente";

        assert.throws(

            () => integrarEscenario(escenario),

            /El campo historico equipo no coincide/

        );

    }
);

// prueba 6: cambio de analito

ejecutarPrueba(
    6,
    "Rechazo por analito incompatible",
    () => {

        const escenario = crearEscenario();

        escenario.continuidadMultinivel
            .mediciones[0].prueba =
                "Trigliceridos";

        assert.throws(

            () => integrarEscenario(escenario),

            /El campo historico prueba no coincide/

        );

    }
);

// prueba 7: cambio de cantidad de niveles

ejecutarPrueba(
    7,
    "Interrupcion por configuracion de niveles incompatible",
    () => {

        const escenario = crearEscenario();

        const corrida =
            escenario.cronologia.corridas[0];

        corrida.niveles.pop();

        corrida.N = 1;

        comprobarInterrupcion(

            escenario,

            "configuracion_incompatible"

        );

    }
);

// prueba 8: corrida historica incompleta

ejecutarPrueba(
    8,
    "Interrupcion por mediciones historicas incompletas",
    () => {

        const escenario = crearEscenario();

        escenario.continuidadMultinivel
            .mediciones.pop();

        comprobarInterrupcion(

            escenario,

            "mediciones_compatibles_incompletas"

        );

    }
);

// prueba 9: identificadores de mediciones duplicados

ejecutarPrueba(
    9,
    "Rechazo por mediciones duplicadas",
    () => {

        const escenario = crearEscenario();

        const mediciones =
            escenario.continuidadMultinivel.mediciones;

        mediciones[1].medicionId =
            mediciones[0].medicionId;

        assert.throws(

            () => integrarEscenario(escenario),

            /medicion invalida o duplicada|medicion incompatible/

        );

    }
);

// prueba 10: corrida historica de etapa incompatible

ejecutarPrueba(
    10,
    "Interrupcion por tipo de corrida incompatible",
    () => {

        const escenario = crearEscenario();

        escenario.cronologia.corridas[0]
            .tipoCorrida = "establecimiento";

        comprobarInterrupcion(

            escenario,

            "tipo_corrida_incompatible"

        );

    }
);

// prueba 11: escenario compatible sin interrupciones

ejecutarPrueba(
    11,
    "Integracion correcta de corridas compatibles",
    () => {

        const escenario = crearEscenario();

        const historial = prepararCombinado(escenario);

        assert.equal(
            historial.tieneInterrupcion,
            false
        );

        assert.equal(
            historial.totalCorridasCompatibles,
            1
        );

        assert.equal(
            historial.totalMedicionesHistoricas,
            2
        );

        const integrado = integrarEscenario(escenario);

        assert.equal(
            integrado.historialIntegrado,
            true
        );

        assert.equal(
            integrado.totalMedicionesActuales,
            2
        );

        assert.equal(
            integrado.totalMedicionesCombinadas,
            4
        );

        const resultado = evaluarWestgardAutomatico({

            historialIntegrado: integrado

        });

        assert.ok(

            resultado.alertas.some(

                alerta =>
                    alerta.regla === "4-1s" &&
                    alerta.tipo === "rechazo" &&
                    alerta.origen === "combinado"

            )

        );

    }
);

// prueba 12: evitar un rechazo combinado despues de una interrupcion

ejecutarPrueba(
    12,
    "No generar rechazo combinado despues de un cambio de lote",
    () => {

        const escenario = crearEscenario();

        escenario.cronologia.corridas[0].lote =
            "LOTE-ANTERIOR";

        // simular la exclusion previa del historial individual incompatible

        escenario.continuidadMultinivel.mediciones = [];

        const integrado = integrarEscenario(escenario);

        assert.equal(
            integrado.totalMedicionesHistoricasCombinadas,
            0
        );

        assert.equal(
            integrado.totalMedicionesCombinadas,
            2
        );

        const resultado = evaluarWestgardAutomatico({

            historialIntegrado: integrado

        });

        assert.equal(

            resultado.alertas.some(

                alerta =>
                    alerta.regla === "4-1s" &&
                    alerta.origen === "combinado"

            ),

            false

        );

        assert.equal(
            resultado.tieneRechazos,
            false
        );

        assert.equal(
            resultado.totalAlertas,
            0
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
    "\nRESUMEN FINAL DEL BLOQUE D DE INTEGRACION"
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