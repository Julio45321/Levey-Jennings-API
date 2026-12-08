
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const {
    generarIdentidadEstadistica
} = require("../utils/identidadEstadisticaCCI_V2");

const {
    validarIdentidadEstadisticaCCI_V2,
    tieneIdentidadEstadisticaCCI_V2
} = require("../utils/validarIdentidadEstadisticaCCI_V2");

// definir los identificadores de prueba

const ids = {

    departamento: "111111111111111111111111",

    analito: "222222222222222222222222",

    equipo: "333333333333333333333333",

    reactivoA: "444444444444444444444444",

    reactivoB: "555555555555555555555555",

    ciclo: "666666666666666666666666",

    alternativo: "abcdefabcdefabcdefabcdef"
};

// definir los datos de identidad

const datosBase = {

    departamentoId: ids.departamento,

    analitoId: ids.analito,

    equipoId: ids.equipo,

    reactivoIds: [
        ids.reactivoA,
        ids.reactivoB
    ],

    loteControl: "LOTE-CONTROL-001",

    versionConfiguracion: 1,

    cicloEstadisticoId: ids.ciclo
};

// inicializar los contadores

let totalPruebas = 0;
let pruebasExitosas = 0;
let pruebasFallidas = 0;

// generar una identidad valida

function crearIdentidad(cambios = {}) {

    const datos = {

        ...structuredClone(datosBase),

        ...cambios
    };

    const identidad =
        generarIdentidadEstadistica(datos);

    return {

        ...datos,

        claveEstadistica:
            identidad.claveEstadistica
    };
}

// comprobar el rechazo de una identidad

function comprobarRechazo(datos) {

    assert.throws(

        () => validarIdentidadEstadisticaCCI_V2(datos),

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

// comprobar que no existe una conexion real

assert.equal(
    mongoose.connection.readyState,
    0,
    "Las pruebas requieren una conexion cerrada."
);

console.log(
    "\nBLOQUE A: IDENTIDADES VALIDAS\n"
);

probar("Validar identidad completa", () => {

    const datos = crearIdentidad();

    const resultado =
        validarIdentidadEstadisticaCCI_V2(datos);

    assert.equal(
        resultado.claveEstadistica,
        datos.claveEstadistica
    );
});

probar("Aceptar identificadores ObjectId", () => {

    const datos = crearIdentidad();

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

    datos.reactivoIds =
        datos.reactivoIds.map(
            id => new mongoose.Types.ObjectId(id)
        );

    const resultado =
        validarIdentidadEstadisticaCCI_V2(datos);

    assert.equal(
        resultado.claveEstadistica,
        datos.claveEstadistica
    );
});

probar("Aceptar identificadores en mayusculas", () => {

    const datos = crearIdentidad({
        cicloEstadisticoId: ids.alternativo
    });

    datos.cicloEstadisticoId =
        datos.cicloEstadisticoId.toUpperCase();

    const resultado =
        validarIdentidadEstadisticaCCI_V2(datos);

    assert.equal(
        resultado.claveEstadistica,
        datos.claveEstadistica
    );
});

probar("Aceptar reactivos en diferente orden", () => {

    const datos = crearIdentidad();

    datos.reactivoIds.reverse();

    const resultado =
        validarIdentidadEstadisticaCCI_V2(datos);

    assert.equal(
        resultado.claveEstadistica,
        datos.claveEstadistica
    );
});

probar("Aceptar un solo reactivo", () => {

    const datos = crearIdentidad({
        reactivoIds: [ids.reactivoA]
    });

    const resultado =
        validarIdentidadEstadisticaCCI_V2(datos);

    assert.equal(
        resultado.claveEstadistica,
        datos.claveEstadistica
    );
});

probar("Aceptar lote como campo alternativo", () => {

    const datos = crearIdentidad();

    datos.lote = datos.loteControl;

    delete datos.loteControl;

    const resultado =
        validarIdentidadEstadisticaCCI_V2(datos);

    assert.equal(
        resultado.claveEstadistica,
        datos.claveEstadistica
    );
});

probar("Aceptar espacios exteriores del lote", () => {

    const datos = crearIdentidad();

    datos.loteControl =
        `  ${datos.loteControl}  `;

    const resultado =
        validarIdentidadEstadisticaCCI_V2(datos);

    assert.equal(
        resultado.claveEstadistica,
        datos.claveEstadistica
    );
});

probar("Aceptar ambos campos de lote compatibles", () => {

    const datos = crearIdentidad();

    datos.lote = datos.loteControl;

    const resultado =
        validarIdentidadEstadisticaCCI_V2(datos);

    assert.equal(
        resultado.claveEstadistica,
        datos.claveEstadistica
    );
});

console.log(
    "\nBLOQUE B: CAMPOS OBLIGATORIOS\n"
);

probar("Rechazar identidad nula", () => {

    comprobarRechazo(null);
});

probar("Rechazar identidad de tipo arreglo", () => {

    comprobarRechazo([]);
});

probar("Rechazar identidad sin departamento", () => {

    const datos = crearIdentidad();

    delete datos.departamentoId;

    comprobarRechazo(datos);
});

probar("Rechazar identidad sin analito", () => {

    const datos = crearIdentidad();

    delete datos.analitoId;

    comprobarRechazo(datos);
});

probar("Rechazar identidad sin equipo", () => {

    const datos = crearIdentidad();

    delete datos.equipoId;

    comprobarRechazo(datos);
});

probar("Rechazar identidad sin ciclo estadistico", () => {

    const datos = crearIdentidad();

    delete datos.cicloEstadisticoId;

    comprobarRechazo(datos);
});

probar("Rechazar identidad sin reactivos", () => {

    const datos = crearIdentidad();

    delete datos.reactivoIds;

    comprobarRechazo(datos);
});

probar("Rechazar identidad sin lote de control", () => {

    const datos = crearIdentidad();

    delete datos.loteControl;

    comprobarRechazo(datos);
});

probar("Rechazar identidad sin version", () => {

    const datos = crearIdentidad();

    delete datos.versionConfiguracion;

    comprobarRechazo(datos);
});

probar("Rechazar identidad sin clave estadistica", () => {

    const datos = crearIdentidad();

    delete datos.claveEstadistica;

    comprobarRechazo(datos);
});

console.log(
    "\nBLOQUE C: FORMATOS INVALIDOS\n"
);

probar("Rechazar identificador incorrecto", () => {

    comprobarRechazo({

        ...crearIdentidad(),

        departamentoId: "incorrecto"
    });
});

probar("Rechazar identificador numerico", () => {

    comprobarRechazo({

        ...crearIdentidad(),

        analitoId: 123
    });
});

probar("Rechazar reactivos vacios", () => {

    comprobarRechazo({

        ...crearIdentidad(),

        reactivoIds: []
    });
});

probar("Rechazar reactivos duplicados", () => {

    comprobarRechazo({

        ...crearIdentidad(),

        reactivoIds: [
            ids.reactivoA,
            ids.reactivoA
        ]
    });
});

probar("Rechazar reactivos con posiciones vacias", () => {

    const reactivos = new Array(2);

    reactivos[0] = ids.reactivoA;

    comprobarRechazo({

        ...crearIdentidad(),

        reactivoIds: reactivos
    });
});

probar("Rechazar reactivo con identificador invalido", () => {

    comprobarRechazo({

        ...crearIdentidad(),

        reactivoIds: ["reactivo-invalido"]
    });
});

probar("Rechazar lote vacio", () => {

    comprobarRechazo({

        ...crearIdentidad(),

        loteControl: "   "
    });
});

probar("Rechazar lote demasiado largo", () => {

    comprobarRechazo({

        ...crearIdentidad(),

        loteControl: "A".repeat(101)
    });
});

probar("Rechazar campos de lote incompatibles", () => {

    comprobarRechazo({

        ...crearIdentidad(),

        lote: "LOTE-DIFERENTE"
    });
});

probar("Rechazar version igual a cero", () => {

    comprobarRechazo({

        ...crearIdentidad(),

        versionConfiguracion: 0
    });
});

probar("Rechazar version decimal", () => {

    comprobarRechazo({

        ...crearIdentidad(),

        versionConfiguracion: 1.5
    });
});

probar("Rechazar version fuera del rango seguro", () => {

    comprobarRechazo({

        ...crearIdentidad(),

        versionConfiguracion:
            Number.MAX_SAFE_INTEGER + 1
    });
});

probar("Rechazar version de tipo cadena", () => {

    comprobarRechazo({

        ...crearIdentidad(),

        versionConfiguracion: "1"
    });
});

probar("Rechazar formato incorrecto de clave", () => {

    comprobarRechazo({

        ...crearIdentidad(),

        claveEstadistica: "clave-invalida"
    });
});

console.log(
    "\nBLOQUE D: COHERENCIA DE LA CLAVE\n"
);

probar("Rechazar clave arbitraria de 64 caracteres", () => {

    comprobarRechazo({

        ...crearIdentidad(),

        claveEstadistica: "a".repeat(64)
    });
});

probar("Rechazar cambio de reactivo sin actualizar clave", () => {

    comprobarRechazo({

        ...crearIdentidad(),

        reactivoIds: [ids.reactivoA]
    });
});

probar("Rechazar cambio de ciclo sin actualizar clave", () => {

    comprobarRechazo({

        ...crearIdentidad(),

        cicloEstadisticoId: ids.alternativo
    });
});

probar("Rechazar cambio de version sin actualizar clave", () => {

    comprobarRechazo({

        ...crearIdentidad(),

        versionConfiguracion: 2
    });
});

probar("Rechazar cambio de lote sin actualizar clave", () => {

    comprobarRechazo({

        ...crearIdentidad(),

        loteControl: "LOTE-CONTROL-002"
    });
});

console.log(
    "\nBLOQUE E: DETECCION DE IDENTIDAD\n"
);

probar("Detectar documento con identidad completa", () => {

    assert.equal(

        tieneIdentidadEstadisticaCCI_V2(
            crearIdentidad()
        ),

        true
    );
});

probar("Detectar documento con identidad parcial", () => {

    assert.equal(

        tieneIdentidadEstadisticaCCI_V2({
            cicloEstadisticoId: ids.ciclo
        }),

        true
    );

    assert.equal(

        tieneIdentidadEstadisticaCCI_V2({
            reactivoIds: [ids.reactivoA]
        }),

        true
    );
});

probar("Reconocer documento anterior sin identidad", () => {

    assert.equal(

        tieneIdentidadEstadisticaCCI_V2({

            departamentoId: null,

            analitoId: null,

            equipoId: null,

            cicloEstadisticoId: null,

            claveEstadistica: null,

            versionConfiguracion: null,

            reactivoIds: [],

            lote: "LOTE-ANTERIOR"
        }),

        false
    );

    assert.equal(
        tieneIdentidadEstadisticaCCI_V2(null),
        false
    );
});

// mostrar el resumen final

console.log("\n====================================");
console.log("RESUMEN FINAL VALIDADOR CCI V2");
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
