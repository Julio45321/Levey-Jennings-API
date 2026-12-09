
const assert = require("node:assert/strict");

const mongoose = require("mongoose");

const {
    generarIdentidadEstadistica
} = require("../utils/identidadEstadisticaCCI_V2");

const {
    validarIdentidadEstadisticaCCI_V2,
    tieneIdentidadEstadisticaCCI_V2
} = require("../utils/validarIdentidadEstadisticaCCI_V2");

// preparar los datos de prueba

const datosBase = {

    departamentoId: "aaaaaaaaaaaaaaaaaaaaaaaa",

    analitoId: "bbbbbbbbbbbbbbbbbbbbbbbb",

    equipoId: "cccccccccccccccccccccccc",

    cicloEstadisticoId: "dddddddddddddddddddddddd",

    loteControl: "CONTROL-001",

    versionConfiguracion: 1
};

const identidad = generarIdentidadEstadistica(
    datosBase
);

let exitosas = 0;

let fallidas = 0;

let total = 0;

// ejecutar una prueba individual

function prueba(nombre, ejecutar) {

    total++;

    try {

        ejecutar();

        exitosas++;

        console.log(`Correcto ${total}: ${nombre}`);

    } catch (error) {

        fallidas++;

        console.error(`Error ${total}: ${nombre}`);

        console.error(error.message);
    }
}

// comprobar errores controlados

function debeRechazar(datos) {

    assert.throws(

        () => validarIdentidadEstadisticaCCI_V2(datos),

        error =>
            error.status === 400 &&
            error.codigo ===
                "IDENTIDAD_ESTADISTICA_INVALIDA"
    );
}

console.log(
    "\nPRUEBAS DEL VALIDADOR DE LOTE DE CONTROL CCI V2\n"
);

// pruebas de identidades validas

prueba("Identidad completa valida", () => {

    assert.deepEqual(
        validarIdentidadEstadisticaCCI_V2(identidad),
        identidad
    );
});

prueba("Esquema cci-v2-3 correcto", () => {

    assert.equal(
        validarIdentidadEstadisticaCCI_V2(identidad).esquema,
        "cci-v2-3"
    );
});

prueba("No requiere reactivos", () => {

    assert.equal(
        Object.hasOwn(
            validarIdentidadEstadisticaCCI_V2(identidad),
            "reactivoIds"
        ),
        false
    );
});

prueba("Reactivo adicional no modifica identidad", () => {

    assert.deepEqual(
        validarIdentidadEstadisticaCCI_V2({
            ...identidad,
            reactivoIds: ["eeeeeeeeeeeeeeeeeeeeeeee"]
        }),
        identidad
    );
});

prueba("Cambio de reactivo no modifica identidad", () => {

    assert.deepEqual(
        validarIdentidadEstadisticaCCI_V2({
            ...identidad,
            reactivoIds: ["ffffffffffffffffffffffff"]
        }),
        identidad
    );
});

prueba("Identificadores ObjectId validos", () => {

    assert.deepEqual(
        validarIdentidadEstadisticaCCI_V2({
            ...identidad,
            departamentoId: new mongoose.Types.ObjectId(
                identidad.departamentoId
            ),
            analitoId: new mongoose.Types.ObjectId(
                identidad.analitoId
            ),
            equipoId: new mongoose.Types.ObjectId(
                identidad.equipoId
            ),
            cicloEstadisticoId: new mongoose.Types.ObjectId(
                identidad.cicloEstadisticoId
            )
        }),
        identidad
    );
});

prueba("Identificadores en mayusculas normalizados", () => {

    assert.deepEqual(
        validarIdentidadEstadisticaCCI_V2({
            ...identidad,
            departamentoId:
                identidad.departamentoId.toUpperCase()
        }),
        identidad
    );
});

prueba("Espacios del lote normalizados", () => {

    assert.deepEqual(
        validarIdentidadEstadisticaCCI_V2({
            ...identidad,
            loteControl: " CONTROL-001 "
        }),
        identidad
    );
});

prueba("Compatibilidad con el campo lote", () => {

    const datos = {
        ...identidad,
        lote: identidad.loteControl
    };

    delete datos.loteControl;

    assert.deepEqual(
        validarIdentidadEstadisticaCCI_V2(datos),
        identidad
    );
});

prueba("Ambos campos de lote coincidentes", () => {

    assert.deepEqual(
        validarIdentidadEstadisticaCCI_V2({
            ...identidad,
            lote: "CONTROL-001"
        }),
        identidad
    );
});

// pruebas de rechazo de identidades invalidas

prueba("Rechaza datos nulos", () => {

    debeRechazar(null);
});

prueba("Rechaza arreglos", () => {

    debeRechazar([]);
});

prueba("Rechaza departamento ausente", () => {

    debeRechazar({
        ...identidad,
        departamentoId: null
    });
});

prueba("Rechaza analito invalido", () => {

    debeRechazar({
        ...identidad,
        analitoId: "invalido"
    });
});

prueba("Rechaza equipo invalido", () => {

    debeRechazar({
        ...identidad,
        equipoId: 123
    });
});

prueba("Rechaza ciclo ausente", () => {

    debeRechazar({
        ...identidad,
        cicloEstadisticoId: undefined
    });
});

prueba("Rechaza lote vacio", () => {

    debeRechazar({
        ...identidad,
        loteControl: " "
    });
});

prueba("Rechaza lote demasiado largo", () => {

    debeRechazar({
        ...identidad,
        loteControl: "A".repeat(101)
    });
});

prueba("Rechaza lote numerico", () => {

    debeRechazar({
        ...identidad,
        loteControl: 123
    });
});

prueba("Rechaza lotes incompatibles", () => {

    debeRechazar({
        ...identidad,
        lote: "CONTROL-002"
    });
});

prueba("Rechaza version cero", () => {

    debeRechazar({
        ...identidad,
        versionConfiguracion: 0
    });
});

prueba("Rechaza version decimal", () => {

    debeRechazar({
        ...identidad,
        versionConfiguracion: 1.5
    });
});

prueba("Rechaza clave con formato invalido", () => {

    debeRechazar({
        ...identidad,
        claveEstadistica: "invalida"
    });
});

prueba("Rechaza cambio de lote sin nueva clave", () => {

    debeRechazar({
        ...identidad,
        loteControl: "CONTROL-002"
    });
});

prueba("Rechaza cambio de ciclo sin nueva clave", () => {

    debeRechazar({
        ...identidad,
        cicloEstadisticoId: "eeeeeeeeeeeeeeeeeeeeeeee"
    });
});

prueba("Rechaza cambio de configuracion sin nueva clave", () => {

    debeRechazar({
        ...identidad,
        versionConfiguracion: 2
    });
});

// pruebas de deteccion de identidad estadistica

prueba("Detecta identidad completa", () => {

    assert.equal(
        tieneIdentidadEstadisticaCCI_V2(identidad),
        true
    );
});

prueba("Detecta identidad parcial", () => {

    assert.equal(
        tieneIdentidadEstadisticaCCI_V2({
            cicloEstadisticoId:
                identidad.cicloEstadisticoId
        }),
        true
    );
});

prueba("Reactivos solos no constituyen identidad", () => {

    assert.equal(
        tieneIdentidadEstadisticaCCI_V2({
            reactivoIds: ["eeeeeeeeeeeeeeeeeeeeeeee"]
        }),
        false
    );
});

prueba("Documento tradicional sin identidad CCI V2", () => {

    assert.equal(
        tieneIdentidadEstadisticaCCI_V2({
            prueba: "Glucosa",
            lote: "CONTROL-001",
            equipo: "Analizador 01"
        }),
        false
    );
});

// mostrar el resumen final

console.log(
    "\n===================================="
);

console.log(
    "RESUMEN VALIDADOR LOTE CONTROL CCI V2"
);

console.log(
    "====================================\n"
);

console.log({

    totalPruebas: total,

    pruebasExitosas: exitosas,

    pruebasFallidas: fallidas,

    porcentajeExito:
        (exitosas / total) * 100
});

process.exitCode = fallidas === 0 ? 0 : 1;
