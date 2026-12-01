
const ParametroControl = require("../models/parametroControl");

// funcion para obtener los parametros objetivo vigentes

async function obtenerParametrosVigentes({
    prueba,
    nivelControl,
    lote,
    equipo,
    session = null
} = {}) {

    // construir los datos de identificacion

    const camposIdentificacion = {
        prueba,
        nivelControl,
        lote,
        equipo
    };

    const conjuntoControl = {};

    // validar y normalizar los datos de identificacion

    for (const [campo, valor] of Object.entries(
        camposIdentificacion
    )) {

        if (
            typeof valor !== "string" ||
            valor.trim() === ""
        ) {
            const error = new Error(
                `El campo ${campo} es obligatorio.`
            );

            error.status = 400;

            throw error;
        }

        conjuntoControl[campo] = valor.trim();

    }

    // construir la consulta de parametros activos

    const consulta = ParametroControl.find({
        ...conjuntoControl,
        activo: true
    }).limit(2);

    // utilizar la sesion cuando exista una transaccion

    if (session) {
        consulta.session(session);
    }

    // consultar los parametros en mongodb

    const parametros = await consulta.lean();

    // comprobar que exista una version activa

    if (parametros.length === 0) {

        const error = new Error(
            "No existen parametros objetivo activos para este conjunto de control."
        );

        error.status = 409;
        error.codigo = "PARAMETROS_NO_ACTIVOS";

        throw error;
    }

    // comprobar que exista una sola version activa

    if (parametros.length !== 1) {

        const error = new Error(
            "Se encontraron multiples versiones activas para el mismo conjunto de control."
        );

        error.status = 409;
        error.codigo = "MULTIPLES_VERSIONES_ACTIVAS";

        throw error;
    }

    const parametro = parametros[0];

    // comprobar el estado de validacion

    if (parametro.estado !== "validado") {

        const error = new Error(
            "Los parametros activos no se encuentran validados."
        );

        error.status = 409;
        error.codigo = "PARAMETROS_NO_VALIDADOS";

        throw error;
    }

    // comprobar los valores estadisticos

    if (
        !Number.isFinite(parametro.media) ||
        !Number.isFinite(parametro.desviacionEstandar) ||
        parametro.desviacionEstandar <= 0
    ) {

        const error = new Error(
            "Los parametros estadisticos vigentes no son validos."
        );

        error.status = 409;
        error.codigo = "PARAMETROS_ESTADISTICOS_INVALIDOS";

        throw error;
    }

    // comprobar el numero de version

    if (
        !Number.isSafeInteger(parametro.version) ||
        parametro.version < 1
    ) {

        const error = new Error(
            "La version de los parametros no es valida."
        );

        error.status = 409;
        error.codigo = "VERSION_INVALIDA";

        throw error;
    }

    // comprobar la trazabilidad de la validacion

    if (
        typeof parametro.validadoPor !== "string" ||
        parametro.validadoPor.trim() === "" ||
        !(parametro.fechaValidacion instanceof Date) ||
        !Number.isFinite(
            parametro.fechaValidacion.getTime()
        )
    ) {

        const error = new Error(
            "Los parametros no cuentan con una validacion documentada."
        );

        error.status = 409;
        error.codigo = "VALIDACION_NO_DOCUMENTADA";

        throw error;
    }

    // comprobar la trazabilidad de la activacion

    if (
        typeof parametro.activadoPor !== "string" ||
        parametro.activadoPor.trim() === "" ||
        !(parametro.fechaActivacion instanceof Date) ||
        !Number.isFinite(
            parametro.fechaActivacion.getTime()
        )
    ) {

        const error = new Error(
            "Los parametros no cuentan con una activacion documentada."
        );

        error.status = 409;
        error.codigo = "ACTIVACION_NO_DOCUMENTADA";

        throw error;
    }

    // comprobar la coherencia de las fechas

    if (
        parametro.fechaActivacion.getTime() <
            parametro.fechaValidacion.getTime() ||
        parametro.fechaActivacion.getTime() > Date.now()
    ) {

        const error = new Error(
            "Las fechas de validacion y activacion no son coherentes."
        );

        error.status = 409;
        error.codigo = "FECHAS_PARAMETROS_INVALIDAS";

        throw error;
    }

    // comprobar que la version activa no este desactivada

    if (
        parametro.fechaDesactivacion !== null ||
        parametro.desactivadoPor !== null
    ) {

        const error = new Error(
            "La version activa contiene datos de desactivacion."
        );

        error.status = 409;
        error.codigo = "ESTADO_ACTIVACION_INCONSISTENTE";

        throw error;
    }

    // devolver los parametros objetivo vigentes

    return {
        parametroId: parametro._id.toString(),

        prueba: parametro.prueba,
        nivelControl: parametro.nivelControl,
        lote: parametro.lote,
        equipo: parametro.equipo,

        version: parametro.version,
        versionParametros: parametro._id.toString(),

        media: parametro.media,
        desviacionEstandar: parametro.desviacionEstandar,

        estado: parametro.estado,
        activo: parametro.activo,

        fechaValidacion: parametro.fechaValidacion,
        validadoPor: parametro.validadoPor,

        fechaActivacion: parametro.fechaActivacion,
        activadoPor: parametro.activadoPor
    };

}



// exportar las funciones

module.exports = {
    obtenerParametrosVigentes
};
