const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");

const {
    generarIdentidadEstadistica,
    ESQUEMA_ANTERIOR,
    ESQUEMA_POR_NIVEL
} = require("../utils/identidadEstadisticaCCI_V2");

// definir los datos ficticios de prueba

const base = {

    esquema: ESQUEMA_POR_NIVEL,

    departamentoId: "aaaaaaaaaaaaaaaaaaaaaaaa",

    analitoId: "bbbbbbbbbbbbbbbbbbbbbbbb",

    equipoId: "cccccccccccccccccccccccc",

    nivelControl: "Nivel 1",

    loteControl: "CONTROL001",

    versionConfiguracion: 1,

    cicloEstadisticoId: "dddddddddddddddddddddddd"
};

// inicializar los contadores

let totalPruebas = 0;
let pruebasExitosas = 0;
let pruebasFallidas = 0;

// generar una identidad con cambios opcionales

function generar(cambios = {}) {

    return generarIdentidadEstadistica({

        ...base,

        ...cambios
    });
}

// recuperar la clave estadistica

function clave(cambios = {}) {

    return generar(cambios).claveEstadistica;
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

// comprobar la estructura del nuevo esquema

console.log("\nBLOQUE A: NUEVA IDENTIDAD POR NIVEL\n");

probar("Generar identidad del nivel 1", () => {

    const identidad = generar();

    assert.equal(
        identidad.esquema,
        "cci-v2-4"
    );

    assert.equal(
        identidad.nivelControl,
        "Nivel 1"
    );

    assert.match(
        identidad.claveEstadistica,
        /^[a-f0-9]{64}$/
    );
});

probar("Generar identidad del nivel 2", () => {

    const identidad = generar({

        nivelControl: "Nivel 2",

        loteControl: "CONTROL002"
    });

    assert.equal(
        identidad.nivelControl,
        "Nivel 2"
    );
});

probar("Generar identidad del nivel 3", () => {

    const identidad = generar({

        nivelControl: "Nivel 3",

        loteControl: "CONTROL003"
    });

    assert.equal(
        identidad.nivelControl,
        "Nivel 3"
    );
});

probar("Generar una identidad determinista", () => {

    assert.equal(clave(), clave());
});

probar("Normalizar espacios del nivel", () => {

    assert.equal(

        clave({
            nivelControl: " Nivel 1 "
        }),

        clave()
    );
});

probar("Normalizar espacios del lote", () => {

    assert.equal(

        clave({
            loteControl: " CONTROL001 "
        }),

        clave()
    );
});

// comprobar la independencia estadistica

console.log("\nBLOQUE B: INDEPENDENCIA POR NIVEL\n");

probar("Cambiar nivel modifica la identidad", () => {

    assert.notEqual(

        clave({
            nivelControl: "Nivel 2"
        }),

        clave()
    );
});

probar("Cambiar lote modifica la identidad", () => {

    assert.notEqual(

        clave({
            loteControl: "CONTROL004"
        }),

        clave()
    );
});

probar("Cambiar ciclo modifica la identidad", () => {

    assert.notEqual(

        clave({
            cicloEstadisticoId:
                "eeeeeeeeeeeeeeeeeeeeeeee"
        }),

        clave()
    );
});

probar("Cambiar configuracion modifica la identidad", () => {

    assert.notEqual(

        clave({
            versionConfiguracion: 2
        }),

        clave()
    );
});

probar("Tres niveles con el mismo lote generan claves diferentes", () => {

    const claves = [

        clave({ nivelControl: "Nivel 1" }),

        clave({ nivelControl: "Nivel 2" }),

        clave({ nivelControl: "Nivel 3" })
    ];

    assert.equal(
        new Set(claves).size,
        3
    );
});

probar("Cambiar reactivo conserva la identidad", () => {

    assert.equal(

        clave({

            reactivoIds: [
                "ffffffffffffffffffffffff"
            ]
        }),

        clave()
    );
});

probar("Cambiar lote del nivel 1 no modifica los otros niveles", () => {

    const niveles = [

        {
            nivelControl: "Nivel 1",
            loteControl: "CONTROL001",
            cicloEstadisticoId:
                "111111111111111111111111"
        },

        {
            nivelControl: "Nivel 2",
            loteControl: "CONTROL002",
            cicloEstadisticoId:
                "222222222222222222222222"
        },

        {
            nivelControl: "Nivel 3",
            loteControl: "CONTROL003",
            cicloEstadisticoId:
                "333333333333333333333333"
        }
    ];

    const anteriores = niveles.map(
        nivel => clave(nivel)
    );

    niveles[0].loteControl = "CONTROL004";

    niveles[0].cicloEstadisticoId =
        "444444444444444444444444";

    const actuales = niveles.map(
        nivel => clave(nivel)
    );

    assert.notEqual(
        anteriores[0],
        actuales[0]
    );

    assert.equal(
        anteriores[1],
        actuales[1]
    );

    assert.equal(
        anteriores[2],
        actuales[2]
    );
});

// comprobar el rechazo de datos invalidos

console.log("\nBLOQUE C: VALIDACIONES\n");

probar("Rechazar nivel ausente", () => {

    assert.throws(() => generar({

        nivelControl: undefined
    }));
});

probar("Rechazar nivel nulo", () => {

    assert.throws(() => generar({

        nivelControl: null
    }));
});

probar("Rechazar nivel vacio", () => {

    assert.throws(() => generar({

        nivelControl: " "
    }));
});

probar("Rechazar nivel fuera del catalogo", () => {

    assert.throws(() => generar({

        nivelControl: "Nivel 4"
    }));
});

probar("Rechazar nivel numerico", () => {

    assert.throws(() => generar({

        nivelControl: 1
    }));
});

probar("Rechazar esquema desconocido", () => {

    assert.throws(() => generar({

        esquema: "cci-v2-99"
    }));
});

probar("Rechazar lote vacio", () => {

    assert.throws(() => generar({

        loteControl: ""
    }));
});

probar("Rechazar ciclo ausente", () => {

    assert.throws(() => generar({

        cicloEstadisticoId: undefined
    }));
});

// comprobar la compatibilidad anterior

console.log("\nBLOQUE D: COMPATIBILIDAD ANTERIOR\n");

probar("Conservar el esquema anterior predeterminado", () => {

    const datos = { ...base };

    delete datos.esquema;

    const identidad =
        generarIdentidadEstadistica(datos);

    assert.equal(
        identidad.esquema,
        "cci-v2-3"
    );
});

probar("El esquema anterior no incluye el nivel", () => {

    const identidad = generar({

        esquema: ESQUEMA_ANTERIOR
    });

    assert.equal(

        Object.hasOwn(
            identidad,
            "nivelControl"
        ),

        false
    );
});

probar("Conservar exactamente el hash del esquema anterior", () => {

    const identidadAnterior = {

        esquema: "cci-v2-3",

        departamentoId: base.departamentoId,

        analitoId: base.analitoId,

        equipoId: base.equipoId,

        loteControl: base.loteControl,

        versionConfiguracion:
            base.versionConfiguracion,

        cicloEstadisticoId:
            base.cicloEstadisticoId
    };

    const claveEsperada = createHash("sha256")

        .update(
            JSON.stringify(identidadAnterior),
            "utf8"
        )

        .digest("hex");

    const identidad = generar({

        esquema: ESQUEMA_ANTERIOR
    });

    assert.equal(
        identidad.claveEstadistica,
        claveEsperada
    );
});

probar("Los dos esquemas generan claves diferentes", () => {

    assert.notEqual(

        clave({
            esquema: ESQUEMA_ANTERIOR
        }),

        clave({
            esquema: ESQUEMA_POR_NIVEL
        })
    );
});

probar("Conservar los datos originales", () => {

    const copia = structuredClone(base);

    generar();

    generar({
        nivelControl: "Nivel 2"
    });

    assert.deepEqual(
        base,
        copia
    );
});

// mostrar el resumen final

console.log("\n====================================");

console.log("RESUMEN FINAL IDENTIDAD POR NIVEL CCI V2");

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

    persistenciaRealizada: false
});

if (pruebasFallidas > 0) {

    process.exitCode = 1;
}