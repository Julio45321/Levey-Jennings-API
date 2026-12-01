const assert = require("node:assert/strict");

const mongoose = require("mongoose");

const {

    verificarContinuidadMultinivelWestgard,

    prepararHistorialCombinadoWestgard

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

// crear los datos ficticios
function crearDatosPrueba(totalNiveles = 2) {

    const prueba = "Glucosa Prueba Combinada";

    const lote = "LOTE-COMBINADO-001";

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

        // agregar las mediciones compatibles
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

        return {

            historialMultinivel: {

                historialRecuperado: true,

                prueba,

                lote,

                equipo,

                fechaCorrida,

                totalNiveles,

                totalMedicionesHistoricas:

                    historialesPorNivel.reduce(

                        (total, historial) =>

                            total +
                            historial.mediciones.length,

                        0

                    ),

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

// preparar el historial combinado
function evaluarCombinado(datos) {

    const entrada = datos.obtenerDatos();

    const continuidadMultinivel =
        verificarContinuidadMultinivelWestgard(
            entrada
        );

    return prepararHistorialCombinadoWestgard({

        continuidadMultinivel,

        cronologia: entrada.cronologia

    });
}

// localizar una ventana por su regla
function obtenerVentana(resultado, regla) {

    const ventana = resultado.ventanas.find(

        elemento => elemento.regla === regla

    );

    assert.ok(
        ventana,
        `No se encontro la ventana ${regla}`
    );

    return ventana;
}

console.log(
    "\nBLOQUE C: CONTINUIDAD DE VENTANAS COMBINADAS\n"
);

// prueba 1
ejecutarPrueba(
    "No aplicar evaluacion combinada con un nivel",
    () => {

        const datos = crearDatosPrueba(1);

        datos.agregarCorrida(25);

        const resultado = evaluarCombinado(datos);

        assert.equal(
            resultado.aplicaEvaluacionCombinada,
            false
        );

        assert.equal(
            resultado.totalCorridasCompatibles,
            0
        );

        assert.deepEqual(resultado.ventanas, []);

        assert.deepEqual(resultado.mediciones, []);
    }
);

// prueba 2
ejecutarPrueba(
    "Aceptar un historial vacio con dos niveles",
    () => {

        const datos = crearDatosPrueba(2);

        const resultado = evaluarCombinado(datos);

        assert.equal(
            resultado.historialCombinadoPreparado,
            true
        );

        assert.equal(
            resultado.aplicaEvaluacionCombinada,
            true
        );

        assert.equal(
            resultado.totalCorridasCompatibles,
            0
        );

        assert.equal(
            resultado.tieneInterrupcion,
            false
        );
    }
);

// prueba 3
ejecutarPrueba(
    "Identificar historial insuficiente para 4-1s",
    () => {

        const datos = crearDatosPrueba(2);

        const resultado = evaluarCombinado(datos);

        const ventana =
            obtenerVentana(resultado, "4-1s");

        assert.equal(
            ventana.historialSuficiente,
            false
        );

        assert.equal(
            ventana.estado,
            "historial_insuficiente"
        );
    }
);

// prueba 4
ejecutarPrueba(
    "Preparar 4-1s con una corrida historica",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(25);

        const resultado = evaluarCombinado(datos);

        const ventana =
            obtenerVentana(resultado, "4-1s");

        assert.equal(
            ventana.historialSuficiente,
            true
        );

        assert.equal(
            ventana.corridasHistoricasRequeridas,
            1
        );

        assert.equal(
            ventana.estado,
            "pendiente_corrida_actual"
        );
    }
);

// prueba 5
ejecutarPrueba(
    "Identificar historial insuficiente para 10x",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(23);
        datos.agregarCorrida(24);
        datos.agregarCorrida(25);

        const resultado = evaluarCombinado(datos);

        const ventana =
            obtenerVentana(resultado, "10x");

        assert.equal(
            ventana.historialSuficiente,
            false
        );

        assert.equal(
            ventana.corridasHistoricasDisponibles,
            3
        );
    }
);

// prueba 6
ejecutarPrueba(
    "Preparar 10x con cuatro corridas historicas",
    () => {

        const datos = crearDatosPrueba(2);

        for (let dia = 22; dia <= 25; dia++) {

            datos.agregarCorrida(dia);
        }

        const resultado = evaluarCombinado(datos);

        const ventana =
            obtenerVentana(resultado, "10x");

        assert.equal(
            ventana.historialSuficiente,
            true
        );

        assert.equal(
            resultado.totalCorridasCompatibles,
            4
        );

        assert.equal(
            resultado.totalMedicionesHistoricas,
            8
        );
    }
);

// prueba 7
ejecutarPrueba(
    "Limitar el historial combinado a cuatro corridas",
    () => {

        const datos = crearDatosPrueba(2);

        for (let dia = 17; dia <= 25; dia++) {

            datos.agregarCorrida(dia);
        }

        const resultado = evaluarCombinado(datos);

        assert.equal(
            resultado.totalCorridasCompatibles,
            4
        );

        assert.equal(
            resultado.corridas[0].fecha,
            "2026-11-22"
        );

        assert.equal(
            resultado.corridas[3].fecha,
            "2026-11-25"
        );
    }
);

// prueba 8
ejecutarPrueba(
    "Preparar 3-1s sin corridas historicas",
    () => {

        const datos = crearDatosPrueba(3);

        const resultado = evaluarCombinado(datos);

        const ventana =
            obtenerVentana(resultado, "3-1s");

        assert.equal(
            ventana.corridasHistoricasRequeridas,
            0
        );

        assert.equal(
            ventana.historialSuficiente,
            true
        );

        assert.equal(
            ventana.estado,
            "pendiente_corrida_actual"
        );
    }
);

// prueba 9
ejecutarPrueba(
    "Identificar historial insuficiente para 12x",
    () => {

        const datos = crearDatosPrueba(3);

        datos.agregarCorrida(24);
        datos.agregarCorrida(25);

        const resultado = evaluarCombinado(datos);

        const ventana =
            obtenerVentana(resultado, "12x");

        assert.equal(
            ventana.historialSuficiente,
            false
        );
    }
);

// prueba 10
ejecutarPrueba(
    "Preparar 12x con tres corridas historicas",
    () => {

        const datos = crearDatosPrueba(3);

        datos.agregarCorrida(23);
        datos.agregarCorrida(24);
        datos.agregarCorrida(25);

        const resultado = evaluarCombinado(datos);

        const ventana =
            obtenerVentana(resultado, "12x");

        assert.equal(
            ventana.historialSuficiente,
            true
        );

        assert.equal(
            resultado.totalMedicionesHistoricas,
            9
        );
    }
);

// prueba 11
ejecutarPrueba(
    "Limitar el historial de tres niveles a tres corridas",
    () => {

        const datos = crearDatosPrueba(3);

        for (let dia = 15; dia <= 25; dia++) {

            datos.agregarCorrida(dia);
        }

        const resultado = evaluarCombinado(datos);

        assert.equal(
            resultado.totalCorridasCompatibles,
            3
        );

        assert.equal(
            resultado.corridas[0].fecha,
            "2026-11-23"
        );
    }
);

// prueba 12
ejecutarPrueba(
    "Interrumpir la secuencia por cambio de lote",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(23);

        datos.agregarCorrida(24, {

            loteCorrida: "LOTE-DIFERENTE"

        });

        datos.agregarCorrida(25);

        const resultado = evaluarCombinado(datos);

        assert.equal(
            resultado.totalCorridasCompatibles,
            1
        );

        assert.equal(
            resultado.interrupcion.motivo,
            "cambio_de_lote"
        );
    }
);

// prueba 13
ejecutarPrueba(
    "Interrumpir la secuencia por ausencia de un nivel",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(23);

        datos.agregarCorrida(24, {

            niveles: ["Nivel 1"]

        });

        datos.agregarCorrida(25);

        const resultado = evaluarCombinado(datos);

        assert.equal(
            resultado.totalCorridasCompatibles,
            1
        );

        assert.equal(
            resultado.interrupcion.motivo,
            "configuracion_incompatible"
        );
    }
);

// prueba 14
ejecutarPrueba(
    "Interrumpir la secuencia por un nivel adicional",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(23);

        datos.agregarCorrida(24, {

            niveles: [
                "Nivel 1",
                "Nivel 2",
                "Nivel 3"
            ]

        });

        datos.agregarCorrida(25);

        const resultado = evaluarCombinado(datos);

        assert.equal(
            resultado.totalCorridasCompatibles,
            1
        );

        assert.equal(
            resultado.interrupcion.motivo,
            "configuracion_incompatible"
        );
    }
);

// prueba 15
ejecutarPrueba(
    "Interrumpir por una composicion diferente de niveles",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(23);

        datos.agregarCorrida(24, {

            niveles: ["Nivel 1", "Nivel 3"]

        });

        datos.agregarCorrida(25);

        const resultado = evaluarCombinado(datos);

        assert.equal(
            resultado.totalCorridasCompatibles,
            1
        );

        assert.equal(
            resultado.interrupcion.motivo,
            "composicion_de_niveles_incompatible"
        );
    }
);

// prueba 16
ejecutarPrueba(
    "Interrumpir por una corrida inicial",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(23);

        datos.agregarCorrida(24, {

            tipoCorrida: "inicial"

        });

        datos.agregarCorrida(25);

        const resultado = evaluarCombinado(datos);

        assert.equal(
            resultado.totalCorridasCompatibles,
            1
        );

        assert.equal(
            resultado.interrupcion.motivo,
            "tipo_corrida_incompatible"
        );
    }
);

// prueba 17
ejecutarPrueba(
    "Interrumpir por una corrida mixta",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(23);

        datos.agregarCorrida(24, {

            tipoCorrida: "mixta",

            nivelesIniciales: ["Nivel 2"]

        });

        datos.agregarCorrida(25);

        const resultado = evaluarCombinado(datos);

        assert.equal(
            resultado.totalCorridasCompatibles,
            1
        );

        assert.equal(
            resultado.interrupcion.motivo,
            "tipo_corrida_incompatible"
        );
    }
);

// prueba 18
ejecutarPrueba(
    "Interrumpir por una corrida sin clasificacion",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(23);

        datos.agregarCorrida(24, {

            tipoCorrida: null

        });

        datos.agregarCorrida(25);

        const resultado = evaluarCombinado(datos);

        assert.equal(
            resultado.totalCorridasCompatibles,
            1
        );

        assert.equal(
            resultado.interrupcion.motivo,
            "tipo_corrida_incompatible"
        );
    }
);

// prueba 19
ejecutarPrueba(
    "Interrumpir cuando falta una medicion compatible",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(23);

        datos.agregarCorrida(24, {

            nivelesIncompatibles: ["Nivel 2"]

        });

        datos.agregarCorrida(25);

        const resultado = evaluarCombinado(datos);

        assert.equal(
            resultado.totalCorridasCompatibles,
            1
        );

        assert.equal(
            resultado.interrupcion.motivo,
            "mediciones_compatibles_incompletas"
        );
    }
);

// prueba 20
ejecutarPrueba(
    "Conservar el historial cuando existen dias sin registro",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(18);
        datos.agregarCorrida(21);
        datos.agregarCorrida(23);
        datos.agregarCorrida(25);

        const resultado = evaluarCombinado(datos);

        assert.equal(
            resultado.totalCorridasCompatibles,
            4
        );

        assert.equal(
            resultado.tieneInterrupcion,
            false
        );
    }
);

// prueba 21
ejecutarPrueba(
    "Conservar el orden cronologico de las corridas",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(23);
        datos.agregarCorrida(24);
        datos.agregarCorrida(25);

        const resultado = evaluarCombinado(datos);

        assert.deepEqual(

            resultado.corridas.map(
                corrida => corrida.fecha
            ),

            [

                "2026-11-23",

                "2026-11-24",

                "2026-11-25"

            ]

        );
    }
);

// prueba 22
ejecutarPrueba(
    "No unir corridas separadas por una interrupcion",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(20);
        datos.agregarCorrida(21);
        datos.agregarCorrida(22);

        datos.agregarCorrida(23, {

            niveles: ["Nivel 1"]

        });

        datos.agregarCorrida(24);
        datos.agregarCorrida(25);

        const resultado = evaluarCombinado(datos);

        assert.equal(
            resultado.totalCorridasCompatibles,
            2
        );

        assert.equal(
            resultado.totalMedicionesHistoricas,
            4
        );

        assert.equal(

            obtenerVentana(
                resultado,
                "4-1s"
            ).historialSuficiente,

            true

        );

        assert.equal(

            obtenerVentana(
                resultado,
                "10x"
            ).historialSuficiente,

            false

        );
    }
);

// prueba 23
ejecutarPrueba(
    "No modificar los historiales individuales originales",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(23);
        datos.agregarCorrida(24);
        datos.agregarCorrida(25);

        const originales = JSON.stringify(
            datos.historialesPorNivel
        );

        evaluarCombinado(datos);

        assert.equal(

            JSON.stringify(
                datos.historialesPorNivel
            ),

            originales

        );
    }
);

// prueba 24
ejecutarPrueba(
    "Rechazar una cronologia con orden indeterminado",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(25);

        const entrada = datos.obtenerDatos();

        const continuidadMultinivel =
            verificarContinuidadMultinivelWestgard(
                entrada
            );

        entrada.cronologia
            .ordenEntreCorridasDeterminado = false;

        assert.throws(

            () => prepararHistorialCombinadoWestgard({

                continuidadMultinivel,

                cronologia: entrada.cronologia

            }),

            /cronologia de las corridas no es valida/

        );
    }
);

// prueba 25
ejecutarPrueba(
    "Ignorar interrupciones anteriores a una ventana completa",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(21, {

            niveles: ["Nivel 1"]

        });

        for (let dia = 22; dia <= 25; dia++) {

            datos.agregarCorrida(dia);
        }

        const resultado = evaluarCombinado(datos);

        assert.equal(
            resultado.totalCorridasCompatibles,
            4
        );

        assert.equal(
            resultado.tieneInterrupcion,
            false
        );

        assert.equal(

            obtenerVentana(
                resultado,
                "10x"
            ).historialSuficiente,

            true

        );
    }
);

// mostrar el resumen
console.log("\nRESUMEN DEL BLOQUE C\n");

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