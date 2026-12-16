
const mongoose = require("mongoose");

const Medicion = require("../models/medicion");

const Analisis = require("../models/analisis");

const {
    construirConsultaEstadistica
} = require("./consultasEstadisticasCCI_V2");

const {
    validarConjuntoGrubbs
} = require("./validarConjuntoGrubbs");

// construir errores controlados

function crearError(mensaje, codigo) {

    const error = new Error(mensaje);

    error.status = 409;

    error.codigo = codigo;

    return error;
}

// vincular las mediciones iniciales con su analisis

async function vincularMedicionesAnalisis(datos = {}) {

    const {
        mediciones,
        analisisId,
        session
    } = datos;

    // comprobar el identificador del analisis

    if (!mongoose.isObjectIdOrHexString(analisisId)) {

        throw crearError(

            "El identificador del analisis no es valido.",

            "ID_ANALISIS_GRUBBS_INVALIDO"
        );
    }

    // exigir una transaccion activa

    if (
        !session ||
        typeof session.inTransaction !== "function" ||
        !session.inTransaction()
    ) {

        throw crearError(

            "La vinculacion requiere una transaccion activa.",

            "TRANSACCION_GRUBBS_REQUERIDA"
        );
    }

    // validar las mediciones disponibles

    const validacion =
        validarConjuntoGrubbs(datos);

    const {
        conjuntoControl,
        idsMediciones
    } = validacion;

    // recuperar el analisis dentro de la misma transaccion

    const analisis = await Analisis.findOne({

        _id: analisisId,

        ...conjuntoControl

    })
        .session(session)
        .lean();

    // comprobar que exista un analisis compatible

    if (!analisis) {

        throw crearError(

            "No existe un analisis compatible con el conjunto estadistico.",

            "ANALISIS_GRUBBS_NO_COMPATIBLE"
        );
    }

    // comprobar la identidad almacenada del analisis

    let identidadAnalisis;

    try {

        identidadAnalisis =
            construirConsultaEstadistica(analisis);

    } catch (error) {

        throw crearError(

            "La identidad estadistica del analisis no es valida.",

            "IDENTIDAD_ANALISIS_GRUBBS_INVALIDA"
        );
    }

    // impedir la vinculacion con otro ciclo o nivel

    for (const [campo, valor] of Object.entries(
        conjuntoControl
    )) {

        if (identidadAnalisis[campo] !== valor) {

            throw crearError(

                `El analisis no coincide con el campo ${campo}.`,

                "IDENTIDAD_ANALISIS_GRUBBS_INCOMPATIBLE"
            );
        }
    }

    // comprobar que el analisis permita la vinculacion inicial

    const estadosPermitidos = [

        "completo",

        "pendiente_revision",

        "requiere_revision_empate"
    ];

    if (!estadosPermitidos.includes(analisis.estado)) {

        throw crearError(

            "El estado del analisis no permite la vinculacion inicial.",

            "ESTADO_ANALISIS_GRUBBS_INVALIDO"
        );
    }

    // construir el filtro de actualizacion

    const filtro = {

        ...conjuntoControl,

        _id: {
            $in: idsMediciones
        },

        analisisId: null,

        estado: "valida",

        tipoMedicion: "inicial",

        corridaId: {
            $ne: null
        }
    };

    // vincular exclusivamente las mediciones disponibles

    const resultado = await Medicion.updateMany(

        filtro,

        {
            $set: {
                analisisId
            }
        },

        {
            session,
            runValidators: true
        }
    );

    // comprobar que se actualizaron todas las mediciones

    if (
        resultado.acknowledged !== true ||
        resultado.matchedCount !== validacion.totalMediciones ||
        resultado.modifiedCount !== validacion.totalMediciones
    ) {

        throw crearError(

            `No fue posible vincular las ${validacion.totalMediciones} mediciones del conjunto.`,

            "VINCULACION_GRUBBS_INCOMPLETA"
        );
    }

    // devolver el resultado de la vinculacion

    return {

        totalVinculadas: resultado.modifiedCount,

        analisisId
    };
}

module.exports = {

    vincularMedicionesAnalisis
};
