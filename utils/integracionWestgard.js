const { validarIdentidadesPorNivel } = require("./identidadesCorridaPorNivel");
const { construirConsultaEstadistica } = require("./consultasEstadisticasCCI_V2");

const {

    obtenerParametrosVigentes

} = require("./parametrosControl");

const {

    recuperarHistorialMultinivelWestgard,

    obtenerCronologiaCorridasWestgard,

    verificarContinuidadMultinivelWestgard,

    prepararHistorialCombinadoWestgard,

    prepararMedicionesActualesWestgard,

    integrarHistorialesWestgard

} = require("./historialWestgard");

const {

    evaluarWestgardAutomatico

} = require("./westgard");

const {

    obtenerFechaLaboratorio,

    validarFechaCalendario

} = require("./fechasLaboratorio");

// adaptar las alertas del motor al modelo de almacenamiento

function adaptarAlertasWestgard(alertas) {

    if (!Array.isArray(alertas)) {

        throw new Error(

            "Las alertas de Westgard deben ser un arreglo."

        );

    }

    return alertas.map(alerta => {

        const {

            numeroAlerta,

            regla,

            tipo,

            tipoError,

            origen,

            alcance,

            mensaje,

            ...evidencia

        } = alerta;

        if (Object.keys(evidencia).length === 0) {

            throw new Error(

                "La alerta de Westgard no contiene evidencia."

            );

        }

        return {

            numeroAlerta,

            regla,

            tipo,

            tipoError,

            origen,

            alcance,

            mensaje,

            evidencia: structuredClone(evidencia)

        };

    });

}

// clasificar automaticamente los niveles de control

async function clasificarNivelesControl(datos = {}) {

    const { fechaCorrida, niveles, session = null } = datos;

    // validar la identidad antes de consultar cualquier nivel

    const identidades = datos.controles === undefined ? null : validarIdentidadesPorNivel(datos, Array.isArray(niveles) ? niveles.map(n => n.nombre) : []);
    if (!identidades) construirConsultaEstadistica(datos, { porNivel: false });

    // validar la fecha de la corrida

 // validar la fecha de calendario del laboratorio

if (!validarFechaCalendario(fechaCorrida)) {

    throw new Error(

        "La fecha de la corrida no es valida."

    );

}

const fechaActual = obtenerFechaLaboratorio();

    if (fechaCorrida > fechaActual) {

        throw new Error(

            "La fecha de la corrida no puede ser futura."

        );

    }

    // validar los niveles de control

    if (

        !Array.isArray(niveles) ||

        niveles.length < 1 ||

        niveles.length > 3

    ) {

        throw new Error(

            "La corrida debe contener entre uno y tres niveles."

        );

    }

    const nombresEncontrados = new Set();

    const nivelesClasificados = [];

    const parametrosPorNivel = [];

    // consultar los parametros de cada nivel

    for (const nivel of niveles) {

        if (

            !nivel ||

            !["Nivel 1", "Nivel 2", "Nivel 3"]

                .includes(nivel.nombre) ||

            !["bajo", "normal", "alto"]

                .includes(nivel.tipo) ||

            nombresEncontrados.has(nivel.nombre)

        ) {

            throw new Error(

                "Se encontro un nivel invalido o duplicado."

            );

        }

        const cantidadMediciones = nivel.cantidadMediciones ?? 1;
        if (![1, 2].includes(cantidadMediciones)) {
            throw new Error("Cantidad de mediciones por nivel invalida.");
        }
        nombresEncontrados.add(nivel.nombre);

        let parametros = null;

        try {

            parametros = await obtenerParametrosVigentes({
                ...(identidades ? identidades.get(nivel.nombre) : datos),
                nivelControl: nivel.nombre,
                session
            });

        } catch (error) {

            // solamente la ausencia de parametros permite

            // clasificar el nivel como inicial

            if (error.codigo !== "PARAMETROS_NO_ACTIVOS") {

                throw error;

            }

        }

        if (parametros) {

            // comprobar la vigencia en la fecha de la corrida

// obtener el dia local en que se activaron los parametros

const fechaActivacion = obtenerFechaLaboratorio(

    parametros.fechaActivacion

);

            if (fechaActivacion > fechaCorrida) {

                const error = new Error(

                    `Los parametros de ${nivel.nombre} ` +

                    "no estaban activos en la fecha de la corrida."

                );

                error.status = 409;

                error.codigo = "PARAMETROS_NO_VIGENTES_EN_FECHA";

                throw error;

            }

            // clasificar como seguimiento

            nivelesClasificados.push({

                nombre: nivel.nombre,

                tipo: nivel.tipo,

                cantidadMediciones,
                tipoMedicion: "seguimiento"

            });

            parametrosPorNivel.push(parametros);

        } else {

            // clasificar como etapa inicial

            nivelesClasificados.push({

                nombre: nivel.nombre,

                tipo: nivel.tipo,

                cantidadMediciones,
                tipoMedicion: "inicial"

            });

        }

    }

    // identificar los niveles iniciales

    const nivelesIniciales = nivelesClasificados.filter(

        nivel => nivel.tipoMedicion === "inicial"

    );

    // identificar los niveles de seguimiento

    const nivelesSeguimiento = nivelesClasificados.filter(

        nivel => nivel.tipoMedicion === "seguimiento"

    );

    // determinar el tipo general de corrida

    let tipoCorrida;

    if (nivelesIniciales.length === niveles.length) {

        tipoCorrida = "inicial";

    } else if (

        nivelesSeguimiento.length === niveles.length

    ) {

        tipoCorrida = "seguimiento";

    } else {

        tipoCorrida = "mixta";

    }

    // devolver la clasificacion completa

    return {

        clasificacionCompleta: true,
        ...(identidades ? { identidadPorNivel: true } : {}),

        tipoCorrida,

        totalNiveles: niveles.length,

        totalNivelesIniciales: nivelesIniciales.length,

        totalNivelesSeguimiento: nivelesSeguimiento.length,
        totalMedicionesIniciales: nivelesIniciales.reduce((total, nivel) => total + nivel.cantidadMediciones, 0),
        totalMedicionesSeguimiento: nivelesSeguimiento.reduce((total, nivel) => total + nivel.cantidadMediciones, 0),

        aplicaGrubbs: nivelesIniciales.length > 0,

        aplicaWestgard: nivelesSeguimiento.length > 0,

        niveles: nivelesClasificados,

        nivelesIniciales,

        nivelesSeguimiento,

        parametrosPorNivel

    };

}

// ejecutar la evaluacion automatica de westgard

async function ejecutarEvaluacionWestgard({

    corridaId,

    fechaCorrida,

    clasificacion,

    medicionesActuales,

    session = null

} = {}) {

    // validar la clasificacion de la corrida

    if (

        !clasificacion ||

        clasificacion.clasificacionCompleta !== true

    ) {

        throw new Error(

            "La corrida no ha sido clasificada correctamente."

        );

    }

    // omitir westgard cuando todos los niveles sean iniciales

    if (!clasificacion.aplicaWestgard) {

        return {

            aplicaWestgard: false,

            evaluacion: null,

            evaluacionParaGuardar: null,

            estadoCorrida: "registrada"

        };

    }

    // exigir transaccion para la evaluacion con identidades independientes
    if (clasificacion.identidadPorNivel === true && (!session || !session.inTransaction())) {
        throw Object.assign(new Error("Se requiere una transaccion activa."), { status: 409, codigo: "TRANSACCION_REQUERIDA" });
    }

    // validar las mediciones recibidas

    if (!Array.isArray(medicionesActuales)) {

        throw new Error(

            "Las mediciones actuales no son validas."

        );

    }

    // recuperar los parametros de seguimiento

    const parametrosPorNivel =

        clasificacion.parametrosPorNivel;

    // seleccionar exclusivamente las mediciones de seguimiento

    const medicionesSeguimiento =

        medicionesActuales.filter(

            medicion =>

                medicion.tipoMedicion === "seguimiento"

        );

    if (

        medicionesSeguimiento.length !==

        (clasificacion.totalMedicionesSeguimiento ?? clasificacion.totalNivelesSeguimiento)

    ) {

        throw new Error(

            "La cantidad de mediciones de seguimiento no coincide."

        );

    }

    // validar la distribucion completa antes de evaluar seguimiento
    const distribucion = clasificacion.niveles.map(
        nivel => nivel.cantidadMediciones ?? 1
    );

    if (distribucion.some(cantidad => ![1, 2].includes(cantidad))) {
        throw new Error("La distribucion de mediciones no es valida.");
    }

    // contrastar las cantidades declaradas con las mediciones reales de seguimiento
    const nivelesSeguimiento = clasificacion.niveles.filter(nivel => nivel.tipoMedicion === "seguimiento");
    if (nivelesSeguimiento.length !== parametrosPorNivel.length ||
        nivelesSeguimiento.some(nivel => medicionesSeguimiento.filter(m => m.nivelControl === nivel.nombre).length !== (nivel.cantidadMediciones ?? 1))) {
        throw new Error("Las cantidades de seguimiento no coinciden por nivel.");
    }

    // preparar las mediciones actuales

    const medicionesActualesPreparadas =

        prepararMedicionesActualesWestgard({

            medicionesActuales: medicionesSeguimiento,

            parametrosPorNivel,

            corridaId,

            fechaCorrida

        });

    // recuperar el historial de cada nivel

    const historialMultinivel =

        await recuperarHistorialMultinivelWestgard({

            parametrosPorNivel,

            totalMediciones: medicionesSeguimiento.length,

            fechaCorrida,

            session

        });

    // recuperar la cronologia de las corridas

    const cronologia =

        await obtenerCronologiaCorridasWestgard({

            historialMultinivel,

            session

        });

    // verificar la continuidad historica

    const continuidadMultinivel =

        verificarContinuidadMultinivelWestgard({

            historialMultinivel,

            cronologia

        });

    // preparar las ventanas combinadas

    const historialCombinado =

        prepararHistorialCombinadoWestgard({

            medicionesActualesPreparadas,

            continuidadMultinivel,

            cronologia

        });

    // integrar las mediciones actuales e historicas

    const historialIntegrado =

        integrarHistorialesWestgard({

            medicionesActualesPreparadas,

            continuidadMultinivel,

            historialCombinado

        });

    // ejecutar el motor estadistico

    const evaluacion =

        evaluarWestgardAutomatico({

            historialIntegrado

        });

    // adaptar las alertas para mongodb

    const alertasParaGuardar =

        adaptarAlertasWestgard(

            evaluacion.alertas

        );

    // preparar los parametros utilizados

    const parametrosUtilizados =

        parametrosPorNivel.map(parametro => ({

            parametroId: parametro.parametroId,

            nivelControl: parametro.nivelControl,

            lote: parametro.lote,

            version: parametro.version,

            media: parametro.media,

            desviacionEstandar:

                parametro.desviacionEstandar,

            fechaValidacion:

                parametro.fechaValidacion,

            validadoPor:

                parametro.validadoPor,

            fechaActivacion:

                parametro.fechaActivacion,

            activadoPor:

                parametro.activadoPor

        }));

    // preparar las mediciones evaluadas

    // conservar la ventana individual validada como evidencia por nivel
    const medicionesParaEvidencia = clasificacion.identidadPorNivel === true
        ? historialIntegrado.medicionesIndividuales
        : evaluacion.medicionesEvaluadas;

    const medicionesEvaluadas =

        medicionesParaEvidencia.map(

            medicion => ({

                medicionId: medicion.medicionId,

                corridaId: medicion.corridaId,

                nivelControl:

                    medicion.nivelControl,

                lote: medicion.lote,

                fecha: new Date(medicion.fecha),

                valor: medicion.valor,

                parametroId:

                    medicion.parametroId,

                version: medicion.version,

                mediaObjetivo:

                    medicion.mediaObjetivo,

                desviacionEstandarObjetivo:

                    medicion.desviacionEstandarObjetivo,

                zScore: medicion.zScore,

                esCorridaActual:

                    medicion.esCorridaActual

            })

        );

    // determinar el estado general de la corrida

    let estadoCorrida;

    switch (evaluacion.estado) {

        case "rechazo":

            estadoCorrida = "rechazada";

            break;

        case "advertencia":

            estadoCorrida = "advertencia";

            break;

        case "evaluacion_parcial":

            estadoCorrida = "evaluacion_parcial";

            break;

        case "sin_alertas":

            estadoCorrida =

                clasificacion.tipoCorrida === "mixta"

                    ? "evaluacion_parcial"

                    : "aceptada";

            break;

        default:

            throw new Error(

                "El estado de Westgard no es reconocido."

            );

    }

    // preparar la evaluacion para el modelo corrida control

    const evaluacionParaGuardar = {

        fechaEvaluacion: new Date(),

        estado: evaluacion.estado,

        evaluacionCompleta:

            evaluacion.evaluacionCompleta,

        totalAlertas:

            evaluacion.totalAlertas,

        totalRechazos:

            evaluacion.totalRechazos,

        totalAdvertencias:

            evaluacion.totalAdvertencias,

        totalEvaluacionesPendientes:

            evaluacion.totalEvaluacionesPendientes,

        reglasConfiguradas:

            evaluacion.reglasConfiguradas,

        reglasEvaluadas:

            evaluacion.reglasEvaluadas,

        reglasNoEvaluadas:

            evaluacion.reglasNoEvaluadas,

        reglasDetectadas:

            evaluacion.reglasDetectadas,

        reglasPendientes:

            evaluacion.reglasPendientes,

        parametrosUtilizados,

        medicionesEvaluadas,

        alertas: alertasParaGuardar,

        resumenPorOrigen:

            evaluacion.resumenPorOrigen,

        mensaje: evaluacion.mensaje,

        versionEvaluacion:

            evaluacion.versionEvaluacion

    };

    // devolver los resultados de la evaluacion

    return {

        aplicaWestgard: true,

        estadoCorrida,

        evaluacion,

        evaluacionParaGuardar,

        resumenHistorial: {

            medicionesHistoricas:

                historialIntegrado

                    .totalMedicionesHistoricasIndividuales,

            medicionesActuales:

                historialIntegrado

                    .totalMedicionesActuales,

            medicionesCombinadas:

                historialIntegrado

                    .totalMedicionesCombinadas,

            interrupcionesIndividuales:

                historialIntegrado

                    .interrupcionesIndividuales,

            interrupcionCombinada:

                historialIntegrado

                    .interrupcionCombinada

        }

    };

}

// exportar las funciones de integracion

module.exports = {

    adaptarAlertasWestgard,

    clasificarNivelesControl,

    ejecutarEvaluacionWestgard

};