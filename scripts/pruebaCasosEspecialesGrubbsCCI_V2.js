
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const {
    pruebaGrubbs
} = require("../utils/grubbs");

const {
    calcularEstadisticas
} = require("../utils/estadisticas");

const {
    calcularZScoreDecimal,
    compararLimiteZ,
    calcularLimiteControlDecimal
} = require("../utils/precisionEstadistica");

const {
    prepararAnalisisGrubbs
} = require("../services/grubbs.service");

// inicializar contadores

let totalPruebas = 0;
let pruebasExitosas = 0;
let pruebasFallidas = 0;

const observaciones = [];

// construir mediciones ficticias

function crearMediciones(valores) {

    return valores.map((valor, indice) => ({

        _id: (indice + 1)
            .toString(16)
            .padStart(24, "0"),

        fecha: new Date(
            Date.UTC(2026, 10, indice + 1, 12)
        ),

        valor,

        nivelControl: "Nivel 1",

        estado: "valida",

        tipoMedicion: "inicial"
    }));
}

// construir conjuntos estadisticos

const valoresNormales = Array.from(

    { length: 20 },

    (_, indice) => 98 + indice % 5
);

const valoresAtipicoSuperior = [

    ...valoresNormales.slice(0, 19),

    150
];

const valoresAtipicoInferior = [

    ...valoresNormales.slice(0, 19),

    50
];

const valoresEmpateNormal = [

    ...Array(10).fill(98),

    ...Array(10).fill(102)
];

const valoresEmpateAtipico = [

    50,

    ...Array(18).fill(100),

    150
];

const valoresIdenticos =
    Array(20).fill(100);

const valoresDecimales = Array.from(

    { length: 20 },

    (_, indice) => 99.8 + (indice % 5) / 10
);

const valoresVariacionMinima = [

    ...Array(10).fill(100),

    ...Array(10).fill(100.00001)
];

// ejecutar una prueba individual

function probar(nombre, funcion) {

    totalPruebas++;

    try {

        funcion();

        pruebasExitosas++;

        console.log(
            `CORRECTO ${totalPruebas}: ${nombre}`
        );

    } catch (error) {

        pruebasFallidas++;

        console.error(
            `ERROR ${totalPruebas}: ${nombre}`
        );

        console.error(error.stack);
    }
}

// ejecutar grubbs con valores ficticios

function ejecutarGrubbs(valores) {

    return pruebaGrubbs(
        crearMediciones(valores)
    );
}

// ejecutar el servicio de preparacion

function ejecutarPreparacion(valores) {

    return prepararAnalisisGrubbs(
        crearMediciones(valores)
    );
}

// comprobar proximidad numerica

function comprobarCercania(
    actual,
    esperado,
    tolerancia = 0.0001
) {

    assert.ok(

        Math.abs(actual - esperado) <= tolerancia,

        `Esperado: ${esperado}. Recibido: ${actual}`
    );
}

// comprobar que no exista conexion a mongodb

assert.equal(
    mongoose.connection.readyState,
    0
);

console.log(
    "\nBLOQUE A: CONJUNTOS NORMALES\n"
);

probar(
    "Analizar veinte mediciones normales",
    () => {

        const resultado =
            ejecutarGrubbs(valoresNormales);

        assert.equal(resultado.error, undefined);

        assert.equal(
            resultado.numeroMediciones,
            20
        );

        assert.equal(
            resultado.esAtipico,
            false
        );
    }
);

probar(
    "Calcular correctamente la media",
    () => {

        const resultado =
            ejecutarGrubbs(valoresNormales);

        assert.equal(resultado.media, 100);
    }
);

probar(
    "Calcular desviacion estandar muestral",
    () => {

        const resultado =
            ejecutarGrubbs(valoresNormales);

        comprobarCercania(

            resultado.desviacionEstandar,

            Math.sqrt(40 / 19)
        );
    }
);

probar(
    "Calcular valor critico bilateral para veinte mediciones",
    () => {

        const resultado =
            ejecutarGrubbs(valoresNormales);

        comprobarCercania(

            resultado.valorCritico,

            2.7082,

            0.001
        );

        assert.equal(
            resultado.nivelSignificancia,
            0.05
        );
    }
);

probar(
    "Generar estado completo sin atipicos",
    () => {

        const resultado =
            ejecutarPreparacion(valoresNormales);

        assert.equal(
            resultado.estado,
            "completo"
        );
    }
);

console.log(
    "\nBLOQUE B: VALORES ATIPICOS\n"
);

probar(
    "Detectar valor atipico superior",
    () => {

        const resultado =
            ejecutarGrubbs(valoresAtipicoSuperior);

        assert.equal(resultado.esAtipico, true);

        assert.equal(
            resultado.valorSospechoso,
            150
        );

        assert.equal(
            resultado.ladoSospechoso,
            "Superior"
        );
    }
);

probar(
    "Detectar valor atipico inferior",
    () => {

        const resultado =
            ejecutarGrubbs(valoresAtipicoInferior);

        assert.equal(resultado.esAtipico, true);

        assert.equal(
            resultado.valorSospechoso,
            50
        );

        assert.equal(
            resultado.ladoSospechoso,
            "Inferior"
        );
    }
);

probar(
    "Comprobar que G supera el valor critico",
    () => {

        const resultado =
            ejecutarGrubbs(valoresAtipicoSuperior);

        assert.ok(

            resultado.estadisticoG >
            resultado.valorCritico
        );

        assert.equal(
            resultado.superaValorCritico,
            true
        );
    }
);

probar(
    "Generar revision pendiente para atipico superior",
    () => {

        const resultado =
            ejecutarPreparacion(
                valoresAtipicoSuperior
            );

        assert.equal(
            resultado.estado,
            "pendiente_revision"
        );

        assert.equal(

            resultado.resultadoGrubbs
                .medicionSospechosa.valor,

            150
        );
    }
);

probar(
    "Conservar identificador y fecha del atipico inferior",
    () => {

        const mediciones =
            crearMediciones(valoresAtipicoInferior);

        const resultado =
            prepararAnalisisGrubbs(mediciones);

        const sospechosa =
            resultado.resultadoGrubbs
                .medicionSospechosa;

        assert.equal(
            resultado.estado,
            "pendiente_revision"
        );

        assert.equal(
            sospechosa.id,
            mediciones[19]._id
        );

        assert.equal(
            sospechosa.valor,
            50
        );

        assert.deepEqual(
            sospechosa.fecha,
            mediciones[19].fecha
        );
    }
);

console.log(
    "\nBLOQUE C: EMPATES ENTRE EXTREMOS\n"
);

probar(
    "Detectar empate entre extremos normales",
    () => {

        const resultado =
            ejecutarGrubbs(valoresEmpateNormal);

        assert.equal(resultado.hayEmpate, true);

        assert.equal(resultado.esAtipico, false);
    }
);

probar(
    "No exigir revision cuando el empate no supera G critico",
    () => {

        const resultado =
            ejecutarGrubbs(valoresEmpateNormal);

        assert.equal(
            resultado.requiereRevisionEmpate,
            false
        );

        assert.equal(
            resultado.superaValorCritico,
            false
        );
    }
);

probar(
    "Detectar empate entre extremos potencialmente atipicos",
    () => {

        const resultado =
            ejecutarGrubbs(valoresEmpateAtipico);

        assert.equal(resultado.hayEmpate, true);

        assert.equal(
            resultado.superaValorCritico,
            true
        );

        assert.equal(
            resultado.requiereRevisionEmpate,
            true
        );
    }
);

probar(
    "No seleccionar arbitrariamente un extremo empatado",
    () => {

        const resultado =
            ejecutarGrubbs(valoresEmpateAtipico);

        assert.equal(resultado.esAtipico, false);

        assert.equal(
            resultado.valorSospechoso,
            null
        );

        assert.equal(
            resultado.indiceSospechoso,
            null
        );

        assert.equal(
            resultado.ladoSospechoso,
            null
        );
    }
);

probar(
    "Generar estado de revision de empate",
    () => {

        const resultado =
            ejecutarPreparacion(
                valoresEmpateAtipico
            );

        assert.equal(

            resultado.estado,

            "requiere_revision_empate"
        );
    }
);

console.log(
    "\nBLOQUE D: DESVIACION ESTANDAR IGUAL A CERO\n"
);

probar(
    "Rechazar grubbs con veinte valores identicos",
    () => {

        const resultado =
            ejecutarGrubbs(valoresIdenticos);

        assert.equal(
            typeof resultado.error,
            "string"
        );
    }
);

probar(
    "Calcular desviacion cero para valores identicos",
    () => {

        const resultado =
            calcularEstadisticas(valoresIdenticos);

        assert.equal(resultado.media, 100);

        assert.equal(
            resultado.desviacionEstandar,
            0
        );

        assert.equal(
            resultado.coeficienteVariacion,
            0
        );
    }
);

probar(
    "Impedir la preparacion de grubbs con desviacion cero",
    () => {

        assert.throws(

            () =>
                ejecutarPreparacion(
                    valoresIdenticos
                ),

            error =>

                error.status === 409 &&

                error.codigo ===
                    "CALCULO_GRUBBS_INVALIDO"
        );
    }
);

probar(
    "Impedir calcular z-score con desviacion cero",
    () => {

        assert.throws(

            () =>
                calcularZScoreDecimal(
                    100,
                    100,
                    0
                )
        );
    }
);

probar(
    "Impedir calcular limites con desviacion cero",
    () => {

        assert.throws(

            () =>
                calcularLimiteControlDecimal(
                    100,
                    0,
                    3
                )
        );
    }
);

console.log(
    "\nBLOQUE E: DECIMALES Y PRECISION\n"
);

probar(
    "Analizar mediciones decimales",
    () => {

        const resultado =
            ejecutarGrubbs(valoresDecimales);

        assert.equal(resultado.error, undefined);

        assert.equal(resultado.esAtipico, false);

        comprobarCercania(
            resultado.media,
            100
        );
    }
);

probar(
    "Conservar estadisticos de mediciones decimales",
    () => {

        const resultado =
            calcularEstadisticas(valoresDecimales);

        comprobarCercania(
            resultado.media,
            100
        );

        comprobarCercania(

            resultado.desviacionEstandar,

            Math.sqrt(0.4 / 19)
        );
    }
);

probar(
    "Calcular z-score decimal exacto",
    () => {

        const resultado =
            calcularZScoreDecimal(
                100.3,
                100,
                0.1
            );

        assert.equal(
            resultado.toString(),
            "3"
        );
    }
);

probar(
    "Comparar exactamente un limite de tres desviaciones",
    () => {

        assert.equal(

            compararLimiteZ(
                100.3,
                100,
                0.1,
                3
            ),

            0
        );
    }
);

probar(
    "Documentar perdida de precision por redondeo",
    () => {

        const resultado =
            calcularEstadisticas(
                valoresVariacionMinima
            );

        const grubbs =
            ejecutarGrubbs(
                valoresVariacionMinima
            );

        assert.equal(
            grubbs.error,
            undefined
        );

        assert.equal(
            resultado.desviacionEstandar,
            0
        );

        observaciones.push({

            codigo: "DE_POSITIVA_REDONDEADA_A_CERO",

            descripcion:
                "Una variacion positiva puede convertirse en cero al redondear a cuatro decimales.",

            desviacionReportada:
                resultado.desviacionEstandar,

            requiereCorreccion: true
        });
    }
);

console.log(
    "\nBLOQUE F: VALIDACIONES ADICIONALES\n"
);

probar(
    "Rechazar grubbs con menos de tres mediciones",
    () => {

        const resultado =
            ejecutarGrubbs([100, 101]);

        assert.equal(
            typeof resultado.error,
            "string"
        );
    }
);

probar(
    "Rechazar valores no finitos",
    () => {

        const valores = [

            ...valoresNormales.slice(0, 19),

            Infinity
        ];

        const resultado =
            ejecutarGrubbs(valores);

        assert.equal(
            typeof resultado.error,
            "string"
        );

        assert.throws(

            () =>
                calcularEstadisticas(valores)
        );
    }
);

probar(
    "Rechazar valores numericos enviados como texto",
    () => {

        const valores = [

            ...valoresNormales.slice(0, 19),

            "100"
        ];

        const resultado =
            ejecutarGrubbs(valores);

        assert.equal(
            typeof resultado.error,
            "string"
        );

        assert.throws(

            () =>
                calcularEstadisticas(valores)
        );
    }
);

probar(
    "Exigir veinte mediciones en el servicio",
    () => {

        assert.throws(

            () =>
                ejecutarPreparacion(
                    valoresNormales.slice(0, 19)
                ),

            error =>

                error.codigo ===
                    "CANTIDAD_GRUBBS_INVALIDA"
        );
    }
);

probar(
    "Calcular estadisticos con media igual a cero",
    () => {

        const valores = [

            ...Array(10).fill(-1),

            ...Array(10).fill(1)
        ];

        const resultado =
            calcularEstadisticas(valores);

        assert.equal(resultado.media, 0);

        assert.equal(
            resultado.coeficienteVariacion,
            null
        );

        assert.ok(
            resultado.desviacionEstandar > 0
        );
    }
);

// mostrar las observaciones tecnicas

console.log("\n====================================");

console.log("OBSERVACIONES TECNICAS");

console.log("====================================\n");

console.dir(observaciones, {

    depth: null
});

// mostrar el resumen final

console.log("\n====================================");

console.log(
    "RESUMEN FINAL CASOS ESPECIALES GRUBBS CCI V2"
);

console.log("====================================\n");

console.log({

    totalPruebas,

    pruebasExitosas,

    pruebasFallidas,

    porcentajeExito: Number(

        (
            pruebasExitosas /
            totalPruebas * 100
        ).toFixed(2)
    ),

    observacionesTecnicas:
        observaciones.length,

    conexionMongoDB:
        mongoose.connection.readyState,

    persistenciaRealizada: false
});

if (pruebasFallidas > 0) {

    process.exitCode = 1;
}
