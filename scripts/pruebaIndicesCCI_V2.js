
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Medicion = require("../models/medicion");
const CorridaControl = require("../models/corridaControl");
const Analisis = require("../models/analisis");
const ParametroControl = require("../models/parametroControl");

// inicializar los contadores

let totalPruebas = 0;
let pruebasExitosas = 0;
let pruebasFallidas = 0;

// definir los estados de analisis activos

const estadosActivos = [
    "en_recopilacion",
    "pendiente_revision",
    "requiere_reemplazo",
    "requiere_revision_empate"
];

// recuperar un indice por su nombre

function obtenerIndice(modelo, nombre) {

    const indice = modelo.schema.indexes().find(
        ([campos, opciones]) =>
            opciones.name === nombre
    );

    assert.ok(
        indice,
        `No existe el indice ${nombre}.`
    );

    return {
        campos: indice[0],
        opciones: indice[1],
        filtro: indice[1].partialFilterExpression
    };
}

// comprobar los campos y su orden

function comprobarCampos(indice, esperados) {

    assert.deepEqual(
        Object.entries(indice.campos),
        Object.entries(esperados)
    );
}

// ejecutar una prueba individual

function probar(nombre, funcion) {

    totalPruebas++;

    try {

        funcion();

        pruebasExitosas++;

        console.log(
            `CORRECTO ${totalPruebas}: ${nombre}`
        );

    } catch (error) {

        pruebasFallidas++;

        console.error(
            `ERROR ${totalPruebas}: ${nombre}`
        );

        console.error(error.message);
    }
}

// comprobar que no existe una conexion real

assert.equal(
    mongoose.connection.readyState,
    0,
    "Las pruebas requieren una conexion cerrada."
);

console.log(
    "\nBLOQUE A: INDICES ANTERIORES\n"
);

probar("Indice anterior de corridas existente", () => {

    obtenerIndice(
        CorridaControl,
        "corrida_diaria_unica"
    );
});

probar("Corrida anterior conserva restriccion unica", () => {

    const indice = obtenerIndice(
        CorridaControl,
        "corrida_diaria_unica"
    );

    assert.equal(indice.opciones.unique, true);

    comprobarCampos(indice, {
        prueba: 1,
        equipo: 1,
        fechaCorrida: 1
    });
});

probar("Corridas anteriores excluyen conjuntos nuevos", () => {

    const indice = obtenerIndice(
        CorridaControl,
        "corrida_diaria_unica"
    );

    assert.equal(
        indice.filtro.claveEstadistica,
        null
    );

    assert.deepEqual(
        indice.filtro.tipoCorrida.$in,
        ["inicial", "seguimiento", "mixta"]
    );
});

probar("Analisis anterior conserva restriccion unica", () => {

    const indice = obtenerIndice(
        Analisis,
        "unico_analisis_activo_v2"
    );

    assert.equal(indice.opciones.unique, true);

    comprobarCampos(indice, {
        prueba: 1,
        nivelControl: 1,
        lote: 1,
        equipo: 1
    });
});

probar("Analisis anterior excluye conjuntos nuevos", () => {

    const indice = obtenerIndice(
        Analisis,
        "unico_analisis_activo_v2"
    );

    assert.equal(
        indice.filtro.claveEstadistica,
        null
    );

    assert.deepEqual(
        indice.filtro.estado.$in,
        estadosActivos
    );
});

probar("Versiones anteriores conservan restriccion unica", () => {

    const indice = obtenerIndice(
        ParametroControl,
        "parametros_version_unica"
    );

    assert.equal(indice.opciones.unique, true);

    comprobarCampos(indice, {
        prueba: 1,
        nivelControl: 1,
        lote: 1,
        equipo: 1,
        version: 1
    });
});

probar("Versiones anteriores excluyen conjuntos nuevos", () => {

    const indice = obtenerIndice(
        ParametroControl,
        "parametros_version_unica"
    );

    assert.equal(
        indice.filtro.claveEstadistica,
        null
    );
});

probar("Parametros activos anteriores conservan unicidad", () => {

    const indice = obtenerIndice(
        ParametroControl,
        "parametros_activos_unicos"
    );

    assert.equal(indice.opciones.unique, true);

    comprobarCampos(indice, {
        prueba: 1,
        nivelControl: 1,
        lote: 1,
        equipo: 1
    });
});

probar("Parametros activos anteriores excluyen conjuntos nuevos", () => {

    const indice = obtenerIndice(
        ParametroControl,
        "parametros_activos_unicos"
    );

    assert.equal(
        indice.filtro.claveEstadistica,
        null
    );

    assert.equal(indice.filtro.activo, true);
});

console.log(
    "\nBLOQUE B: INDICES DE MEDICIONES Y CORRIDAS\n"
);

probar("Indice de mediciones por conjunto existente", () => {

    obtenerIndice(
        Medicion,
        "cci_v2_mediciones_por_conjunto"
    );
});

probar("Campos del indice de mediciones por conjunto", () => {

    const indice = obtenerIndice(
        Medicion,
        "cci_v2_mediciones_por_conjunto"
    );

    comprobarCampos(indice, {
        claveEstadistica: 1,
        nivelControl: 1,
        tipoMedicion: 1,
        estado: 1,
        fecha: 1
    });
});

probar("Mediciones por conjunto requieren clave estadistica", () => {

    const indice = obtenerIndice(
        Medicion,
        "cci_v2_mediciones_por_conjunto"
    );

    assert.equal(
        indice.filtro.claveEstadistica.$type,
        "string"
    );
});

probar("Indice de mediciones por jornada", () => {

    const indice = obtenerIndice(
        Medicion,
        "cci_v2_mediciones_por_jornada"
    );

    comprobarCampos(indice, {
        registroDiarioId: 1,
        analitoId: 1
    });

    assert.notEqual(
        indice.opciones.unique,
        true
    );
});

probar("Indice de historial de corridas por conjunto", () => {

    const indice = obtenerIndice(
        CorridaControl,
        "cci_v2_historial_corridas"
    );

    comprobarCampos(indice, {
        claveEstadistica: 1,
        fechaCorrida: -1
    });
});

probar("Historial de corridas requiere clave estadistica", () => {

    const indice = obtenerIndice(
        CorridaControl,
        "cci_v2_historial_corridas"
    );

    assert.equal(
        indice.filtro.claveEstadistica.$type,
        "string"
    );
});

probar("Corrida unica por analito y jornada", () => {

    const indice = obtenerIndice(
        CorridaControl,
        "cci_v2_corrida_unica_por_jornada"
    );

    assert.equal(indice.opciones.unique, true);

    comprobarCampos(indice, {
        registroDiarioId: 1,
        analitoId: 1
    });
});

probar("Corrida por jornada requiere identificadores validos por tipo", () => {

    const indice = obtenerIndice(
        CorridaControl,
        "cci_v2_corrida_unica_por_jornada"
    );

    assert.equal(
        indice.filtro.registroDiarioId.$type,
        "objectId"
    );

    assert.equal(
        indice.filtro.analitoId.$type,
        "objectId"
    );
});

console.log(
    "\nBLOQUE C: INDICES DE ANALISIS DE GRUBBS\n"
);

probar("Analisis activo unico por conjunto y nivel", () => {

    const indice = obtenerIndice(
        Analisis,
        "cci_v2_analisis_activo_unico"
    );

    assert.equal(indice.opciones.unique, true);

    comprobarCampos(indice, {
        claveEstadistica: 1,
        nivelControl: 1
    });
});

probar("Analisis activo requiere clave estadistica", () => {

    const indice = obtenerIndice(
        Analisis,
        "cci_v2_analisis_activo_unico"
    );

    assert.equal(
        indice.filtro.claveEstadistica.$type,
        "string"
    );
});

probar("Analisis activo conserva estados correspondientes", () => {

    const indice = obtenerIndice(
        Analisis,
        "cci_v2_analisis_activo_unico"
    );

    assert.deepEqual(
        indice.filtro.estado.$in,
        estadosActivos
    );
});

probar("Historial de analisis por conjunto y nivel", () => {

    const indice = obtenerIndice(
        Analisis,
        "cci_v2_historial_analisis"
    );

    comprobarCampos(indice, {
        claveEstadistica: 1,
        nivelControl: 1,
        createdAt: -1
    });

    assert.notEqual(
        indice.opciones.unique,
        true
    );
});

probar("Historial de analisis requiere clave estadistica", () => {

    const indice = obtenerIndice(
        Analisis,
        "cci_v2_historial_analisis"
    );

    assert.equal(
        indice.filtro.claveEstadistica.$type,
        "string"
    );
});

console.log(
    "\nBLOQUE D: INDICES DE PARAMETROS OBJETIVO\n"
);

probar("Version unica por conjunto estadistico y nivel", () => {

    const indice = obtenerIndice(
        ParametroControl,
        "cci_v2_parametros_version_unica"
    );

    assert.equal(indice.opciones.unique, true);

    comprobarCampos(indice, {
        claveEstadistica: 1,
        nivelControl: 1,
        version: 1
    });
});

probar("Version de parametros requiere clave estadistica", () => {

    const indice = obtenerIndice(
        ParametroControl,
        "cci_v2_parametros_version_unica"
    );

    assert.equal(
        indice.filtro.claveEstadistica.$type,
        "string"
    );
});

probar("Parametro activo unico por conjunto y nivel", () => {

    const indice = obtenerIndice(
        ParametroControl,
        "cci_v2_parametros_activos_unicos"
    );

    assert.equal(indice.opciones.unique, true);

    comprobarCampos(indice, {
        claveEstadistica: 1,
        nivelControl: 1
    });
});

probar("Parametro activo requiere clave y estado activo", () => {

    const indice = obtenerIndice(
        ParametroControl,
        "cci_v2_parametros_activos_unicos"
    );

    assert.equal(
        indice.filtro.claveEstadistica.$type,
        "string"
    );

    assert.equal(indice.filtro.activo, true);
});

probar("Conservar parametro unico por analisis de origen", () => {

    const indice = obtenerIndice(
        ParametroControl,
        "parametros_origen_unico"
    );

    assert.equal(indice.opciones.unique, true);

    comprobarCampos(indice, {
        analisisOrigenId: 1
    });

    assert.equal(
        indice.filtro.analisisOrigenId.$type,
        "objectId"
    );
});

console.log(
    "\nBLOQUE E: COMPATIBILIDAD DE DEFINICIONES\n"
);

probar("Indices anteriores y nuevos de analisis son independientes", () => {

    const anterior = obtenerIndice(
        Analisis,
        "unico_analisis_activo_v2"
    );

    const nuevo = obtenerIndice(
        Analisis,
        "cci_v2_analisis_activo_unico"
    );

    assert.equal(
        anterior.filtro.claveEstadistica,
        null
    );

    assert.equal(
        nuevo.filtro.claveEstadistica.$type,
        "string"
    );

    assert.notDeepEqual(
        anterior.campos,
        nuevo.campos
    );
});

probar("Indices anteriores y nuevos de parametros son independientes", () => {

    const anterior = obtenerIndice(
        ParametroControl,
        "parametros_activos_unicos"
    );

    const nuevo = obtenerIndice(
        ParametroControl,
        "cci_v2_parametros_activos_unicos"
    );

    assert.equal(
        anterior.filtro.claveEstadistica,
        null
    );

    assert.equal(
        nuevo.filtro.claveEstadistica.$type,
        "string"
    );

    assert.notDeepEqual(
        anterior.campos,
        nuevo.campos
    );
});

probar("No existen nombres de indices duplicados por modelo", () => {

    const modelos = [
        Medicion,
        CorridaControl,
        Analisis,
        ParametroControl
    ];

    for (const modelo of modelos) {

        const nombres = modelo.schema.indexes()
            .map(([campos, opciones]) =>
                opciones.name
            )
            .filter(Boolean);

        assert.equal(
            new Set(nombres).size,
            nombres.length,
            `Indices duplicados en ${modelo.modelName}.`
        );
    }
});

// mostrar el resumen final

console.log("\n====================================");
console.log("RESUMEN FINAL INDICES CCI V2");
console.log("====================================\n");

console.log({

    totalPruebas,

    pruebasExitosas,

    pruebasFallidas,

    porcentajeExito: Number(
        (
            pruebasExitosas /
            totalPruebas * 100
        ).toFixed(2)
    ),

    conexionMongoDB:
        mongoose.connection.readyState,

    indicesFisicosModificados: false,

    persistenciaRealizada: false
});

if (pruebasFallidas > 0) {

    process.exitCode = 1;
}
