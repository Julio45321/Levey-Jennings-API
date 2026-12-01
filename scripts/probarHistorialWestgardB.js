const assert = require("node:assert/strict");

const mongoose = require("mongoose");

const {

    verificarContinuidadPorNivelWestgard,

    verificarContinuidadMultinivelWestgard

} = require("../utils/historialWestgard");

// preparar los contadores
let totalPruebas = 0;

let pruebasExitosas = 0;

let pruebasFallidas = 0;

// ejecutar una prueba individual
function ejecutarPrueba(nombre, prueba) {

    totalPruebas++;

    try {

        prueba();

        pruebasExitosas++;

        console.log(`CORRECTO: ${nombre}`);

    } catch (error) {

        pruebasFallidas++;

        console.error(`ERROR: ${nombre}`);

        console.error(error.message);
    }
}

// crear un conjunto de datos ficticios
function crearDatosPrueba(totalNiveles = 2) {

    const prueba = "Glucosa Prueba Continuidad";

    const lote = "LOTE-CONTINUIDAD-001";

    const equipo = "Analizador 01";

    const fechaCorrida = "2026-11-26";

    const corridas = [];

    const historialesPorNivel = [];

    // crear los historiales individuales
    for (let i = 1; i <= totalNiveles; i++) {

        historialesPorNivel.push({

            historialPreparado: true,

            prueba,

            lote,

            equipo,

            fechaCorrida,

            nivelControl: `Nivel ${i}`,

            parametroId:
                String(new mongoose.Types.ObjectId()),

            version: 1,

            limiteSolicitado:
                totalNiveles === 3 ? 11 : 9,

            mediciones: [],

            corridas: []

        });
    }

    // agregar una corrida historica ficticia
    function agregarCorrida(dia, opciones = {}) {

        const {

            niveles = historialesPorNivel.map(
                historial => historial.nivelControl
            ),

            loteCorrida = lote,

            tipoCorrida = "seguimiento",

            nivelesIniciales = [],

            nivelesIncompatibles = []

        } = opciones;

        const corridaId =
            new mongoose.Types.ObjectId();

        const fecha = new Date(

            `2026-11-${String(dia).padStart(2, "0")}T12:00:00Z`

        );

        const corrida = {

            _id: corridaId,

            prueba,

            lote: loteCorrida,

            equipo,

            fechaCorrida: fecha,

            tipoCorrida,

            medicionesPorNivel: 1,

            N: niveles.length,

            niveles: niveles.map(nivel => ({

                nombre: nivel,

                tipo: "normal",

                tipoMedicion:

                    tipoCorrida === "inicial" ||
                    nivelesIniciales.includes(nivel)

                        ? "inicial"
                        : "seguimiento"

            }))

        };

        corridas.push(corrida);

        // agregar solamente las mediciones compatibles
        for (const historial of historialesPorNivel) {

            const nivel = historial.nivelControl;

            if (
                !niveles.includes(nivel) ||
                loteCorrida !== lote ||
                tipoCorrida === "inicial" ||
                tipoCorrida === null ||
                nivelesIniciales.includes(nivel) ||
                nivelesIncompatibles.includes(nivel)
            ) {

                continue;
            }

            historial.mediciones.push({

                medicionId:
                    String(new mongoose.Types.ObjectId()),

                corridaId: String(corridaId),

                prueba,

                lote,

                equipo,

                nivelControl: nivel,

                fecha: fecha.toISOString(),

                valor: 102,

                parametroId: historial.parametroId,

                versionParametros:
                    historial.parametroId,

                version: historial.version,

                mediaObjetivo: 100,

                desviacionEstandarObjetivo: 2,

                zScore: 1,

                tipoMedicion: "seguimiento",

                tipoCorrida,

                esCorridaActual: false

            });

            historial.corridas.push(corrida);
        }

        return corrida;
    }

    // construir los objetos de entrada
    function obtenerDatos() {

        const totalMedicionesHistoricas =
            historialesPorNivel.reduce(

                (total, historial) =>

                    total + historial.mediciones.length,

                0

            );

        return {

            historialMultinivel: {

                historialRecuperado: true,

                prueba,

                lote,

                equipo,

                fechaCorrida,

                totalNiveles,

                totalMedicionesHistoricas,

                historialesPorNivel

            },

            cronologia: {

                cronologiaRecuperada: true,

                prueba,

                equipo,

                fechaCorridaActual: fechaCorrida,

                ordenEntreCorridasDeterminado: true,

                corridas

            }

        };
    }

    return {

        agregarCorrida,

        obtenerDatos,

        historialesPorNivel

    };
}

// ejecutar la continuidad de un nivel
function evaluarNivel(datos, indice = 0) {

    const entrada = datos.obtenerDatos();

    return verificarContinuidadPorNivelWestgard({

        historialPorNivel:
            datos.historialesPorNivel[indice],

        cronologia:
            entrada.cronologia

    });
}

console.log(
    "\nBLOQUE B: CONTINUIDAD HISTORICA\n"
);

// prueba 1
ejecutarPrueba(
    "Aceptar un historial vacio",
    () => {

        const datos = crearDatosPrueba(1);

        const resultado = evaluarNivel(datos);

        assert.equal(
            resultado.continuidadVerificada,
            true
        );

        assert.equal(
            resultado.totalMedicionesContinuas,
            0
        );

        assert.equal(
            resultado.tieneInterrupcion,
            false
        );
    }
);

// prueba 2
ejecutarPrueba(
    "Conservar tres mediciones consecutivas",
    () => {

        const datos = crearDatosPrueba(1);

        datos.agregarCorrida(23);
        datos.agregarCorrida(24);
        datos.agregarCorrida(25);

        const resultado = evaluarNivel(datos);

        assert.equal(
            resultado.totalMedicionesContinuas,
            3
        );

        assert.equal(
            resultado.tieneInterrupcion,
            false
        );
    }
);

// prueba 3
ejecutarPrueba(
    "Completar una ventana de nueve mediciones",
    () => {

        const datos = crearDatosPrueba(1);

        for (let dia = 17; dia <= 25; dia++) {

            datos.agregarCorrida(dia);
        }

        const resultado = evaluarNivel(datos);

        assert.equal(
            resultado.totalMedicionesContinuas,
            9
        );

        assert.equal(
            resultado.ventanaHistoricaCompleta,
            true
        );
    }
);

// prueba 4
ejecutarPrueba(
    "Completar una ventana de once mediciones",
    () => {

        const datos = crearDatosPrueba(3);

        for (let dia = 15; dia <= 25; dia++) {

            datos.agregarCorrida(dia);
        }

        const resultado = evaluarNivel(datos);

        assert.equal(
            resultado.totalMedicionesContinuas,
            11
        );

        assert.equal(
            resultado.ventanaHistoricaCompleta,
            true
        );
    }
);

// prueba 5
ejecutarPrueba(
    "Conservar la continuidad con dias sin registro",
    () => {

        const datos = crearDatosPrueba(1);

        datos.agregarCorrida(19);
        datos.agregarCorrida(22);
        datos.agregarCorrida(25);

        const resultado = evaluarNivel(datos);

        assert.equal(
            resultado.totalMedicionesContinuas,
            3
        );

        assert.equal(
            resultado.tieneInterrupcion,
            false
        );
    }
);

// prueba 6
ejecutarPrueba(
    "Permitir la alternancia de niveles",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(23, {

            niveles: ["Nivel 1"]

        });

        datos.agregarCorrida(24, {

            niveles: ["Nivel 2"]

        });

        datos.agregarCorrida(25, {

            niveles: ["Nivel 1"]

        });

        const resultado = evaluarNivel(datos);

        assert.equal(
            resultado.totalMedicionesContinuas,
            2
        );

        assert.equal(
            resultado.totalCorridasOmitidas,
            1
        );

        assert.equal(
            resultado.tieneInterrupcion,
            false
        );
    }
);

// prueba 7
ejecutarPrueba(
    "Interrumpir la secuencia por cambio de lote",
    () => {

        const datos = crearDatosPrueba(1);

        datos.agregarCorrida(23);

        datos.agregarCorrida(24, {

            loteCorrida: "LOTE-DIFERENTE"

        });

        datos.agregarCorrida(25);

        const resultado = evaluarNivel(datos);

        assert.equal(
            resultado.totalMedicionesContinuas,
            1
        );

        assert.equal(
            resultado.totalMedicionesFueraDeSecuencia,
            1
        );

        assert.equal(
            resultado.interrupcion.motivo,
            "cambio_de_lote"
        );
    }
);

// prueba 8
ejecutarPrueba(
    "Interrumpir la secuencia por medicion inicial",
    () => {

        const datos = crearDatosPrueba(1);

        datos.agregarCorrida(23);

        datos.agregarCorrida(24, {

            tipoCorrida: "inicial"

        });

        datos.agregarCorrida(25);

        const resultado = evaluarNivel(datos);

        assert.equal(
            resultado.totalMedicionesContinuas,
            1
        );

        assert.equal(
            resultado.interrupcion.motivo,
            "medicion_de_etapa_inicial"
        );
    }
);

// prueba 9
ejecutarPrueba(
    "Interrumpir la secuencia ante una corrida antigua",
    () => {

        const datos = crearDatosPrueba(1);

        datos.agregarCorrida(23);

        datos.agregarCorrida(24, {

            tipoCorrida: null

        });

        datos.agregarCorrida(25);

        const resultado = evaluarNivel(datos);

        assert.equal(
            resultado.totalMedicionesContinuas,
            1
        );

        assert.equal(
            resultado.interrupcion.motivo,
            "corrida_sin_clasificacion"
        );
    }
);

// prueba 10
ejecutarPrueba(
    "Interrumpir cuando falta una medicion compatible",
    () => {

        const datos = crearDatosPrueba(1);

        datos.agregarCorrida(23);

        datos.agregarCorrida(24, {

            nivelesIncompatibles: ["Nivel 1"]

        });

        datos.agregarCorrida(25);

        const resultado = evaluarNivel(datos);

        assert.equal(
            resultado.totalMedicionesContinuas,
            1
        );

        assert.equal(
            resultado.interrupcion.motivo,
            "medicion_compatible_no_recuperada"
        );
    }
);

// prueba 11
ejecutarPrueba(
    "Conservar el seguimiento dentro de una corrida mixta",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(23);

        datos.agregarCorrida(24, {

            tipoCorrida: "mixta",

            nivelesIniciales: ["Nivel 2"]

        });

        datos.agregarCorrida(25);

        const resultado = evaluarNivel(datos, 0);

        assert.equal(
            resultado.totalMedicionesContinuas,
            3
        );

        assert.equal(
            resultado.tieneInterrupcion,
            false
        );
    }
);

// prueba 12
ejecutarPrueba(
    "Interrumpir solamente el nivel inicial de una corrida mixta",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(23);

        datos.agregarCorrida(24, {

            tipoCorrida: "mixta",

            nivelesIniciales: ["Nivel 2"]

        });

        datos.agregarCorrida(25);

        const resultado = evaluarNivel(datos, 1);

        assert.equal(
            resultado.totalMedicionesContinuas,
            1
        );

        assert.equal(
            resultado.interrupcion.motivo,
            "medicion_de_etapa_inicial"
        );
    }
);

// prueba 13
ejecutarPrueba(
    "Conservar el orden cronologico ascendente",
    () => {

        const datos = crearDatosPrueba(1);

        datos.agregarCorrida(23);
        datos.agregarCorrida(24);
        datos.agregarCorrida(25);

        const resultado = evaluarNivel(datos);

        assert.deepEqual(

            resultado.mediciones.map(

                medicion =>
                    medicion.fecha.slice(0, 10)

            ),

            [
                "2026-11-23",
                "2026-11-24",
                "2026-11-25"
            ]

        );
    }
);

// prueba 14
ejecutarPrueba(
    "No modificar las mediciones originales",
    () => {

        const datos = crearDatosPrueba(1);

        datos.agregarCorrida(23);

        datos.agregarCorrida(24, {

            loteCorrida: "LOTE-DIFERENTE"

        });

        datos.agregarCorrida(25);

        const originales = JSON.stringify(

            datos.historialesPorNivel[0].mediciones

        );

        evaluarNivel(datos);

        assert.equal(

            JSON.stringify(
                datos.historialesPorNivel[0].mediciones
            ),

            originales

        );
    }
);

// prueba 15
ejecutarPrueba(
    "Rechazar una cronologia con orden indeterminado",
    () => {

        const datos = crearDatosPrueba(1);

        datos.agregarCorrida(25);

        const entrada = datos.obtenerDatos();

        entrada.cronologia
            .ordenEntreCorridasDeterminado = false;

        assert.throws(

            () => verificarContinuidadPorNivelWestgard({

                historialPorNivel:
                    datos.historialesPorNivel[0],

                cronologia:
                    entrada.cronologia

            }),

            /corridas duplicadas/

        );
    }
);

// prueba 16
ejecutarPrueba(
    "Rechazar una cronologia de otro equipo",
    () => {

        const datos = crearDatosPrueba(1);

        const entrada = datos.obtenerDatos();

        entrada.cronologia.equipo =
            "Analizador 02";

        assert.throws(

            () => verificarContinuidadPorNivelWestgard({

                historialPorNivel:
                    datos.historialesPorNivel[0],

                cronologia:
                    entrada.cronologia

            }),

            /no corresponde/

        );
    }
);

// prueba 17
ejecutarPrueba(
    "Rechazar una corrida con niveles invalidos",
    () => {

        const datos = crearDatosPrueba(1);

        const corrida = datos.agregarCorrida(25);

        corrida.niveles[0].nombre = "Nivel 4";

        assert.throws(

            () => evaluarNivel(datos),

            /niveles invalidos/

        );
    }
);

// prueba 18
ejecutarPrueba(
    "Rechazar niveles duplicados dentro de una corrida",
    () => {

        const datos = crearDatosPrueba(2);

        const corrida = datos.agregarCorrida(25);

        corrida.niveles[1].nombre = "Nivel 1";

        assert.throws(

            () => evaluarNivel(datos),

            /niveles duplicados/

        );
    }
);

// prueba 19
ejecutarPrueba(
    "Consolidar dos niveles de control",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(23);
        datos.agregarCorrida(24);
        datos.agregarCorrida(25);

        const resultado =
            verificarContinuidadMultinivelWestgard(

                datos.obtenerDatos()

            );

        assert.equal(resultado.totalNiveles, 2);

        assert.equal(
            resultado.totalMedicionesContinuas,
            6
        );

        assert.equal(
            resultado.totalNivelesConInterrupcion,
            0
        );
    }
);

// prueba 20
ejecutarPrueba(
    "Consolidar tres niveles con historial completo",
    () => {

        const datos = crearDatosPrueba(3);

        for (let dia = 15; dia <= 25; dia++) {

            datos.agregarCorrida(dia);
        }

        const resultado =
            verificarContinuidadMultinivelWestgard(

                datos.obtenerDatos()

            );

        assert.equal(resultado.totalNiveles, 3);

        assert.equal(
            resultado.totalMedicionesContinuas,
            33
        );

        assert.equal(
            resultado.totalNivelesConHistorialCompleto,
            3
        );

        assert.equal(
            resultado.historialCompleto,
            true
        );
    }
);

// prueba 21
ejecutarPrueba(
    "Identificar interrupciones independientes por nivel",
    () => {

        const datos = crearDatosPrueba(3);

        datos.agregarCorrida(23);

        datos.agregarCorrida(24, {

            nivelesIncompatibles: ["Nivel 2"]

        });

        datos.agregarCorrida(25);

        const resultado =
            verificarContinuidadMultinivelWestgard(

                datos.obtenerDatos()

            );

        assert.equal(
            resultado.totalMedicionesRecuperadas,
            8
        );

        assert.equal(
            resultado.totalMedicionesContinuas,
            7
        );

        assert.equal(
            resultado.totalMedicionesFueraDeSecuencia,
            1
        );

        assert.equal(
            resultado.totalNivelesConInterrupcion,
            1
        );

        assert.equal(
            resultado.interrupciones[0].nivelControl,
            "Nivel 2"
        );
    }
);

// prueba 22
ejecutarPrueba(
    "Rechazar historiales de niveles duplicados",
    () => {

        const datos = crearDatosPrueba(2);

        datos.historialesPorNivel[1].nivelControl =
            "Nivel 1";

        assert.throws(

            () => verificarContinuidadMultinivelWestgard(

                datos.obtenerDatos()

            ),

            /nivel de control duplicado/

        );
    }
);

// prueba 23
ejecutarPrueba(
    "Rechazar identificadores de mediciones duplicados entre niveles",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(25);

        datos.historialesPorNivel[1]
            .mediciones[0].medicionId =

                datos.historialesPorNivel[0]
                    .mediciones[0].medicionId;

        assert.throws(

            () => verificarContinuidadMultinivelWestgard(

                datos.obtenerDatos()

            ),

            /medicion historica duplicada/

        );
    }
);

// prueba 24
ejecutarPrueba(
    "Rechazar un historial individual de otro lote",
    () => {

        const datos = crearDatosPrueba(2);

        datos.historialesPorNivel[1].lote =
            "LOTE-DIFERENTE";

        assert.throws(

            () => verificarContinuidadMultinivelWestgard(

                datos.obtenerDatos()

            ),

            /historial individual incompatible/

        );
    }
);

// prueba 25
ejecutarPrueba(
    "Detener la busqueda al completar la ventana historica",
    () => {

        const datos = crearDatosPrueba(1);

        datos.agregarCorrida(16, {

            loteCorrida: "LOTE-ANTERIOR"

        });

        for (let dia = 17; dia <= 25; dia++) {

            datos.agregarCorrida(dia);
        }

        const resultado = evaluarNivel(datos);

        assert.equal(
            resultado.totalMedicionesContinuas,
            9
        );

        assert.equal(
            resultado.ventanaHistoricaCompleta,
            true
        );

        assert.equal(
            resultado.tieneInterrupcion,
            false
        );
    }
);

// mostrar el resumen
console.log("\nRESUMEN DEL BLOQUE B\n");

console.log({

    totalPruebas,

    pruebasExitosas,

    pruebasFallidas,

    porcentajeExitoso:

        Number(

            (
                pruebasExitosas /
                totalPruebas * 100
            ).toFixed(2)

        ),

    pruebaExitosa:
        pruebasFallidas === 0

});

// establecer el codigo de salida
process.exitCode =
    pruebasFallidas === 0 ? 0 : 1;