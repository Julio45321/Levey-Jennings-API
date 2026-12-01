const assert = require("node:assert/strict");

const mongoose = require("mongoose");

const {
    prepararMedicionesActualesWestgard
} = require("../utils/historialWestgard");

// almacenar los resultados de las pruebas

const resultados = [];

// generar identificadores ficticios

function generarId() {

    return new mongoose.Types.ObjectId().toString();

}

// crear un escenario de mediciones actuales

function crearEscenario(totalNiveles = 2) {

    const prueba = "Glucosa Prueba Integracion Westgard E";

    const lote = "LOTE-INTEGRACION-E";

    const equipo = "Analizador Temporal";

    const fechaCorrida = "2026-11-26";

    const corridaId = generarId();

    const parametrosPorNivel = [];

    const medicionesActuales = [];

    // generar los parametros y mediciones por nivel

    for (let i = 1; i <= totalNiveles; i++) {

        const nivelControl = `Nivel ${i}`;

        const media = i * 100;

        const desviacionEstandar = i * 2;

        parametrosPorNivel.push({

            parametroId: generarId(),

            prueba,

            nivelControl,

            lote,

            equipo,

            media,

            desviacionEstandar,

            version: 1,

            estado: "validado",

            activo: true,

            fechaActivacion: new Date(
                "2026-11-01T12:00:00.000Z"
            )

        });

        medicionesActuales.push({

            _id: generarId(),

            corridaId,

            prueba,

            nivelControl,

            lote,

            equipo,

            fecha: new Date(
                `${fechaCorrida}T12:00:00.000Z`
            ),

            valor: media + desviacionEstandar,

            tipoMedicion: "seguimiento",

            estado: "valida"

        });

    }

    return {

        medicionesActuales,

        parametrosPorNivel,

        corridaId,

        fechaCorrida

    };

}

// preparar las mediciones mediante la funcion real

function prepararEscenario(escenario) {

    return prepararMedicionesActualesWestgard(
        escenario
    );

}

// comprobar la preparacion correcta de las mediciones

function comprobarPreparacion(totalNiveles) {

    const escenario =
        crearEscenario(totalNiveles);

    const resultado =
        prepararEscenario(escenario);

    assert.equal(

        resultado.medicionesActualesPreparadas,

        true

    );

    assert.equal(

        resultado.corridaId,

        escenario.corridaId

    );

    assert.equal(

        resultado.fechaCorrida,

        escenario.fechaCorrida

    );

    assert.equal(

        resultado.totalNiveles,

        totalNiveles

    );

    assert.equal(

        resultado.totalMediciones,

        totalNiveles

    );

    assert.equal(

        resultado.mediciones.length,

        totalNiveles

    );

    assert.equal(

        resultado.nivelesControl.length,

        totalNiveles

    );

    // comprobar las propiedades de cada medicion

    resultado.mediciones.forEach(
        (medicion, indice) => {

            const original =
                escenario.medicionesActuales[indice];

            const parametros =
                escenario.parametrosPorNivel[indice];

            assert.equal(

                medicion.medicionId,

                original._id

            );

            assert.equal(

                medicion.corridaId,

                escenario.corridaId

            );

            assert.equal(

                medicion.prueba,

                original.prueba

            );

            assert.equal(

                medicion.lote,

                original.lote

            );

            assert.equal(

                medicion.equipo,

                original.equipo

            );

            assert.equal(

                medicion.nivelControl,

                original.nivelControl

            );

            assert.equal(

                medicion.valor,

                original.valor

            );

            assert.equal(

                medicion.parametroId,

                parametros.parametroId

            );

            assert.equal(

                medicion.versionParametros,

                parametros.parametroId

            );

            assert.equal(

                medicion.version,

                parametros.version

            );

            assert.equal(

                medicion.mediaObjetivo,

                parametros.media

            );

            assert.equal(

                medicion.desviacionEstandarObjetivo,

                parametros.desviacionEstandar

            );

            assert.equal(

                medicion.zScore,

                1

            );

            assert.equal(

                medicion.tipoMedicion,

                "seguimiento"

            );

            assert.equal(

                medicion.esCorridaActual,

                true

            );

            assert.equal(

                medicion.fecha,

                `${escenario.fechaCorrida}T12:00:00.000Z`

            );

        }
    );

    return resultado;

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

// iniciar las pruebas del bloque e

console.log(
    "\nINICIO DEL BLOQUE E DE INTEGRACION WESTGARD\n"
);

// prueba 1: preparar un nivel

ejecutarPrueba(
    1,
    "Preparacion correcta de un nivel",
    () => {

        comprobarPreparacion(1);

    }
);

// prueba 2: preparar dos niveles

ejecutarPrueba(
    2,
    "Preparacion correcta de dos niveles",
    () => {

        comprobarPreparacion(2);

    }
);

// prueba 3: preparar tres niveles

ejecutarPrueba(
    3,
    "Preparacion correcta de tres niveles",
    () => {

        comprobarPreparacion(3);

    }
);

// prueba 4: calcular z-score positivo, negativo y cero

ejecutarPrueba(
    4,
    "Calculo correcto del z-score",
    () => {

        const escenario = crearEscenario(3);

        escenario.medicionesActuales[0].valor = 104;

        escenario.medicionesActuales[1].valor = 192;

        escenario.medicionesActuales[2].valor = 300;

        const resultado =
            prepararEscenario(escenario);

        assert.deepEqual(

            resultado.mediciones.map(
                medicion => medicion.zScore
            ),

            [2, -2, 0]

        );

    }
);

// prueba 5: parametros no validados

ejecutarPrueba(
    5,
    "Rechazo de parametros no validados",
    () => {

        const escenario = crearEscenario();

        escenario.parametrosPorNivel[0].estado =
            "pendiente";

        assert.throws(

            () => prepararEscenario(escenario),

            /no estan vigentes/

        );

    }
);

// prueba 6: parametros inactivos

ejecutarPrueba(
    6,
    "Rechazo de parametros inactivos",
    () => {

        const escenario = crearEscenario();

        escenario.parametrosPorNivel[0].activo =
            false;

        assert.throws(

            () => prepararEscenario(escenario),

            /no estan vigentes/

        );

    }
);

// prueba 7: niveles de parametros duplicados

ejecutarPrueba(
    7,
    "Rechazo de niveles de parametros duplicados",
    () => {

        const escenario = crearEscenario();

        escenario.parametrosPorNivel[1].nivelControl =
            "Nivel 1";

        assert.throws(

            () => prepararEscenario(escenario),

            /nivel de control duplicado/

        );

    }
);

// prueba 8: fecha de corrida invalida

ejecutarPrueba(
    8,
    "Rechazo de fecha de corrida invalida",
    () => {

        const escenario = crearEscenario();

        escenario.fechaCorrida = "2026-02-30";

        assert.throws(

            () => prepararEscenario(escenario),

            /fecha de la corrida actual no es valida/

        );

    }
);

// prueba 9: fecha de corrida futura

ejecutarPrueba(
    9,
    "Rechazo de fecha de corrida futura",
    () => {

        const escenario = crearEscenario();

        const fechaFutura = new Date();

        fechaFutura.setUTCDate(
            fechaFutura.getUTCDate() + 1
        );

        escenario.fechaCorrida =
            fechaFutura.toISOString().slice(0, 10);

        assert.throws(

            () => prepararEscenario(escenario),

            /No se permiten corridas con fechas futuras/

        );

    }
);

// prueba 10: identificador de corrida invalido

ejecutarPrueba(
    10,
    "Rechazo de identificador de corrida invalido",
    () => {

        const escenario = crearEscenario();

        escenario.corridaId = "id-invalido";

        assert.throws(

            () => prepararEscenario(escenario),

            /identificador de la corrida actual no es valido/

        );

    }
);

// prueba 11: desviacion estandar invalida

ejecutarPrueba(
    11,
    "Rechazo de desviacion estandar invalida",
    () => {

        const escenario = crearEscenario();

        escenario.parametrosPorNivel[0]
            .desviacionEstandar = 0;

        assert.throws(

            () => prepararEscenario(escenario),

            /parametros estadisticos no son validos/

        );

    }
);

// prueba 12: cantidad de parametros incompatible

ejecutarPrueba(
    12,
    "Rechazo de cantidad de parametros incompatible",
    () => {

        const escenario = crearEscenario();

        escenario.parametrosPorNivel.pop();

        assert.throws(

            () => prepararEscenario(escenario),

            /cantidad de parametros no coincide/

        );

    }
);

// prueba 13: identificador de medicion invalido

ejecutarPrueba(
    13,
    "Rechazo de identificador de medicion invalido",
    () => {

        const escenario = crearEscenario();

        escenario.medicionesActuales[0]._id =
            "medicion-invalida";

        assert.throws(

            () => prepararEscenario(escenario),

            /no tiene un identificador valido/

        );

    }
);

// prueba 14: mediciones duplicadas

ejecutarPrueba(
    14,
    "Rechazo de mediciones actuales duplicadas",
    () => {

        const escenario = crearEscenario();

        escenario.medicionesActuales[1]._id =
            escenario.medicionesActuales[0]._id;

        assert.throws(

            () => prepararEscenario(escenario),

            /medicion actual duplicada/

        );

    }
);

// prueba 15: medicion de otra corrida

ejecutarPrueba(
    15,
    "Rechazo de medicion perteneciente a otra corrida",
    () => {

        const escenario = crearEscenario();

        escenario.medicionesActuales[0].corridaId =
            generarId();

        assert.throws(

            () => prepararEscenario(escenario),

            /no pertenece a la corrida actual/

        );

    }
);

// prueba 16: medicion de otra etapa

ejecutarPrueba(
    16,
    "Rechazo de medicion que no pertenece a seguimiento",
    () => {

        const escenario = crearEscenario();

        escenario.medicionesActuales[0].tipoMedicion =
            "establecimiento";

        assert.throws(

            () => prepararEscenario(escenario),

            /no pertenece a seguimiento/

        );

    }
);

// prueba 17: medicion excluida

ejecutarPrueba(
    17,
    "Rechazo de medicion excluida",
    () => {

        const escenario = crearEscenario();

        escenario.medicionesActuales[0].estado =
            "excluida";

        assert.throws(

            () => prepararEscenario(escenario),

            /medicion actual no es valida/

        );

    }
);

// prueba 18: mediciones del mismo nivel

ejecutarPrueba(
    18,
    "Rechazo de mediciones del mismo nivel",
    () => {

        const escenario = crearEscenario();

        escenario.medicionesActuales[1].nivelControl =
            "Nivel 1";

        assert.throws(

            () => prepararEscenario(escenario),

            /mas de una medicion del mismo nivel/

        );

    }
);

// prueba 19: lote incompatible

ejecutarPrueba(
    19,
    "Rechazo de medicion con lote incompatible",
    () => {

        const escenario = crearEscenario();

        escenario.medicionesActuales[0].lote =
            "LOTE-DIFERENTE";

        assert.throws(

            () => prepararEscenario(escenario),

            /El campo lote no coincide/

        );

    }
);

// prueba 20: fecha de medicion incompatible

ejecutarPrueba(
    20,
    "Rechazo de fecha de medicion incompatible",
    () => {

        const escenario = crearEscenario();

        escenario.medicionesActuales[0].fecha =
            new Date("2026-11-25T12:00:00.000Z");

        assert.throws(

            () => prepararEscenario(escenario),

            /fecha de la medicion no coincide/

        );

    }
);

// prueba 21: valor de medicion invalido

ejecutarPrueba(
    21,
    "Rechazo de valor de medicion invalido",
    () => {

        const escenario = crearEscenario();

        escenario.medicionesActuales[0].valor =
            NaN;

        assert.throws(

            () => prepararEscenario(escenario),

            /valor de la medicion no es valido/

        );

    }
);

// prueba 22: parametros activados despues de la corrida

ejecutarPrueba(
    22,
    "Rechazo de parametros no activos en la fecha registrada",
    () => {

        const escenario = crearEscenario();

        escenario.fechaCorrida = "2026-11-20";

        escenario.medicionesActuales.forEach(
            medicion => {

                medicion.fecha = new Date(
                    "2026-11-20T12:00:00.000Z"
                );

            }
        );

        escenario.parametrosPorNivel[0]
            .fechaActivacion = new Date(
                "2026-11-21T12:00:00.000Z"
            );

        assert.throws(

            () => prepararEscenario(escenario),

            /no estaban activos en la fecha registrada/

        );

    }
);

// prueba 23: version de parametros invalida

ejecutarPrueba(
    23,
    "Rechazo de version de parametros invalida",
    () => {

        const escenario = crearEscenario();

        escenario.parametrosPorNivel[0].version = 0;

        assert.throws(

            () => prepararEscenario(escenario),

            /version de parametros no es valida/

        );

    }
);

// prueba 24: ordenar correctamente los niveles

ejecutarPrueba(
    24,
    "Ordenamiento correcto de los niveles de control",
    () => {

        const escenario = crearEscenario(3);

        escenario.medicionesActuales.reverse();

        escenario.parametrosPorNivel.reverse();

        const resultado =
            prepararEscenario(escenario);

        assert.deepEqual(

            resultado.nivelesControl,

            ["Nivel 1", "Nivel 2", "Nivel 3"]

        );

        assert.deepEqual(

            resultado.mediciones.map(
                medicion => medicion.zScore
            ),

            [1, 1, 1]

        );

    }
);

// calcular el resumen final

const totalPruebas = 24;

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
    "\nRESUMEN FINAL DEL BLOQUE E DE INTEGRACION"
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