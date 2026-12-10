const { createHash } = require("node:crypto");

// definir los esquemas de identidad compatibles

const ESQUEMA_ANTERIOR = "cci-v2-3";
const ESQUEMA_POR_NIVEL = "cci-v2-4";

// definir los niveles de control permitidos

const NIVELES_CONTROL = Object.freeze([
    "Nivel 1",
    "Nivel 2",
    "Nivel 3"
]);

// validar y normalizar un identificador de mongodb

function normalizarId(valor, campo) {

    if (
        typeof valor !== "string" ||
        !/^[a-fA-F0-9]{24}$/.test(valor)
    ) {
        throw new Error(`${campo} no es valido.`);
    }

    return valor.toLowerCase();
}

// validar el nivel de control

function normalizarNivelControl(valor) {

    if (
        typeof valor !== "string" ||
        !NIVELES_CONTROL.includes(valor.trim())
    ) {
        throw new Error(
            "El nivel de control no es valido."
        );
    }

    return valor.trim();
}

// generar la identidad estadistica del conjunto de control

function generarIdentidadEstadistica({
    esquema = ESQUEMA_ANTERIOR,
    departamentoId,
    analitoId,
    equipoId,
    nivelControl,
    loteControl,
    versionConfiguracion,
    cicloEstadisticoId
} = {}) {

    // validar el esquema solicitado

    if (
        esquema !== ESQUEMA_ANTERIOR &&
        esquema !== ESQUEMA_POR_NIVEL
    ) {
        throw new Error(
            "El esquema de identidad estadistica no es valido."
        );
    }

    const departamento = normalizarId(
        departamentoId,
        "departamentoId"
    );

    const analito = normalizarId(
        analitoId,
        "analitoId"
    );

    const equipo = normalizarId(
        equipoId,
        "equipoId"
    );

    const ciclo = normalizarId(
        cicloEstadisticoId,
        "cicloEstadisticoId"
    );

    // validar el lote del material de control

    if (
        typeof loteControl !== "string" ||
        !loteControl.trim() ||
        loteControl.trim().length > 100
    ) {
        throw new Error(
            "El lote del material de control no es valido."
        );
    }

    // validar la version de configuracion

    if (
        !Number.isSafeInteger(versionConfiguracion) ||
        versionConfiguracion < 1
    ) {
        throw new Error(
            "La version de configuracion no es valida."
        );
    }

    // construir la identidad anterior sin alterar su estructura

    let identidad;

    if (esquema === ESQUEMA_ANTERIOR) {

        identidad = {
            esquema: ESQUEMA_ANTERIOR,
            departamentoId: departamento,
            analitoId: analito,
            equipoId: equipo,
            loteControl: loteControl.trim(),
            versionConfiguracion,
            cicloEstadisticoId: ciclo
        };

    } else {

        // validar el nivel obligatorio del nuevo esquema

        const nivel = normalizarNivelControl(
            nivelControl
        );

        // construir la identidad independiente por nivel

        identidad = {
            esquema: ESQUEMA_POR_NIVEL,
            departamentoId: departamento,
            analitoId: analito,
            equipoId: equipo,
            nivelControl: nivel,
            loteControl: loteControl.trim(),
            versionConfiguracion,
            cicloEstadisticoId: ciclo
        };
    }

    // generar la clave estadistica

    const claveEstadistica = createHash("sha256")
        .update(JSON.stringify(identidad), "utf8")
        .digest("hex");

    // devolver la identidad completa

    return {
        ...identidad,
        claveEstadistica
    };
}

// exportar las funciones y constantes

module.exports = {
    generarIdentidadEstadistica,
    ESQUEMA_ANTERIOR,
    ESQUEMA_POR_NIVEL
};