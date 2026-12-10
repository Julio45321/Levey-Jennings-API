const {
    generarIdentidadEstadistica,
    ESQUEMA_ANTERIOR,
    ESQUEMA_POR_NIVEL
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

        try {

            identificador = valor.toHexString();

        } catch {

            throw errorIdentidad(
                `El campo ${campo} no es valido.`
            );
        }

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

// comprobar los esquemas de identidad permitidos

function esquemaValido(esquema) {

    return (
        esquema === ESQUEMA_ANTERIOR ||
        esquema === ESQUEMA_POR_NIVEL
    );
}

// validar la identidad estadistica completa

function validarIdentidadEstadisticaCCI_V2(
    datos,
    opciones = {}
) {

    if (
        !datos ||
        typeof datos !== "object" ||
        Array.isArray(datos)
    ) {
        throw errorIdentidad(
            "La identidad estadistica es obligatoria."
        );
    }

    // validar las opciones de reconstruccion

    if (
        !opciones ||
        typeof opciones !== "object" ||
        Array.isArray(opciones)
    ) {
        throw errorIdentidad(
            "Las opciones de identidad no son validas."
        );
    }

    const esquemaRequerido =
        opciones.esquemaRequerido;

    const esquemaDeclarado =
        datos.esquema;

    // validar el esquema requerido por el servicio

    if (
        esquemaRequerido !== undefined &&
        !esquemaValido(esquemaRequerido)
    ) {
        throw errorIdentidad(
            "El esquema requerido no es valido."
        );
    }

    // validar el esquema declarado en los datos

    if (
        esquemaDeclarado != null &&
        !esquemaValido(esquemaDeclarado)
    ) {
        throw errorIdentidad(
            "El esquema declarado no es valido."
        );
    }

    // impedir esquemas incompatibles

    if (
        esquemaRequerido !== undefined &&
        esquemaDeclarado != null &&
        esquemaRequerido !== esquemaDeclarado
    ) {
        throw errorIdentidad(
            "El esquema declarado no corresponde al esquema requerido."
        );
    }

    // normalizar los identificadores estadisticos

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

    // validar el lote del material de control

    const loteControl =
        datos.loteControl ?? datos.lote;

    if (
        typeof loteControl !== "string" ||
        loteControl.trim().length === 0 ||
        loteControl.trim().length > 100
    ) {
        throw errorIdentidad(
            "El lote del material de control no es valido."
        );
    }

    // comprobar la compatibilidad con el campo lote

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

    // preparar los datos comunes de identidad

    const datosIdentidad = {

        departamentoId,

        analitoId,

        equipoId,

        loteControl: loteControl.trim(),

        versionConfiguracion,

        cicloEstadisticoId
    };

    // determinar los esquemas que pueden comprobarse

    const esquemaSeleccionado =
        esquemaRequerido ?? esquemaDeclarado;

    const esquemas =
        esquemaSeleccionado != null
            ? [esquemaSeleccionado]
            : [
                ESQUEMA_POR_NIVEL,
                ESQUEMA_ANTERIOR
            ];

    // reconstruir y comprobar cada identidad compatible

    for (const esquema of esquemas) {

        let identidad;

        try {

            identidad = generarIdentidadEstadistica({

                ...datosIdentidad,

                esquema,

                nivelControl: datos.nivelControl
            });

        } catch (error) {

            // rechazar errores cuando el esquema es obligatorio

            if (esquemas.length === 1) {

                throw errorIdentidad(
                    error.message
                );
            }

            // continuar con el esquema anterior

            continue;
        }

        // comprobar la correspondencia exacta de la clave

        if (
            identidad.claveEstadistica ===
            datos.claveEstadistica
        ) {
            return identidad;
        }
    }

    // rechazar identidades que no corresponden a la clave

    throw errorIdentidad(
        "La clave estadistica no corresponde a la identidad proporcionada."
    );
}

// detectar documentos con identidad estadistica

function tieneIdentidadEstadisticaCCI_V2(datos) {

    if (
        !datos ||
        typeof datos !== "object" ||
        Array.isArray(datos)
    ) {
        return false;
    }

    const campos = [

        "esquema",

        "departamentoId",

        "analitoId",

        "equipoId",

        "cicloEstadisticoId",

        "versionConfiguracion",

        "claveEstadistica",

        "registroDiarioId"
    ];

    return campos.some(
        campo =>
            datos[campo] !== null &&
            datos[campo] !== undefined
    );
}

// exportar las funciones

module.exports = {

    validarIdentidadEstadisticaCCI_V2,

    tieneIdentidadEstadisticaCCI_V2
};