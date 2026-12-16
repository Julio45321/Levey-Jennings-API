
const { contarDiasGrubbs } = require("./conteoDiasGrubbsCCI_V2");

const Medicion = require("../models/medicion");

const {
    construirConsultaEstadistica
} = require("./consultasEstadisticasCCI_V2");

// recuperar las mediciones iniciales del conjunto estadistico

async function obtenerConjuntoGrubbs(datos = {}) {

    // validar y construir la identidad estadistica

    const conjuntoControl =
        construirConsultaEstadistica(datos);

    const { session = null } = datos;

    // construir el filtro de mediciones disponibles

    const filtro = {

        ...conjuntoControl,

        estado: "valida",

        tipoMedicion: "inicial",

        corridaId: { $ne: null },

        analisisId: null
    };

    // recuperar las primeras veinte mediciones

    let consulta = Medicion.find(filtro)

        .sort({
            fecha: 1,
            ordenAnalitico: 1,
            _id: 1
        });

    if (datos.cantidadPorDia === undefined) consulta = consulta.limit(20);

    // conservar la sesion de la transaccion

    if (session) {

        consulta = consulta.session(session);
    }

    const mediciones = await consulta.lean();

    // comprobar la identidad de las mediciones recuperadas

    if (conjuntoControl.claveEstadistica !== null) {

        for (const medicion of mediciones) {

            let identidadAlmacenada;

            try {

                identidadAlmacenada =
                    construirConsultaEstadistica(
                        medicion
                    );

            } catch (causa) {

                const error = new Error(
                    "Una medicion contiene una identidad estadistica invalida."
                );

                error.status = 409;

                error.codigo =
                    "IDENTIDAD_MEDICION_INVALIDA";

                throw error;
            }

            // impedir la mezcla de conjuntos estadisticos

            for (const [campo, valor] of Object.entries(
                conjuntoControl
            )) {

                if (identidadAlmacenada[campo] !== valor) {

                    const error = new Error(
                        `La medicion no coincide con el campo ${campo}.`
                    );

                    error.status = 409;

                    error.codigo =
                        "IDENTIDAD_MEDICION_INVALIDA";

                    throw error;
                }
            }
        }
    }

    // calcular el progreso del conjunto

    if (datos.cantidadPorDia !== undefined) {
        return { nivelControl: conjuntoControl.nivelControl, ...contarDiasGrubbs(mediciones, datos.cantidadPorDia) };
    }

    const totalSeleccionadas = mediciones.length;

    // devolver las mediciones disponibles

    return {

        nivelControl: conjuntoControl.nivelControl,

        totalSeleccionadas,

        conjuntoCompleto: totalSeleccionadas === 20,

        mediciones
    };
}

module.exports = {
    obtenerConjuntoGrubbs
};
