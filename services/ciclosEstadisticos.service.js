
const mongoose = require("mongoose");

const CicloEstadistico = require(
    "../models/cicloEstadistico"
);

const {
    generarIdentidadEstadistica
} = require("../utils/identidadEstadisticaCCI_V2");

const {
    validarEntornoCCI_V2
} = require("../config/entornoCCI_V2");

// generar errores controlados

function errorServicio(status, mensaje) {
    return Object.assign(
        new Error(mensaje),
        { status }
    );
}

// verificar el entorno y la base de datos

function verificarEntorno() {

    let base;

    try {
        base = validarEntornoCCI_V2();
    } catch {
        throw errorServicio(
            503,
            "Entorno CCI V2 no disponible."
        );
    }

    if (
        mongoose.connection.readyState !== 1 ||
        mongoose.connection.name !== base
    ) {
        throw errorServicio(
            503,
            "Base de datos CCI V2 no disponible."
        );
    }
}

// validar el responsable de la operacion

function validarResponsable(uid) {

    if (
        typeof uid !== "string" ||
        !uid.trim() ||
        uid.trim().length > 128
    ) {
        throw errorServicio(
            401,
            "Usuario no autenticado."
        );
    }

    return uid.trim();
}

// comparar dos conjuntos de reactivos

function mismosReactivos(a, b) {

    const primero = Array.from(a, String).sort();
    const segundo = Array.from(b, String).sort();

    return (
        primero.length === segundo.length &&
        primero.every(
            (valor, indice) => valor === segundo[indice]
        )
    );
}

// identificar el motivo de un cambio de ciclo

function determinarMotivoCambio(actual, identidad) {

    if (!actual) {
        return "inicio_control";
    }

    const cambios = [];

    if (
        String(actual.departamentoId) !==
            identidad.departamentoId ||
        String(actual.analitoId) !==
            identidad.analitoId ||
        String(actual.equipoId) !==
            identidad.equipoId
    ) {
        throw errorServicio(
            409,
            "La identidad del analito no coincide con el ciclo actual."
        );
    }

    if (
        !mismosReactivos(
            actual.reactivoIds,
            identidad.reactivoIds
        )
    ) {
        cambios.push("cambio_reactivo");
    }

    if (
        actual.loteControl !== identidad.loteControl
    ) {
        cambios.push("cambio_lote_control");
    }

    if (
        actual.versionConfiguracion !==
        identidad.versionConfiguracion
    ) {
        cambios.push("cambio_configuracion");
    }

    if (cambios.length === 0) {
        return null;
    }

    if (cambios.length > 1) {
        return "cambio_multiple";
    }

    return cambios[0];
}

// normalizar los datos de identidad

function prepararIdentidad(datos, cicloId) {

    try {

        return generarIdentidadEstadistica({
            departamentoId: datos.departamentoId,
            analitoId: datos.analitoId,
            equipoId: datos.equipoId,
            reactivoIds: datos.reactivoIds,
            loteControl: datos.loteControl,
            versionConfiguracion:
                datos.versionConfiguracion,
            cicloEstadisticoId: String(cicloId)
        });

    } catch (error) {

        throw errorServicio(
            400,
            error.message
        );
    }
}

// obtener o crear un ciclo dentro de una transaccion

async function obtenerOCrearCicloEstadistico({
    datos,
    uid,
    session
} = {}) {

    verificarEntorno();

    uid = validarResponsable(uid);

    if (
        !session ||
        typeof session.inTransaction !== "function" ||
        !session.inTransaction()
    ) {
        throw errorServicio(
            500,
            "Se requiere una transaccion activa."
        );
    }

    if (
        !datos ||
        typeof datos !== "object" ||
        Array.isArray(datos)
    ) {
        throw errorServicio(
            400,
            "Los datos del ciclo no son validos."
        );
    }

    // generar un identificador para un posible ciclo nuevo

    const nuevoId = new mongoose.Types.ObjectId();

    const identidad = prepararIdentidad(
        datos,
        nuevoId
    );

    // recuperar el ciclo activo

    const actual = await CicloEstadistico.findOne({
        analitoId: identidad.analitoId,
        activo: true
    }).session(session);

    // recuperar el ultimo ciclo registrado

    const ultimo = await CicloEstadistico.findOne({
        analitoId: identidad.analitoId
    })
        .sort({ numeroCiclo: -1 })
        .session(session);

    // comprobar la continuidad de los ciclos

    if (
        actual &&
        (
            !ultimo ||
            String(actual._id) !== String(ultimo._id)
        )
    ) {
        throw errorServicio(
            409,
            "Existe una inconsistencia en el historial de ciclos."
        );
    }

    if (!actual && ultimo) {
        throw errorServicio(
            409,
            "Existe un historial sin ciclo activo. Se requiere revision."
        );
    }

    // impedir el regreso a una configuracion anterior

    if (
        actual &&
        identidad.versionConfiguracion <
            actual.versionConfiguracion
    ) {
        throw errorServicio(
            409,
            "La configuracion analitica esta desactualizada."
        );
    }

    // determinar si es necesario cambiar de ciclo

    const motivo = determinarMotivoCambio(
        actual,
        identidad
    );

    // conservar el ciclo cuando no existen cambios

    if (actual && motivo === null) {

        const identidadActual = prepararIdentidad(
            datos,
            actual._id
        );

        if (
            actual.claveEstadistica !==
            identidadActual.claveEstadistica
        ) {
            throw errorServicio(
                409,
                "La identidad del ciclo activo es inconsistente."
            );
        }

        return {
            ciclo: actual.toObject(),
            cicloCreado: false,
            cambioCiclo: false,
            motivo: null,
            cicloAnteriorId: null
        };
    }

    // determinar el numero del nuevo ciclo

    const numeroCiclo = actual
        ? actual.numeroCiclo + 1
        : 1;

    if (!Number.isSafeInteger(numeroCiclo)) {
        throw errorServicio(
            409,
            "El numero de ciclo excede el limite permitido."
        );
    }

    // utilizar la misma fecha para cerrar e iniciar

    const fechaCambio = new Date();

    // cerrar el ciclo anterior sin eliminar informacion

    if (actual) {

        actual.activo = false;
        actual.fechaCierre = fechaCambio;
        actual.cerradoPor = uid;

        await actual.save({ session });
    }

    // crear el nuevo ciclo estadistico

    const nuevoCiclo = new CicloEstadistico({

        _id: nuevoId,

        departamentoId:
            identidad.departamentoId,

        analitoId:
            identidad.analitoId,

        equipoId:
            identidad.equipoId,

        reactivoIds:
            identidad.reactivoIds,

        loteControl:
            identidad.loteControl,

        versionConfiguracion:
            identidad.versionConfiguracion,

        claveEstadistica:
            identidad.claveEstadistica,

        numeroCiclo,

        cicloAnteriorId:
            actual ? actual._id : null,

        motivoInicio: motivo,

        fechaInicio: fechaCambio,

        activo: true,

        creadoPor: uid
    });

    await nuevoCiclo.save({ session });

    // devolver el resultado de la operacion

    return {
        ciclo: nuevoCiclo.toObject(),
        cicloCreado: true,
        cambioCiclo: Boolean(actual),
        motivo,
        cicloAnteriorId:
            actual ? String(actual._id) : null
    };
}

// consultar el historial de ciclos de un analito

async function consultarCiclosEstadisticos(analitoId) {

    verificarEntorno();

    if (
        typeof analitoId !== "string" ||
        !/^[a-f0-9]{24}$/i.test(analitoId)
    ) {
        throw errorServicio(
            400,
            "El identificador del analito no es valido."
        );
    }

    return CicloEstadistico.find({
        analitoId
    })
        .sort({ numeroCiclo: -1 })
        .lean();
}

// exportar las funciones del servicio

module.exports = {
    obtenerOCrearCicloEstadistico,
    consultarCiclosEstadisticos,
    determinarMotivoCambio,
    mismosReactivos
};
