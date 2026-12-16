const mongoose = require("mongoose");

const Analisis = require("../models/analisis");
const Medicion = require("../models/medicion");

const {
    pruebaGrubbsPrecisa
} = require("../utils/grubbs");

const {
    calcularEstadisticasPrecisas
} = require("../utils/estadisticas");

const {
    construirConsultaEstadistica
} = require("../utils/consultasEstadisticasCCI_V2");

const {
    validarIdentidadEstadisticaCCI_V2
} = require("../utils/validarIdentidadEstadisticaCCI_V2");

const {
    obtenerConjuntoGrubbs
} = require("../utils/conjuntoGrubbs");

const {
    validarConjuntoGrubbs
} = require("../utils/validarConjuntoGrubbs");

const {
    vincularMedicionesAnalisis
} = require("../utils/vincularMedicionesGrubbs");

// construir errores controlados

function crearError(mensaje, codigo) {

    const error = new Error(mensaje);

    error.status = 409;

    error.codigo = codigo;

    return error;
}

// preparar el analisis estadistico de grubbs

function prepararAnalisisGrubbs(mediciones, cantidad = 20) {

    if (
        ![20, 40].includes(cantidad) ||
        !Array.isArray(mediciones) ||
        mediciones.length !== cantidad
    ) {

        throw crearError(

            `El analisis de Grubbs requiere exactamente ${cantidad} mediciones.`,

            "CANTIDAD_GRUBBS_INVALIDA"
        );
    }

    // preparar los datos para el motor estadistico

    const datos = mediciones.map(medicion => ({

        fecha: medicion.fecha,

        valor: medicion.valor
    }));

    // ejecutar la prueba de grubbs

    const resultado = pruebaGrubbsPrecisa(datos);

    if (!resultado || resultado.error) {

        throw crearError(

            resultado?.error ||
                "No se pudo calcular la prueba de Grubbs.",

            "CALCULO_GRUBBS_INVALIDO"
        );
    }

    // determinar el estado del analisis

    let estado = "completo";

    if (resultado.requiereRevisionEmpate) {

        estado = "requiere_revision_empate";

    } else if (resultado.esAtipico) {

        estado = "pendiente_revision";

        const sospechosa =
            mediciones[resultado.indiceSospechoso];

        if (!sospechosa) {

            throw crearError(

                "No se pudo identificar la medicion sospechosa.",

                "MEDICION_SOSPECHOSA_NO_IDENTIFICADA"
            );
        }

        resultado.medicionSospechosa = {

            id: sospechosa._id,

            fecha: sospechosa.fecha,

            valor: sospechosa.valor,

            nivelControl: sospechosa.nivelControl
        };
    }

    return {

        estado,

        resultadoGrubbs: resultado
    };
}

// crear automaticamente el analisis de grubbs

async function crearAnalisisGrubbsAutomatico(
    datos = {},
    { habilitar40 = false } = {}
) {

    const { session } = datos;

    // exigir una transaccion activa

    if (
        !session ||
        typeof session.inTransaction !== "function" ||
        !session.inTransaction()
    ) {

        throw crearError(

            "El analisis debe crearse dentro de una transaccion.",

            "TRANSACCION_GRUBBS_REQUERIDA"
        );
    }

    // construir la consulta estadistica

    const conjuntoControl =
        construirConsultaEstadistica(datos);

    // preparar los campos descriptivos del analisis

    const camposDescriptivos = {};

    for (const campo of [
        "prueba",
        "nivelControl",
        "lote",
        "equipo"
    ]) {

        if (
            typeof datos[campo] !== "string" ||
            !datos[campo].trim()
        ) {

            throw crearError(

                `El campo ${campo} es obligatorio.`,

                "IDENTIFICACION_GRUBBS_INVALIDA"
            );
        }

        camposDescriptivos[campo] =
            datos[campo].trim();
    }

    // preparar la identidad estadistica persistente

    let identidadEstadistica = {};

    if (conjuntoControl.claveEstadistica !== null) {

        const identidad =
            validarIdentidadEstadisticaCCI_V2(
                datos
            );

        identidadEstadistica = {

            claveEstadistica:
                identidad.claveEstadistica,

            cicloEstadisticoId:
                identidad.cicloEstadisticoId,

            departamentoId:
                identidad.departamentoId,

            analitoId:
                identidad.analitoId,

            equipoId:
                identidad.equipoId,

            versionConfiguracion:
                identidad.versionConfiguracion
        };
    }

    // comprobar si existe un analisis del mismo conjunto

    const analisisExistente =
        await Analisis.findOne({

            ...conjuntoControl,

            estado: {

                $in: [

                    "en_recopilacion",

                    "pendiente_revision",

                    "requiere_reemplazo",

                    "requiere_revision_empate",

                    "completo"
                ]
            }
        })

            .sort({
                createdAt: -1,
                _id: -1
            })

            .session(session)

            .lean();

    if (analisisExistente) {

        // comprobar la identidad del analisis existente

        let identidadExistente;

        try {

            identidadExistente =
                construirConsultaEstadistica(
                    analisisExistente
                );

        } catch (error) {

            throw crearError(

                "El analisis existente contiene una identidad invalida.",

                "IDENTIDAD_ANALISIS_GRUBBS_INVALIDA"
            );
        }

        for (const [campo, valor] of Object.entries(
            conjuntoControl
        )) {

            if (identidadExistente[campo] !== valor) {

                throw crearError(

                    "El analisis existente pertenece a otro conjunto.",

                    "IDENTIDAD_ANALISIS_GRUBBS_INCOMPATIBLE"
                );
            }
        }

        return {

            creado: false,

            motivo:
                "Ya existe un analisis para este conjunto de control.",

            analisisId: analisisExistente._id,

            estado: analisisExistente.estado
        };
    }

    // recuperar las mediciones disponibles

    const conjunto = await obtenerConjuntoGrubbs({

        ...datos,

        session
    });

    // devolver el progreso si faltan mediciones

    if (!conjunto.conjuntoCompleto) {

        return {

            creado: false,

            motivo: "Conjunto incompleto.",

            medicionesAcumuladas:
                conjunto.totalSeleccionadas,

            medicionesFaltantes:
                (conjunto.medicionesRequeridas ?? 20) - conjunto.totalSeleccionadas,

            ...(datos.cantidadPorDia !== undefined ? { diasCompletos: conjunto.diasCompletos, diasFaltantes: conjunto.diasFaltantes } : {})
        };
    }

    // mantener bloqueada la captura ordinaria de cuarenta hasta completar el flujo de revision
    if (datos.cantidadPorDia === 2 && habilitar40 !== true) {
        return { creado: false, motivo: "Conjunto completo; calculo de 40 mediciones pendiente de integracion.", medicionesAcumuladas: conjunto.totalSeleccionadas, medicionesFaltantes: 0, diasCompletos: conjunto.diasCompletos, diasFaltantes: 0, calculoPendiente: true };
    }

    // validar la cantidad y los dias antes del calculo
    const cantidad = datos.cantidadPorDia === 2 ? 40 : 20;

    validarConjuntoGrubbs({

        ...datos,

        mediciones: conjunto.mediciones
    });

    // ejecutar la prueba de grubbs

    const preparacion =
        prepararAnalisisGrubbs(
            conjunto.mediciones, cantidad
        );

    const {
        resultadoGrubbs,
        estado
    } = preparacion;

    // calcular los estadisticos del conjunto

    const valores = conjunto.mediciones.map(
        medicion => medicion.valor
    );

    const estadisticas =
        calcularEstadisticasPrecisas(valores, cantidad);

    if (
        !estadisticas ||
        estadisticas.error ||
        !Number.isFinite(estadisticas.media) ||
        !Number.isFinite(
            estadisticas.desviacionEstandar
        )
    ) {

        throw crearError(

            "No se pudieron calcular los estadisticos del conjunto.",

            "ESTADISTICAS_GRUBBS_INVALIDAS"
        );
    }

    // determinar si los estadisticos son definitivos

    const estadisticasDefinitivas =
        estado === "completo";

    const mediaFinal =
        estadisticasDefinitivas

            ? estadisticas.media

            : null;

    const desviacionFinal =
        estadisticasDefinitivas

            ? estadisticas.desviacionEstandar

            : null;

    const coeficienteVariacionFinal =
        estadisticasDefinitivas

            ? estadisticas.coeficienteVariacion

            : null;

    // generar el identificador del nuevo analisis

    const analisisId =
        new mongoose.Types.ObjectId();

    // crear el documento dentro de la transaccion

    const [nuevoAnalisis] =
        await Analisis.create(

            [
                {

                    _id: analisisId,

                    ...camposDescriptivos,

                    ...identidadEstadistica,

                    media: mediaFinal,

                    desviacionEstandar:
                        desviacionFinal,

                    coeficienteVariacion:
                        coeficienteVariacionFinal,

                    totalMediciones: cantidad,

                    medicionesRequeridas: cantidad,

                    totalMedicionesValidas:

                        estado === "pendiente_revision"

                            ? cantidad - 1

                            : estado === "requiere_revision_empate"

                                ? 0

                                : cantidad,

                    mediciones:
                        conjunto.mediciones.map(
                            medicion => ({

                                fecha: medicion.fecha,

                                valor: medicion.valor
                            })
                        ),

                    analisisGrubbs:
                        resultadoGrubbs,

                    estado
                }
            ],

            { session }
        );

    // vincular todas las mediciones con el analisis

    await vincularMedicionesAnalisis({

        ...datos,

        mediciones: conjunto.mediciones,

        analisisId,

        session
    });

    // marcar la medicion sospechosa para investigacion

    if (estado === "pendiente_revision") {

        const sospechosa =
            resultadoGrubbs.medicionSospechosa;

        if (!sospechosa?.id) {

            throw crearError(

                "No se identifico la medicion sospechosa.",

                "MEDICION_SOSPECHOSA_NO_IDENTIFICADA"
            );
        }

        const actualizacion =
            await Medicion.updateOne(

                {

                    ...conjuntoControl,

                    _id: sospechosa.id,

                    analisisId,

                    estado: "valida",

                    tipoMedicion: "inicial"
                },

                {

                    $set: {

                        estado: "pendiente_revision"
                    }
                },

                {

                    session,

                    runValidators: true
                }
            );

        if (
            actualizacion.acknowledged !== true ||
            actualizacion.matchedCount !== 1 ||
            actualizacion.modifiedCount !== 1
        ) {

            throw crearError(

                "No se pudo marcar la medicion sospechosa.",

                "ACTUALIZACION_SOSPECHOSA_INCOMPLETA"
            );
        }
    }

    // devolver el resultado del nuevo analisis

    return {

        creado: true,

        analisisId: nuevoAnalisis._id,

        nivelControl:
            conjuntoControl.nivelControl,

        ...identidadEstadistica,

        estado: nuevoAnalisis.estado,

        totalMediciones: cantidad,

        esAtipico:
            resultadoGrubbs.esAtipico,

        requiereRevisionEmpate:
            resultadoGrubbs.requiereRevisionEmpate
    };
}

module.exports = {

    prepararAnalisisGrubbs,

    crearAnalisisGrubbsAutomatico
};
