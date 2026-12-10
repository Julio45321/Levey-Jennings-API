const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const {
    generarIdentidadEstadistica,
    ESQUEMA_ANTERIOR,
    ESQUEMA_POR_NIVEL
} = require("../utils/identidadEstadisticaCCI_V2");

const {
    validarIdentidadEstadisticaCCI_V2: validar,
    tieneIdentidadEstadisticaCCI_V2
} = require("../utils/validarIdentidadEstadisticaCCI_V2");

// definir los datos ficticios de prueba

const base = {
    departamentoId: "aaaaaaaaaaaaaaaaaaaaaaaa",
    analitoId: "bbbbbbbbbbbbbbbbbbbbbbbb",
    equipoId: "cccccccccccccccccccccccc",
    nivelControl: "Nivel 1",
    loteControl: "CONTROL001",
    versionConfiguracion: 1,
    cicloEstadisticoId: "dddddddddddddddddddddddd"
};

// definir las modalidades estrictas

const estrictoNuevo = {
    esquemaRequerido: ESQUEMA_POR_NIVEL
};

const estrictoAnterior = {
    esquemaRequerido: ESQUEMA_ANTERIOR
};

// inicializar los contadores

let totalPruebas = 0;
let pruebasExitosas = 0;
let pruebasFallidas = 0;

// generar una identidad de prueba

function crear(
    cambios = {},
    esquema = ESQUEMA_POR_NIVEL
) {

    return generarIdentidadEstadistica({
        ...base,
        ...cambios,
        esquema
    });
}

// generar una identidad sin esquema declarado

function sinEsquema(identidad) {

    const copia = { ...identidad };

    delete copia.esquema;

    return copia;
}

// comprobar el rechazo de una identidad

function rechazar(datos, opciones) {

    assert.throws(

        () => validar(datos, opciones),

        error => {

            assert.equal(error.status, 400);

            assert.equal(
                error.codigo,
                "IDENTIDAD_ESTADISTICA_INVALIDA"
            );

            return true;
        }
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

// comprobar que mongodb permanece desconectado

assert.equal(
    mongoose.connection.readyState,
    0
);

// comprobar las identidades validas

console.log("\nBLOQUE A: IDENTIDADES VALIDAS\n");

probar("Aceptar identidad del nivel 1", () => {

    const identidad = crear();

    assert.deepEqual(
        validar(identidad),
        identidad
    );
});

probar("Aceptar identidad del nivel 2", () => {

    const identidad = crear({
        nivelControl: "Nivel 2",
        loteControl: "CONTROL002"
    });

    assert.deepEqual(
        validar(identidad),
        identidad
    );
});

probar("Aceptar identidad del nivel 3", () => {

    const identidad = crear({
        nivelControl: "Nivel 3",
        loteControl: "CONTROL003"
    });

    assert.deepEqual(
        validar(identidad),
        identidad
    );
});

probar("Detectar esquema nuevo automaticamente", () => {

    const identidad = crear();

    assert.deepEqual(
        validar(sinEsquema(identidad)),
        identidad
    );
});

probar("Detectar esquema anterior automaticamente", () => {

    const identidad = crear(
        {},
        ESQUEMA_ANTERIOR
    );

    assert.deepEqual(
        validar(sinEsquema(identidad)),
        identidad
    );
});

probar("Aceptar identificadores ObjectId", () => {

    const identidad = crear();

    const datos = { ...identidad };

    for (const campo of [
        "departamentoId",
        "analitoId",
        "equipoId",
        "cicloEstadisticoId"
    ]) {

        datos[campo] =
            new mongoose.Types.ObjectId(
                datos[campo]
            );
    }

    assert.deepEqual(
        validar(datos),
        identidad
    );
});

probar("Normalizar espacios del nivel", () => {

    const identidad = crear();

    assert.deepEqual(

        validar({
            ...identidad,
            nivelControl: " Nivel 1 "
        }),

        identidad
    );
});

probar("Aceptar lote como campo alternativo", () => {

    const identidad = crear();

    const datos = {
        ...identidad,
        lote: identidad.loteControl
    };

    delete datos.loteControl;

    assert.deepEqual(
        validar(datos),
        identidad
    );
});

probar("Ignorar cambios de reactivos", () => {

    const identidad = crear();

    assert.deepEqual(

        validar({
            ...identidad,
            reactivoIds: [
                "eeeeeeeeeeeeeeeeeeeeeeee"
            ]
        }),

        identidad
    );
});

// comprobar las modalidades estrictas

console.log("\nBLOQUE B: MODALIDADES ESTRICTAS\n");

probar("Aceptar esquema nuevo obligatorio", () => {

    const identidad = crear();

    assert.deepEqual(
        validar(identidad, estrictoNuevo),
        identidad
    );
});

probar("Aceptar esquema anterior obligatorio", () => {

    const identidad = crear(
        {},
        ESQUEMA_ANTERIOR
    );

    assert.deepEqual(
        validar(identidad, estrictoAnterior),
        identidad
    );
});

probar("Aceptar esquema nuevo sin declaracion explicita", () => {

    const identidad = crear();

    assert.deepEqual(

        validar(
            sinEsquema(identidad),
            estrictoNuevo
        ),

        identidad
    );
});

probar("Rechazar esquema anterior cuando se exige el nuevo", () => {

    rechazar(
        crear({}, ESQUEMA_ANTERIOR),
        estrictoNuevo
    );
});

probar("Rechazar esquema nuevo cuando se exige el anterior", () => {

    rechazar(
        crear(),
        estrictoAnterior
    );
});

probar("Impedir uso del hash anterior sin declarar esquema", () => {

    const identidad = crear(
        {},
        ESQUEMA_ANTERIOR
    );

    rechazar({

        ...sinEsquema(identidad),

        nivelControl: "Nivel 1"

    }, estrictoNuevo);
});

probar("Rechazar esquema requerido desconocido", () => {

    rechazar(crear(), {
        esquemaRequerido: "cci-v2-99"
    });
});

probar("Rechazar esquema declarado desconocido", () => {

    rechazar({
        ...crear(),
        esquema: "cci-v2-99"
    });
});

probar("Rechazar opciones nulas", () => {

    rechazar(crear(), null);
});

// comprobar la coherencia de la identidad

console.log("\nBLOQUE C: COHERENCIA DE LA CLAVE\n");

probar("Rechazar cambio de nivel sin actualizar clave", () => {

    rechazar({
        ...crear(),
        nivelControl: "Nivel 2"
    });
});

probar("Rechazar cambio de lote sin actualizar clave", () => {

    rechazar({
        ...crear(),
        loteControl: "CONTROL004"
    });
});

probar("Rechazar cambio de ciclo sin actualizar clave", () => {

    rechazar({
        ...crear(),
        cicloEstadisticoId:
            "ffffffffffffffffffffffff"
    });
});

probar("Rechazar cambio de configuracion", () => {

    rechazar({
        ...crear(),
        versionConfiguracion: 2
    });
});

probar("Rechazar cambio de analito", () => {

    rechazar({
        ...crear(),
        analitoId:
            "111111111111111111111111"
    });
});

probar("Rechazar cambio de equipo", () => {

    rechazar({
        ...crear(),
        equipoId:
            "222222222222222222222222"
    });
});

probar("Rechazar cambio de departamento", () => {

    rechazar({
        ...crear(),
        departamentoId:
            "333333333333333333333333"
    });
});

probar("Rechazar clave arbitraria", () => {

    rechazar({
        ...crear(),
        claveEstadistica: "a".repeat(64)
    });
});

probar("Rechazar clave anterior declarada como nueva", () => {

    rechazar({

        ...crear({}, ESQUEMA_ANTERIOR),

        esquema: ESQUEMA_POR_NIVEL,

        nivelControl: "Nivel 1"
    });
});

probar("Rechazar clave nueva declarada como anterior", () => {

    rechazar({
        ...crear(),
        esquema: ESQUEMA_ANTERIOR
    });
});

// comprobar los niveles invalidos

console.log("\nBLOQUE D: VALIDACION DE NIVELES\n");

probar("Rechazar nivel ausente", () => {

    const identidad = crear();

    delete identidad.nivelControl;

    rechazar(identidad);
});

probar("Rechazar nivel nulo", () => {

    rechazar({
        ...crear(),
        nivelControl: null
    });
});

probar("Rechazar nivel vacio", () => {

    rechazar({
        ...crear(),
        nivelControl: " "
    });
});

probar("Rechazar nivel fuera del catalogo", () => {

    rechazar({
        ...crear(),
        nivelControl: "Nivel 4"
    });
});

probar("Rechazar nivel numerico", () => {

    rechazar({
        ...crear(),
        nivelControl: 1
    });
});

probar("Rechazar nivel ausente en modalidad automatica", () => {

    const identidad =
        sinEsquema(crear());

    delete identidad.nivelControl;

    rechazar(identidad);
});

probar("Rechazar lotes incompatibles", () => {

    rechazar({
        ...crear(),
        lote: "CONTROL999"
    });
});

// comprobar la independencia entre niveles

console.log("\nBLOQUE E: INDEPENDENCIA Y COMPATIBILIDAD\n");

probar("Rechazar intercambio de claves entre niveles", () => {

    const nivel1 = crear();

    const nivel2 = crear({
        nivelControl: "Nivel 2",
        loteControl: "CONTROL002"
    });

    rechazar({
        ...nivel2,
        claveEstadistica:
            nivel1.claveEstadistica
    });
});

probar("Conservar identidad de los otros niveles", () => {

    const nivel1 = crear();

    const nivel2 = crear({
        nivelControl: "Nivel 2",
        loteControl: "CONTROL002",
        cicloEstadisticoId:
            "222222222222222222222222"
    });

    const nivel3 = crear({
        nivelControl: "Nivel 3",
        loteControl: "CONTROL003",
        cicloEstadisticoId:
            "333333333333333333333333"
    });

    const nuevoNivel1 = crear({
        loteControl: "CONTROL004",
        cicloEstadisticoId:
            "444444444444444444444444"
    });

    assert.notEqual(

        validar(nivel1).claveEstadistica,

        validar(nuevoNivel1).claveEstadistica
    );

    assert.deepEqual(
        validar(nivel2),
        nivel2
    );

    assert.deepEqual(
        validar(nivel3),
        nivel3
    );
});

probar("Aceptar documento anterior con nivel informativo", () => {

    const identidad = crear(
        {},
        ESQUEMA_ANTERIOR
    );

    assert.deepEqual(

        validar({

            ...sinEsquema(identidad),

            nivelControl: "Nivel 1"
        }),

        identidad
    );
});

probar("Detectar identidad nueva", () => {

    assert.equal(
        tieneIdentidadEstadisticaCCI_V2(
            crear()
        ),
        true
    );
});

probar("Detectar identidad parcial con esquema", () => {

    assert.equal(

        tieneIdentidadEstadisticaCCI_V2({
            esquema: ESQUEMA_POR_NIVEL
        }),

        true
    );
});

probar("No confundir nivel informativo con identidad", () => {

    assert.equal(

        tieneIdentidadEstadisticaCCI_V2({
            nivelControl: "Nivel 1"
        }),

        false
    );
});

probar("Conservar los datos originales", () => {

    const identidad = crear();

    const copia = structuredClone(identidad);

    validar(identidad);

    validar(identidad, estrictoNuevo);

    assert.deepEqual(
        identidad,
        copia
    );
});

// comprobar que no se abrio una conexion

probar("Mantener mongodb desconectado", () => {

    assert.equal(
        mongoose.connection.readyState,
        0
    );
});

// mostrar el resumen final

console.log("\n====================================");

console.log("RESUMEN FINAL VALIDADOR POR NIVEL CCI V2");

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

    persistenciaRealizada: false
});

if (pruebasFallidas > 0) {

    process.exitCode = 1;
}