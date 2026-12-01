const mongoose = require("mongoose");

const Medicion = require("../models/medicion");

const CorridaControl = require(
    "../models/corridaControl"
);

const {
    calcularZScoreDecimal
} = require("./precisionEstadistica");

const {
    prepararHistorialMultinivelWestgard,
    obtenerReglasHistoricasPorNivelWestgard
} = require("./westgard");

const {
    obtenerFechaLaboratorio
} = require("./fechasLaboratorio");

// consultar las mediciones historicas compatibles
async function obtenerHistorialCompatibleWestgard({

    prueba,
    nivelControl,
    lote,
    equipo,
    parametroId,
    version,
    fechaCorrida,
    limite = 11,
    session = null

} = {}) {

    // validar los campos de identificacion
    const campos = {
        prueba,
        nivelControl,
        lote,
        equipo
    };

    for (const [campo, valor] of Object.entries(campos)) {

        if (
            typeof valor !== "string" ||
            !valor.trim()
        ) {

            throw new Error(
                `El campo ${campo} es obligatorio.`
            );
        }
    }

    // validar el nivel de control
    if (
        !["Nivel 1", "Nivel 2", "Nivel 3"]
            .includes(nivelControl.trim())
    ) {

        throw new Error(
            "El nivel de control no es valido."
        );
    }

    // validar el identificador de parametros
    if (!mongoose.isObjectIdOrHexString(parametroId)) {

        throw new Error(
            "El identificador de parametros no es valido."
        );
    }

    // validar la version de parametros
    if (
        !Number.isSafeInteger(version) ||
        version < 1
    ) {

        throw new Error(
            "La version de parametros no es valida."
        );
    }

    // validar el tipo de fecha
    if (
        typeof fechaCorrida !== "string" &&
        !(fechaCorrida instanceof Date)
    ) {

        throw new Error(
            "La fecha de la corrida es obligatoria."
        );
    }

    // convertir la fecha de la corrida
    const fecha = new Date(fechaCorrida);

    if (!Number.isFinite(fecha.getTime())) {

        throw new Error(
            "La fecha de la corrida no es valida."
        );
    }

    // comprobar la fecha de calendario
    if (
        typeof fechaCorrida === "string" &&
        fechaCorrida.slice(0, 10) !==
            fecha.toISOString().slice(0, 10)
    ) {

        throw new Error(
            "La fecha de calendario no es valida."
        );
    }

    // establecer el inicio del dia en utc
    fecha.setUTCHours(0, 0, 0, 0);

    // validar el limite de mediciones historicas
    if (
        !Number.isSafeInteger(limite) ||
        limite < 1 ||
        limite > 11
    ) {

        throw new Error(
            "El limite debe estar entre 1 y 11."
        );
    }

    // preparar los filtros de compatibilidad
    const filtro = {

        prueba: prueba.trim(),

        nivelControl: nivelControl.trim(),

        lote: lote.trim(),

        equipo: equipo.trim(),

        tipoMedicion: "seguimiento",

        "parametrosUtilizados.parametroId":
            new mongoose.Types.ObjectId(
                parametroId
            ),

        "parametrosUtilizados.version":
            version,

        fecha: {
            $lt: fecha
        }
    };

    // preparar la consulta a mongodb
    const consulta = Medicion.find(filtro)

        .sort({
            fecha: -1,
            ordenAnalitico: -1,
            _id: -1
        })

        .limit(limite)

        .lean();

    // utilizar la transaccion cuando corresponda
    if (session) {

        consulta.session(session);
    }

    // recuperar las mediciones historicas
    const mediciones = await consulta.exec();

    // ordenar las mediciones de la mas antigua a la reciente
    mediciones.reverse();

    // devolver el historial recuperado
    return {

        prueba: prueba.trim(),

        nivelControl: nivelControl.trim(),

        lote: lote.trim(),

        equipo: equipo.trim(),

        parametroId: String(parametroId),

        version,

        fechaCorrida:
            fecha.toISOString().slice(0, 10),

        limiteSolicitado: limite,

        totalMedicionesHistoricas:
            mediciones.length,

        mediciones
    };
}

// validar la integridad de las mediciones historicas
function validarMedicionesHistoricasWestgard({

    historial,
    parametros

} = {}) {

    // validar la estructura del historial
    if (
        !historial ||
        !Array.isArray(historial.mediciones)
    ) {

        throw new Error(
            "El historial de mediciones no es valido."
        );
    }

    // validar los parametros objetivos
    if (
        !parametros ||
        !Number.isFinite(parametros.media) ||
        !Number.isFinite(parametros.desviacionEstandar) ||
        parametros.desviacionEstandar <= 0
    ) {

        throw new Error(
            "Los parametros objetivos no son validos."
        );
    }

    // validar el identificador de parametros
    if (
        !mongoose.isObjectIdOrHexString(
            parametros.parametroId
        )
    ) {

        throw new Error(
            "El identificador de parametros no es valido."
        );
    }

    // validar la version de parametros
    if (
        !Number.isSafeInteger(parametros.version) ||
        parametros.version < 1
    ) {

        throw new Error(
            "La version de parametros no es valida."
        );
    }

    // comprobar la identidad del conjunto de control
    const camposIdentidad = [
        "prueba",
        "nivelControl",
        "lote",
        "equipo"
    ];

    for (const campo of camposIdentidad) {

        if (
            typeof historial[campo] !== "string" ||
            !historial[campo].trim() ||
            historial[campo] !== parametros[campo]
        ) {

            throw new Error(
                `El campo ${campo} no coincide con los parametros objetivos.`
            );
        }
    }

    // comprobar la version del historial solicitado
    if (
        String(historial.parametroId) !==
            String(parametros.parametroId) ||
        historial.version !== parametros.version
    ) {

        throw new Error(
            "El historial no corresponde a la version de parametros."
        );
    }

    // validar la cantidad de mediciones recuperadas
    if (
        historial.totalMedicionesHistoricas !==
        historial.mediciones.length
    ) {

        throw new Error(
            "La cantidad de mediciones historicas no coincide."
        );
    }

    // validar la fecha de referencia
    const fechaCorrida = new Date(
        historial.fechaCorrida
    );

    if (
        typeof historial.fechaCorrida !== "string" ||
        !Number.isFinite(fechaCorrida.getTime()) ||
        fechaCorrida.toISOString().slice(0, 10) !==
            historial.fechaCorrida
    ) {

        throw new Error(
            "La fecha de la corrida actual no es valida."
        );
    }

    fechaCorrida.setUTCHours(0, 0, 0, 0);

    // preparar los conjuntos para detectar duplicados
    const identificadores = new Set();

    const corridas = new Set();

    const fechas = new Map();
    const numerosPorCorrida = new Map();
    let medicionAnterior = null;

    let fechaAnterior = null;

    // validar cada medicion recuperada
    for (const medicion of historial.mediciones) {

        // validar la estructura de la medicion
        if (
            !medicion ||
            typeof medicion !== "object"
        ) {

            throw new Error(
                "Se encontro una medicion historica invalida."
            );
        }

        // validar el identificador de medicion
        if (
            !mongoose.isObjectIdOrHexString(
                medicion._id
            )
        ) {

            throw new Error(
                "Se encontro una medicion sin identificador valido."
            );
        }

        const medicionId = String(medicion._id);

        // detectar mediciones duplicadas
        if (identificadores.has(medicionId)) {

            throw new Error(
                `La medicion ${medicionId} esta duplicada.`
            );
        }

        identificadores.add(medicionId);

        // validar el identificador de corrida
        if (
            !mongoose.isObjectIdOrHexString(
                medicion.corridaId
            )
        ) {

            throw new Error(
                `La medicion ${medicionId} no tiene una corrida valida.`
            );
        }

        const corridaId = String(
            medicion.corridaId
        );

        // distinguir mediciones de una misma corrida
        const numero = medicion.numeroMedicion ?? 1;
        if (![1, 2].includes(numero)) {
            throw new Error("Numero de medicion invalido.");
        }
        if (!numerosPorCorrida.has(corridaId)) {
            numerosPorCorrida.set(corridaId, new Set());
        }
        const numeros = numerosPorCorrida.get(corridaId);
        if (numeros.has(numero)) {
            throw new Error(`Medicion duplicada en la corrida ${corridaId}.`);
        }
        numeros.add(numero);
        corridas.add(corridaId);

        // validar la identidad de la medicion
        for (const campo of camposIdentidad) {

            if (
                medicion[campo] !== historial[campo]
            ) {

                throw new Error(
                    `El campo ${campo} de la medicion ${medicionId} no coincide con el historial.`
                );
            }
        }

        // validar la etapa estadistica
        if (
            medicion.tipoMedicion !== "seguimiento"
        ) {

            throw new Error(
                `La medicion ${medicionId} no pertenece a la etapa de seguimiento.`
            );
        }

        // validar el estado de la medicion historica
if (medicion.estado !== "valida") {

    throw new Error(
        `La medicion ${medicionId} tiene el estado ${medicion.estado} y requiere revisar la continuidad del historial.`
    );
}

        // obtener los parametros utilizados
        const utilizados =
            medicion.parametrosUtilizados;

        if (!utilizados) {

            throw new Error(
                `La medicion ${medicionId} no tiene parametros utilizados.`
            );
        }

        // validar el identificador de parametros
        if (
            String(utilizados.parametroId) !==
            String(parametros.parametroId)
        ) {

            throw new Error(
                `La medicion ${medicionId} utiliza otros parametros.`
            );
        }

        // validar la version de parametros
        if (
            utilizados.version !== parametros.version
        ) {

            throw new Error(
                `La medicion ${medicionId} utiliza una version diferente.`
            );
        }

        // validar la media objetivo
        if (
            utilizados.media !== parametros.media
        ) {

            throw new Error(
                `La media de la medicion ${medicionId} no coincide.`
            );
        }

        // validar la desviacion estandar objetivo
        if (
            utilizados.desviacionEstandar !==
            parametros.desviacionEstandar
        ) {

            throw new Error(
                `La desviacion estandar de la medicion ${medicionId} no coincide.`
            );
        }

        // validar el valor registrado
        if (!Number.isFinite(medicion.valor)) {

            throw new Error(
                `La medicion ${medicionId} contiene un valor invalido.`
            );
        }

        // validar el z-score almacenado
        if (!Number.isFinite(medicion.zScore)) {

            throw new Error(
                `La medicion ${medicionId} contiene un z-score invalido.`
            );
        }

        // recalcular el z-score para verificar su integridad
        const zScoreEsperado =
            calcularZScoreDecimal(

                medicion.valor,

                parametros.media,

                parametros.desviacionEstandar

            ).toNumber();

        // comprobar la consistencia estadistica
        if (
            !Number.isFinite(zScoreEsperado) ||
            medicion.zScore !== zScoreEsperado
        ) {

            throw new Error(
                `El z-score de la medicion ${medicionId} no coincide con el calculo esperado.`
            );
        }

        // validar la fecha de la medicion
        if (
            !(medicion.fecha instanceof Date) ||
            !Number.isFinite(medicion.fecha.getTime())
        ) {

            throw new Error(
                `La medicion ${medicionId} contiene una fecha invalida.`
            );
        }

        // comprobar que sea anterior a la corrida actual
        if (medicion.fecha >= fechaCorrida) {

            throw new Error(
                `La medicion ${medicionId} no es anterior a la corrida actual.`
            );
        }

        // obtener la fecha de calendario
        const fechaMedicion =
            medicion.fecha.toISOString().slice(0, 10);

        // conservar una sola corrida por fecha y nivel
        if (fechas.has(fechaMedicion) && fechas.get(fechaMedicion) !== corridaId) {
            throw new Error("Existen corridas diferentes en la misma fecha.");
        }
        fechas.set(fechaMedicion, corridaId);
        if (fechaAnterior !== null && fechaMedicion < fechaAnterior) {
            throw new Error("Las mediciones historicas no estan ordenadas correctamente.");
        }
        if (fechaMedicion === fechaAnterior) {
            if (medicionAnterior.numeroMedicion !== 1 || numero !== 2 ||
                !Number.isInteger(medicionAnterior.ordenAnalitico) ||
                !Number.isInteger(medicion.ordenAnalitico) ||
                medicionAnterior.ordenAnalitico < 1 || medicion.ordenAnalitico > 6 ||
                medicion.ordenAnalitico <= medicionAnterior.ordenAnalitico) {
                throw new Error("Orden analitico invalido en la corrida historica.");
            }
        }
        medicionAnterior = medicion;
        fechaAnterior = fechaMedicion;
    }

    // devolver el resultado de la validacion
    return {

        historialValidado: true,

        prueba: historial.prueba,

        nivelControl: historial.nivelControl,

        lote: historial.lote,

        equipo: historial.equipo,

        parametroId: String(parametros.parametroId),

        version: parametros.version,

        totalMedicionesValidadas:
            historial.mediciones.length,

        totalCorridasIdentificadas:
            corridas.size,

        mediciones: historial.mediciones

    };
}

// validar las corridas relacionadas con el historial
async function validarCorridasHistoricasWestgard({

    historialValidado,
    session = null

} = {}) {

    // comprobar que el historial fue validado
    if (
        !historialValidado ||
        historialValidado.historialValidado !== true ||
        !Array.isArray(historialValidado.mediciones)
    ) {

        throw new Error(
            "Debes proporcionar un historial previamente validado."
        );
    }

    const mediciones =
        historialValidado.mediciones;

    // permitir un historial sin mediciones anteriores
    if (mediciones.length === 0) {

        return {

            corridasValidadas: true,

            totalCorridasValidadas: 0,

            corridas: [],

            mediciones: []

        };
    }

    // obtener los identificadores de las corridas
    const identificadores = new Set();

    for (const medicion of mediciones) {

        if (
            !mongoose.isObjectIdOrHexString(
                medicion.corridaId
            )
        ) {

            throw new Error(
                "Se encontro un identificador de corrida invalido."
            );
        }

        identificadores.add(
            String(medicion.corridaId)
        );
    }

    // convertir los identificadores a objectid
    const corridaIds = Array.from(
        identificadores
    ).map(
        id => new mongoose.Types.ObjectId(id)
    );

    // consultar las corridas relacionadas
    const consulta = CorridaControl.find({

        _id: {
            $in: corridaIds
        }

    }).lean();

    // utilizar la transaccion cuando corresponda
    if (session) {

        consulta.session(session);
    }

    const corridas = await consulta.exec();

    // comprobar que existan todas las corridas
    if (
        corridas.length !==
        identificadores.size
    ) {

        throw new Error(
            "Una o mas corridas historicas no existen en mongodb."
        );
    }

    // crear un mapa para localizar las corridas
    const corridasPorId = new Map(

        corridas.map(corrida => [

            String(corrida._id),

            corrida

        ])

    );

    // validar la relacion de cada medicion
    for (const medicion of mediciones) {

        const corridaId =
            String(medicion.corridaId);

        const corrida =
            corridasPorId.get(corridaId);

        // comprobar la existencia de la corrida
        if (!corrida) {

            throw new Error(
                `No se encontro la corrida ${corridaId}.`
            );
        }

        // validar la identidad de la corrida
        const camposIdentidad = [

            "prueba",

            "lote",

            "equipo"

        ];

        for (const campo of camposIdentidad) {

            if (
                corrida[campo] !==
                medicion[campo]
            ) {

                throw new Error(
                    `El campo ${campo} no coincide en la corrida ${corridaId}.`
                );
            }
        }

        // validar la fecha de la corrida
        if (
            !(corrida.fechaCorrida instanceof Date) ||
            !Number.isFinite(
                corrida.fechaCorrida.getTime()
            )
        ) {

            throw new Error(
                `La corrida ${corridaId} tiene una fecha invalida.`
            );
        }

        // obtener las fechas de calendario
        const fechaCorrida =
            corrida.fechaCorrida
                .toISOString()
                .slice(0, 10);

        const fechaMedicion =
            medicion.fecha
                .toISOString()
                .slice(0, 10);

        // comprobar que las fechas coincidan
        if (fechaCorrida !== fechaMedicion) {

            throw new Error(
                `La fecha de la medicion no coincide con la corrida ${corridaId}.`
            );
        }

        // validar la etapa de la corrida
        if (
            !["seguimiento", "mixta"]
                .includes(corrida.tipoCorrida)
        ) {

            throw new Error(
                `La corrida ${corridaId} no pertenece a una etapa compatible.`
            );
        }

        // validar los niveles registrados
        if (
            !Array.isArray(corrida.niveles) ||
            corrida.niveles.length < 1 ||
            corrida.niveles.length > 3
        ) {

            throw new Error(
                `La corrida ${corridaId} contiene niveles invalidos.`
            );
        }

        // localizar el nivel de la medicion
        const nivelesCoincidentes =
            corrida.niveles.filter(

                nivel =>
                    nivel &&
                    nivel.nombre ===
                        medicion.nivelControl

            );

        // comprobar que exista un solo nivel
        if (nivelesCoincidentes.length !== 1) {

            throw new Error(
                `El nivel ${medicion.nivelControl} no es consistente en la corrida ${corridaId}.`
            );
        }

        const nivel =
            nivelesCoincidentes[0];

        // comprobar la etapa del nivel
        if (
            nivel.tipoMedicion !== "seguimiento"
        ) {

            throw new Error(
                `El nivel ${medicion.nivelControl} no pertenece a seguimiento.`
            );
        }

        // validar la configuracion historica por nivel
        const nombres = new Set();
        const cantidades = corrida.niveles.map(item => {
            if (!item || !["Nivel 1", "Nivel 2", "Nivel 3"].includes(item.nombre) ||
                nombres.has(item.nombre)) {
                throw new Error(`Niveles invalidos en la corrida ${corridaId}.`);
            }
            nombres.add(item.nombre);
            const cantidad = item.cantidadMediciones ?? corrida.medicionesPorNivel;
            if (![1, 2].includes(cantidad)) {
                throw new Error(`Cantidad invalida en la corrida ${corridaId}.`);
            }
            return cantidad;
        });
        const uniforme = cantidades.every(cantidad => cantidad === cantidades[0]);
        if (corrida.N !== cantidades.reduce((total, cantidad) => total + cantidad, 0) ||
            corrida.numeroNiveles !== corrida.niveles.length ||
            (corrida.medicionesPorNivel != null &&
                (!uniforme || corrida.medicionesPorNivel !== cantidades[0]))) {
            throw new Error(`Configuracion inconsistente en la corrida ${corridaId}.`);
        }
        const cantidadNivel = nivel.cantidadMediciones ?? corrida.medicionesPorNivel;
        const numero = medicion.numeroMedicion ?? (cantidadNivel === 1 ? 1 : null);
        if (!Number.isInteger(numero) || numero < 1 || numero > cantidadNivel ||
            (cantidadNivel === 2 && (!Number.isInteger(medicion.ordenAnalitico) ||
                medicion.ordenAnalitico < 1 || medicion.ordenAnalitico > corrida.N))) {
            throw new Error(`Medicion incompatible con la corrida ${corridaId}.`);
        }

        // comprobar que exista una evaluacion historica
        const evaluacion =
            corrida.evaluacionWestgard;

        if (
            !evaluacion ||
            ![
                "rechazo",
                "advertencia",
                "evaluacion_parcial",
                "sin_alertas"
            ].includes(evaluacion.estado)
        ) {

            throw new Error(
                `La corrida ${corridaId} no tiene una evaluacion westgard valida.`
            );
        }

        // determinar el estado esperado de la corrida
        const estadosEsperados = {

            rechazo: "rechazada",

            advertencia: "advertencia",

            evaluacion_parcial: "evaluacion_parcial",

            sin_alertas:
                corrida.tipoCorrida === "mixta"
                    ? "evaluacion_parcial"
                    : "aceptada"

        };

        const estadoEsperado =
            estadosEsperados[evaluacion.estado];

        // validar la consistencia del estado
        if (corrida.estado !== estadoEsperado) {

            throw new Error(
                `El estado de la corrida ${corridaId} no coincide con su evaluacion westgard.`
            );
        }
    }

    // ordenar las corridas cronologicamente
    corridas.sort(

        (a, b) =>
            a.fechaCorrida.getTime() -
            b.fechaCorrida.getTime()

    );

    // devolver las corridas verificadas
    return {

        corridasValidadas: true,

        totalCorridasValidadas:
            corridas.length,

        corridas,

        mediciones

    };
}

// transformar las mediciones al formato del motor westgard
function transformarMedicionesHistoricasWestgard({

    historialValidado,
    corridasValidadas

} = {}) {

    // comprobar la validacion estadistica
    if (
        !historialValidado ||
        historialValidado.historialValidado !== true ||
        !Array.isArray(historialValidado.mediciones)
    ) {

        throw new Error(
            "El historial estadistico no ha sido validado."
        );
    }

    // comprobar la validacion de las corridas
    if (
        !corridasValidadas ||
        corridasValidadas.corridasValidadas !== true ||
        !Array.isArray(corridasValidadas.corridas) ||
        !Array.isArray(corridasValidadas.mediciones)
    ) {

        throw new Error(
            "Las corridas historicas no han sido validadas."
        );
    }

    // comprobar que ambas validaciones correspondan al mismo historial
    if (
        historialValidado.mediciones !==
        corridasValidadas.mediciones &&
        (
            historialValidado.mediciones.length !== 0 ||
            corridasValidadas.mediciones.length !== 0
        )
    ) {

        throw new Error(
            "Las validaciones no corresponden al mismo historial."
        );
    }

    // crear un mapa de las corridas validadas
    const corridasPorId = new Map(

        corridasValidadas.corridas.map(
            corrida => [

                String(corrida._id),

                corrida

            ]
        )

    );

    // transformar las mediciones historicas
    const mediciones =
        historialValidado.mediciones.map(medicion => {

            const parametros =
                medicion.parametrosUtilizados;

            const corridaId =
                String(medicion.corridaId);

            const corrida =
                corridasPorId.get(corridaId);

            // comprobar la corrida relacionada
            if (!corrida) {

                throw new Error(
                    `No se encontro la corrida ${corridaId}.`
                );
            }

            // construir la estructura requerida por westgard
            return {

                medicionId:
                    String(medicion._id),

                corridaId,

                prueba:
                    medicion.prueba,

                nivelControl:
                    medicion.nivelControl,

                lote:
                    medicion.lote,

                equipo:
                    medicion.equipo,

                fecha:
                    medicion.fecha.toISOString(),

                valor:
                    medicion.valor,

                parametroId:
                    String(parametros.parametroId),

                versionParametros:
                    String(parametros.parametroId),

                version:
                    parametros.version,

                mediaObjetivo:
                    parametros.media,

                desviacionEstandarObjetivo:
                    parametros.desviacionEstandar,

                zScore:
                    medicion.zScore,

                tipoMedicion:
                    medicion.tipoMedicion,

                tipoCorrida:
                    corrida.tipoCorrida,

                estadoCorrida:
                    corrida.estado,

                numeroMedicion: medicion.numeroMedicion ?? 1,
                ordenAnalitico: medicion.ordenAnalitico ?? null,
                esCorridaActual:
                    false

            };
        });

    // devolver las mediciones transformadas
    return {

        historialTransformado: true,

        prueba:
            historialValidado.prueba,

        nivelControl:
            historialValidado.nivelControl,

        lote:
            historialValidado.lote,

        equipo:
            historialValidado.equipo,

        parametroId:
            historialValidado.parametroId,

        version:
            historialValidado.version,

        totalMediciones:
            mediciones.length,

        mediciones

    };
}

// preparar el historial compatible de un nivel de control
async function prepararHistorialPorNivelWestgard({

    parametros,
    fechaCorrida,
    limite = 11,
    session = null

} = {}) {

    // comprobar que existan los parametros objetivos
    if (!parametros || typeof parametros !== "object") {

        throw new Error(
            "Debes proporcionar los parametros objetivos."
        );
    }

    // recuperar las mediciones compatibles
    const historial =
        await obtenerHistorialCompatibleWestgard({

            prueba:
                parametros.prueba,

            nivelControl:
                parametros.nivelControl,

            lote:
                parametros.lote,

            equipo:
                parametros.equipo,

            parametroId:
                parametros.parametroId,

            version:
                parametros.version,

            fechaCorrida,

            limite,

            session

        });

    // validar la integridad estadistica
    const historialValidado =
        validarMedicionesHistoricasWestgard({

            historial,

            parametros

        });

    // validar las corridas relacionadas
    const corridasValidadas =
        await validarCorridasHistoricasWestgard({

            historialValidado,

            session

        });

    // transformar las mediciones para westgard
    const historialTransformado =
        transformarMedicionesHistoricasWestgard({

            historialValidado,

            corridasValidadas

        });

    // devolver el historial preparado
    return {

        metodo:
            "Preparacion del historial por nivel de Westgard",

        historialPreparado:
            true,

        prueba:
            parametros.prueba,

        nivelControl:
            parametros.nivelControl,

        lote:
            parametros.lote,

        equipo:
            parametros.equipo,

        parametroId:
            String(parametros.parametroId),

        version:
            parametros.version,

        mediaObjetivo:
            parametros.media,

        desviacionEstandarObjetivo:
            parametros.desviacionEstandar,

        fechaCorrida:
            historial.fechaCorrida,

        limiteSolicitado:
            limite,

        totalMedicionesHistoricas:
            historialTransformado.totalMediciones,

        totalCorridasHistoricas:
            corridasValidadas.totalCorridasValidadas,

        mediciones:
            historialTransformado.mediciones,

        corridas:
            corridasValidadas.corridas

    };
}

// determinar la cantidad de mediciones historicas necesarias
function obtenerLimiteHistoricoWestgard(
    totalNiveles,
    totalMediciones = totalNiveles
) {

    // validar la cantidad de niveles
    if (![1, 2, 3].includes(totalNiveles)) {

        throw new Error(
            "La cantidad de niveles debe ser 1, 2 o 3."
        );
    }

    // obtener las reglas historicas configuradas
    const configuracion =
        obtenerReglasHistoricasPorNivelWestgard(

            totalNiveles,

            totalMediciones

        );

    // validar la configuracion recuperada
    if (
        !Array.isArray(configuracion.detalleReglas) ||
        configuracion.detalleReglas.length === 0
    ) {

        throw new Error(
            "No se encontraron reglas historicas configuradas."
        );
    }

    // obtener las mediciones requeridas por cada regla
    const cantidades =
        configuracion.detalleReglas.map(detalle => {

            if (
                !Number.isSafeInteger(
                    detalle.medicionesRequeridas
                ) ||
                detalle.medicionesRequeridas < 2 ||
                detalle.medicionesRequeridas > 12
            ) {

                throw new Error(
                    `Cantidad de mediciones invalida para ${detalle.regla}.`
                );
            }

            return detalle.medicionesRequeridas;

        });

    // determinar la ventana historica maxima
    const totalMedicionesRequeridas =
        Math.max(...cantidades);

    // reservar historial para la ventana que termina en la primera medicion actual
    const limiteHistorico =
        totalMedicionesRequeridas - 1;

    // devolver la configuracion historica
    return {

        totalNiveles,

        totalMediciones,

        totalMedicionesRequeridas,

        limiteHistorico,

        reglasHistoricas:
            configuracion.reglasHistoricas,

        detalleReglas:
            configuracion.detalleReglas

    };
}

// recuperar el historial de multiples niveles de control
async function recuperarHistorialMultinivelWestgard({

    parametrosPorNivel,
    totalMediciones,
    fechaCorrida,
    session = null

} = {}) {

    // validar los parametros recibidos
    if (
        !Array.isArray(parametrosPorNivel) ||
        parametrosPorNivel.length < 1 ||
        parametrosPorNivel.length > 3
    ) {

        throw new Error(
            "Debes proporcionar entre uno y tres conjuntos de parametros."
        );
    }

    // validar la estructura de los parametros
    for (const parametros of parametrosPorNivel) {

        if (
            !parametros ||
            typeof parametros !== "object" ||
            Array.isArray(parametros)
        ) {

            throw new Error(
                "Se encontro un conjunto de parametros invalido."
            );
        }
    }

    // obtener la identidad de referencia
    const referencia = parametrosPorNivel[0];

    const camposIdentidad = [

        "prueba",

        "lote",

        "equipo"

    ];

    // preparar los conjuntos para detectar duplicados
    const nivelesRegistrados = new Set();

    const parametrosRegistrados = new Set();

    // validar cada conjunto de parametros
    for (const parametros of parametrosPorNivel) {

        // comprobar la identidad del conjunto
        for (const campo of camposIdentidad) {

            if (
                typeof parametros[campo] !== "string" ||
                !parametros[campo].trim() ||
                parametros[campo] !== referencia[campo]
            ) {

                throw new Error(
                    `El campo ${campo} no coincide entre los niveles de control.`
                );
            }
        }

        // validar el nivel de control
        if (
            !["Nivel 1", "Nivel 2", "Nivel 3"]
                .includes(parametros.nivelControl)
        ) {

            throw new Error(
                "Se encontro un nivel de control invalido."
            );
        }

        // detectar niveles duplicados
        if (
            nivelesRegistrados.has(
                parametros.nivelControl
            )
        ) {

            throw new Error(
                `El ${parametros.nivelControl} esta duplicado.`
            );
        }

        nivelesRegistrados.add(
            parametros.nivelControl
        );

        // validar el identificador de parametros
        if (
            !mongoose.isObjectIdOrHexString(
                parametros.parametroId
            )
        ) {

            throw new Error(
                "Se encontro un identificador de parametros invalido."
            );
        }

        const parametroId =
            String(parametros.parametroId);

        // detectar parametros duplicados
        if (
            parametrosRegistrados.has(parametroId)
        ) {

            throw new Error(
                "Existe un identificador de parametros duplicado."
            );
        }

        parametrosRegistrados.add(parametroId);

        // comprobar que los parametros sean vigentes
        if (
            parametros.estado !== "validado" ||
            parametros.activo !== true
        ) {

            throw new Error(
                `Los parametros del ${parametros.nivelControl} no estan validados y activos.`
            );
        }
    }

    // obtener la cantidad de niveles de seguimiento
    const totalNiveles =
        parametrosPorNivel.length;

    // obtener la configuracion historica
    const configuracion =
        obtenerLimiteHistoricoWestgard(
            totalNiveles,
            totalMediciones === undefined ? totalNiveles : totalMediciones
        );

    // preparar el arreglo de historiales
    const historialesPorNivel = [];

    // recuperar el historial de cada nivel
    for (const parametros of parametrosPorNivel) {

        const historial =
            await prepararHistorialPorNivelWestgard({

                parametros,

                fechaCorrida,

                limite:
                    configuracion.limiteHistorico,

                session

            });

        historialesPorNivel.push(historial);
    }

    // calcular la cantidad total de mediciones
    const totalMedicionesHistoricas =
        historialesPorNivel.reduce(

            (total, historial) =>

                total +
                historial.totalMedicionesHistoricas,

            0

        );

    // devolver los historiales individuales
    return {

        metodo:
            "Recuperacion del historial multinivel de Westgard",

        historialRecuperado:
            true,

        prueba:
            referencia.prueba,

        lote:
            referencia.lote,

        equipo:
            referencia.equipo,

        fechaCorrida:
            historialesPorNivel[0].fechaCorrida,

        totalNiveles,

        nivelesControl:
            Array.from(nivelesRegistrados),

        limiteHistoricoPorNivel:
            configuracion.limiteHistorico,

        totalMedicionesHistoricas,

        configuracion,

        historialesPorNivel

    };
}

// consultar la cronologia real de las corridas historicas
async function obtenerCronologiaCorridasWestgard({

    historialMultinivel,
    session = null

} = {}) {

    // validar el historial multinivel
    if (
        !historialMultinivel ||
        historialMultinivel.historialRecuperado !== true ||
        !Array.isArray(
            historialMultinivel.historialesPorNivel
        )
    ) {

        throw new Error(
            "Debes proporcionar un historial multinivel recuperado."
        );
    }

    // validar la identidad de referencia
    const camposIdentidad = [

        "prueba",

        "equipo"

    ];

    for (const campo of camposIdentidad) {

        if (
            typeof historialMultinivel[campo] !== "string" ||
            !historialMultinivel[campo].trim()
        ) {

            throw new Error(
                `El campo ${campo} es obligatorio.`
            );
        }
    }

    // obtener la fecha de la corrida actual
    const fechaActual = new Date(
        historialMultinivel.fechaCorrida
    );

    // validar la fecha actual
    if (
        typeof historialMultinivel.fechaCorrida !== "string" ||
        !Number.isFinite(fechaActual.getTime()) ||
        fechaActual.toISOString().slice(0, 10) !==
            historialMultinivel.fechaCorrida
    ) {

        throw new Error(
            "La fecha de la corrida actual no es valida."
        );
    }

    fechaActual.setUTCHours(0, 0, 0, 0);

    // reunir las mediciones historicas recuperadas
    const mediciones =
        historialMultinivel.historialesPorNivel.flatMap(

            historial => historial.mediciones

        );

    // determinar la fecha historica mas antigua
    let fechaInicial = null;

    for (const medicion of mediciones) {

        const fecha = new Date(medicion.fecha);

        if (
            !Number.isFinite(fecha.getTime()) ||
            fecha >= fechaActual
        ) {

            throw new Error(
                "Se encontro una fecha historica invalida."
            );
        }

        fecha.setUTCHours(0, 0, 0, 0);

        if (
            fechaInicial === null ||
            fecha < fechaInicial
        ) {

            fechaInicial = fecha;
        }
    }

    // preparar el intervalo de consulta
    const intervaloFechas = {

        $lt: fechaActual

    };

    if (fechaInicial !== null) {

        intervaloFechas.$gte = fechaInicial;
    }

    // consultar todas las corridas del intervalo
    const consulta = CorridaControl.find({

        prueba:
            historialMultinivel.prueba,

        equipo:
            historialMultinivel.equipo,

        fechaCorrida:
            intervaloFechas

    })

        .sort({

            fechaCorrida: 1,

            _id: 1

        })

        .lean();

    // utilizar la transaccion cuando corresponda
    if (session) {

        consulta.session(session);
    }

    // recuperar la cronologia real
    const corridas = await consulta.exec();

    // preparar los identificadores recuperados
    const identificadores = new Set(

        corridas.map(
            corrida => String(corrida._id)
        )

    );

    // comprobar que las mediciones pertenezcan a la cronologia
    for (const medicion of mediciones) {

        if (
            !identificadores.has(
                String(medicion.corridaId)
            )
        ) {

            throw new Error(
                `La corrida ${medicion.corridaId} no se encuentra en la cronologia historica.`
            );
        }
    }

    // identificar las corridas con fechas duplicadas
    const corridasPorFecha = new Map();

    for (const corrida of corridas) {

        if (
            !(corrida.fechaCorrida instanceof Date) ||
            !Number.isFinite(
                corrida.fechaCorrida.getTime()
            )
        ) {

            throw new Error(
                "Se encontro una corrida con fecha invalida."
            );
        }

        const fecha =
            corrida.fechaCorrida
                .toISOString()
                .slice(0, 10);

        if (!corridasPorFecha.has(fecha)) {

            corridasPorFecha.set(fecha, []);
        }

        corridasPorFecha.get(fecha).push(

            String(corrida._id)

        );
    }

    // identificar las fechas con multiples corridas
    const fechasConMultiplesCorridas = [];

    for (const [fecha, ids] of corridasPorFecha) {

        if (ids.length > 1) {

            fechasConMultiplesCorridas.push({

                fecha,

                totalCorridas: ids.length,

                corridaIds: ids

            });
        }
    }

    // devolver la cronologia recuperada
    return {

        cronologiaRecuperada: true,

        prueba:
            historialMultinivel.prueba,

        equipo:
            historialMultinivel.equipo,

        fechaInicial:
            fechaInicial === null
                ? null
                : fechaInicial.toISOString().slice(0, 10),

        fechaCorridaActual:
            historialMultinivel.fechaCorrida,

        totalCorridasHistoricas:
            corridas.length,

        totalMedicionesRecuperadas:
            mediciones.length,

        ordenEntreCorridasDeterminado:
            fechasConMultiplesCorridas.length === 0,

        fechasConMultiplesCorridas,

        corridas

    };
}

// determinar la continuidad historica de un nivel de control
function verificarContinuidadPorNivelWestgard({

    historialPorNivel,
    cronologia

} = {}) {

    // validar el historial individual
    if (
        !historialPorNivel ||
        historialPorNivel.historialPreparado !== true ||
        !Array.isArray(historialPorNivel.mediciones)
    ) {

        throw new Error(
            "Debes proporcionar un historial por nivel preparado."
        );
    }

    // validar la cronologia recuperada
    if (
        !cronologia ||
        cronologia.cronologiaRecuperada !== true ||
        !Array.isArray(cronologia.corridas)
    ) {

        throw new Error(
            "Debes proporcionar una cronologia valida."
        );
    }

    // comprobar la identidad del historial
    if (
        historialPorNivel.prueba !== cronologia.prueba ||
        historialPorNivel.equipo !== cronologia.equipo ||
        historialPorNivel.fechaCorrida !==
            cronologia.fechaCorridaActual
    ) {

        throw new Error(
            "El historial no corresponde a la cronologia recuperada."
        );
    }

    // comprobar que el orden cronologico sea determinado
    if (
        cronologia.ordenEntreCorridasDeterminado !== true
    ) {

        throw new Error(
            "No se puede determinar la continuidad debido a corridas duplicadas."
        );
    }

    // obtener el nivel de control
    const nivelControl =
        historialPorNivel.nivelControl;

    // preparar el mapa de mediciones compatibles
    const medicionesPorCorrida = new Map();
    for (const medicion of historialPorNivel.mediciones) {
        const id = String(medicion.corridaId);
        if (!medicionesPorCorrida.has(id)) medicionesPorCorrida.set(id, []);
        medicionesPorCorrida.get(id).push(medicion);
    }

    // preparar los resultados de continuidad
    const medicionesContinuas = [];

    const corridasOmitidas = [];

    let interrupcion = null;

    // recorrer desde la corrida mas reciente
    for (
        let i = cronologia.corridas.length - 1;
        i >= 0;
        i--
    ) {

        const corrida =
            cronologia.corridas[i];

        const corridaId =
            String(corrida._id);

        const fecha =
            corrida.fechaCorrida
                .toISOString()
                .slice(0, 10);

        // detener cuando se completa la ventana requerida
        if (
            medicionesContinuas.length >=
            historialPorNivel.limiteSolicitado
        ) {

            break;
        }

        // identificar las corridas sin clasificacion
        if (
            !["inicial", "seguimiento", "mixta"]
                .includes(corrida.tipoCorrida)
        ) {

            interrupcion = {

                corridaId,

                fecha,

                motivo:
                    "corrida_sin_clasificacion"

            };

            break;
        }

        // validar la estructura de los niveles
        if (
            !Array.isArray(corrida.niveles) ||
            corrida.niveles.length < 1 ||
            corrida.niveles.length > 3 ||
            corrida.niveles.some(nivel =>

                !nivel ||
                !["Nivel 1", "Nivel 2", "Nivel 3"]
                    .includes(nivel.nombre) ||
                !["inicial", "seguimiento"]
                    .includes(nivel.tipoMedicion)

            )
        ) {

            throw new Error(
                `La corrida ${corridaId} contiene niveles invalidos.`
            );
        }

        // detectar niveles duplicados
        const nombresNiveles = new Set(

            corrida.niveles.map(
                nivel => nivel.nombre
            )

        );

        if (
            nombresNiveles.size !==
            corrida.niveles.length
        ) {

            throw new Error(
                `La corrida ${corridaId} contiene niveles duplicados.`
            );
        }

        // localizar el nivel de control solicitado
        const nivel = corrida.niveles.find(

            elemento =>
                elemento.nombre === nivelControl

        );

        // permitir la alternancia de niveles
        if (!nivel) {

            corridasOmitidas.push({

                corridaId,

                fecha,

                motivo:
                    "nivel_no_registrado"

            });

            continue;
        }

        // detectar un cambio de lote
        if (
            corrida.lote !== historialPorNivel.lote
        ) {

            interrupcion = {

                corridaId,

                fecha,

                motivo:
                    "cambio_de_lote",

                loteEncontrado:
                    corrida.lote,

                loteEsperado:
                    historialPorNivel.lote

            };

            break;
        }

        // detectar una medicion de la etapa inicial
        if (
            nivel.tipoMedicion !== "seguimiento"
        ) {

            interrupcion = {

                corridaId,

                fecha,

                motivo:
                    "medicion_de_etapa_inicial"

            };

            break;
        }

        // recuperar las mediciones compatibles sin sobrescribir resultados
        const grupo = medicionesPorCorrida.get(corridaId) || [];
        const cantidad = nivel.cantidadMediciones ?? corrida.medicionesPorNivel;
        if (![1, 2].includes(cantidad)) {
            throw new Error(`Cantidad invalida en la corrida ${corridaId}.`);
        }
        const faltantes = historialPorNivel.limiteSolicitado - medicionesContinuas.length;
        const requeridas = Math.min(cantidad, faltantes);
        const ordenadas = [...grupo].sort((a, b) =>
            (a.numeroMedicion ?? 1) - (b.numeroMedicion ?? 1));
        if (ordenadas.length > cantidad || ordenadas.some((m, i) =>
            (m.numeroMedicion ?? 1) !== cantidad - ordenadas.length + i + 1)) {
            throw new Error(`Secuencia invalida en la corrida ${corridaId}.`);
        }
        if (ordenadas.length < requeridas) {
            interrupcion = { corridaId, fecha, motivo: "medicion_compatible_no_recuperada" };
            break;
        }
        // recorrer en sentido inverso para restaurar el orden al finalizar
        medicionesContinuas.push(...ordenadas.slice(-requeridas).reverse());
    }

    // restaurar el orden cronologico ascendente
    medicionesContinuas.reverse();

    corridasOmitidas.reverse();

    // identificar las mediciones fuera de la secuencia
    const identificadoresContinuos = new Set(

        medicionesContinuas.map(
            medicion => medicion.medicionId
        )

    );

    const medicionesFueraDeSecuencia =
        historialPorNivel.mediciones.filter(

            medicion =>
                !identificadoresContinuos.has(
                    medicion.medicionId
                )

        );

    // devolver el resultado de continuidad
    return {

        continuidadVerificada: true,

        nivelControl,

        parametroId:
            historialPorNivel.parametroId,

        version:
            historialPorNivel.version,

        totalMedicionesRecuperadas:
            historialPorNivel.mediciones.length,

        totalMedicionesContinuas:
            medicionesContinuas.length,

        totalMedicionesFueraDeSecuencia:
            medicionesFueraDeSecuencia.length,

        totalCorridasOmitidas:
            corridasOmitidas.length,

        ventanaHistoricaCompleta:
            medicionesContinuas.length ===
                historialPorNivel.limiteSolicitado,

        tieneInterrupcion:
            interrupcion !== null,

        interrupcion,

        corridasOmitidas,

        medicionesFueraDeSecuencia,

        mediciones:
            medicionesContinuas

    };
}

// verificar la continuidad historica de todos los niveles
function verificarContinuidadMultinivelWestgard({

    historialMultinivel,
    cronologia

} = {}) {

    // validar el historial multinivel
    if (
        !historialMultinivel ||
        historialMultinivel.historialRecuperado !== true ||
        !Array.isArray(
            historialMultinivel.historialesPorNivel
        )
    ) {

        throw new Error(
            "Debes proporcionar un historial multinivel recuperado."
        );
    }

    // validar la cronologia
    if (
        !cronologia ||
        cronologia.cronologiaRecuperada !== true ||
        !Array.isArray(cronologia.corridas)
    ) {

        throw new Error(
            "Debes proporcionar una cronologia valida."
        );
    }

    // comprobar la identidad de los historiales
    if (
        historialMultinivel.prueba !== cronologia.prueba ||
        historialMultinivel.equipo !== cronologia.equipo ||
        historialMultinivel.fechaCorrida !==
            cronologia.fechaCorridaActual
    ) {

        throw new Error(
            "El historial multinivel no corresponde a la cronologia."
        );
    }

    // comprobar el orden de las corridas
    if (
        cronologia.ordenEntreCorridasDeterminado !== true
    ) {

        throw new Error(
            "No se puede verificar la continuidad de las corridas."
        );
    }

    // validar la cantidad de niveles
    const totalNiveles =
        historialMultinivel.historialesPorNivel.length;

    if (
        ![1, 2, 3].includes(totalNiveles) ||
        totalNiveles !== historialMultinivel.totalNiveles
    ) {

        throw new Error(
            "La cantidad de niveles historicos no es valida."
        );
    }

    // preparar los resultados individuales
    const continuidadPorNivel = [];

    const nivelesRegistrados = new Set();

    // verificar la continuidad de cada nivel
    for (
        const historialPorNivel
        of historialMultinivel.historialesPorNivel
    ) {

        // validar la identidad del nivel
        if (
            !historialPorNivel ||
            historialPorNivel.lote !==
                historialMultinivel.lote ||
            !["Nivel 1", "Nivel 2", "Nivel 3"]
                .includes(historialPorNivel.nivelControl)
        ) {

            throw new Error(
                "Se encontro un historial individual incompatible."
            );
        }

        // detectar niveles duplicados
        if (
            nivelesRegistrados.has(
                historialPorNivel.nivelControl
            )
        ) {

            throw new Error(
                "Se encontro un nivel de control duplicado."
            );
        }

        nivelesRegistrados.add(
            historialPorNivel.nivelControl
        );

        // verificar la continuidad individual
        const continuidad =
            verificarContinuidadPorNivelWestgard({

                historialPorNivel,

                cronologia

            });

        continuidadPorNivel.push(continuidad);
    }

    // reunir las mediciones continuas
    const mediciones =
        continuidadPorNivel.flatMap(

            resultado => resultado.mediciones

        );

    // detectar identificadores duplicados
    const identificadores = new Set();

    for (const medicion of mediciones) {

        if (
            identificadores.has(
                medicion.medicionId
            )
        ) {

            throw new Error(
                "Se encontro una medicion historica duplicada."
            );
        }

        identificadores.add(
            medicion.medicionId
        );
    }

    // ordenar las mediciones cronologicamente
    mediciones.sort((a, b) => {

        const diferencia =
            new Date(a.fecha).getTime() -
            new Date(b.fecha).getTime();

        if (diferencia !== 0) {

            return diferencia;
        }

        return a.nivelControl.localeCompare(
            b.nivelControl
        );

    });

    // identificar los niveles con interrupciones
    const nivelesConInterrupcion =
        continuidadPorNivel.filter(

            resultado =>
                resultado.tieneInterrupcion === true

        );

    // identificar los niveles con historial completo
    const nivelesConHistorialCompleto =
        continuidadPorNivel.filter(

            resultado =>
                resultado.ventanaHistoricaCompleta === true

        );

    // calcular las mediciones fuera de secuencia
    const totalMedicionesFueraDeSecuencia =
        continuidadPorNivel.reduce(

            (total, resultado) =>

                total +
                resultado.totalMedicionesFueraDeSecuencia,

            0

        );

    // devolver el historial individual consolidado
    return {

        metodo:
            "Verificacion de continuidad multinivel de Westgard",

        continuidadVerificada: true,

        prueba:
            historialMultinivel.prueba,

        lote:
            historialMultinivel.lote,

        equipo:
            historialMultinivel.equipo,

        fechaCorrida:
            historialMultinivel.fechaCorrida,

        totalNiveles,

        nivelesControl:
            Array.from(nivelesRegistrados),

        totalMedicionesRecuperadas:
            historialMultinivel.totalMedicionesHistoricas,

        totalMedicionesContinuas:
            mediciones.length,

        totalMedicionesFueraDeSecuencia,

        totalNivelesConInterrupcion:
            nivelesConInterrupcion.length,

        totalNivelesConHistorialCompleto:
            nivelesConHistorialCompleto.length,

        historialCompleto:
            nivelesConHistorialCompleto.length ===
                totalNiveles,

        tieneInterrupciones:
            nivelesConInterrupcion.length > 0,

        interrupciones:
            nivelesConInterrupcion.map(resultado => ({

                nivelControl:
                    resultado.nivelControl,

                ...resultado.interrupcion

            })),

        continuidadPorNivel,

        mediciones

    };
}

// preparar la secuencia historica combinada de westgard
function prepararHistorialCombinadoWestgard({

    continuidadMultinivel,
    cronologia,
    medicionesActualesPreparadas = null

} = {}) {

    // validar la continuidad multinivel
    if (
        !continuidadMultinivel ||
        continuidadMultinivel.continuidadVerificada !== true ||
        !Array.isArray(continuidadMultinivel.mediciones) ||
        !Array.isArray(continuidadMultinivel.nivelesControl)
    ) {

        throw new Error(
            "Debes proporcionar una continuidad multinivel validada."
        );
    }

    // validar la cronologia
    if (
        !cronologia ||
        cronologia.cronologiaRecuperada !== true ||
        !Array.isArray(cronologia.corridas) ||
        cronologia.ordenEntreCorridasDeterminado !== true
    ) {

        throw new Error(
            "La cronologia de las corridas no es valida."
        );
    }

    // comprobar la identidad del historial
    if (
        continuidadMultinivel.prueba !== cronologia.prueba ||
        continuidadMultinivel.equipo !== cronologia.equipo ||
        continuidadMultinivel.fechaCorrida !==
            cronologia.fechaCorridaActual
    ) {

        throw new Error(
            "La continuidad multinivel no corresponde a la cronologia."
        );
    }

    // obtener los niveles esperados
    const nivelesEsperados = new Set(

        continuidadMultinivel.nivelesControl

    );

    const totalNiveles =
        continuidadMultinivel.totalNiveles;

    // validar la cantidad de niveles
    if (
        ![1, 2, 3].includes(totalNiveles) ||
        nivelesEsperados.size !== totalNiveles ||
        continuidadMultinivel.nivelesControl.length !==
            totalNiveles
    ) {

        throw new Error(
            "La cantidad de niveles de control no es valida."
        );
    }

    // validar los nombres de los niveles
    for (const nivel of nivelesEsperados) {

        if (
            !["Nivel 1", "Nivel 2", "Nivel 3"]
                .includes(nivel)
        ) {

            throw new Error(
                "Se encontro un nivel de control invalido."
            );
        }
    }

    // determinar la distribucion actual y conservar la compatibilidad anterior
    const cantidades = new Map([...nivelesEsperados].map(nivel => [nivel, 1]));
    if (medicionesActualesPreparadas !== null) {
        if (medicionesActualesPreparadas.medicionesActualesPreparadas !== true ||
            !Array.isArray(medicionesActualesPreparadas.mediciones)) {
            throw new Error("Las mediciones actuales no estan preparadas.");
        }
        for (const nivel of cantidades.keys()) cantidades.set(nivel, 0);
        for (const medicion of medicionesActualesPreparadas.mediciones) {
            if (!cantidades.has(medicion.nivelControl)) {
                throw new Error("Nivel actual incompatible con el historial.");
            }
            cantidades.set(medicion.nivelControl, cantidades.get(medicion.nivelControl) + 1);
        }
    }
    const cantidadPorNivel = cantidades.values().next().value;
    if (![1, 2].includes(cantidadPorNivel) ||
        [...cantidades.values()].some(cantidad => cantidad !== cantidadPorNivel)) {
        throw new Error("Distribucion no uniforme o invalida para el historial combinado.");
    }
    const totalMedicionesActuales = totalNiveles * cantidadPorNivel;

    // determinar las ventanas combinadas necesarias
    const configuraciones = {

        1: [],

        2: [

            {
                regla: "4-1s",
                corridasRequeridas: 2,
                medicionesRequeridas: 4
            },

            {
                regla: "10x",
                corridasRequeridas: 5,
                medicionesRequeridas: 10
            }

        ],

        3: [

            {
                regla: "3-1s",
                corridasRequeridas: 1,
                medicionesRequeridas: 3
            },

            {
                regla: "12x",
                corridasRequeridas: 4,
                medicionesRequeridas: 12
            }

        ]

    };

    const configuracion =
        configuraciones[totalNiveles].map(regla => ({
            ...regla,
            corridasRequeridas: 1 + Math.ceil((regla.medicionesRequeridas - 1) / totalMedicionesActuales)
        }));

    // calcular el maximo de corridas anteriores
    const limiteCorridasHistoricas =
        configuracion.length === 0
            ? 0
            : Math.max(

                ...configuracion.map(
                    regla => regla.corridasRequeridas
                )

            ) - 1;

    // agrupar las mediciones continuas por corrida
    const medicionesPorCorrida = new Map();

    for (
        const medicion
        of continuidadMultinivel.mediciones
    ) {

        const corridaId =
            String(medicion.corridaId);

        if (!medicionesPorCorrida.has(corridaId)) {

            medicionesPorCorrida.set(
                corridaId,
                []
            );
        }

        medicionesPorCorrida
            .get(corridaId)
            .push(medicion);
    }

    // preparar la secuencia combinada
    const corridasCompatibles = [];

    let interrupcion = null;

    // recorrer la cronologia desde la corrida mas reciente
    for (
        let i = cronologia.corridas.length - 1;
        i >= 0;
        i--
    ) {

        // detener cuando se completa la ventana maxima
        if (
            corridasCompatibles.length >=
            limiteCorridasHistoricas
        ) {

            break;
        }

        const corrida =
            cronologia.corridas[i];

        const corridaId =
            String(corrida._id);

        const fecha =
            corrida.fechaCorrida
                .toISOString()
                .slice(0, 10);

        // determinar el motivo de incompatibilidad
        let motivo = null;

        // comprobar la etapa de la corrida
        if (corrida.tipoCorrida !== "seguimiento") {

            motivo =
                "tipo_corrida_incompatible";

        } else if (
            corrida.lote !== continuidadMultinivel.lote
        ) {

            motivo =
                "cambio_de_lote";

        } else if (
            !Array.isArray(corrida.niveles) ||
            corrida.niveles.length !== totalNiveles ||
            corrida.N !== totalMedicionesActuales
        ) {

            motivo =
                "configuracion_incompatible";

        } else {

            // comprobar la composicion real de los niveles
            const nivelesCorrida = new Set(

                corrida.niveles.map(
                    nivel => nivel?.nombre
                )

            );

            const composicionCompatible =

                nivelesCorrida.size === totalNiveles &&

                corrida.niveles.every(nivel =>

                    nivel &&
                    nivelesEsperados.has(nivel.nombre) &&
                    nivel.tipoMedicion === "seguimiento" &&
                    (nivel.cantidadMediciones ?? corrida.medicionesPorNivel) === cantidadPorNivel

                );

            if (!composicionCompatible) {

                motivo =
                    "composicion_de_niveles_incompatible";
            }
        }

        // obtener las mediciones continuas de la corrida
        const mediciones =
            medicionesPorCorrida.get(corridaId) || [];

        // comprobar que todos los niveles sean compatibles
        if (motivo === null) {

            const nivelesMediciones = new Set(

                mediciones.map(
                    medicion => medicion.nivelControl
                )

            );

            if (
                mediciones.length !== totalMedicionesActuales ||
                nivelesMediciones.size !== totalNiveles ||
                mediciones.some(medicion =>

                    !nivelesEsperados.has(
                        medicion.nivelControl
                    )

                )
            ) {

                motivo =
                    "mediciones_compatibles_incompletas";
            }
        }

        // comprobar la numeracion y el orden de cada corrida completa
        if (motivo === null) {
            const ordenes = new Set();
            for (const nivel of nivelesEsperados) {
                const grupo = mediciones.filter(m => m.nivelControl === nivel);
                const numeros = grupo.map(m => m.numeroMedicion ?? (cantidadPorNivel === 1 ? 1 : null));
                if (grupo.length !== cantidadPorNivel || new Set(numeros).size !== cantidadPorNivel ||
                    numeros.some(n => !Number.isInteger(n) || n < 1 || n > cantidadPorNivel)) {
                    motivo = "numeracion_incompatible";
                }
            }
            for (const m of mediciones) {
                const orden = m.ordenAnalitico ?? (cantidadPorNivel === 1 ? [...nivelesEsperados].sort().indexOf(m.nivelControl) + 1 : null);
                if (!Number.isInteger(orden) || orden < 1 || orden > totalMedicionesActuales || ordenes.has(orden)) {
                    motivo = "orden_analitico_incompatible";
                }
                ordenes.add(orden);
            }
        }

        // detener la secuencia ante una incompatibilidad
        if (motivo !== null) {

            interrupcion = {

                corridaId,

                fecha,

                motivo

            };

            break;
        }

        // agregar la corrida compatible
        corridasCompatibles.push({

            corridaId,

            fecha,

            nivelesControl:
                Array.from(nivelesEsperados),

            totalMediciones:
                mediciones.length,

            mediciones: [...mediciones].sort(

                (a, b) =>
                    (a.ordenAnalitico ?? [...nivelesEsperados].sort().indexOf(a.nivelControl) + 1) -
                    (b.ordenAnalitico ?? [...nivelesEsperados].sort().indexOf(b.nivelControl) + 1)

            )

        });
    }

    // restaurar el orden cronologico
    corridasCompatibles.reverse();

    // reunir las mediciones de las corridas compatibles
    const mediciones =
        corridasCompatibles.flatMap(

            corrida => corrida.mediciones

        );

    // determinar la disponibilidad historica de cada regla
    const ventanas = configuracion.map(regla => {

        const corridasHistoricasRequeridas =
            regla.corridasRequeridas - 1;

        const historialSuficiente =
            corridasCompatibles.length >=
                corridasHistoricasRequeridas;

        return {

            regla:
                regla.regla,

            corridasRequeridas:
                regla.corridasRequeridas,

            medicionesRequeridas:
                regla.medicionesRequeridas,

            corridasHistoricasRequeridas,

            corridasHistoricasDisponibles:
                corridasCompatibles.length,

            historialSuficiente,

            estado:
                historialSuficiente
                    ? "pendiente_corrida_actual"
                    : "historial_insuficiente"

        };
    });

    // devolver el historial combinado preparado
    return {

        metodo:
            "Preparacion del historial combinado de Westgard",

        historialCombinadoPreparado: true,

        prueba:
            continuidadMultinivel.prueba,

        lote:
            continuidadMultinivel.lote,

        equipo:
            continuidadMultinivel.equipo,

        fechaCorrida:
            continuidadMultinivel.fechaCorrida,

        totalNiveles,

        nivelesControl:
            Array.from(nivelesEsperados),

        aplicaEvaluacionCombinada:
            configuracion.length > 0,

        limiteCorridasHistoricas,

        totalCorridasCompatibles:
            corridasCompatibles.length,

        totalMedicionesHistoricas:
            mediciones.length,

        tieneInterrupcion:
            interrupcion !== null,

        interrupcion,

        ventanas,

        corridas:
            corridasCompatibles,

        mediciones

    };
}

// preparar las mediciones actuales para el motor westgard
function prepararMedicionesActualesWestgard({

    medicionesActuales,
    parametrosPorNivel,
    corridaId,
    fechaCorrida

} = {}) {

    // validar el identificador de la corrida
    if (!mongoose.isObjectIdOrHexString(corridaId)) {

        throw new Error(
            "El identificador de la corrida actual no es valido."
        );
    }

    // validar las mediciones actuales
    if (
        !Array.isArray(medicionesActuales) ||
        medicionesActuales.length < 1 ||
        medicionesActuales.length > 6
    ) {

        throw new Error(
            "Debes proporcionar entre una y seis mediciones de seguimiento."
        );
    }

    // validar los parametros objetivos
    if (
        !Array.isArray(parametrosPorNivel) ||
        parametrosPorNivel.length < 1 ||
        parametrosPorNivel.length > 3 ||
        parametrosPorNivel.length > medicionesActuales.length
    ) {

        throw new Error(
            "La cantidad de parametros no coincide con las mediciones actuales."
        );
    }

    // validar el formato de la fecha
    if (
        typeof fechaCorrida !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(fechaCorrida)
    ) {

        throw new Error(
            "La fecha debe tener el formato yyyy-mm-dd."
        );
    }

    // normalizar la fecha de la corrida
    const fecha = new Date(
        `${fechaCorrida}T12:00:00.000Z`
    );

    if (
        !Number.isFinite(fecha.getTime()) ||
        fecha.toISOString().slice(0, 10) !==
            fechaCorrida
    ) {

        throw new Error(
            "La fecha de la corrida actual no es valida."
        );
    }

  // obtener la fecha actual del laboratorio

const fechaHoy = obtenerFechaLaboratorio();

    if (fechaCorrida > fechaHoy) {

        throw new Error(
            "No se permiten corridas con fechas futuras."
        );
    }

    // preparar el mapa de parametros objetivos
    const parametrosMap = new Map();

    const identificadoresParametros = new Set();

    // validar los parametros de cada nivel
    for (const parametros of parametrosPorNivel) {

        if (
            !parametros ||
            !["Nivel 1", "Nivel 2", "Nivel 3"]
                .includes(parametros.nivelControl)
        ) {

            throw new Error(
                "Se encontro un conjunto de parametros invalido."
            );
        }

        // comprobar que los parametros sean vigentes
        if (
            parametros.estado !== "validado" ||
            parametros.activo !== true
        ) {

            throw new Error(
                `Los parametros del ${parametros.nivelControl} no estan vigentes.`
            );
        }

        // validar el identificador de parametros
        if (
            !mongoose.isObjectIdOrHexString(
                parametros.parametroId
            )
        ) {

            throw new Error(
                "El identificador de parametros no es valido."
            );
        }

        // validar la version de parametros
        if (
            !Number.isSafeInteger(parametros.version) ||
            parametros.version < 1
        ) {

            throw new Error(
                "La version de parametros no es valida."
            );
        }

        // validar los parametros estadisticos
        if (
            !Number.isFinite(parametros.media) ||
            !Number.isFinite(
                parametros.desviacionEstandar
            ) ||
            parametros.desviacionEstandar <= 0
        ) {

            throw new Error(
                "Los parametros estadisticos no son validos."
            );
        }

        // validar la fecha de activacion
        const fechaActivacion =
            new Date(parametros.fechaActivacion);

        if (
            !parametros.fechaActivacion ||
            !Number.isFinite(
                fechaActivacion.getTime()
            ) ||
            fechaActivacion > new Date()
        ) {

            throw new Error(
                "La fecha de activacion no es valida."
            );
        }

        // impedir el uso de parametros antes de su activacion
       // comprobar la vigencia de los parametros en el calendario local

if (
    fechaCorrida <
    obtenerFechaLaboratorio(fechaActivacion)
)  {

            throw new Error(
                `Los parametros del ${parametros.nivelControl} no estaban activos en la fecha registrada.`
            );
        }

        // detectar niveles duplicados
        if (
            parametrosMap.has(
                parametros.nivelControl
            )
        ) {

            throw new Error(
                "Existe un nivel de control duplicado."
            );
        }

        // detectar identificadores duplicados
        const parametroId =
            String(parametros.parametroId);

        if (
            identificadoresParametros.has(parametroId)
        ) {

            throw new Error(
                "Existe un identificador de parametros duplicado."
            );
        }

        identificadoresParametros.add(parametroId);

        parametrosMap.set(

            parametros.nivelControl,

            parametros

        );
    }

    // rechazar repeticiones antiguas sin identificacion de medicion
    const nivelesRecibidos = new Set(medicionesActuales.map(m => m?.nivelControl));
    for (const nivel of nivelesRecibidos) {
        const grupo = medicionesActuales.filter(m => m?.nivelControl === nivel);
        if (grupo.length > 1 && grupo.some(m => m?.numeroMedicion == null)) {
            throw new Error("Existe mas de una medicion del mismo nivel sin numeracion explicita.");
        }
    }

    // comprobar la correspondencia de niveles
    if (nivelesRecibidos.size !== parametrosMap.size) {
        throw new Error("La cantidad de parametros no coincide con las mediciones actuales.");
    }
    // preparar los conjuntos de identificadores
    const nivelesRegistrados = new Map();
    const ordenesRegistrados = new Set();

    const medicionesRegistradas = new Set();

    const referencia = parametrosPorNivel[0];

    // transformar las mediciones actuales
    const mediciones =
        medicionesActuales.map(medicion => {

            // validar la estructura de la medicion
            if (
                !medicion ||
                typeof medicion !== "object" ||
                Array.isArray(medicion)
            ) {

                throw new Error(
                    "Se encontro una medicion actual invalida."
                );
            }

            // validar el identificador de la medicion
            if (
                !mongoose.isObjectIdOrHexString(
                    medicion._id
                )
            ) {

                throw new Error(
                    "La medicion actual no tiene un identificador valido."
                );
            }

            const medicionId =
                String(medicion._id);

            // detectar mediciones duplicadas
            if (
                medicionesRegistradas.has(medicionId)
            ) {

                throw new Error(
                    "Existe una medicion actual duplicada."
                );
            }

            medicionesRegistradas.add(medicionId);

            // comprobar la corrida relacionada
            if (
                String(medicion.corridaId) !==
                String(corridaId)
            ) {

                throw new Error(
                    "La medicion no pertenece a la corrida actual."
                );
            }

            // comprobar la etapa de seguimiento
            if (
                medicion.tipoMedicion !== "seguimiento"
            ) {

                throw new Error(
                    "La medicion no pertenece a seguimiento."
                );
            }

            // validar el estado de la medicion
            if (medicion.estado !== "valida") {

                throw new Error(
                    "La medicion actual no es valida."
                );
            }

            // recuperar los parametros del nivel
            const parametros =
                parametrosMap.get(
                    medicion.nivelControl
                );

            if (!parametros) {

                throw new Error(
                    `No existen parametros para ${medicion.nivelControl}.`
                );
            }

            // impedir duplicados sin numeracion explicita
            if (nivelesRegistrados.has(medicion.nivelControl) &&
                medicion.numeroMedicion == null) {
                throw new Error("Existe mas de una medicion del mismo nivel sin numeracion explicita.");
            }
            // validar el numero y el orden de cada medicion
            const numeroMedicion = medicion.numeroMedicion ?? 1;
            const ordenAnalitico = medicion.ordenAnalitico ?? (
                medicionesActuales.length === parametrosPorNivel.length
                    ? [...parametrosMap.keys()].sort().indexOf(medicion.nivelControl) + 1
                    : null
            );
            if (![1, 2].includes(numeroMedicion) ||
                !Number.isInteger(ordenAnalitico) || ordenAnalitico < 1 || ordenAnalitico > 6 ||
                ordenesRegistrados.has(ordenAnalitico)) {
                throw new Error("Numero de medicion u orden analitico invalido o duplicado.");
            }
            const numeros = nivelesRegistrados.get(medicion.nivelControl) || new Map();
            if (numeros.has(numeroMedicion)) {
                throw new Error("Numero de medicion duplicado en el nivel.");
            }
            numeros.set(numeroMedicion, ordenAnalitico);
            nivelesRegistrados.set(medicion.nivelControl, numeros);
            ordenesRegistrados.add(ordenAnalitico);

            // comprobar la identidad del conjunto
            for (
                const campo of ["prueba", "lote", "equipo"]
            ) {

                if (
                    typeof medicion[campo] !== "string" ||
                    !medicion[campo].trim() ||
                    medicion[campo] !== parametros[campo] ||
                    medicion[campo] !== referencia[campo]
                ) {

                    throw new Error(
                        `El campo ${campo} no coincide con los parametros objetivos.`
                    );
                }
            }

            // comprobar la fecha de la medicion
            const fechaMedicion =
                new Date(medicion.fecha);

            if (
                !medicion.fecha ||
                !Number.isFinite(
                    fechaMedicion.getTime()
                ) ||
                fechaMedicion.toISOString().slice(0, 10) !==
                    fechaCorrida
            ) {

                throw new Error(
                    "La fecha de la medicion no coincide con la corrida."
                );
            }

            // validar el valor registrado
            if (!Number.isFinite(medicion.valor)) {

                throw new Error(
                    "El valor de la medicion no es valido."
                );
            }

            // calcular el z-score con precision decimal
            const zScore =
                calcularZScoreDecimal(

                    medicion.valor,

                    parametros.media,

                    parametros.desviacionEstandar

                ).toNumber();

            // comprobar el resultado estadistico
            if (!Number.isFinite(zScore)) {

                throw new Error(
                    "No fue posible calcular un z-score valido."
                );
            }

            // construir la medicion para westgard
            return {

                medicionId,

                numeroMedicion,
                ordenAnalitico,

                corridaId:
                    String(corridaId),

                prueba:
                    medicion.prueba,

                nivelControl:
                    medicion.nivelControl,

                lote:
                    medicion.lote,

                equipo:
                    medicion.equipo,

                fecha:
                    fecha.toISOString(),

                valor:
                    medicion.valor,

                parametroId:
                    String(parametros.parametroId),

                versionParametros:
                    String(parametros.parametroId),

                version:
                    parametros.version,

                mediaObjetivo:
                    parametros.media,

                desviacionEstandarObjetivo:
                    parametros.desviacionEstandar,

                zScore,

                tipoMedicion:
                    "seguimiento",

                esCorridaActual:
                    true

            };
        });

    // comprobar que todos los niveles tengan una secuencia valida
    if (nivelesRegistrados.size !== parametrosMap.size) {
        throw new Error("Faltan mediciones de un nivel configurado.");
    }
    for (const numeros of nivelesRegistrados.values()) {
        if (!numeros.has(1) || (numeros.has(2) && numeros.get(2) <= numeros.get(1))) {
            throw new Error("Secuencia de mediciones invalida en el nivel.");
        }
    }
    // conservar el orden analitico original, incluso en corridas mixtas
    mediciones.sort((a, b) => a.ordenAnalitico - b.ordenAnalitico);

    // devolver las mediciones actuales preparadas
    return {

        medicionesActualesPreparadas: true,

        corridaId:
            String(corridaId),

        prueba:
            referencia.prueba,

        lote:
            referencia.lote,

        equipo:
            referencia.equipo,

        fechaCorrida,

        totalNiveles:
            nivelesRegistrados.size,

        totalMediciones:
            mediciones.length,

        nivelesControl:
            Array.from(new Set(mediciones.map(
                medicion => medicion.nivelControl
            ))),

        mediciones

    };
}

// integrar las mediciones actuales con los historiales preparados
function integrarHistorialesWestgard({

    medicionesActualesPreparadas,
    continuidadMultinivel,
    historialCombinado

} = {}) {

    // validar las mediciones actuales
    if (
        !medicionesActualesPreparadas ||
        medicionesActualesPreparadas.medicionesActualesPreparadas !== true ||
        !Array.isArray(
            medicionesActualesPreparadas.mediciones
        )
    ) {

        throw new Error(
            "Las mediciones actuales no estan preparadas."
        );
    }

    // validar el historial individual
    if (
        !continuidadMultinivel ||
        continuidadMultinivel.continuidadVerificada !== true ||
        !Array.isArray(
            continuidadMultinivel.mediciones
        )
    ) {

        throw new Error(
            "El historial individual no esta preparado."
        );
    }

    // validar el historial combinado
    if (
        !historialCombinado ||
        historialCombinado.historialCombinadoPreparado !== true ||
        !Array.isArray(
            historialCombinado.mediciones
        )
    ) {

        throw new Error(
            "El historial combinado no esta preparado."
        );
    }

    const actual =
        medicionesActualesPreparadas;

    // comprobar la identidad de los tres conjuntos
    const camposIdentidad = [

        "prueba",

        "lote",

        "equipo",

        "fechaCorrida",

        "totalNiveles"

    ];

    for (const campo of camposIdentidad) {

        if (
            actual[campo] !==
                continuidadMultinivel[campo] ||
            actual[campo] !==
                historialCombinado[campo]
        ) {

            throw new Error(
                `El campo ${campo} no coincide entre los historiales.`
            );
        }
    }

    // comprobar la cantidad de mediciones actuales
    if (
        ![1, 2, 3].includes(actual.totalNiveles) ||
        ![actual.totalNiveles, actual.totalNiveles * 2].includes(actual.mediciones.length) ||
        (actual.totalMediciones !== undefined && actual.totalMediciones !== actual.mediciones.length) ||
        (actual.totalMediciones === undefined && actual.mediciones.length !== actual.totalNiveles)
    ) {

        throw new Error(
            "La cantidad de mediciones actuales no es valida."
        );
    }

    // obtener los niveles de control actuales
    const nivelesActuales = new Set(

        actual.mediciones.map(
            medicion => medicion.nivelControl
        )

    );

    if (
        nivelesActuales.size !== actual.totalNiveles
    ) {

        throw new Error(
            "Existen niveles actuales duplicados."
        );
    }

    // comprobar la distribucion uniforme y la numeracion actual
    const cantidadPorNivel = actual.mediciones.length / actual.totalNiveles;
    const ordenes = new Set();
    for (const nivel of nivelesActuales) {
        const grupo = actual.mediciones.filter(m => m.nivelControl === nivel);
        if (grupo.length !== cantidadPorNivel ||
            new Set(grupo.map(m => m.numeroMedicion ?? 1)).size !== cantidadPorNivel ||
            grupo.some(m => ![1, 2].slice(0, cantidadPorNivel).includes(m.numeroMedicion ?? 1))) {
            throw new Error("Distribucion actual incompatible.");
        }
        const referencia = grupo[0];
        for (const m of grupo) {
            const orden = m.ordenAnalitico ?? (cantidadPorNivel === 1 && actual.mediciones.every(x => x.ordenAnalitico == null) ? [...nivelesActuales].sort().indexOf(nivel) + 1 : null);
            if (!Number.isInteger(orden) || orden < 1 ||
                orden > 6 || ordenes.has(orden) ||
                ["parametroId", "version", "versionParametros", "mediaObjetivo", "desviacionEstandarObjetivo"].some(c => m[c] !== referencia[c])) {
                throw new Error("Orden o parametros actuales incompatibles.");
            }
            ordenes.add(orden);
        }
    }

    // comprobar la composicion de los niveles
    for (
        const historial of [
            continuidadMultinivel,
            historialCombinado
        ]
    ) {

        if (
            !Array.isArray(historial.nivelesControl) ||
            historial.nivelesControl.length !==
                nivelesActuales.size ||
            new Set(historial.nivelesControl).size !==
                nivelesActuales.size ||
            historial.nivelesControl.some(
                nivel => !nivelesActuales.has(nivel)
            )
        ) {

            throw new Error(
                "Los niveles de control no coinciden entre los historiales."
            );
        }
    }

    // crear el mapa de mediciones actuales
    const actualesPorNivel = new Map(

        actual.mediciones.map(
            medicion => [

                medicion.nivelControl,

                medicion

            ]
        )

    );

    // validar las mediciones historicas
    for (
        const historial of [
            continuidadMultinivel.mediciones,
            historialCombinado.mediciones
        ]
    ) {

        for (const medicion of historial) {

            const medicionActual =
                actualesPorNivel.get(
                    medicion.nivelControl
                );

            // comprobar que exista el nivel actual
            if (!medicionActual) {

                throw new Error(
                    "Se encontro un nivel historico incompatible."
                );
            }

            // comprobar la identidad de los parametros
            if (
                medicion.parametroId !==
                    medicionActual.parametroId ||
                medicion.version !==
                    medicionActual.version ||
                medicion.versionParametros !==
                    medicionActual.versionParametros ||
                medicion.mediaObjetivo !==
                    medicionActual.mediaObjetivo ||
                medicion.desviacionEstandarObjetivo !==
                    medicionActual.desviacionEstandarObjetivo
            ) {

                throw new Error(
                    `Los parametros historicos de ${medicion.nivelControl} no coinciden.`
                );
            }

            // comprobar la identidad del conjunto
            for (
                const campo of [
                    "prueba",
                    "lote",
                    "equipo"
                ]
            ) {

                if (
                    medicion[campo] !==
                    medicionActual[campo]
                ) {

                    throw new Error(
                        `El campo historico ${campo} no coincide.`
                    );
                }
            }

            // comprobar que la medicion sea historica
            if (
                medicion.esCorridaActual !== false ||
                medicion.corridaId === actual.corridaId
            ) {

                throw new Error(
                    "Se encontro una medicion actual dentro del historial."
                );
            }

            // comprobar la fecha historica
            const fechaHistorica =
                new Date(medicion.fecha);

            if (
                !Number.isFinite(
                    fechaHistorica.getTime()
                ) ||
                fechaHistorica.toISOString().slice(0, 10) >=
                    actual.fechaCorrida
            ) {

                throw new Error(
                    "La fecha de una medicion historica no es valida."
                );
            }
        }
    }

    // comprobar que el historial combinado sea un subconjunto del individual
    const individualesPorId = new Map(

        continuidadMultinivel.mediciones.map(
            medicion => [

                medicion.medicionId,

                medicion

            ]
        )

    );

    for (const medicion of historialCombinado.mediciones) {

        const individual =
            individualesPorId.get(
                medicion.medicionId
            );

        if (
            !individual ||
            individual.corridaId !== medicion.corridaId ||
            individual.nivelControl !== medicion.nivelControl ||
            individual.fecha !== medicion.fecha ||
            individual.valor !== medicion.valor ||
            individual.zScore !== medicion.zScore ||
            (individual.numeroMedicion ?? 1) !== (medicion.numeroMedicion ?? 1) ||
            individual.ordenAnalitico !== medicion.ordenAnalitico
        ) {

            throw new Error(
                "El historial combinado contiene una medicion incompatible con el historial individual."
            );
        }
    }

    // preparar una funcion para ordenar las mediciones
    function ordenarMediciones(mediciones) {

        return [...mediciones].sort((a, b) => {

            const diferencia =
                new Date(a.fecha).getTime() -
                new Date(b.fecha).getTime();

            if (diferencia !== 0) {

                return diferencia;
            }

            if (Number.isInteger(a.ordenAnalitico) && Number.isInteger(b.ordenAnalitico)) {
                return a.ordenAnalitico - b.ordenAnalitico;
            }
            return a.nivelControl.localeCompare(b.nivelControl) ||
                (a.numeroMedicion ?? 1) - (b.numeroMedicion ?? 1);

        });
    }

    // preparar las mediciones de la corrida actual
    const medicionesIntracorrida =
        ordenarMediciones(
            actual.mediciones
        );

    // preparar las mediciones individuales
    const medicionesIndividuales =
        ordenarMediciones([

            ...continuidadMultinivel.mediciones,

            ...actual.mediciones

        ]);

    // preparar las mediciones combinadas
    const medicionesCombinadas =
        historialCombinado.aplicaEvaluacionCombinada
            ? ordenarMediciones([

                ...historialCombinado.mediciones,

                ...actual.mediciones

            ])
            : [];

    // comprobar que no existan mediciones duplicadas
    for (
        const conjunto of [
            medicionesIntracorrida,
            medicionesIndividuales,
            medicionesCombinadas
        ]
    ) {

        const identificadores = new Set();

        for (const medicion of conjunto) {

            if (
                !mongoose.isObjectIdOrHexString(
                    medicion.medicionId
                ) ||
                identificadores.has(
                    medicion.medicionId
                )
            ) {

                throw new Error(
                    "Se encontro una medicion invalida o duplicada."
                );
            }

            identificadores.add(
                medicion.medicionId
            );
        }
    }

    // devolver los conjuntos preparados para westgard
    return {

        metodo:
            "Integracion de historiales de Westgard",

        historialIntegrado: true,

        corridaIdActual:
            actual.corridaId,

        prueba:
            actual.prueba,

        lote:
            actual.lote,

        equipo:
            actual.equipo,

        fechaCorrida:
            actual.fechaCorrida,

        totalNiveles:
            actual.totalNiveles,

        nivelesControl:
            Array.from(nivelesActuales),

        aplicaEvaluacionCombinada:
            historialCombinado.aplicaEvaluacionCombinada,

        totalMedicionesActuales:
            medicionesIntracorrida.length,

        totalMedicionesHistoricasIndividuales:
            continuidadMultinivel.mediciones.length,

        totalMedicionesHistoricasCombinadas:
            historialCombinado.mediciones.length,

        totalMedicionesIndividuales:
            medicionesIndividuales.length,

        totalMedicionesCombinadas:
            medicionesCombinadas.length,

        interrupcionesIndividuales:
            continuidadMultinivel.interrupciones,

        interrupcionCombinada:
            historialCombinado.interrupcion,

        ventanasCombinadas:
            historialCombinado.ventanas,

        medicionesIntracorrida,

        medicionesIndividuales,

        medicionesCombinadas

    };
}






module.exports = {

    obtenerHistorialCompatibleWestgard,

    validarMedicionesHistoricasWestgard,

    validarCorridasHistoricasWestgard,

    transformarMedicionesHistoricasWestgard,

    prepararHistorialPorNivelWestgard,

    obtenerLimiteHistoricoWestgard,

    recuperarHistorialMultinivelWestgard,

    obtenerCronologiaCorridasWestgard,

    verificarContinuidadPorNivelWestgard,

    verificarContinuidadMultinivelWestgard,

    prepararHistorialCombinadoWestgard,

    prepararMedicionesActualesWestgard,

    integrarHistorialesWestgard

};