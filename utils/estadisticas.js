
const Decimal = require("decimal.js");

// configurar la precision estadistica independiente

const DecimalEstadistico = Decimal.clone({

    precision: 50,

    rounding: Decimal.ROUND_HALF_EVEN
});

// validar la cantidad de mediciones autorizada

function validarValoresEstadisticos(valores, cantidad = 20) {

    if (![20, 40].includes(cantidad)) {
        throw new Error("Cantidad estadistica no autorizada.");
    }

    if (
        !Array.isArray(valores) ||
        valores.length !== cantidad
    ) {

        throw new Error(
            `Se necesitan exactamente ${cantidad} mediciones.`
        );
    }

    if (
        !Array.from(valores).every(
            valor => Number.isFinite(valor)
        )
    ) {

        throw new Error(
            "Todas las mediciones deben ser numeros validos."
        );
    }
}

// calcular estadisticos con alta precision

function calcularEstadisticasPrecisas(valores, cantidad = 20) {

    validarValoresEstadisticos(valores, cantidad);

    // convertir los valores a formato decimal

    const valoresDecimales = valores.map(

        valor => new DecimalEstadistico(
            valor.toString()
        )
    );

    const total = valoresDecimales.length;

    // calcular la suma de las mediciones

    const suma = valoresDecimales.reduce(

        (acumulado, valor) =>
            acumulado.plus(valor),

        new DecimalEstadistico(0)
    );

    // calcular la media aritmetica

    const media = suma.div(total);

    // calcular la suma de cuadrados

    const sumaCuadrados =
        valoresDecimales.reduce(

            (acumulado, valor) => {

                const diferencia =
                    valor.minus(media);

                return acumulado.plus(
                    diferencia.pow(2)
                );
            },

            new DecimalEstadistico(0)
        );

    // calcular la varianza muestral

    const varianza =
        sumaCuadrados.div(total - 1);

    // calcular la desviacion estandar muestral

    const desviacionEstandar =
        varianza.sqrt();

    // calcular el coeficiente de variacion

    const coeficienteVariacion =
        media.isZero()

            ? null

            : desviacionEstandar

                .div(media.abs())

                .times(100);

    // convertir los resultados al formato numerico

    const mediaNumerica =
        media.toNumber();

    const desviacionNumerica =
        desviacionEstandar.toNumber();

    const coeficienteNumerico =
        coeficienteVariacion === null

            ? null

            : coeficienteVariacion.toNumber();

    // validar los resultados numericos

    if (
        !Number.isFinite(mediaNumerica) ||

        !Number.isFinite(desviacionNumerica) ||

        (
            coeficienteNumerico !== null &&

            !Number.isFinite(coeficienteNumerico)
        )
    ) {

        throw new Error(
            "Los resultados estadisticos exceden el rango numerico permitido."
        );
    }

    // impedir la perdida de una desviacion positiva

    if (
        desviacionEstandar.gt(0) &&
        desviacionNumerica === 0
    ) {

        throw new Error(
            "La desviacion estandar positiva no puede representarse numericamente."
        );
    }

    // impedir la perdida de una media distinta de cero

    if (
        !media.isZero() &&
        mediaNumerica === 0
    ) {

        throw new Error(
            "La media calculada no puede representarse numericamente."
        );
    }

    // devolver los resultados sin redondeo fijo

    return {

        totalMediciones: total,

        media: mediaNumerica,

        desviacionEstandar:
            desviacionNumerica,

        coeficienteVariacion:
            coeficienteNumerico
    };
}

// conservar la funcion estadistica anterior

function calcularEstadisticas(valores) {

    validarValoresEstadisticos(valores);

    const total = valores.length;

    const suma = valores.reduce(

        (acumulado, valor) =>
            acumulado + valor,

        0
    );

    const media = suma / total;

    const sumaCuadrados = valores.reduce(

        (acumulado, valor) => {

            return acumulado +
                Math.pow(valor - media, 2);
        },

        0
    );

    const desviacionEstandar =
        Math.sqrt(
            sumaCuadrados / (total - 1)
        );

    const coeficienteVariacion =
        media !== 0

            ? (
                desviacionEstandar /
                Math.abs(media)
            ) * 100

            : null;

    return {

        totalMediciones: total,

        media: Number(
            media.toFixed(4)
        ),

        desviacionEstandar: Number(
            desviacionEstandar.toFixed(4)
        ),

        coeficienteVariacion:

            coeficienteVariacion === null

                ? null

                : Number(
                    coeficienteVariacion.toFixed(4)
                )
    };
}

// exportar las funciones estadisticas

module.exports = {

    calcularEstadisticas,

    calcularEstadisticasPrecisas
};
