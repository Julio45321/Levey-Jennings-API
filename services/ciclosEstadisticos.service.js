const mongoose = require("mongoose");

const CicloEstadistico = require(
    "../models/cicloEstadistico"
);

const {
    generarIdentidadEstadistica,
    ESQUEMA_ANTERIOR,
    ESQUEMA_POR_NIVEL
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
            identidad.equipoId ||
        (actual.nivelControl ?? null) !== (identidad.nivelControl ?? null)
    ) {
        throw errorServicio(
            409,
            "La identidad del analito no coincide con el ciclo actual."
        );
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
            esquema: datos.nivelControl == null ? ESQUEMA_ANTERIOR : ESQUEMA_POR_NIVEL,
            nivelControl: datos.nivelControl,
            departamentoId: datos.departamentoId,
            analitoId: datos.analitoId,
            equipoId: datos.equipoId,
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

    // delimitar las consultas al nivel correspondiente
    const filtroCiclo = {
        analitoId: identidad.analitoId,
        nivelControl: identidad.nivelControl ?? null
    };
    const incompatible = await CicloEstadistico.findOne({
        analitoId: identidad.analitoId,
        activo: true,
        nivelControl: identidad.esquema === ESQUEMA_POR_NIVEL ? null : { $ne: null }
    }).session(session);
    if (incompatible) throw errorServicio(409, "Existe un ciclo activo de otro esquema. Se requiere una transicion controlada.");
    const actual = await CicloEstadistico.findOne({ ...filtroCiclo, activo: true }).session(session);
    const ultimo = await CicloEstadistico.findOne(filtroCiclo).sort({ numeroCiclo: -1 }).session(session);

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

    if (!actual && ultimo && ultimo.motivoCierre !== "finalizacion_lote") {
        throw errorServicio(
            409,
            "Existe un historial sin ciclo activo. Se requiere revision."
        );
    }

    if (!actual && ultimo && (ultimo.loteControl === identidad.loteControl || identidad.versionConfiguracion < ultimo.versionConfiguracion || String(ultimo.departamentoId) !== identidad.departamentoId || String(ultimo.equipoId) !== identidad.equipoId)) {
        throw errorServicio(409, "Se requiere un lote nuevo y una configuracion compatible.");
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
        actual || ultimo,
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

    const numeroCiclo = ultimo
        ? ultimo.numeroCiclo + 1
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
        esquema: identidad.esquema,
        nivelControl: identidad.nivelControl,

        departamentoId:
            identidad.departamentoId,

        analitoId:
            identidad.analitoId,

        equipoId:
            identidad.equipoId,

        loteControl:
            identidad.loteControl,

        versionConfiguracion:
            identidad.versionConfiguracion,

        claveEstadistica:
            identidad.claveEstadistica,

        numeroCiclo,

        cicloAnteriorId:
            ultimo ? ultimo._id : null,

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
        cambioCiclo: Boolean(ultimo),
        motivo,
        cicloAnteriorId:
            ultimo ? String(ultimo._id) : null
    };
}

// finalizar exclusivamente el ciclo seleccionado en una jornada vigente
async function finalizarLoteEnSesion({ jornadaId, analitoId, cicloId, uid, session }) {
    verificarEntorno();
    uid = validarResponsable(uid);
    if (![jornadaId, analitoId, cicloId].every(v => typeof v === "string" && /^[a-f0-9]{24}$/i.test(v))) throw errorServicio(400, "Identificador invalido.");
    if (!session || !session.inTransaction()) throw errorServicio(500, "Transaccion activa requerida.");
    const jornada = await require('../models/registroDiario').findById(jornadaId).session(session);
    const fila = jornada?.analitos.find(a => String(a.analitoId) === analitoId);
    if (!fila || jornada.estado !== 'abierto' || fila.estado !== 'pendiente' || jornada.fechaRegistro.toISOString().slice(0,10) !== require('../utils/fechasLaboratorio').obtenerFechaLaboratorio()) throw errorServicio(409, "Captura no disponible.");
    const ciclo = await CicloEstadistico.findOne({_id:cicloId, analitoId, departamentoId:jornada.departamentoId, equipoId:fila.equipoId, versionConfiguracion:fila.versionConfiguracion, nivelControl:{$in:['Nivel 1','Nivel 2','Nivel 3']}}).session(session);
    if (!ciclo || !fila.nivelesControl.some(n=>n.nivelControl===ciclo.nivelControl)) throw errorServicio(404, "Ciclo no encontrado.");
    if (!ciclo.activo) throw errorServicio(409, "El ciclo ya no esta activo.");
    const pendiente = await require('../models/analisis').findOne({cicloEstadisticoId:ciclo._id,estado:{$in:['pendiente_revision','requiere_reemplazo','requiere_revision_empate']}}).session(session);
    if (pendiente) throw errorServicio(409, "Resuelva la revision de Grubbs antes de finalizar el lote.");
    ciclo.activo = false;
    ciclo.fechaCierre = new Date();
    ciclo.cerradoPor = uid;
    ciclo.motivoCierre = 'finalizacion_lote';
    await ciclo.save({session});
    return ciclo.toObject();
}

async function finalizarLote(datos) {
    verificarEntorno();
    const session = await mongoose.startSession();
    try {
        let resultado;
        await session.withTransaction(async () => {
            resultado = await finalizarLoteEnSesion({ ...datos, session });
        });
        return resultado;
    } finally { await session.endSession(); }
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
        .sort({ nivelControl: 1, numeroCiclo: -1 })
        .lean();
}

// exportar las funciones del servicio

module.exports = {
    obtenerOCrearCicloEstadistico,
    consultarCiclosEstadisticos,
    finalizarLote,
    finalizarLoteEnSesion,
    determinarMotivoCambio
};
