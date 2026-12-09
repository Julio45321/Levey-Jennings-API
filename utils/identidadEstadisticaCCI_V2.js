
const { createHash } = require("node:crypto");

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

// generar la identidad estadistica del conjunto de control

function generarIdentidadEstadistica({
    departamentoId,
    analitoId,
    equipoId,
    loteControl,
    versionConfiguracion,
    cicloEstadisticoId
} = {}) {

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

    // construir la identidad sin referencias a reactivos

    const identidad = {
        esquema: "cci-v2-3",
        departamentoId: departamento,
        analitoId: analito,
        equipoId: equipo,
        loteControl: loteControl.trim(),
        versionConfiguracion,
        cicloEstadisticoId: ciclo
    };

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

// exportar las funciones

module.exports = {
    generarIdentidadEstadistica
};
