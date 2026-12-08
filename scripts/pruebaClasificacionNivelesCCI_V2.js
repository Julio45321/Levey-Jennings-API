
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const ParametroControl = require("../models/parametroControl");

const {
    clasificarNivelesControl
} = require("../utils/integracionWestgard");

const {
    generarIdentidadEstadistica
} = require("../utils/identidadEstadisticaCCI_V2");

const {
    obtenerFechaLaboratorio
} = require("../utils/fechasLaboratorio");

// conservar la configuracion original

const entornoAnterior = process.env.CCI_V2_ENABLED;
const findOriginal = ParametroControl.find;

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
    parametro: "888888888888888888888888",
    cicloC: "999999999999999999999999"
};

// inicializar los contadores

let totalPruebas = 0;
let pruebasExitosas = 0;
let pruebasFallidas = 0;

let consultas = [];
let sesiones = [];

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

        claveEstadistica:
            identidad.claveEstadistica
    };
}

// construir un nivel de control

function nivel(numero = 1, cantidad = 1) {

    return {

        nombre: `Nivel ${numero}`,

        tipo: ["bajo", "normal", "alto"][
            numero - 1
        ],

        cantidadMediciones: cantidad
    };
}

// construir los datos de una corrida

function crearCorrida(cambios = {}) {

    return {

        ...crearIdentidad(),

        fechaCorrida: obtenerFechaLaboratorio(),

        niveles: [nivel(1)],

        ...cambios
    };
}

// construir parametros objetivo validos

function crearParametro(
    identidad = crearIdentidad(),
    numero = 1,
    cambios = {}
) {

    return {

        ...identidad,

        _id: new mongoose.Types.ObjectId(
            ids.parametro
        ),

        nivelControl: `Nivel ${numero}`,

        media: numero * 100,
        desviacionEstandar: numero * 2,

        version: 1,
        estado: "validado",
        activo: true,

        validadoPor: "uid-validador",

        fechaValidacion: new Date(
            Date.now() - 172800000
        ),

        activadoPor: "uid-autorizador",

        fechaActivacion: new Date(
            Date.now() - 86400000
        ),

        fechaDesactivacion: null,
        desactivadoPor: null,

        ...cambios
    };
}

// simular la recuperacion de documentos

function simularMongoDB(
    documentos = [],
    forzarRespuesta = false
) {

    consultas = [];
    sesiones = [];

    ParametroControl.find = function(filtro) {

        consultas.push(filtro);

        let limite = Infinity;

        return {

            limit(valor) {

                limite = valor;

                return this;
            },

            session(valor) {

                sesiones.push(valor);

                return this;
            },

            async lean() {

                const resultados =
                    forzarRespuesta

                        ? documentos

                        : documentos.filter(
                            documento =>
                                Object.entries(filtro)
                                    .every(
                                        ([campo, valor]) => {

                                            if (valor === null) {

                                                return documento[campo] == null;
                                            }

                                            return documento[campo] === valor;
                                        }
                                    )
                        );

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

// comprobar un error controlado

async function comprobarError(
    codigo,
    documentos,
    corrida = crearCorrida(),
    forzarRespuesta = false
) {

    simularMongoDB(
        documentos,
        forzarRespuesta
    );

    await assert.rejects(

        () => clasificarNivelesControl(
            corrida
        ),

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
        "\nBLOQUE A: CLASIFICACION INICIAL\n"
    );

    await probar(
        "Un nivel inicial",
        async () => {

            simularMongoDB();

            const r =
                await clasificarNivelesControl(
                    crearCorrida()
                );

            assert.equal(r.tipoCorrida, "inicial");
            assert.equal(r.totalNivelesIniciales, 1);
            assert.equal(r.totalNivelesSeguimiento, 0);
            assert.equal(r.aplicaGrubbs, true);
            assert.equal(r.aplicaWestgard, false);
        }
    );

    await probar(
        "Dos niveles iniciales",
        async () => {

            simularMongoDB();

            const r =
                await clasificarNivelesControl(
                    crearCorrida({
                        niveles: [nivel(1), nivel(2)]
                    })
                );

            assert.equal(r.tipoCorrida, "inicial");
            assert.equal(r.totalNivelesIniciales, 2);
            assert.equal(r.totalMedicionesIniciales, 2);
        }
    );

    await probar(
        "Tres niveles iniciales",
        async () => {

            simularMongoDB();

            const r =
                await clasificarNivelesControl(
                    crearCorrida({
                        niveles: [
                            nivel(1),
                            nivel(2),
                            nivel(3)
                        ]
                    })
                );

            assert.equal(r.tipoCorrida, "inicial");
            assert.equal(r.totalNivelesIniciales, 3);
            assert.equal(consultas.length, 3);
        }
    );

    await probar(
        "Seis mediciones iniciales",
        async () => {

            simularMongoDB();

            const r =
                await clasificarNivelesControl(
                    crearCorrida({
                        niveles: [
                            nivel(1, 2),
                            nivel(2, 2),
                            nivel(3, 2)
                        ]
                    })
                );

            assert.equal(r.totalMedicionesIniciales, 6);
            assert.equal(r.totalMedicionesSeguimiento, 0);
        }
    );

    await probar(
        "Cantidad predeterminada de una medicion",
        async () => {

            simularMongoDB();

            const r =
                await clasificarNivelesControl(
                    crearCorrida({
                        niveles: [{
                            nombre: "Nivel 1",
                            tipo: "bajo"
                        }]
                    })
                );

            assert.equal(r.totalMedicionesIniciales, 1);
            assert.equal(r.niveles[0].cantidadMediciones, 1);
        }
    );

    console.log(
        "\nBLOQUE B: SEGUIMIENTO Y CORRIDAS MIXTAS\n"
    );

    await probar(
        "Un nivel en seguimiento",
        async () => {

            simularMongoDB([
                crearParametro()
            ]);

            const r =
                await clasificarNivelesControl(
                    crearCorrida()
                );

            assert.equal(r.tipoCorrida, "seguimiento");
            assert.equal(r.aplicaGrubbs, false);
            assert.equal(r.aplicaWestgard, true);
            assert.equal(r.totalNivelesSeguimiento, 1);
        }
    );

    await probar(
        "Dos niveles en seguimiento",
        async () => {

            simularMongoDB([
                crearParametro(crearIdentidad(), 1),
                crearParametro(crearIdentidad(), 2)
            ]);

            const r =
                await clasificarNivelesControl(
                    crearCorrida({
                        niveles: [nivel(1), nivel(2)]
                    })
                );

            assert.equal(r.tipoCorrida, "seguimiento");
            assert.equal(r.totalNivelesSeguimiento, 2);
        }
    );

    await probar(
        "Tres niveles y seis mediciones de seguimiento",
        async () => {

            simularMongoDB([
                crearParametro(crearIdentidad(), 1),
                crearParametro(crearIdentidad(), 2),
                crearParametro(crearIdentidad(), 3)
            ]);

            const r =
                await clasificarNivelesControl(
                    crearCorrida({
                        niveles: [
                            nivel(1, 2),
                            nivel(2, 2),
                            nivel(3, 2)
                        ]
                    })
                );

            assert.equal(r.tipoCorrida, "seguimiento");
            assert.equal(r.totalMedicionesSeguimiento, 6);
        }
    );

    await probar(
        "Corrida mixta con un nivel inicial",
        async () => {

            simularMongoDB([
                crearParametro(crearIdentidad(), 2)
            ]);

            const r =
                await clasificarNivelesControl(
                    crearCorrida({
                        niveles: [nivel(1), nivel(2)]
                    })
                );

            assert.equal(r.tipoCorrida, "mixta");
            assert.equal(r.aplicaGrubbs, true);
            assert.equal(r.aplicaWestgard, true);

            assert.equal(
                r.niveles[0].tipoMedicion,
                "inicial"
            );

            assert.equal(
                r.niveles[1].tipoMedicion,
                "seguimiento"
            );
        }
    );

    await probar(
        "Corrida mixta con cantidades diferentes",
        async () => {

            simularMongoDB([
                crearParametro(crearIdentidad(), 1)
            ]);

            const r =
                await clasificarNivelesControl(
                    crearCorrida({
                        niveles: [
                            nivel(1, 2),
                            nivel(2, 1),
                            nivel(3, 2)
                        ]
                    })
                );

            assert.equal(r.tipoCorrida, "mixta");
            assert.equal(r.totalNivelesIniciales, 2);
            assert.equal(r.totalNivelesSeguimiento, 1);
            assert.equal(r.totalMedicionesIniciales, 3);
            assert.equal(r.totalMedicionesSeguimiento, 2);
        }
    );

    console.log(
        "\nBLOQUE C: AISLAMIENTO ESTADISTICO\n"
    );

    await probar(
        "Consultar la identidad completa del ciclo",
        async () => {

            simularMongoDB();

            const identidad = crearIdentidad();

            await clasificarNivelesControl(
                crearCorrida()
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
                activo: true
            });
        }
    );

    await probar(
        "Nuevo lote de reactivo inicia otro ciclo",
        async () => {

            simularMongoDB([
                crearParametro()
            ]);

            const identidadNueva = crearIdentidad({

                reactivoIds: [ids.reactivoB],

                cicloEstadisticoId: ids.cicloB
            });

            const r =
                await clasificarNivelesControl(
                    crearCorrida(identidadNueva)
                );

            assert.equal(r.tipoCorrida, "inicial");

            assert.equal(
                consultas[0].cicloEstadisticoId,
                ids.cicloB
            );
        }
    );

    await probar(
        "Regresar al reactivo anterior no reutiliza el ciclo",
        async () => {

            simularMongoDB([
                crearParametro()
            ]);

            const identidadNueva = crearIdentidad({

                cicloEstadisticoId: ids.cicloC
            });

            const r =
                await clasificarNivelesControl(
                    crearCorrida(identidadNueva)
                );

            assert.equal(r.tipoCorrida, "inicial");
        }
    );

    await probar(
        "Cambio de lote de control",
        async () => {

            simularMongoDB([
                crearParametro()
            ]);

            const identidadNueva = crearIdentidad({

                loteControl: "CONTROL-002",

                cicloEstadisticoId: ids.cicloB
            });

            const r =
                await clasificarNivelesControl(
                    crearCorrida(identidadNueva)
                );

            assert.equal(r.tipoCorrida, "inicial");
        }
    );

    await probar(
        "Cambio de version de configuracion",
        async () => {

            simularMongoDB([
                crearParametro()
            ]);

            const identidadNueva = crearIdentidad({

                versionConfiguracion: 2,

                cicloEstadisticoId: ids.cicloB
            });

            const r =
                await clasificarNivelesControl(
                    crearCorrida(identidadNueva)
                );

            assert.equal(r.tipoCorrida, "inicial");
        }
    );

    await probar(
        "No mezclar parametros de niveles diferentes",
        async () => {

            simularMongoDB([
                crearParametro(crearIdentidad(), 2)
            ]);

            const r =
                await clasificarNivelesControl(
                    crearCorrida()
                );

            assert.equal(r.tipoCorrida, "inicial");
        }
    );

    await probar(
        "Conservar la sesion en todos los niveles",
        async () => {

            simularMongoDB();

            const session = {
                identificador: "sesion-prueba"
            };

            await clasificarNivelesControl(
                crearCorrida({

                    niveles: [
                        nivel(1),
                        nivel(2),
                        nivel(3)
                    ],

                    session
                })
            );

            assert.equal(sesiones.length, 3);

            assert.ok(
                sesiones.every(s => s === session)
            );
        }
    );

    console.log(
        "\nBLOQUE D: PROTECCION DE PARAMETROS\n"
    );

    await probar(
        "Parametros invalidos no reinician grubbs",
        async () => {

            await comprobarError(
                "PARAMETROS_ESTADISTICOS_INVALIDOS",
                [
                    crearParametro(
                        crearIdentidad(),
                        1,
                        { desviacionEstandar: 0 }
                    )
                ]
            );
        }
    );

    await probar(
        "Parametros no validados no reinician grubbs",
        async () => {

            await comprobarError(
                "PARAMETROS_NO_VALIDADOS",
                [
                    crearParametro(
                        crearIdentidad(),
                        1,
                        { estado: "pendiente_validacion" }
                    )
                ]
            );
        }
    );

    await probar(
        "Rechazar multiples parametros activos",
        async () => {

            await comprobarError(
                "MULTIPLES_VERSIONES_ACTIVAS",
                [
                    crearParametro(),

                    crearParametro(
                        crearIdentidad(),
                        1,
                        { version: 2 }
                    )
                ]
            );
        }
    );

    await probar(
        "Rechazar respuesta con identidad incompatible",
        async () => {

            const identidadNueva = crearIdentidad({

                cicloEstadisticoId: ids.cicloB
            });

            await comprobarError(

                "IDENTIDAD_PARAMETROS_INVALIDA",

                [crearParametro()],

                crearCorrida(identidadNueva),

                true
            );
        }
    );

    await probar(
        "Rechazar parametros activados despues de la corrida",
        async () => {

            await comprobarError(

                "PARAMETROS_NO_VIGENTES_EN_FECHA",

                [crearParametro()],

                crearCorrida({
                    fechaCorrida: "2020-01-01"
                })
            );
        }
    );

    console.log(
        "\nBLOQUE E: VALIDACION DE ENTRADAS\n"
    );

    await probar(
        "Rechazar identidad incompleta sin consultar",
        async () => {

            simularMongoDB();

            const corrida = crearCorrida();

            delete corrida.cicloEstadisticoId;

            await assert.rejects(

                () => clasificarNivelesControl(
                    corrida
                ),

                error => error.status === 400
            );

            assert.equal(consultas.length, 0);
        }
    );

    await probar(
        "Rechazar fecha de calendario inexistente",
        async () => {

            simularMongoDB();

            await assert.rejects(

                () => clasificarNivelesControl(
                    crearCorrida({
                        fechaCorrida: "2026-02-30"
                    })
                ),

                /fecha de la corrida no es valida/
            );

            assert.equal(consultas.length, 0);
        }
    );

    await probar(
        "Rechazar fecha futura",
        async () => {

            simularMongoDB();

            const fechaFutura =
                obtenerFechaLaboratorio(
                    new Date(Date.now() + 172800000)
                );

            await assert.rejects(

                () => clasificarNivelesControl(
                    crearCorrida({
                        fechaCorrida: fechaFutura
                    })
                ),

                /fecha de la corrida no puede ser futura/
            );
        }
    );

    await probar(
        "Rechazar corrida sin niveles",
        async () => {

            simularMongoDB();

            await assert.rejects(

                () => clasificarNivelesControl(
                    crearCorrida({ niveles: [] })
                ),

                /entre uno y tres niveles/
            );
        }
    );

    await probar(
        "Rechazar niveles duplicados",
        async () => {

            simularMongoDB();

            await assert.rejects(

                () => clasificarNivelesControl(
                    crearCorrida({
                        niveles: [nivel(1), nivel(1)]
                    })
                ),

                /nivel invalido o duplicado/
            );
        }
    );

    await probar(
        "Rechazar tipo de nivel invalido",
        async () => {

            simularMongoDB();

            await assert.rejects(

                () => clasificarNivelesControl(
                    crearCorrida({

                        niveles: [{
                            nombre: "Nivel 1",
                            tipo: "desconocido"
                        }]
                    })
                ),

                /nivel invalido o duplicado/
            );
        }
    );

    await probar(
        "Rechazar cantidad de mediciones invalida",
        async () => {

            simularMongoDB();

            await assert.rejects(

                () => clasificarNivelesControl(
                    crearCorrida({
                        niveles: [nivel(1, 3)]
                    })
                ),

                /Cantidad de mediciones por nivel invalida/
            );
        }
    );

    console.log(
        "\nBLOQUE F: COMPATIBILIDAD ANTERIOR\n"
    );

    await probar(
        "Conservar clasificacion anterior aislada",
        async () => {

            process.env.CCI_V2_ENABLED = "false";

            try {

                const identidadAnterior = {

                    prueba: "Glucosa",
                    equipo: "Analizador demo",
                    lote: "CONTROL-001"
                };

                simularMongoDB([
                    crearParametro(
                        identidadAnterior,
                        1
                    )
                ]);

                const r =
                    await clasificarNivelesControl({

                        ...identidadAnterior,

                        fechaCorrida:
                            obtenerFechaLaboratorio(),

                        niveles: [nivel(1)]
                    });

                assert.equal(
                    r.tipoCorrida,
                    "seguimiento"
                );

                assert.equal(
                    consultas[0].claveEstadistica,
                    null
                );

            } finally {

                process.env.CCI_V2_ENABLED = "true";
            }
        }
    );

    // mostrar el resumen final

    console.log("\n====================================");
    console.log("RESUMEN FINAL CLASIFICACION CCI V2");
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

        ParametroControl.find = findOriginal;

        if (entornoAnterior === undefined) {

            delete process.env.CCI_V2_ENABLED;

        } else {

            process.env.CCI_V2_ENABLED =
                entornoAnterior;
        }
    });
