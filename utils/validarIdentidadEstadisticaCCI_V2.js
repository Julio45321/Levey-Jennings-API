
const {
    generarIdentidadEstadistica
} = require("./identidadEstadisticaCCI_V2");

// generar un error de identidad estadistica

function errorIdentidad(mensaje) {

    const error = new Error(mensaje);

    error.status = 400;

    error.codigo = "IDENTIDAD_ESTADISTICA_INVALIDA";

    return error;
}

// normalizar un identificador de mongodb

function normalizarIdentificador(valor, campo) {

    if (
        valor === null ||
        valor === undefined
    ) {

        throw errorIdentidad(
            `El campo ${campo} es obligatorio.`
        );
    }

    let identificador;

    if (typeof valor === "string") {

        identificador = valor;

    } else if (
        typeof valor.toHexString === "function"
    ) {

        identificador = valor.toHexString();

    } else {

        throw errorIdentidad(
            `El campo ${campo} no es valido.`
        );
    }

    if (
        typeof identificador !== "string" ||
        !/^[a-fA-F0-9]{24}$/.test(identificador)
    ) {

        throw errorIdentidad(
            `El campo ${campo} no es un ObjectId valido.`
        );
    }

    return identificador.toLowerCase();
}

// validar la identidad estadistica completa

function validarIdentidadEstadisticaCCI_V2(datos) {

    if (
        !datos ||
        typeof datos !== "object" ||
        Array.isArray(datos)
    ) {

        throw errorIdentidad(
            "La identidad estadistica es obligatoria."
        );
    }

    const departamentoId =
        normalizarIdentificador(
            datos.departamentoId,
            "departamentoId"
        );

    const analitoId =
        normalizarIdentificador(
            datos.analitoId,
            "analitoId"
        );

    const equipoId =
        normalizarIdentificador(
            datos.equipoId,
            "equipoId"
        );

    const cicloEstadisticoId =
        normalizarIdentificador(
            datos.cicloEstadisticoId,
            "cicloEstadisticoId"
        );

    // validar los reactivos utilizados

    if (
        !Array.isArray(datos.reactivoIds) ||
        datos.reactivoIds.length === 0
    ) {

        throw errorIdentidad(
            "Debe existir al menos un reactivo."
        );
    }

    const reactivoIds = Array.from(
        datos.reactivoIds,
        valor => normalizarIdentificador(
            valor,
            "reactivoId"
        )
    ).sort();

    if (
        new Set(reactivoIds).size !==
        reactivoIds.length
    ) {

        throw errorIdentidad(
            "No se permiten reactivos duplicados."
        );
    }

    // validar el lote de control

    const loteControl =
        datos.loteControl ?? datos.lote;

    if (
        typeof loteControl !== "string" ||
        loteControl.trim().length === 0 ||
        loteControl.trim().length > 100
    ) {

        throw errorIdentidad(
            "El lote de control no es valido."
        );
    }

    if (
        datos.loteControl != null &&
        datos.lote != null &&
        (
            typeof datos.lote !== "string" ||
            datos.loteControl.trim() !==
                datos.lote.trim()
        )
    ) {

        throw errorIdentidad(
            "Los lotes de control no coinciden."
        );
    }

    // validar la version de configuracion

    const versionConfiguracion =
        datos.versionConfiguracion;

    if (
        !Number.isSafeInteger(versionConfiguracion) ||
        versionConfiguracion < 1
    ) {

        throw errorIdentidad(
            "La version de configuracion no es valida."
        );
    }

    // validar el formato de la clave estadistica

    if (
        typeof datos.claveEstadistica !== "string" ||
        !/^[a-f0-9]{64}$/.test(
            datos.claveEstadistica
        )
    ) {

        throw errorIdentidad(
            "La clave estadistica no es valida."
        );
    }

    // reconstruir la identidad estadistica

    let identidad;

    try {

        identidad = generarIdentidadEstadistica({

            departamentoId,

            analitoId,

            equipoId,

            reactivoIds,

            loteControl: loteControl.trim(),

            versionConfiguracion,

            cicloEstadisticoId
        });

    } catch (error) {

        throw errorIdentidad(error.message);
    }

    // comprobar la correspondencia de la clave

    if (
        identidad.claveEstadistica !==
        datos.claveEstadistica
    ) {

        throw errorIdentidad(
            "La clave estadistica no corresponde a la identidad proporcionada."
        );
    }

    return identidad;
}

// detectar documentos con identidad estadistica

function tieneIdentidadEstadisticaCCI_V2(datos) {

    if (!datos) {

        return false;
    }

    const campos = [

        "departamentoId",

        "analitoId",

        "equipoId",

        "cicloEstadisticoId",

        "versionConfiguracion",

        "claveEstadistica"
    ];

    const tieneCampos = campos.some(
        campo =>
            datos[campo] !== null &&
            datos[campo] !== undefined
    );

    const tieneReactivos =
        Array.isArray(datos.reactivoIds)
            ? datos.reactivoIds.length > 0
            : datos.reactivoIds != null;

    return tieneCampos || tieneReactivos;
}

// exportar las funciones

module.exports = {

    validarIdentidadEstadisticaCCI_V2,

    tieneIdentidadEstadisticaCCI_V2
};
