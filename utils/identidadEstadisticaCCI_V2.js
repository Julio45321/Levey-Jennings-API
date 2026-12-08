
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
    reactivoIds,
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

    // validar los reactivos asociados

    if (
        !Array.isArray(reactivoIds) ||
        reactivoIds.length === 0
    ) {
        throw new Error(
            "Debe existir al menos un reactivo."
        );
    }

    const reactivos = Array.from(
        reactivoIds,
        id => normalizarId(id, "reactivoId")
    );

    // impedir reactivos duplicados

    if (
        new Set(reactivos).size !== reactivos.length
    ) {
        throw new Error(
            "Existen reactivos duplicados."
        );
    }

    // garantizar una identidad independiente del orden

    reactivos.sort();

    // validar el lote de control

    if (
        typeof loteControl !== "string" ||
        !loteControl.trim() ||
        loteControl.trim().length > 100
    ) {
        throw new Error(
            "El lote de control no es valido."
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

    // construir la identidad normalizada

    const identidad = {
        esquema: "cci-v2-2",
        departamentoId: departamento,
        analitoId: analito,
        equipoId: equipo,
        reactivoIds: reactivos,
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
