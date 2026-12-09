
const mongoose = require("mongoose");

const {
    construirConsultaEstadistica
} = require("./consultasEstadisticasCCI_V2");

// construir un error controlado

function crearError(mensaje, codigo) {

    const error = new Error(mensaje);

    error.status = 409;

    error.codigo = codigo;

    return error;
}

// validar las mediciones que participaran en grubbs

function validarConjuntoGrubbs(datos = {}) {

    const { mediciones } = datos;

    // validar la identidad del conjunto solicitado

    const conjuntoControl =
        construirConsultaEstadistica(datos);

    // comprobar la cantidad de mediciones

    if (
        !Array.isArray(mediciones) ||
        mediciones.length !== 20
    ) {

        throw crearError(

            "El conjunto debe contener exactamente 20 mediciones.",

            "CANTIDAD_GRUBBS_INVALIDA"
        );
    }

    // almacenar los identificadores encontrados

    const ids = new Set();

    // validar cada medicion del conjunto

    for (const medicion of mediciones) {

        if (
            !medicion ||
            typeof medicion !== "object" ||
            Array.isArray(medicion)
        ) {

            throw crearError(

                "El conjunto contiene una medicion invalida.",

                "MEDICION_GRUBBS_INVALIDA"
            );
        }

        // validar el identificador de la medicion

        if (
            !mongoose.isObjectIdOrHexString(
                medicion._id
            )
        ) {

            throw crearError(

                "El identificador de la medicion no es valido.",

                "ID_MEDICION_GRUBBS_INVALIDO"
            );
        }

        const id = String(
            medicion._id
        ).toLowerCase();

        // impedir mediciones duplicadas

        if (ids.has(id)) {

            throw crearError(

                "El conjunto contiene mediciones duplicadas.",

                "MEDICIONES_GRUBBS_DUPLICADAS"
            );
        }

        ids.add(id);

        // comprobar la identidad estadistica

        let identidadMedicion;

        try {

            identidadMedicion =
                construirConsultaEstadistica(
                    medicion
                );

        } catch (error) {

            throw crearError(

                "La identidad estadistica de una medicion no es valida.",

                "IDENTIDAD_GRUBBS_INVALIDA"
            );
        }

        // comprobar la compatibilidad con el conjunto

        for (const [campo, valor] of Object.entries(
            conjuntoControl
        )) {

            if (identidadMedicion[campo] !== valor) {

                throw crearError(

                    `La medicion no coincide con el campo ${campo}.`,

                    "IDENTIDAD_GRUBBS_INCOMPATIBLE"
                );
            }
        }

        // aceptar solamente mediciones iniciales

        if (medicion.tipoMedicion !== "inicial") {

            throw crearError(

                "El conjunto contiene una medicion de seguimiento.",

                "TIPO_MEDICION_GRUBBS_INVALIDO"
            );
        }

        // aceptar solamente mediciones validas

        if (medicion.estado !== "valida") {

            throw crearError(

                "El conjunto contiene una medicion no valida.",

                "ESTADO_MEDICION_GRUBBS_INVALIDO"
            );
        }

        // comprobar que exista una corrida asociada

        if (
            !mongoose.isObjectIdOrHexString(
                medicion.corridaId
            )
        ) {

            throw crearError(

                "La medicion no tiene una corrida valida.",

                "CORRIDA_GRUBBS_INVALIDA"
            );
        }

        // impedir la reutilizacion de mediciones vinculadas

        if (medicion.analisisId != null) {

            throw crearError(

                "La medicion ya pertenece a otro analisis.",

                "MEDICION_GRUBBS_VINCULADA"
            );
        }

        // comprobar el valor numerico

        if (!Number.isFinite(medicion.valor)) {

            throw crearError(

                "La medicion contiene un valor numerico invalido.",

                "VALOR_GRUBBS_INVALIDO"
            );
        }

        // comprobar la fecha almacenada

        if (
            !(medicion.fecha instanceof Date) ||
            !Number.isFinite(
                medicion.fecha.getTime()
            )
        ) {

            throw crearError(

                "La fecha de la medicion no es valida.",

                "FECHA_GRUBBS_INVALIDA"
            );
        }
    }

    // devolver el resultado de la validacion

    return {

        conjuntoValido: true,

        totalMediciones: mediciones.length,

        conjuntoControl,

        idsMediciones: Array.from(ids)
    };
}

module.exports = {
    validarConjuntoGrubbs
};
