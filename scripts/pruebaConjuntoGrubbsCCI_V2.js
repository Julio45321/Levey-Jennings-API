
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Medicion = require("../models/medicion");

const {
    obtenerConjuntoGrubbs
} = require("../utils/conjuntoGrubbs");

const {
    generarIdentidadEstadistica
} = require("../utils/identidadEstadisticaCCI_V2");

// conservar la configuracion original

const entornoAnterior = process.env.CCI_V2_ENABLED;
const findOriginal = Medicion.find;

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
    cicloC: "888888888888888888888888",
    corrida: "999999999999999999999999",
    analisis: "aaaaaaaaaaaaaaaaaaaaaaaa"
};

// inicializar contadores

let totalPruebas = 0;
let pruebasExitosas = 0;
let pruebasFallidas = 0;

let consultas = [];
let ordenamientos = [];
let limites = [];
let sesiones = [];

// construir una identidad estadistica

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

        ordenAnalitico: 1,

        estado: "valida",

        tipoMedicion: "inicial",

        corridaId: ids.corrida,

        analisisId: null,

        ...cambios
    };
}

// construir varias mediciones

function crearMediciones(
    cantidad,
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

// comprobar la coincidencia de un documento

function coincide(documento, filtro) {

    return Object.entries(filtro).every(
        ([campo, valor]) => {

            if (
                valor &&
                typeof valor === "object" &&
                Object.hasOwn(valor, "$ne")
            ) {

                if (valor.$ne === null) {

                    return documento[campo] != null;
                }

                return documento[campo] !== valor.$ne;
            }

            if (valor === null) {

                return documento[campo] == null;
            }

            return documento[campo] === valor;
        }
    );
}

// simular las consultas de mongodb

function simularMongoDB(
    documentos = [],
    forzarRespuesta = false
) {

    consultas = [];
    ordenamientos = [];
    limites = [];
    sesiones = [];

    Medicion.find = function(filtro) {

        consultas.push(filtro);

        let orden = {};
        let limite = Infinity;

        return {

            sort(valor) {

                orden = valor;

                ordenamientos.push(valor);

                return this;
            },

            limit(valor) {

                limite = valor;

                limites.push(valor);

                return this;
            },

            session(valor) {

                sesiones.push(valor);

                return this;
            },

            async lean() {

                const resultados = forzarRespuesta

                    ? [...documentos]

                    : documentos.filter(
                        documento =>
                            coincide(documento, filtro)
                    );

                resultados.sort((a, b) => {

                    for (const [campo, direccion]
                        of Object.entries(orden)) {

                        if (a[campo] < b[campo]) {

                            return -direccion;
                        }

                        if (a[campo] > b[campo]) {

                            return direccion;
                        }
                    }

                    return 0;
                });

                return resultados.slice(0, limite);
            }
        };
    };
}

// ejecutar una prueba individual

async function probar(nombre, funcion) {

    totalPruebas++;

    try {

        await funcion();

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

// comprobar el progreso del conjunto

async function comprobarProgreso(
    documentos,
    cantidad,
    identidad = crearIdentidad()
) {

    simularMongoDB(documentos);

    const resultado =
        await obtenerConjuntoGrubbs(identidad);

    assert.equal(
        resultado.totalSeleccionadas,
        cantidad
    );

    assert.equal(
        resultado.conjuntoCompleto,
        cantidad === 20
    );

    assert.equal(
        resultado.mediciones.length,
        cantidad
    );

    assert.equal(
        resultado.nivelControl,
        identidad.nivelControl
    );

    return resultado;
}

// comprobar errores de identidad almacenada

async function comprobarIdentidadInvalida(
    medicion
) {

    simularMongoDB([medicion], true);

    await assert.rejects(

        () => obtenerConjuntoGrubbs(
            crearIdentidad()
        ),

        error =>
            error.status === 409 &&
            error.codigo ===
                "IDENTIDAD_MEDICION_INVALIDA"
    );
}

// ejecutar todas las pruebas

async function main() {

    assert.equal(
        mongoose.connection.readyState,
        0
    );

    console.log(
        "\nBLOQUE A: RECOPILACION DE MEDICIONES\n"
    );

    await probar(
        "Conjunto sin mediciones",
        async () => {

            await comprobarProgreso([], 0);
        }
    );

    await probar(
        "Primera medicion del conjunto",
        async () => {

            await comprobarProgreso(
                crearMediciones(1),
                1
            );
        }
    );

    await probar(
        "Conjunto con diez mediciones",
        async () => {

            await comprobarProgreso(
                crearMediciones(10),
                10
            );
        }
    );

    await probar(
        "Conjunto incompleto con diecinueve mediciones",
        async () => {

            await comprobarProgreso(
                crearMediciones(19),
                19
            );
        }
    );

    await probar(
        "Conjunto completo con veinte mediciones",
        async () => {

            await comprobarProgreso(
                crearMediciones(20),
                20
            );
        }
    );

    await probar(
        "Limitar la seleccion a veinte mediciones",
        async () => {

            await comprobarProgreso(
                crearMediciones(25),
                20
            );

            assert.equal(limites[0], 20);
        }
    );

    console.log(
        "\nBLOQUE B: AISLAMIENTO ESTADISTICO\n"
    );

    await probar(
        "Separar mediciones de dos ciclos",
        async () => {

            const cicloB = crearIdentidad({

                cicloEstadisticoId: ids.cicloB,

                reactivoIds: [ids.reactivoB]
            });

            await comprobarProgreso(

                [
                    ...crearMediciones(20),
                    ...crearMediciones(8, cicloB)
                ],

                8,

                cicloB
            );
        }
    );

    await probar(
        "Nuevo ciclo sin reutilizar mediciones anteriores",
        async () => {

            const cicloB = crearIdentidad({

                cicloEstadisticoId: ids.cicloB,

                reactivoIds: [ids.reactivoB]
            });

            await comprobarProgreso(
                crearMediciones(20),
                0,
                cicloB
            );
        }
    );

    await probar(
        "Regresar al lote anterior inicia otro conjunto",
        async () => {

            const cicloC = crearIdentidad({

                cicloEstadisticoId: ids.cicloC
            });

            await comprobarProgreso(

                [
                    ...crearMediciones(20),
                    ...crearMediciones(1, cicloC)
                ],

                1,

                cicloC
            );
        }
    );

    await probar(
        "Separar niveles de control",
        async () => {

            const nivelDos = {

                ...crearIdentidad(),

                nivelControl: "Nivel 2"
            };

            await comprobarProgreso(

                [
                    ...crearMediciones(20),
                    ...crearMediciones(5, nivelDos)
                ],

                5,

                nivelDos
            );
        }
    );

    await probar(
        "Separar cambios de lote de control",
        async () => {

            const identidadNueva = crearIdentidad({

                loteControl: "CONTROL-002",

                cicloEstadisticoId: ids.cicloB
            });

            await comprobarProgreso(
                crearMediciones(20),
                0,
                identidadNueva
            );
        }
    );

    await probar(
        "Separar versiones de configuracion",
        async () => {

            const identidadNueva = crearIdentidad({

                versionConfiguracion: 2,

                cicloEstadisticoId: ids.cicloB
            });

            await comprobarProgreso(
                crearMediciones(20),
                0,
                identidadNueva
            );
        }
    );

    await probar(
        "Separar analitos con el mismo nombre",
        async () => {

            const identidadNueva = crearIdentidad({

                analitoId: "bbbbbbbbbbbbbbbbbbbbbbbb",

                cicloEstadisticoId: ids.cicloB
            });

            await comprobarProgreso(
                crearMediciones(20),
                0,
                identidadNueva
            );
        }
    );

    console.log(
        "\nBLOQUE C: SELECCION DE MEDICIONES\n"
    );

    await probar(
        "No seleccionar mediciones excluidas",
        async () => {

            await comprobarProgreso(

                [
                    ...crearMediciones(19),

                    crearMedicion(
                        20,
                        crearIdentidad(),
                        { estado: "excluida" }
                    )
                ],

                19
            );
        }
    );

    await probar(
        "No seleccionar mediciones pendientes de revision",
        async () => {

            await comprobarProgreso(

                [
                    ...crearMediciones(19),

                    crearMedicion(
                        20,
                        crearIdentidad(),
                        { estado: "pendiente_revision" }
                    )
                ],

                19
            );
        }
    );

    await probar(
        "No seleccionar mediciones de seguimiento",
        async () => {

            await comprobarProgreso(

                [
                    ...crearMediciones(19),

                    crearMedicion(
                        20,
                        crearIdentidad(),
                        { tipoMedicion: "seguimiento" }
                    )
                ],

                19
            );
        }
    );

    await probar(
        "No seleccionar mediciones vinculadas a otro analisis",
        async () => {

            await comprobarProgreso(

                [
                    ...crearMediciones(19),

                    crearMedicion(
                        20,
                        crearIdentidad(),
                        { analisisId: ids.analisis }
                    )
                ],

                19
            );
        }
    );

    await probar(
        "No seleccionar mediciones sin corrida",
        async () => {

            await comprobarProgreso(

                [
                    ...crearMediciones(19),

                    crearMedicion(
                        20,
                        crearIdentidad(),
                        { corridaId: null }
                    )
                ],

                19
            );
        }
    );

    console.log(
        "\nBLOQUE D: PROTECCION DE IDENTIDAD\n"
    );

    await probar(
        "Rechazar una clave estadistica alterada",
        async () => {

            await comprobarIdentidadInvalida(

                crearMedicion(
                    1,
                    crearIdentidad(),
                    { claveEstadistica: "a".repeat(64) }
                )
            );
        }
    );

    await probar(
        "Rechazar una medicion de otro ciclo",
        async () => {

            const cicloB = crearIdentidad({

                cicloEstadisticoId: ids.cicloB
            });

            await comprobarIdentidadInvalida(
                crearMedicion(1, cicloB)
            );
        }
    );

    await probar(
        "Rechazar una medicion de otro nivel",
        async () => {

            await comprobarIdentidadInvalida(

                crearMedicion(
                    1,
                    crearIdentidad(),
                    { nivelControl: "Nivel 2" }
                )
            );
        }
    );

    await probar(
        "Rechazar reactivos incompatibles con la clave",
        async () => {

            await comprobarIdentidadInvalida(

                crearMedicion(
                    1,
                    crearIdentidad(),
                    { reactivoIds: [ids.reactivoB] }
                )
            );
        }
    );

    await probar(
        "Rechazar identidad incompleta antes de consultar",
        async () => {

            simularMongoDB();

            const identidad = crearIdentidad();

            delete identidad.cicloEstadisticoId;

            await assert.rejects(

                () => obtenerConjuntoGrubbs(
                    identidad
                ),

                error => error.status === 400
            );

            assert.equal(consultas.length, 0);
        }
    );

    console.log(
        "\nBLOQUE E: ORDEN Y TRANSACCIONES\n"
    );

    await probar(
        "Construir el filtro estadistico completo",
        async () => {

            const identidad = crearIdentidad();

            await comprobarProgreso(
                [],
                0,
                identidad
            );

            assert.deepEqual(consultas[0], {

                claveEstadistica:
                    identidad.claveEstadistica,

                cicloEstadisticoId: ids.cicloA,
                departamentoId: ids.departamento,
                analitoId: ids.analito,
                equipoId: ids.equipo,
                versionConfiguracion: 1,
                nivelControl: "Nivel 1",

                estado: "valida",
                tipoMedicion: "inicial",

                corridaId: { $ne: null },

                analisisId: null
            });
        }
    );

    await probar(
        "Ordenar cronologicamente las mediciones",
        async () => {

            const resultado =
                await comprobarProgreso(

                    crearMediciones(20).reverse(),

                    20
                );

            assert.deepEqual(

                ordenamientos[0],

                {
                    fecha: 1,
                    ordenAnalitico: 1,
                    _id: 1
                }
            );

            assert.equal(

                resultado.mediciones[0]._id,

                crearMedicion(1)._id
            );

            assert.equal(

                resultado.mediciones[19]._id,

                crearMedicion(20)._id
            );
        }
    );

    await probar(
        "Conservar el orden analitico en la misma fecha",
        async () => {

            const fecha = new Date(
                "2026-11-01T12:00:00.000Z"
            );

            const primera = crearMedicion(

                1,

                crearIdentidad(),

                { fecha, ordenAnalitico: 1 }
            );

            const segunda = crearMedicion(

                2,

                crearIdentidad(),

                { fecha, ordenAnalitico: 2 }
            );

            const resultado =
                await comprobarProgreso(

                    [segunda, primera],

                    2
                );

            assert.equal(

                resultado.mediciones[0]._id,

                primera._id
            );
        }
    );

    await probar(
        "Conservar la sesion de la transaccion",
        async () => {

            simularMongoDB();

            const session = {

                identificador: "sesion-prueba"
            };

            await obtenerConjuntoGrubbs({

                ...crearIdentidad(),

                session
            });

            assert.equal(sesiones.length, 1);

            assert.equal(sesiones[0], session);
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

        await probar(
            "Recuperar mediciones del formato anterior",
            async () => {

                await comprobarProgreso(

                    crearMediciones(
                        20,
                        identidadAnterior
                    ),

                    20,

                    identidadAnterior
                );

                assert.equal(
                    consultas[0].claveEstadistica,
                    null
                );
            }
        );

        await probar(
            "No mezclar mediciones anteriores con cci v2",
            async () => {

                await comprobarProgreso(

                    [
                        ...crearMediciones(20),

                        ...crearMediciones(
                            5,
                            identidadAnterior
                        )
                    ],

                    5,

                    identidadAnterior
                );
            }
        );

        await probar(
            "Rechazar identificacion anterior incompleta",
            async () => {

                simularMongoDB();

                await assert.rejects(

                    () => obtenerConjuntoGrubbs({

                        prueba: "Glucosa",

                        nivelControl: "Nivel 1"
                    }),

                    error => error.status === 400
                );

                assert.equal(consultas.length, 0);
            }
        );

    } finally {

        process.env.CCI_V2_ENABLED = "true";
    }

    // mostrar el resumen final

    console.log("\n====================================");
    console.log("RESUMEN FINAL CONJUNTO GRUBBS CCI V2");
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

main()

    .catch(error => {

        console.error(error);

        process.exitCode = 1;
    })

    .finally(() => {

        // restaurar la configuracion original

        Medicion.find = findOriginal;

        if (entornoAnterior === undefined) {

            delete process.env.CCI_V2_ENABLED;

        } else {

            process.env.CCI_V2_ENABLED =
                entornoAnterior;
        }
    });
