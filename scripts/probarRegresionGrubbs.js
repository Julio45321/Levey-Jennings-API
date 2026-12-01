const assert = require("node:assert/strict");

const {
    calcularEstadisticas
} = require("../utils/estadisticas");

const {
    pruebaGrubbs
} = require("../utils/grubbs");

const {
    calcularZScoreDecimal,
    compararLimiteZ,
    calcularLimiteControlDecimal
} = require("../utils/precisionEstadistica");

// inicializar los contadores

let totalPruebas = 0;
let pruebasExitosas = 0;
let pruebasFallidas = 0;

// generar mediciones ficticias con fechas

function crearMediciones(valores) {

    return valores.map((valor, indice) => ({

        valor,

        fecha: new Date(
            Date.UTC(2026, 10, indice + 1, 12)
        ).toISOString()

    }));

}

// comparar resultados numericos con tolerancia

function verificarNumero(
    resultado,
    esperado,
    tolerancia = 0.0001
) {

    assert.ok(
        Number.isFinite(resultado),
        "El resultado debe ser un numero finito."
    );

    assert.ok(
        Math.abs(resultado - esperado) <= tolerancia,
        `Esperado: ${esperado}. Obtenido: ${resultado}.`
    );

}

// ejecutar una prueba individual

function ejecutarPrueba(nombre, prueba) {

    totalPruebas++;

    try {

        prueba();

        pruebasExitosas++;

        console.log(
            `CORRECTO ${totalPruebas}: ${nombre}`
        );

    } catch (error) {

        pruebasFallidas++;

        console.error(
            `ERROR ${totalPruebas}: ${nombre}`
        );

        console.error(error.message);

    }

}

// ejecutar las pruebas automatizadas

function ejecutarPruebas() {

    console.log(
        "\nINICIO DE REGRESION ESTADISTICA DE GRUBBS\n"
    );

    // conjunto simetrico de 20 mediciones

    const valoresNormales = [

        98, 99, 100, 101, 102,
        98, 99, 100, 101, 102,
        98, 99, 100, 101, 102,
        98, 99, 100, 101, 102

    ];

    // bloque a: estadisticas descriptivas

    ejecutarPrueba(
        "cantidad correcta de mediciones",
        () => {

            const resultado =
                calcularEstadisticas(valoresNormales);

            assert.equal(
                resultado.totalMediciones,
                20
            );

        }
    );

    ejecutarPrueba(
        "calculo correcto de la media",
        () => {

            const resultado =
                calcularEstadisticas(valoresNormales);

            assert.equal(resultado.media, 100);

        }
    );

    ejecutarPrueba(
        "calculo correcto de la desviacion estandar muestral",
        () => {

            const resultado =
                calcularEstadisticas(valoresNormales);

            verificarNumero(
                resultado.desviacionEstandar,
                1.4510
            );

        }
    );

    ejecutarPrueba(
        "calculo correcto del coeficiente de variacion",
        () => {

            const resultado =
                calcularEstadisticas(valoresNormales);

            verificarNumero(
                resultado.coeficienteVariacion,
                1.4510
            );

        }
    );

    ejecutarPrueba(
        "rechazar conjunto de 19 mediciones",
        () => {

            assert.throws(() =>
                calcularEstadisticas(
                    valoresNormales.slice(0, 19)
                )
            );

        }
    );

    ejecutarPrueba(
        "rechazar conjunto de 21 mediciones",
        () => {

            assert.throws(() =>
                calcularEstadisticas([
                    ...valoresNormales,
                    100
                ])
            );

        }
    );

    ejecutarPrueba(
        "rechazar valores no numericos",
        () => {

            const valores = [...valoresNormales];

            valores[0] = "100";

            assert.throws(() =>
                calcularEstadisticas(valores)
            );

        }
    );

    ejecutarPrueba(
        "rechazar valores infinitos",
        () => {

            const valores = [...valoresNormales];

            valores[0] = Infinity;

            assert.throws(() =>
                calcularEstadisticas(valores)
            );

        }
    );

    ejecutarPrueba(
        "estadisticas con desviacion estandar igual a cero",
        () => {

            const resultado =
                calcularEstadisticas(
                    Array(20).fill(100)
                );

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

    ejecutarPrueba(
        "coeficiente de variacion indefinido con media cero",
        () => {

            const valores = Array.from(
                { length: 20 },
                (_, indice) =>
                    indice % 2 === 0 ? -1 : 1
            );

            const resultado =
                calcularEstadisticas(valores);

            assert.equal(resultado.media, 0);

            assert.equal(
                resultado.coeficienteVariacion,
                null
            );

        }
    );

    // bloque b: prueba de grubbs

    ejecutarPrueba(
        "grubbs sin valores atipicos",
        () => {

            const resultado = pruebaGrubbs(
                crearMediciones(valoresNormales)
            );

            assert.equal(resultado.esAtipico, false);

            assert.equal(
                resultado.superaValorCritico,
                false
            );

        }
    );

    ejecutarPrueba(
        "grubbs con exactamente 20 mediciones",
        () => {

            const resultado = pruebaGrubbs(
                crearMediciones(valoresNormales)
            );

            assert.equal(
                resultado.numeroMediciones,
                20
            );

        }
    );

    ejecutarPrueba(
        "valor critico bilateral para 20 mediciones",
        () => {

            const resultado = pruebaGrubbs(
                crearMediciones(valoresNormales)
            );

            verificarNumero(
                resultado.valorCritico,
                2.7082,
                0.001
            );

        }
    );

    ejecutarPrueba(
        "estadistico g de conjunto simetrico",
        () => {

            const resultado = pruebaGrubbs(
                crearMediciones(valoresNormales)
            );

            verificarNumero(
                resultado.estadisticoG,
                Math.sqrt(1.9)
            );

        }
    );

    ejecutarPrueba(
        "deteccion de valor atipico superior",
        () => {

            const valores = [...valoresNormales];

            valores[19] = 150;

            const resultado = pruebaGrubbs(
                crearMediciones(valores)
            );

            assert.equal(resultado.esAtipico, true);

            assert.equal(
                resultado.valorSospechoso,
                150
            );

            assert.equal(
                resultado.ladoSospechoso,
                "Superior"
            );

            assert.equal(
                resultado.indiceSospechoso,
                19
            );

        }
    );

    ejecutarPrueba(
        "deteccion de valor atipico inferior",
        () => {

            const valores = [...valoresNormales];

            valores[0] = 50;

            const resultado = pruebaGrubbs(
                crearMediciones(valores)
            );

            assert.equal(resultado.esAtipico, true);

            assert.equal(
                resultado.valorSospechoso,
                50
            );

            assert.equal(
                resultado.ladoSospechoso,
                "Inferior"
            );

            assert.equal(
                resultado.indiceSospechoso,
                0
            );

        }
    );

    ejecutarPrueba(
        "identificacion correcta de fecha sospechosa",
        () => {

            const valores = [...valoresNormales];

            valores[19] = 150;

            const mediciones =
                crearMediciones(valores);

            const resultado =
                pruebaGrubbs(mediciones);

            assert.equal(
                resultado.fechaValorSospechoso,
                mediciones[19].fecha
            );

        }
    );

    ejecutarPrueba(
        "empate entre extremos sin atipicidad",
        () => {

            const resultado = pruebaGrubbs(
                crearMediciones(valoresNormales)
            );

            assert.equal(resultado.hayEmpate, true);

            assert.equal(resultado.esAtipico, false);

            assert.equal(
                resultado.requiereRevisionEmpate,
                false
            );

            assert.equal(
                resultado.valorSospechoso,
                null
            );

        }
    );

    ejecutarPrueba(
        "empate entre extremos con revision obligatoria",
        () => {

            const valores = [

                50,
                ...Array(18).fill(100),
                150

            ];

            const resultado = pruebaGrubbs(
                crearMediciones(valores)
            );

            assert.equal(resultado.hayEmpate, true);

            assert.equal(
                resultado.superaValorCritico,
                true
            );

            assert.equal(
                resultado.requiereRevisionEmpate,
                true
            );

            assert.equal(resultado.esAtipico, false);

            assert.equal(
                resultado.valorSospechoso,
                null
            );

        }
    );

    ejecutarPrueba(
        "rechazar grubbs con menos de tres mediciones",
        () => {

            const resultado = pruebaGrubbs(
                crearMediciones([100, 101])
            );

            assert.ok(resultado.error);

        }
    );

    ejecutarPrueba(
        "rechazar grubbs con mediciones iguales",
        () => {

            const resultado = pruebaGrubbs(
                crearMediciones(
                    Array(20).fill(100)
                )
            );

            assert.ok(resultado.error);

        }
    );

    ejecutarPrueba(
        "rechazar grubbs con valor no numerico",
        () => {

            const resultado = pruebaGrubbs(
                crearMediciones([100, "101", 102])
            );

            assert.ok(resultado.error);

        }
    );

    ejecutarPrueba(
        "rechazar grubbs con valor infinito",
        () => {

            const resultado = pruebaGrubbs(
                crearMediciones([100, Infinity, 102])
            );

            assert.ok(resultado.error);

        }
    );

    ejecutarPrueba(
        "rechazar grubbs con valor nan",
        () => {

            const resultado = pruebaGrubbs(
                crearMediciones([100, NaN, 102])
            );

            assert.ok(resultado.error);

        }
    );

    ejecutarPrueba(
        "nivel de significancia predeterminado",
        () => {

            const resultado = pruebaGrubbs(
                crearMediciones(valoresNormales)
            );

            assert.equal(
                resultado.nivelSignificancia,
                0.05
            );

        }
    );

    ejecutarPrueba(
        "valor critico mayor al reducir significancia",
        () => {

            const mediciones =
                crearMediciones(valoresNormales);

            const resultado005 =
                pruebaGrubbs(mediciones, 0.05);

            const resultado001 =
                pruebaGrubbs(mediciones, 0.01);

            assert.ok(
                resultado001.valorCritico >
                resultado005.valorCritico
            );

        }
    );

    // bloque c: precision estadistica

    ejecutarPrueba(
        "calculo decimal exacto de z-score",
        () => {

            const resultado =
                calcularZScoreDecimal(
                    0.3,
                    0.1,
                    0.1
                );

            assert.equal(
                resultado.toNumber(),
                2
            );

        }
    );

    ejecutarPrueba(
        "comparacion exacta con limite superior",
        () => {

            assert.equal(
                compararLimiteZ(
                    0.3,
                    0.1,
                    0.1,
                    2
                ),
                0
            );

        }
    );

    ejecutarPrueba(
        "comparacion exacta con limite inferior",
        () => {

            assert.equal(
                compararLimiteZ(
                    0.1,
                    0.3,
                    0.1,
                    -2
                ),
                0
            );

        }
    );

    ejecutarPrueba(
        "calculo decimal de limite superior",
        () => {

            const resultado =
                calcularLimiteControlDecimal(
                    100,
                    2,
                    3
                );

            assert.equal(
                resultado.toNumber(),
                106
            );

        }
    );

    ejecutarPrueba(
        "calculo decimal de limite inferior",
        () => {

            const resultado =
                calcularLimiteControlDecimal(
                    100,
                    2,
                    -3
                );

            assert.equal(
                resultado.toNumber(),
                94
            );

        }
    );

    ejecutarPrueba(
        "rechazar desviacion estandar igual a cero",
        () => {

            assert.throws(() =>
                calcularZScoreDecimal(
                    100,
                    100,
                    0
                )
            );

        }
    );

    ejecutarPrueba(
        "rechazar desviacion estandar negativa",
        () => {

            assert.throws(() =>
                calcularZScoreDecimal(
                    100,
                    100,
                    -2
                )
            );

        }
    );

    // mostrar el resumen final

    console.log(
        "\nRESUMEN FINAL H9.2.2"
    );

    console.log({

        totalPruebas,

        pruebasExitosas,

        pruebasFallidas,

        porcentajeExitoso: Number(
            (
                pruebasExitosas /
                totalPruebas *
                100
            ).toFixed(2)
        ),

        pruebaExitosa:
            pruebasFallidas === 0,

        operacionesMongoDB: 0

    });

    if (pruebasFallidas > 0) {

        process.exitCode = 1;

    }

}

// iniciar las pruebas

ejecutarPruebas();