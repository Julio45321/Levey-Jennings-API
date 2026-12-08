
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const ParametroControl = require("../models/parametroControl");

const {
    obtenerParametrosVigentes
} = require("../utils/parametrosControl");

const {
    generarIdentidadEstadistica
} = require("../utils/identidadEstadisticaCCI_V2");

// conservar la configuracion original

const entornoAnterior = process.env.CCI_V2_ENABLED;
const findOriginal = ParametroControl.find;

process.env.CCI_V2_ENABLED = "true";

// definir los identificadores de prueba

const ids = {
    departamento: "111111111111111111111111",
    analito: "222222222222222222222222",
    equipo: "333333333333333333333333",
    reactivoA: "444444444444444444444444",
    reactivoB: "555555555555555555555555",
    cicloA: "666666666666666666666666",
    cicloB: "777777777777777777777777",
    parametro: "888888888888888888888888"
};

// inicializar los contadores

let totalPruebas = 0;
let pruebasExitosas = 0;
let pruebasFallidas = 0;

let filtroRecibido;
let limiteRecibido;
let sessionRecibida;
let consultasRealizadas = 0;

// generar una identidad estadistica valida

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
        claveEstadistica: identidad.claveEstadistica
    };
}

// crear parametros objetivo validos

function crearParametro(
    identidad = crearIdentidad(),
    cambios = {}
) {

    return {
        ...identidad,

        _id: new mongoose.Types.ObjectId(
            ids.parametro
        ),

        media: 100,
        desviacionEstandar: 2,
        version: 1,
        estado: "validado",
        activo: true,

        validadoPor: "uid-validador",

        fechaValidacion: new Date(
            Date.now() - 7200000
        ),

        activadoPor: "uid-autorizador",

        fechaActivacion: new Date(
            Date.now() - 3600000
        ),

        fechaDesactivacion: null,
        desactivadoPor: null,

        ...cambios
    };
}

// simular las consultas de mongodb

function simularConsulta(resultados) {

    filtroRecibido = null;
    limiteRecibido = null;
    sessionRecibida = null;
    consultasRealizadas = 0;

    ParametroControl.find = function(filtro) {

        consultasRealizadas++;
        filtroRecibido = filtro;

        const consulta = {

            limit(valor) {

                limiteRecibido = valor;

                return this;
            },

            session(valor) {

                sessionRecibida = valor;

                return this;
            },

            async lean() {

                return resultados;
            }
        };

        return consulta;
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
    cambios = {},
    identidad = crearIdentidad()
) {

    simularConsulta([
        crearParametro(identidad, cambios)
    ]);

    await assert.rejects(

        () => obtenerParametrosVigentes(
            identidad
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
        "\nBLOQUE A: RECUPERACION DE PARAMETROS\n"
    );

    await probar(
        "Recuperar parametros vigentes",
        async () => {

            simularConsulta([
                crearParametro()
            ]);

            const resultado =
                await obtenerParametrosVigentes(
                    crearIdentidad()
                );

            assert.equal(resultado.media, 100);

            assert.equal(
                resultado.desviacionEstandar,
                2
            );

            assert.equal(resultado.version, 1);

            assert.equal(resultado.activo, true);
        }
    );

    await probar(
        "Consultar exclusivamente el ciclo solicitado",
        async () => {

            const identidad = crearIdentidad();

            simularConsulta([
                crearParametro(identidad)
            ]);

            await obtenerParametrosVigentes(
                identidad
            );

            assert.deepEqual(filtroRecibido, {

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
        "Limitar la consulta a dos resultados",
        async () => {

            simularConsulta([
                crearParametro()
            ]);

            await obtenerParametrosVigentes(
                crearIdentidad()
            );

            assert.equal(limiteRecibido, 2);
        }
    );

    await probar(
        "Conservar la sesion de la transaccion",
        async () => {

            const session = {
                identificador: "sesion-prueba"
            };

            simularConsulta([
                crearParametro()
            ]);

            await obtenerParametrosVigentes({

                ...crearIdentidad(),

                session
            });

            assert.equal(
                sessionRecibida,
                session
            );
        }
    );

    await probar(
        "Permitir consultas sin sesion",
        async () => {

            simularConsulta([
                crearParametro()
            ]);

            await obtenerParametrosVigentes(
                crearIdentidad()
            );

            assert.equal(
                sessionRecibida,
                null
            );
        }
    );

    await probar(
        "Devolver identidad y trazabilidad",
        async () => {

            const identidad = crearIdentidad();

            simularConsulta([
                crearParametro(identidad)
            ]);

            const resultado =
                await obtenerParametrosVigentes(
                    identidad
                );

            assert.equal(
                resultado.claveEstadistica,
                identidad.claveEstadistica
            );

            assert.equal(
                resultado.cicloEstadisticoId,
                ids.cicloA
            );

            assert.equal(
                resultado.parametroId,
                ids.parametro
            );

            assert.equal(
                resultado.validadoPor,
                "uid-validador"
            );

            assert.equal(
                resultado.activadoPor,
                "uid-autorizador"
            );

            assert.deepEqual(
                resultado.reactivoIds,
                [ids.reactivoA]
            );

            assert.equal(
                resultado.loteControl,
                "CONTROL-001"
            );
        }
    );

    console.log(
        "\nBLOQUE B: SEPARACION DE CICLOS\n"
    );

    await probar(
        "Nuevo ciclo sin parametros activos",
        async () => {

            const identidad = crearIdentidad({

                reactivoIds: [ids.reactivoB],

                cicloEstadisticoId: ids.cicloB
            });

            simularConsulta([]);

            await assert.rejects(

                () => obtenerParametrosVigentes(
                    identidad
                ),

                error =>
                    error.status === 409 &&
                    error.codigo ===
                        "PARAMETROS_NO_ACTIVOS"
            );

            assert.equal(
                filtroRecibido.cicloEstadisticoId,
                ids.cicloB
            );
        }
    );

    await probar(
        "Rechazar parametros de otro ciclo",
        async () => {

            const anterior = crearIdentidad();

            const actual = crearIdentidad({

                cicloEstadisticoId: ids.cicloB
            });

            simularConsulta([
                crearParametro(anterior)
            ]);

            await assert.rejects(

                () => obtenerParametrosVigentes(
                    actual
                ),

                error =>
                    error.codigo ===
                        "IDENTIDAD_PARAMETROS_INVALIDA"
            );
        }
    );

    await probar(
        "Rechazar clave almacenada incorrecta",
        async () => {

            await comprobarError(
                "IDENTIDAD_PARAMETROS_INVALIDA",
                {
                    claveEstadistica:
                        "a".repeat(64)
                }
            );
        }
    );

    await probar(
        "Rechazar reactivo almacenado diferente",
        async () => {

            await comprobarError(
                "IDENTIDAD_PARAMETROS_INVALIDA",
                {
                    reactivoIds: [ids.reactivoB]
                }
            );
        }
    );

    await probar(
        "Rechazar parametros de otro nivel",
        async () => {

            await comprobarError(
                "IDENTIDAD_PARAMETROS_INVALIDA",
                {
                    nivelControl: "Nivel 2"
                }
            );
        }
    );

    await probar(
        "Rechazar version de configuracion diferente",
        async () => {

            await comprobarError(
                "IDENTIDAD_PARAMETROS_INVALIDA",
                {
                    versionConfiguracion: 2
                }
            );
        }
    );

    await probar(
        "Rechazar multiples versiones activas",
        async () => {

            simularConsulta([

                crearParametro(),

                crearParametro(
                    crearIdentidad(),
                    { version: 2 }
                )
            ]);

            await assert.rejects(

                () => obtenerParametrosVigentes(
                    crearIdentidad()
                ),

                error =>
                    error.codigo ===
                        "MULTIPLES_VERSIONES_ACTIVAS"
            );
        }
    );

    console.log(
        "\nBLOQUE C: VALIDACIONES ESTADISTICAS\n"
    );

    await probar(
        "Rechazar parametros no validados",
        async () => {

            await comprobarError(
                "PARAMETROS_NO_VALIDADOS",
                {
                    estado: "pendiente_validacion"
                }
            );
        }
    );

    await probar(
        "Rechazar media no finita",
        async () => {

            await comprobarError(
                "PARAMETROS_ESTADISTICOS_INVALIDOS",
                { media: Infinity }
            );
        }
    );

    await probar(
        "Rechazar desviacion estandar cero",
        async () => {

            await comprobarError(
                "PARAMETROS_ESTADISTICOS_INVALIDOS",
                { desviacionEstandar: 0 }
            );
        }
    );

    await probar(
        "Rechazar desviacion estandar negativa",
        async () => {

            await comprobarError(
                "PARAMETROS_ESTADISTICOS_INVALIDOS",
                { desviacionEstandar: -2 }
            );
        }
    );

    await probar(
        "Rechazar desviacion estandar no numerica",
        async () => {

            await comprobarError(
                "PARAMETROS_ESTADISTICOS_INVALIDOS",
                { desviacionEstandar: "2" }
            );
        }
    );

    await probar(
        "Rechazar version cero",
        async () => {

            await comprobarError(
                "VERSION_INVALIDA",
                { version: 0 }
            );
        }
    );

    await probar(
        "Rechazar version decimal",
        async () => {

            await comprobarError(
                "VERSION_INVALIDA",
                { version: 1.5 }
            );
        }
    );

    console.log(
        "\nBLOQUE D: TRAZABILIDAD\n"
    );

    await probar(
        "Rechazar ausencia de responsable de validacion",
        async () => {

            await comprobarError(
                "VALIDACION_NO_DOCUMENTADA",
                { validadoPor: "" }
            );
        }
    );

    await probar(
        "Rechazar ausencia de fecha de validacion",
        async () => {

            await comprobarError(
                "VALIDACION_NO_DOCUMENTADA",
                { fechaValidacion: null }
            );
        }
    );

    await probar(
        "Rechazar ausencia de responsable de activacion",
        async () => {

            await comprobarError(
                "ACTIVACION_NO_DOCUMENTADA",
                { activadoPor: "" }
            );
        }
    );

    await probar(
        "Rechazar fecha de activacion invalida",
        async () => {

            await comprobarError(
                "ACTIVACION_NO_DOCUMENTADA",
                {
                    fechaActivacion:
                        new Date("invalida")
                }
            );
        }
    );

    await probar(
        "Rechazar activacion anterior a validacion",
        async () => {

            await comprobarError(
                "FECHAS_PARAMETROS_INVALIDAS",
                {
                    fechaActivacion: new Date(
                        Date.now() - 10800000
                    )
                }
            );
        }
    );

    await probar(
        "Rechazar activacion futura",
        async () => {

            await comprobarError(
                "FECHAS_PARAMETROS_INVALIDAS",
                {
                    fechaActivacion: new Date(
                        Date.now() + 3600000
                    )
                }
            );
        }
    );

    await probar(
        "Rechazar parametros activos con desactivacion",
        async () => {

            await comprobarError(
                "ESTADO_ACTIVACION_INCONSISTENTE",
                {
                    fechaDesactivacion: new Date(),

                    desactivadoPor: "uid-prueba"
                }
            );
        }
    );

    console.log(
        "\nBLOQUE E: PROTECCIONES Y COMPATIBILIDAD\n"
    );

    await probar(
        "Rechazar identidad incompleta antes de consultar",
        async () => {

            simularConsulta([]);

            const datos = crearIdentidad();

            delete datos.cicloEstadisticoId;

            await assert.rejects(

                () => obtenerParametrosVigentes(
                    datos
                ),

                error => error.status === 400
            );

            assert.equal(
                consultasRealizadas,
                0
            );
        }
    );

    await probar(
        "Impedir consultas anteriores en modo CCI V2",
        async () => {

            simularConsulta([]);

            await assert.rejects(

                () => obtenerParametrosVigentes({

                    prueba: "Glucosa",

                    equipo: "Analizador demo",

                    lote: "CONTROL-001",

                    nivelControl: "Nivel 1"
                }),

                error => error.status === 400
            );

            assert.equal(
                consultasRealizadas,
                0
            );
        }
    );

    await probar(
        "Conservar compatibilidad anterior aislada",
        async () => {

            process.env.CCI_V2_ENABLED =
                "false";

            try {

                const identidadAnterior = {

                    prueba: "Glucosa",

                    equipo: "Analizador demo",

                    lote: "CONTROL-001",

                    nivelControl: "Nivel 1"
                };

                simularConsulta([
                    crearParametro(
                        identidadAnterior
                    )
                ]);

                const resultado =
                    await obtenerParametrosVigentes(
                        identidadAnterior
                    );

                assert.equal(
                    filtroRecibido.claveEstadistica,
                    null
                );

                assert.equal(
                    filtroRecibido.activo,
                    true
                );

                assert.equal(
                    resultado.media,
                    100
                );

                assert.equal(
                    Object.hasOwn(
                        resultado,
                        "claveEstadistica"
                    ),
                    false
                );

            } finally {

                process.env.CCI_V2_ENABLED =
                    "true";
            }
        }
    );

    // mostrar el resumen final

    console.log("\n====================================");
    console.log("RESUMEN FINAL PARAMETROS VIGENTES CCI V2");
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

        // restaurar las funciones y el entorno

        ParametroControl.find = findOriginal;

        if (entornoAnterior === undefined) {

            delete process.env.CCI_V2_ENABLED;

        } else {

            process.env.CCI_V2_ENABLED =
                entornoAnterior;
        }
    });
