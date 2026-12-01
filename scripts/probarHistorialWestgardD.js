const assert = require("node:assert/strict");

const mongoose = require("mongoose");

const {

    prepararMedicionesActualesWestgard,

    verificarContinuidadMultinivelWestgard,

    prepararHistorialCombinadoWestgard,

    integrarHistorialesWestgard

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

    const prueba = "Glucosa Prueba Integracion";

    const lote = "LOTE-INTEGRACION-001";

    const equipo = "Analizador 01";

    const fechaCorrida = "2026-11-26";

    const corridaId =
        new mongoose.Types.ObjectId();

    const parametrosPorNivel = [];

    const medicionesActuales = [];

    const historialesPorNivel = [];

    const corridas = [];

    // crear los parametros y las mediciones actuales
    for (let i = 1; i <= totalNiveles; i++) {

        const parametroId =
            String(new mongoose.Types.ObjectId());

        const nivelControl = `Nivel ${i}`;

        const media = i * 100;

        parametrosPorNivel.push({

            parametroId,

            prueba,

            lote,

            equipo,

            nivelControl,

            version: 1,

            media,

            desviacionEstandar: 2,

            estado: "validado",

            activo: true,

            fechaValidacion:
                new Date("2026-11-01T12:00:00Z"),

            fechaActivacion:
                new Date("2026-11-02T12:00:00Z"),

            validadoPor: "Responsable de prueba",

            activadoPor: "Responsable de prueba"

        });

        medicionesActuales.push({

            _id: new mongoose.Types.ObjectId(),

            corridaId,

            prueba,

            lote,

            equipo,

            nivelControl,

            fecha:
                new Date(`${fechaCorrida}T12:00:00Z`),

            valor: media + 2,

            tipoMedicion: "seguimiento",

            estado: "valida"

        });

        historialesPorNivel.push({

            historialPreparado: true,

            prueba,

            lote,

            equipo,

            fechaCorrida,

            nivelControl,

            parametroId,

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

            niveles = parametrosPorNivel.map(
                parametro => parametro.nivelControl
            ),

            loteCorrida = lote,

            tipoCorrida = "seguimiento",

            nivelesIniciales = [],

            nivelesIncompatibles = []

        } = opciones;

        const idHistorico =
            new mongoose.Types.ObjectId();

        const fecha = new Date(

            `2026-11-${String(dia).padStart(2, "0")}T12:00:00Z`

        );

        const corrida = {

            _id: idHistorico,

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

        // crear las mediciones historicas compatibles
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

            const parametros =
                parametrosPorNivel.find(

                    elemento =>
                        elemento.nivelControl === nivel

                );

            historial.mediciones.push({

                medicionId:
                    String(new mongoose.Types.ObjectId()),

                corridaId: String(idHistorico),

                prueba,

                lote,

                equipo,

                nivelControl: nivel,

                fecha: fecha.toISOString(),

                valor: parametros.media + 2,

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

                zScore: 1,

                tipoMedicion: "seguimiento",

                tipoCorrida,

                esCorridaActual: false

            });

            historial.corridas.push(corrida);
        }
    }

    // preparar los tres conjuntos de entrada
    function prepararEntrada() {

        const medicionesActualesPreparadas =
            prepararMedicionesActualesWestgard({

                medicionesActuales,

                parametrosPorNivel,

                corridaId,

                fechaCorrida

            });

        const historialMultinivel = {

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

        };

        const cronologia = {

            cronologiaRecuperada: true,

            prueba,

            equipo,

            fechaCorridaActual: fechaCorrida,

            ordenEntreCorridasDeterminado: true,

            corridas

        };

        const continuidadMultinivel =
            verificarContinuidadMultinivelWestgard({

                historialMultinivel,

                cronologia

            });

        const historialCombinado =
            prepararHistorialCombinadoWestgard({

                continuidadMultinivel,

                cronologia

            });

        return {

            medicionesActualesPreparadas,

            continuidadMultinivel,

            historialCombinado

        };
    }

    return {

        agregarCorrida,

        prepararEntrada,

        parametrosPorNivel,

        medicionesActuales

    };
}

// ejecutar la integracion completa
function evaluarIntegracion(datos) {

    return integrarHistorialesWestgard(

        datos.prepararEntrada()

    );
}

console.log(
    "\nBLOQUE D: INTEGRACION DE HISTORIALES\n"
);

// prueba 1
ejecutarPrueba(
    "Integrar un nivel sin historial",
    () => {

        const datos = crearDatosPrueba(1);

        const resultado =
            evaluarIntegracion(datos);

        assert.equal(
            resultado.historialIntegrado,
            true
        );

        assert.equal(
            resultado.totalMedicionesActuales,
            1
        );

        assert.equal(
            resultado.totalMedicionesIndividuales,
            1
        );

        assert.equal(
            resultado.totalMedicionesCombinadas,
            0
        );

        assert.equal(
            resultado.aplicaEvaluacionCombinada,
            false
        );
    }
);

// prueba 2
ejecutarPrueba(
    "Integrar dos niveles sin historial",
    () => {

        const datos = crearDatosPrueba(2);

        const resultado =
            evaluarIntegracion(datos);

        assert.equal(
            resultado.totalMedicionesActuales,
            2
        );

        assert.equal(
            resultado.totalMedicionesIndividuales,
            2
        );

        assert.equal(
            resultado.totalMedicionesCombinadas,
            2
        );
    }
);

// prueba 3
ejecutarPrueba(
    "Integrar tres niveles sin historial",
    () => {

        const datos = crearDatosPrueba(3);

        const resultado =
            evaluarIntegracion(datos);

        assert.equal(
            resultado.totalMedicionesActuales,
            3
        );

        assert.equal(
            resultado.totalMedicionesIndividuales,
            3
        );

        assert.equal(
            resultado.totalMedicionesCombinadas,
            3
        );
    }
);

// prueba 4
ejecutarPrueba(
    "Integrar diez mediciones de un nivel",
    () => {

        const datos = crearDatosPrueba(1);

        for (let dia = 17; dia <= 25; dia++) {

            datos.agregarCorrida(dia);
        }

        const resultado =
            evaluarIntegracion(datos);

        assert.equal(
            resultado.totalMedicionesHistoricasIndividuales,
            9
        );

        assert.equal(
            resultado.totalMedicionesIndividuales,
            10
        );

        assert.equal(
            resultado.totalMedicionesCombinadas,
            0
        );
    }
);

// prueba 5
ejecutarPrueba(
    "Integrar ventanas completas de dos niveles",
    () => {

        const datos = crearDatosPrueba(2);

        for (let dia = 17; dia <= 25; dia++) {

            datos.agregarCorrida(dia);
        }

        const resultado =
            evaluarIntegracion(datos);

        assert.equal(
            resultado.totalMedicionesActuales,
            2
        );

        assert.equal(
            resultado.totalMedicionesHistoricasIndividuales,
            18
        );

        assert.equal(
            resultado.totalMedicionesIndividuales,
            20
        );

        assert.equal(
            resultado.totalMedicionesHistoricasCombinadas,
            8
        );

        assert.equal(
            resultado.totalMedicionesCombinadas,
            10
        );
    }
);

// prueba 6
ejecutarPrueba(
    "Integrar ventanas completas de tres niveles",
    () => {

        const datos = crearDatosPrueba(3);

        for (let dia = 15; dia <= 25; dia++) {

            datos.agregarCorrida(dia);
        }

        const resultado =
            evaluarIntegracion(datos);

        assert.equal(
            resultado.totalMedicionesActuales,
            3
        );

        assert.equal(
            resultado.totalMedicionesHistoricasIndividuales,
            33
        );

        assert.equal(
            resultado.totalMedicionesIndividuales,
            36
        );

        assert.equal(
            resultado.totalMedicionesHistoricasCombinadas,
            9
        );

        assert.equal(
            resultado.totalMedicionesCombinadas,
            12
        );
    }
);

// prueba 7
ejecutarPrueba(
    "Separar las secuencias cuando se alternan niveles",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(23);

        datos.agregarCorrida(24, {

            niveles: ["Nivel 1"]

        });

        datos.agregarCorrida(25);

        const resultado =
            evaluarIntegracion(datos);

        assert.equal(
            resultado.totalMedicionesIndividuales,
            7
        );

        assert.equal(
            resultado.totalMedicionesCombinadas,
            4
        );

        assert.equal(
            resultado.interrupcionCombinada.motivo,
            "configuracion_incompatible"
        );
    }
);

// prueba 8
ejecutarPrueba(
    "Conservar las interrupciones por nivel",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(23);

        datos.agregarCorrida(24, {

            nivelesIncompatibles: ["Nivel 2"]

        });

        datos.agregarCorrida(25);

        const resultado =
            evaluarIntegracion(datos);

        assert.equal(
            resultado.interrupcionesIndividuales.length,
            1
        );

        assert.equal(
            resultado.interrupcionesIndividuales[0]
                .nivelControl,
            "Nivel 2"
        );

        assert.equal(
            resultado.totalMedicionesIndividuales,
            6
        );

        assert.equal(
            resultado.totalMedicionesCombinadas,
            4
        );
    }
);

// prueba 9
ejecutarPrueba(
    "Mantener solamente mediciones actuales en intracorrida",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(24);
        datos.agregarCorrida(25);

        const resultado =
            evaluarIntegracion(datos);

        assert.equal(
            resultado.medicionesIntracorrida.length,
            2
        );

        assert.ok(

            resultado.medicionesIntracorrida.every(

                medicion =>
                    medicion.esCorridaActual === true &&
                    medicion.corridaId ===
                        resultado.corridaIdActual

            )

        );
    }
);

// prueba 10
ejecutarPrueba(
    "Conservar el orden cronologico",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(23);
        datos.agregarCorrida(24);
        datos.agregarCorrida(25);

        const resultado =
            evaluarIntegracion(datos);

        for (
            const conjunto of [

                resultado.medicionesIndividuales,

                resultado.medicionesCombinadas

            ]
        ) {

            for (let i = 1; i < conjunto.length; i++) {

                assert.ok(

                    new Date(conjunto[i].fecha) >=
                    new Date(conjunto[i - 1].fecha)

                );
            }

            assert.equal(

                conjunto[conjunto.length - 1]
                    .esCorridaActual,

                true

            );
        }
    }
);

// prueba 11
ejecutarPrueba(
    "Conservar los parametros objetivos por nivel",
    () => {

        const datos = crearDatosPrueba(3);

        datos.agregarCorrida(25);

        const resultado =
            evaluarIntegracion(datos);

        for (
            const medicion
            of resultado.medicionesIndividuales
        ) {

            const parametros =
                datos.parametrosPorNivel.find(

                    elemento =>
                        elemento.nivelControl ===
                            medicion.nivelControl

                );

            assert.equal(
                medicion.parametroId,
                parametros.parametroId
            );

            assert.equal(
                medicion.mediaObjetivo,
                parametros.media
            );

            assert.equal(
                medicion.desviacionEstandarObjetivo,
                parametros.desviacionEstandar
            );

            assert.equal(medicion.zScore, 1);
        }
    }
);

// prueba 12
ejecutarPrueba(
    "Rechazar mediciones actuales no preparadas",
    () => {

        const datos = crearDatosPrueba(2);

        const entrada = datos.prepararEntrada();

        entrada.medicionesActualesPreparadas
            .medicionesActualesPreparadas = false;

        assert.throws(

            () => integrarHistorialesWestgard(entrada),

            /mediciones actuales no estan preparadas/

        );
    }
);

// prueba 13
ejecutarPrueba(
    "Rechazar un historial individual no preparado",
    () => {

        const datos = crearDatosPrueba(2);

        const entrada = datos.prepararEntrada();

        entrada.continuidadMultinivel
            .continuidadVerificada = false;

        assert.throws(

            () => integrarHistorialesWestgard(entrada),

            /historial individual no esta preparado/

        );
    }
);

// prueba 14
ejecutarPrueba(
    "Rechazar un historial combinado no preparado",
    () => {

        const datos = crearDatosPrueba(2);

        const entrada = datos.prepararEntrada();

        entrada.historialCombinado
            .historialCombinadoPreparado = false;

        assert.throws(

            () => integrarHistorialesWestgard(entrada),

            /historial combinado no esta preparado/

        );
    }
);

// prueba 15
ejecutarPrueba(
    "Rechazar historiales de pruebas diferentes",
    () => {

        const datos = crearDatosPrueba(2);

        const entrada = datos.prepararEntrada();

        entrada.continuidadMultinivel.prueba =
            "Trigliceridos";

        assert.throws(

            () => integrarHistorialesWestgard(entrada),

            /campo prueba no coincide/

        );
    }
);

// prueba 16
ejecutarPrueba(
    "Rechazar historiales de equipos diferentes",
    () => {

        const datos = crearDatosPrueba(2);

        const entrada = datos.prepararEntrada();

        entrada.historialCombinado.equipo =
            "Analizador 02";

        assert.throws(

            () => integrarHistorialesWestgard(entrada),

            /campo equipo no coincide/

        );
    }
);

// prueba 17
ejecutarPrueba(
    "Rechazar historiales de lotes diferentes",
    () => {

        const datos = crearDatosPrueba(2);

        const entrada = datos.prepararEntrada();

        entrada.historialCombinado.lote =
            "LOTE-DIFERENTE";

        assert.throws(

            () => integrarHistorialesWestgard(entrada),

            /campo lote no coincide/

        );
    }
);

// prueba 18
ejecutarPrueba(
    "Rechazar una composicion diferente de niveles",
    () => {

        const datos = crearDatosPrueba(2);

        const entrada = datos.prepararEntrada();

        entrada.historialCombinado.nivelesControl = [

            "Nivel 1",

            "Nivel 3"

        ];

        assert.throws(

            () => integrarHistorialesWestgard(entrada),

            /niveles de control no coinciden/

        );
    }
);

// prueba 19
ejecutarPrueba(
    "Rechazar una version historica incompatible",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(25);

        const entrada = datos.prepararEntrada();

        entrada.continuidadMultinivel
            .mediciones[0].version = 2;

        assert.throws(

            () => integrarHistorialesWestgard(entrada),

            /parametros historicos.*no coinciden/

        );
    }
);

// prueba 20
ejecutarPrueba(
    "Rechazar una media historica incompatible",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(25);

        const entrada = datos.prepararEntrada();

        entrada.continuidadMultinivel
            .mediciones[0].mediaObjetivo = 105;

        assert.throws(

            () => integrarHistorialesWestgard(entrada),

            /parametros historicos.*no coinciden/

        );
    }
);

// prueba 21
ejecutarPrueba(
    "Rechazar una medicion historica con fecha actual",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(25);

        const entrada = datos.prepararEntrada();

        entrada.continuidadMultinivel
            .mediciones[0].fecha =

                "2026-11-26T12:00:00.000Z";

        assert.throws(

            () => integrarHistorialesWestgard(entrada),

            /fecha de una medicion historica no es valida/

        );
    }
);

// prueba 22
ejecutarPrueba(
    "Rechazar una medicion actual dentro del historial",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(25);

        const entrada = datos.prepararEntrada();

        entrada.continuidadMultinivel
            .mediciones[0].esCorridaActual = true;

        assert.throws(

            () => integrarHistorialesWestgard(entrada),

            /medicion actual dentro del historial/

        );
    }
);

// prueba 23
ejecutarPrueba(
    "Rechazar una medicion combinada ajena al historial individual",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(25);

        const entrada = datos.prepararEntrada();

        entrada.historialCombinado.mediciones[0] = {

            ...entrada.historialCombinado.mediciones[0],

            medicionId:
                String(new mongoose.Types.ObjectId())

        };

        assert.throws(

            () => integrarHistorialesWestgard(entrada),

            /medicion incompatible con el historial individual/

        );
    }
);

// prueba 24
ejecutarPrueba(
    "Rechazar identificadores de mediciones duplicados",
    () => {

        const datos = crearDatosPrueba(2);

        datos.agregarCorrida(25);

        const entrada = datos.prepararEntrada();

        entrada.continuidadMultinivel.mediciones.push({

            ...entrada.continuidadMultinivel.mediciones[0]

        });

        assert.throws(

            () => integrarHistorialesWestgard(entrada),

            /medicion invalida o duplicada/

        );
    }
);

// prueba 25
ejecutarPrueba(
    "No modificar los conjuntos originales",
    () => {

        const datos = crearDatosPrueba(3);

        datos.agregarCorrida(23);
        datos.agregarCorrida(24);
        datos.agregarCorrida(25);

        const entrada = datos.prepararEntrada();

        const originales = JSON.stringify(entrada);

        integrarHistorialesWestgard(entrada);

        assert.equal(

            JSON.stringify(entrada),

            originales

        );
    }
);

// mostrar el resumen
console.log("\nRESUMEN DEL BLOQUE D\n");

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