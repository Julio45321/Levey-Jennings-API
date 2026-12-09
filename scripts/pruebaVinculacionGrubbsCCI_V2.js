
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Medicion = require("../models/medicion");
const Analisis = require("../models/analisis");

const {
    vincularMedicionesAnalisis
} = require("../utils/vincularMedicionesGrubbs");

const {
    generarIdentidadEstadistica
} = require("../utils/identidadEstadisticaCCI_V2");

// conservar la configuracion original

const entornoAnterior = process.env.CCI_V2_ENABLED;

const findOneOriginal = Analisis.findOne;
const updateManyOriginal = Medicion.updateMany;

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

let consultasAnalisis = [];
let actualizaciones = [];
let sesionesConsulta = [];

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

// construir mediciones ficticias

function crearMediciones(
    cantidad = 20,
    identidad = crearIdentidad()
) {

    return Array.from(

        { length: cantidad },

        (_, indice) => ({

            ...identidad,

            _id: (indice + 1)
                .toString(16)
                .padStart(24, "0"),

            valor: 100 + indice % 3,

            fecha: new Date(
                Date.UTC(2026, 10, indice + 1, 12)
            ),

            estado: "valida",

            tipoMedicion: "inicial",

            corridaId: ids.corrida,

            analisisId: null
        })
    );
}

// construir un analisis ficticio

function crearAnalisis(
    identidad = crearIdentidad(),
    cambios = {}
) {

    return {

        ...identidad,

        _id: ids.analisis,

        estado: "completo",

        ...cambios
    };
}

// construir una sesion simulada

function crearSesion(activa = true) {

    return {

        inTransaction() {

            return activa;
        }
    };
}

// construir los datos de vinculacion

function crearDatos(cambios = {}) {

    return {

        ...crearIdentidad(),

        mediciones: crearMediciones(),

        analisisId: ids.analisis,

        session: crearSesion(),

        ...cambios
    };
}

// simular la consulta y actualizacion de mongodb

function simularMongoDB({

    analisis = crearAnalisis(),

    resultado = {

        acknowledged: true,

        matchedCount: 20,

        modifiedCount: 20
    },

    forzarAnalisis = false,

    errorActualizacion = null

} = {}) {

    consultasAnalisis = [];
    actualizaciones = [];
    sesionesConsulta = [];

    Analisis.findOne = function(filtro) {

        consultasAnalisis.push(filtro);

        return {

            session(session) {

                sesionesConsulta.push(session);

                return this;
            },

            async lean() {

                if (!analisis) {

                    return null;
                }

                if (forzarAnalisis) {

                    return analisis;
                }

                const coincide =
                    Object.entries(filtro).every(
                        ([campo, valor]) => {

                            if (valor === null) {

                                return analisis[campo] == null;
                            }

                            return analisis[campo] === valor;
                        }
                    );

                return coincide
                    ? analisis
                    : null;
            }
        };
    };

    Medicion.updateMany = async function(
        filtro,
        actualizacion,
        opciones
    ) {

        actualizaciones.push({

            filtro,

            actualizacion,

            opciones
        });

        if (errorActualizacion) {

            throw errorActualizacion;
        }

        return resultado;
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

// comprobar un error controlado

async function comprobarError(
    codigo,
    datos = crearDatos()
) {

    await assert.rejects(

        () => vincularMedicionesAnalisis(datos),

        error =>
            error.status === 409 &&
            error.codigo === codigo
    );
}

// ejecutar las pruebas

async function main() {

    assert.equal(
        mongoose.connection.readyState,
        0
    );

    console.log(
        "\nBLOQUE A: IDENTIFICADORES Y TRANSACCIONES\n"
    );

    await probar(
        "Vincular veinte mediciones correctamente",
        async () => {

            simularMongoDB();

            const resultado =
                await vincularMedicionesAnalisis(
                    crearDatos()
                );

            assert.equal(
                resultado.totalVinculadas,
                20
            );

            assert.equal(
                resultado.analisisId,
                ids.analisis
            );
        }
    );

    await probar(
        "Rechazar identificador de analisis invalido",
        async () => {

            simularMongoDB();

            await comprobarError(

                "ID_ANALISIS_GRUBBS_INVALIDO",

                crearDatos({
                    analisisId: "invalido"
                })
            );

            assert.equal(actualizaciones.length, 0);
        }
    );

    await probar(
        "Rechazar vinculacion sin sesion",
        async () => {

            simularMongoDB();

            await comprobarError(

                "TRANSACCION_GRUBBS_REQUERIDA",

                crearDatos({
                    session: null
                })
            );

            assert.equal(actualizaciones.length, 0);
        }
    );

    await probar(
        "Rechazar sesion sin transaccion activa",
        async () => {

            simularMongoDB();

            await comprobarError(

                "TRANSACCION_GRUBBS_REQUERIDA",

                crearDatos({
                    session: crearSesion(false)
                })
            );

            assert.equal(actualizaciones.length, 0);
        }
    );

    await probar(
        "Rechazar objeto de sesion invalido",
        async () => {

            simularMongoDB();

            await comprobarError(

                "TRANSACCION_GRUBBS_REQUERIDA",

                crearDatos({
                    session: {}
                })
            );

            assert.equal(actualizaciones.length, 0);
        }
    );

    console.log(
        "\nBLOQUE B: VALIDACION DE MEDICIONES\n"
    );

    await probar(
        "Rechazar conjunto de diecinueve mediciones",
        async () => {

            simularMongoDB();

            await comprobarError(

                "CANTIDAD_GRUBBS_INVALIDA",

                crearDatos({
                    mediciones: crearMediciones(19)
                })
            );

            assert.equal(actualizaciones.length, 0);
        }
    );

    await probar(
        "Rechazar mediciones duplicadas",
        async () => {

            simularMongoDB();

            const mediciones = crearMediciones();

            mediciones[19]._id =
                mediciones[0]._id;

            await comprobarError(

                "MEDICIONES_GRUBBS_DUPLICADAS",

                crearDatos({ mediciones })
            );

            assert.equal(actualizaciones.length, 0);
        }
    );

    await probar(
        "Rechazar mediciones de otro ciclo",
        async () => {

            simularMongoDB();

            const identidad = crearIdentidad({

                cicloEstadisticoId: ids.cicloB
            });

            await comprobarError(

                "IDENTIDAD_GRUBBS_INCOMPATIBLE",

                crearDatos({

                    mediciones:
                        crearMediciones(20, identidad)
                })
            );

            assert.equal(actualizaciones.length, 0);
        }
    );

    await probar(
        "Rechazar mediciones excluidas",
        async () => {

            simularMongoDB();

            const mediciones = crearMediciones();

            mediciones[19].estado = "excluida";

            await comprobarError(

                "ESTADO_MEDICION_GRUBBS_INVALIDO",

                crearDatos({ mediciones })
            );

            assert.equal(actualizaciones.length, 0);
        }
    );

    await probar(
        "Rechazar mediciones previamente vinculadas",
        async () => {

            simularMongoDB();

            const mediciones = crearMediciones();

            mediciones[19].analisisId =
                ids.analisis;

            await comprobarError(

                "MEDICION_GRUBBS_VINCULADA",

                crearDatos({ mediciones })
            );

            assert.equal(actualizaciones.length, 0);
        }
    );

    console.log(
        "\nBLOQUE C: COMPATIBILIDAD DEL ANALISIS\n"
    );

    await probar(
        "Rechazar analisis inexistente",
        async () => {

            simularMongoDB({
                analisis: null
            });

            await comprobarError(
                "ANALISIS_GRUBBS_NO_COMPATIBLE"
            );

            assert.equal(actualizaciones.length, 0);
        }
    );

    await probar(
        "No recuperar un analisis de otro ciclo",
        async () => {

            const identidad = crearIdentidad({

                cicloEstadisticoId: ids.cicloB
            });

            simularMongoDB({

                analisis: crearAnalisis(identidad)
            });

            await comprobarError(
                "ANALISIS_GRUBBS_NO_COMPATIBLE"
            );

            assert.equal(actualizaciones.length, 0);
        }
    );

    await probar(
        "Rechazar analisis con clave alterada",
        async () => {

            simularMongoDB({

                analisis: crearAnalisis(

                    crearIdentidad(),

                    {
                        claveEstadistica: "a".repeat(64)
                    }
                ),

                forzarAnalisis: true
            });

            await comprobarError(
                "IDENTIDAD_ANALISIS_GRUBBS_INVALIDA"
            );

            assert.equal(actualizaciones.length, 0);
        }
    );

    await probar(
        "Rechazar respuesta con otro ciclo",
        async () => {

            const identidad = crearIdentidad({

                cicloEstadisticoId: ids.cicloB
            });

            simularMongoDB({

                analisis: crearAnalisis(identidad),

                forzarAnalisis: true
            });

            await comprobarError(
                "IDENTIDAD_ANALISIS_GRUBBS_INCOMPATIBLE"
            );

            assert.equal(actualizaciones.length, 0);
        }
    );

    await probar(
        "Rechazar analisis de otro nivel",
        async () => {

            simularMongoDB({

                analisis: crearAnalisis(

                    crearIdentidad(),

                    {
                        nivelControl: "Nivel 2"
                    }
                ),

                forzarAnalisis: true
            });

            await comprobarError(
                "IDENTIDAD_ANALISIS_GRUBBS_INCOMPATIBLE"
            );

            assert.equal(actualizaciones.length, 0);
        }
    );

    await probar(
        "Rechazar analisis de otro reactivo",
        async () => {

            const identidad = crearIdentidad({

                reactivoIds: [ids.reactivoB],

                cicloEstadisticoId: ids.cicloB
            });

            simularMongoDB({

                analisis: crearAnalisis(identidad),

                forzarAnalisis: true
            });

            await comprobarError(
                "IDENTIDAD_ANALISIS_GRUBBS_INCOMPATIBLE"
            );

            assert.equal(actualizaciones.length, 0);
        }
    );

    await probar(
        "Rechazar analisis de otra configuracion",
        async () => {

            const identidad = crearIdentidad({

                versionConfiguracion: 2,

                cicloEstadisticoId: ids.cicloB
            });

            simularMongoDB({

                analisis: crearAnalisis(identidad),

                forzarAnalisis: true
            });

            await comprobarError(
                "IDENTIDAD_ANALISIS_GRUBBS_INCOMPATIBLE"
            );

            assert.equal(actualizaciones.length, 0);
        }
    );

    console.log(
        "\nBLOQUE D: ESTADOS DEL ANALISIS\n"
    );

    await probar(
        "Aceptar analisis completo",
        async () => {

            simularMongoDB({

                analisis: crearAnalisis(

                    crearIdentidad(),

                    { estado: "completo" }
                )
            });

            const resultado =
                await vincularMedicionesAnalisis(
                    crearDatos()
                );

            assert.equal(resultado.totalVinculadas, 20);
        }
    );

    await probar(
        "Aceptar analisis pendiente de revision",
        async () => {

            simularMongoDB({

                analisis: crearAnalisis(

                    crearIdentidad(),

                    { estado: "pendiente_revision" }
                )
            });

            const resultado =
                await vincularMedicionesAnalisis(
                    crearDatos()
                );

            assert.equal(resultado.totalVinculadas, 20);
        }
    );

    await probar(
        "Aceptar analisis que requiere revision de empate",
        async () => {

            simularMongoDB({

                analisis: crearAnalisis(

                    crearIdentidad(),

                    {
                        estado: "requiere_revision_empate"
                    }
                )
            });

            const resultado =
                await vincularMedicionesAnalisis(
                    crearDatos()
                );

            assert.equal(resultado.totalVinculadas, 20);
        }
    );

    await probar(
        "Rechazar analisis que requiere reemplazo",
        async () => {

            simularMongoDB({

                analisis: crearAnalisis(

                    crearIdentidad(),

                    { estado: "requiere_reemplazo" }
                )
            });

            await comprobarError(
                "ESTADO_ANALISIS_GRUBBS_INVALIDO"
            );

            assert.equal(actualizaciones.length, 0);
        }
    );

    console.log(
        "\nBLOQUE E: ACTUALIZACION Y RESULTADOS\n"
    );

    await probar(
        "Construir filtros completos de consulta y actualizacion",
        async () => {

            simularMongoDB();

            const datos = crearDatos();

            await vincularMedicionesAnalisis(datos);

            const identidadEsperada = {

                claveEstadistica:
                    datos.claveEstadistica,

                cicloEstadisticoId: ids.cicloA,

                departamentoId: ids.departamento,

                analitoId: ids.analito,

                equipoId: ids.equipo,

                versionConfiguracion: 1,

                nivelControl: "Nivel 1"
            };

            assert.deepEqual(

                consultasAnalisis[0],

                {

                    _id: ids.analisis,

                    ...identidadEsperada
                }
            );

            assert.equal(actualizaciones.length, 1);

            assert.deepEqual(

                actualizaciones[0].filtro,

                {

                    ...identidadEsperada,

                    _id: {

                        $in: datos.mediciones.map(
                            medicion => medicion._id
                        )
                    },

                    analisisId: null,

                    estado: "valida",

                    tipoMedicion: "inicial",

                    corridaId: { $ne: null }
                }
            );

            assert.deepEqual(

                actualizaciones[0].actualizacion,

                {
                    $set: {
                        analisisId: ids.analisis
                    }
                }
            );
        }
    );

    await probar(
        "Conservar la misma sesion y activar validadores",
        async () => {

            simularMongoDB();

            const datos = crearDatos();

            await vincularMedicionesAnalisis(datos);

            assert.equal(
                sesionesConsulta[0],
                datos.session
            );

            assert.equal(
                actualizaciones[0].opciones.session,
                datos.session
            );

            assert.equal(
                actualizaciones[0].opciones.runValidators,
                true
            );
        }
    );

    await probar(
        "Rechazar actualizacion con diecinueve coincidencias",
        async () => {

            simularMongoDB({

                resultado: {

                    acknowledged: true,

                    matchedCount: 19,

                    modifiedCount: 19
                }
            });

            await comprobarError(
                "VINCULACION_GRUBBS_INCOMPLETA"
            );
        }
    );

    await probar(
        "Rechazar actualizacion con diecinueve modificaciones",
        async () => {

            simularMongoDB({

                resultado: {

                    acknowledged: true,

                    matchedCount: 20,

                    modifiedCount: 19
                }
            });

            await comprobarError(
                "VINCULACION_GRUBBS_INCOMPLETA"
            );
        }
    );

    await probar(
        "Rechazar actualizacion no confirmada",
        async () => {

            simularMongoDB({

                resultado: {

                    acknowledged: false,

                    matchedCount: 20,

                    modifiedCount: 20
                }
            });

            await comprobarError(
                "VINCULACION_GRUBBS_INCOMPLETA"
            );
        }
    );

    await probar(
        "Propagar un conflicto de escritura",
        async () => {

            const error = new Error(
                "Conflicto de escritura simulado."
            );

            error.code = 112;

            simularMongoDB({

                errorActualizacion: error
            });

            await assert.rejects(

                () => vincularMedicionesAnalisis(
                    crearDatos()
                ),

                recibido => recibido === error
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

        function crearDatosAnteriores() {

            return {

                ...identidadAnterior,

                mediciones: crearMediciones(
                    20,
                    identidadAnterior
                ),

                analisisId: ids.analisis,

                session: crearSesion()
            };
        }

        await probar(
            "Aceptar vinculacion del formato anterior",
            async () => {

                simularMongoDB({

                    analisis: crearAnalisis(
                        identidadAnterior
                    )
                });

                const resultado =
                    await vincularMedicionesAnalisis(
                        crearDatosAnteriores()
                    );

                assert.equal(
                    resultado.totalVinculadas,
                    20
                );
            }
        );

        await probar(
            "Aislar filtros anteriores de los ciclos cci v2",
            async () => {

                simularMongoDB({

                    analisis: crearAnalisis(
                        identidadAnterior
                    )
                });

                await vincularMedicionesAnalisis(
                    crearDatosAnteriores()
                );

                assert.equal(
                    consultasAnalisis[0].claveEstadistica,
                    null
                );

                assert.equal(
                    actualizaciones[0].filtro.claveEstadistica,
                    null
                );
            }
        );

        await probar(
            "Impedir vinculacion anterior con analisis cci v2",
            async () => {

                simularMongoDB({

                    analisis: crearAnalisis()
                });

                await comprobarError(

                    "ANALISIS_GRUBBS_NO_COMPATIBLE",

                    crearDatosAnteriores()
                );

                assert.equal(actualizaciones.length, 0);
            }
        );

    } finally {

        process.env.CCI_V2_ENABLED = "true";
    }

    // mostrar el resumen final

    console.log("\n====================================");
    console.log("RESUMEN FINAL VINCULACION GRUBBS CCI V2");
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

        // restaurar las funciones originales

        Analisis.findOne = findOneOriginal;

        Medicion.updateMany = updateManyOriginal;

        // restaurar la configuracion original

        if (entornoAnterior === undefined) {

            delete process.env.CCI_V2_ENABLED;

        } else {

            process.env.CCI_V2_ENABLED =
                entornoAnterior;
        }
    });
