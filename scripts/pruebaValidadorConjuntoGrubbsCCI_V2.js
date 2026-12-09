
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const {
    validarConjuntoGrubbs
} = require("../utils/validarConjuntoGrubbs");

const {
    generarIdentidadEstadistica
} = require("../utils/identidadEstadisticaCCI_V2");

// conservar la configuracion original

const entornoAnterior = process.env.CCI_V2_ENABLED;

process.env.CCI_V2_ENABLED = "true";

// definir identificadores ficticios

const ids = {
    departamento: "111111111111111111111111",
    analito: "222222222222222222222222",
    equipo: "333333333333333333333333",
    reactivoA: "444444444444444444444444",
    reactivoB: "555555555555555555555555",
    cicloA: "666666666666666666666666",
    cicloB: "777777777777777777777777",
    corrida: "888888888888888888888888",
    analisis: "999999999999999999999999"
};

// inicializar contadores

let totalPruebas = 0;
let pruebasExitosas = 0;
let pruebasFallidas = 0;

// construir la identidad estadistica

function crearIdentidad(cambios = {}) {

    const datos = {

        departamentoId: ids.departamento,
        analitoId: ids.analito,
        equipoId: ids.equipo,

        reactivoIds: [ids.reactivoA],

        loteControl: "CONTROL-001",

        versionConfiguracion: 1,

        cicloEstadisticoId: ids.cicloA,

        ...cambios
    };

    const identidad =
        generarIdentidadEstadistica(datos);

    return {

        ...datos,

        prueba: "Glucosa",

        equipo: "Analizador demo",

        lote: datos.loteControl,

        nivelControl: "Nivel 1",

        claveEstadistica:
            identidad.claveEstadistica
    };
}

// construir una medicion ficticia

function crearMedicion(
    numero,
    identidad = crearIdentidad(),
    cambios = {}
) {

    return {

        ...identidad,

        _id: numero.toString(16).padStart(24, "0"),

        valor: 100 + numero % 3,

        fecha: new Date(
            Date.UTC(2026, 10, numero, 12)
        ),

        estado: "valida",

        tipoMedicion: "inicial",

        corridaId: ids.corrida,

        analisisId: null,

        ...cambios
    };
}

// construir un conjunto de mediciones

function crearMediciones(
    cantidad = 20,
    identidad = crearIdentidad()
) {

    return Array.from(

        { length: cantidad },

        (_, indice) =>
            crearMedicion(
                indice + 1,
                identidad
            )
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

// comprobar un error controlado

function comprobarError(
    codigo,
    mediciones,
    identidad = crearIdentidad()
) {

    assert.throws(

        () => validarConjuntoGrubbs({

            ...identidad,

            mediciones
        }),

        error =>
            error.status === 409 &&
            error.codigo === codigo
    );
}

// modificar una medicion del conjunto

function modificarMedicion(cambios) {

    const mediciones = crearMediciones();

    mediciones[19] = {

        ...mediciones[19],

        ...cambios
    };

    return mediciones;
}

// sustituir una medicion por otra identidad

function sustituirIdentidad(identidad) {

    const mediciones = crearMediciones();

    mediciones[19] = crearMedicion(
        20,
        identidad
    );

    return mediciones;
}

// ejecutar las pruebas

function main() {

    assert.equal(
        mongoose.connection.readyState,
        0
    );

    console.log(
        "\nBLOQUE A: CANTIDAD Y ESTRUCTURA\n"
    );

    probar(
        "Aceptar veinte mediciones validas",
        () => {

            const resultado =
                validarConjuntoGrubbs({

                    ...crearIdentidad(),

                    mediciones: crearMediciones()
                });

            assert.equal(
                resultado.conjuntoValido,
                true
            );

            assert.equal(
                resultado.totalMediciones,
                20
            );

            assert.equal(
                resultado.idsMediciones.length,
                20
            );

            assert.equal(
                resultado.conjuntoControl.claveEstadistica,
                crearIdentidad().claveEstadistica
            );
        }
    );

    probar(
        "Rechazar diecinueve mediciones",
        () => {

            comprobarError(

                "CANTIDAD_GRUBBS_INVALIDA",

                crearMediciones(19)
            );
        }
    );

    probar(
        "Rechazar veintiuna mediciones",
        () => {

            comprobarError(

                "CANTIDAD_GRUBBS_INVALIDA",

                crearMediciones(21)
            );
        }
    );

    probar(
        "Rechazar un conjunto que no sea un arreglo",
        () => {

            comprobarError(

                "CANTIDAD_GRUBBS_INVALIDA",

                {}
            );
        }
    );

    probar(
        "Rechazar una medicion inexistente",
        () => {

            const mediciones = crearMediciones();

            mediciones[19] = null;

            comprobarError(

                "MEDICION_GRUBBS_INVALIDA",

                mediciones
            );
        }
    );

    console.log(
        "\nBLOQUE B: IDENTIFICADORES\n"
    );

    probar(
        "Rechazar identificador de medicion invalido",
        () => {

            comprobarError(

                "ID_MEDICION_GRUBBS_INVALIDO",

                modificarMedicion({
                    _id: "identificador-invalido"
                })
            );
        }
    );

    probar(
        "Rechazar mediciones duplicadas",
        () => {

            const mediciones = crearMediciones();

            mediciones[19]._id =
                mediciones[0]._id;

            comprobarError(

                "MEDICIONES_GRUBBS_DUPLICADAS",

                mediciones
            );
        }
    );

    probar(
        "Aceptar identificadores objectid de mongodb",
        () => {

            const mediciones =
                crearMediciones().map(medicion => ({

                    ...medicion,

                    _id: new mongoose.Types.ObjectId(
                        medicion._id
                    ),

                    corridaId:
                        new mongoose.Types.ObjectId(
                            medicion.corridaId
                        )
                }));

            const resultado =
                validarConjuntoGrubbs({

                    ...crearIdentidad(),

                    mediciones
                });

            assert.equal(
                resultado.conjuntoValido,
                true
            );

            assert.ok(
                resultado.idsMediciones.every(
                    id => typeof id === "string"
                )
            );
        }
    );

    probar(
        "Rechazar duplicados con formatos diferentes",
        () => {

            const mediciones = crearMediciones();

            mediciones[19]._id =
                new mongoose.Types.ObjectId(
                    mediciones[0]._id
                );

            comprobarError(

                "MEDICIONES_GRUBBS_DUPLICADAS",

                mediciones
            );
        }
    );

    console.log(
        "\nBLOQUE C: IDENTIDAD ESTADISTICA\n"
    );

    probar(
        "Rechazar una clave estadistica alterada",
        () => {

            comprobarError(

                "IDENTIDAD_GRUBBS_INVALIDA",

                modificarMedicion({

                    claveEstadistica:
                        "a".repeat(64)
                })
            );
        }
    );

    probar(
        "Rechazar una medicion de otro ciclo",
        () => {

            const identidad = crearIdentidad({

                cicloEstadisticoId: ids.cicloB
            });

            comprobarError(

                "IDENTIDAD_GRUBBS_INCOMPATIBLE",

                sustituirIdentidad(identidad)
            );
        }
    );

    probar(
        "Rechazar una medicion de otro nivel",
        () => {

            comprobarError(

                "IDENTIDAD_GRUBBS_INCOMPATIBLE",

                modificarMedicion({

                    nivelControl: "Nivel 2"
                })
            );
        }
    );

    probar(
        "Rechazar una medicion de otro reactivo",
        () => {

            const identidad = crearIdentidad({

                reactivoIds: [ids.reactivoB],

                cicloEstadisticoId: ids.cicloB
            });

            comprobarError(

                "IDENTIDAD_GRUBBS_INCOMPATIBLE",

                sustituirIdentidad(identidad)
            );
        }
    );

    probar(
        "Rechazar una medicion de otro lote de control",
        () => {

            const identidad = crearIdentidad({

                loteControl: "CONTROL-002",

                cicloEstadisticoId: ids.cicloB
            });

            comprobarError(

                "IDENTIDAD_GRUBBS_INCOMPATIBLE",

                sustituirIdentidad(identidad)
            );
        }
    );

    probar(
        "Rechazar una version de configuracion diferente",
        () => {

            const identidad = crearIdentidad({

                versionConfiguracion: 2,

                cicloEstadisticoId: ids.cicloB
            });

            comprobarError(

                "IDENTIDAD_GRUBBS_INCOMPATIBLE",

                sustituirIdentidad(identidad)
            );
        }
    );

    probar(
        "Rechazar una medicion de otro equipo",
        () => {

            const identidad = crearIdentidad({

                equipoId: "aaaaaaaaaaaaaaaaaaaaaaaa",

                cicloEstadisticoId: ids.cicloB
            });

            comprobarError(

                "IDENTIDAD_GRUBBS_INCOMPATIBLE",

                sustituirIdentidad(identidad)
            );
        }
    );

    probar(
        "Rechazar una identidad solicitada incompleta",
        () => {

            const identidad = crearIdentidad();

            delete identidad.cicloEstadisticoId;

            assert.throws(

                () => validarConjuntoGrubbs({

                    ...identidad,

                    mediciones: crearMediciones()
                }),

                error => error.status === 400
            );
        }
    );

    console.log(
        "\nBLOQUE D: ESTADO Y DISPONIBILIDAD\n"
    );

    probar(
        "Rechazar mediciones de seguimiento",
        () => {

            comprobarError(

                "TIPO_MEDICION_GRUBBS_INVALIDO",

                modificarMedicion({

                    tipoMedicion: "seguimiento"
                })
            );
        }
    );

    probar(
        "Rechazar mediciones excluidas",
        () => {

            comprobarError(

                "ESTADO_MEDICION_GRUBBS_INVALIDO",

                modificarMedicion({

                    estado: "excluida"
                })
            );
        }
    );

    probar(
        "Rechazar mediciones pendientes de revision",
        () => {

            comprobarError(

                "ESTADO_MEDICION_GRUBBS_INVALIDO",

                modificarMedicion({

                    estado: "pendiente_revision"
                })
            );
        }
    );

    probar(
        "Rechazar mediciones sin corrida",
        () => {

            comprobarError(

                "CORRIDA_GRUBBS_INVALIDA",

                modificarMedicion({

                    corridaId: null
                })
            );
        }
    );

    probar(
        "Rechazar mediciones vinculadas a un analisis",
        () => {

            comprobarError(

                "MEDICION_GRUBBS_VINCULADA",

                modificarMedicion({

                    analisisId: ids.analisis
                })
            );
        }
    );

    console.log(
        "\nBLOQUE E: VALORES Y FECHAS\n"
    );

    probar(
        "Rechazar valores nan",
        () => {

            comprobarError(

                "VALOR_GRUBBS_INVALIDO",

                modificarMedicion({

                    valor: NaN
                })
            );
        }
    );

    probar(
        "Rechazar valores infinitos",
        () => {

            comprobarError(

                "VALOR_GRUBBS_INVALIDO",

                modificarMedicion({

                    valor: Infinity
                })
            );
        }
    );

    probar(
        "Rechazar valores numericos almacenados como texto",
        () => {

            comprobarError(

                "VALOR_GRUBBS_INVALIDO",

                modificarMedicion({

                    valor: "100"
                })
            );
        }
    );

    probar(
        "Rechazar fechas invalidas",
        () => {

            comprobarError(

                "FECHA_GRUBBS_INVALIDA",

                modificarMedicion({

                    fecha: new Date("invalida")
                })
            );
        }
    );

    probar(
        "Rechazar fechas almacenadas como texto",
        () => {

            comprobarError(

                "FECHA_GRUBBS_INVALIDA",

                modificarMedicion({

                    fecha: "2026-11-20"
                })
            );
        }
    );

    console.log(
        "\nBLOQUE F: COMPATIBILIDAD ANTERIOR\n"
    );

    process.env.CCI_V2_ENABLED = "false";

    try {

        const identidadAnterior = {

            prueba: "Glucosa",

            nivelControl: "Nivel 1",

            lote: "CONTROL-001",

            equipo: "Analizador demo"
        };

        probar(
            "Aceptar conjunto anterior compatible",
            () => {

                const resultado =
                    validarConjuntoGrubbs({

                        ...identidadAnterior,

                        mediciones: crearMediciones(
                            20,
                            identidadAnterior
                        )
                    });

                assert.equal(
                    resultado.conjuntoValido,
                    true
                );

                assert.equal(
                    resultado.conjuntoControl.claveEstadistica,
                    null
                );
            }
        );

        probar(
            "Rechazar una medicion anterior de otro lote",
            () => {

                const mediciones = crearMediciones(
                    20,
                    identidadAnterior
                );

                mediciones[19].lote =
                    "CONTROL-002";

                comprobarError(

                    "IDENTIDAD_GRUBBS_INCOMPATIBLE",

                    mediciones,

                    identidadAnterior
                );
            }
        );

        probar(
            "Impedir mezclar mediciones anteriores con cci v2",
            () => {

                const mediciones = crearMediciones(
                    20,
                    identidadAnterior
                );

                mediciones[19] =
                    crearMedicion(20);

                comprobarError(

                    "IDENTIDAD_GRUBBS_INCOMPATIBLE",

                    mediciones,

                    identidadAnterior
                );
            }
        );

    } finally {

        process.env.CCI_V2_ENABLED = "true";
    }

    // mostrar el resumen final

    console.log("\n====================================");
    console.log("RESUMEN FINAL VALIDADOR GRUBBS CCI V2");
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
}

try {

    main();

} catch (error) {

    console.error(error);

    process.exitCode = 1;

} finally {

    // restaurar la configuracion original

    if (entornoAnterior === undefined) {

        delete process.env.CCI_V2_ENABLED;

    } else {

        process.env.CCI_V2_ENABLED =
            entornoAnterior;
    }
}
