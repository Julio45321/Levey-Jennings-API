
require("dotenv").config();

const mongoose = require("mongoose");
const assert = require("node:assert/strict");

const Analisis = require("../models/analisis");
const ParametroControl = require("../models/parametroControl");
const Medicion = require("../models/medicion");

const {
    obtenerParametrosVigentes
} = require("../utils/parametrosControl");

const {
    clasificarNivelesControl
} = require("../utils/integracionWestgard");

const BASE_DATOS = "westgard_integracion_test";

const API = "http://localhost:3000/api/control";

const IDENTIFICADOR =
    "6b099205ccc0ad42d578a891";

const RESPONSABLE =
    "Responsable ficticio H9";

const TOTAL_PRUEBAS = 17;

let pruebasExitosas = 0;
let pruebasFallidas = 0;

// ejecutar solicitudes http

async function solicitar(
    metodo,
    ruta,
    estadoEsperado,
    cuerpo = null
) {

    const respuesta = await fetch(`${API}${ruta}`, {

        method: metodo,

        headers: {
            "Content-Type": "application/json"
        },

        ...(cuerpo !== null
            ? { body: JSON.stringify(cuerpo) }
            : {}),

        signal: AbortSignal.timeout(30000)

    });

    const datos = await respuesta.json();

    assert.equal(
        respuesta.status,
        estadoEsperado,
        JSON.stringify(datos)
    );

    return datos;

}

// ejecutar una prueba individual

async function probar(numero, descripcion, funcion) {

    try {

        const resultado = await funcion();

        pruebasExitosas++;

        console.log(
            `CORRECTO ${numero}: ${descripcion}`
        );

        return resultado;

    } catch (error) {

        pruebasFallidas++;

        console.error(
            `ERROR ${numero}: ${descripcion}`
        );

        throw error;

    }

}

// obtener la identidad del conjunto de control

function obtenerIdentidad(analisis) {

    return {

        prueba: analisis.prueba,

        nivelControl: analisis.nivelControl,

        lote: analisis.lote,

        equipo: analisis.equipo

    };

}

// recuperar los parametros asociados al analisis

async function obtenerParametroOrigen(analisisId) {

    const parametros = await ParametroControl.find({

        analisisOrigenId: analisisId

    }).lean();

    assert.equal(parametros.length, 1);

    return parametros[0];

}

// verificar los parametros candidatos

function verificarCandidato(parametro, analisis) {

    assert.equal(
        parametro.estado,
        "pendiente_validacion"
    );

    assert.equal(parametro.activo, false);

    assert.equal(parametro.version, 1);

    assert.equal(parametro.media, analisis.media);

    assert.equal(
        parametro.desviacionEstandar,
        analisis.desviacionEstandar
    );

    assert.equal(
        String(parametro.analisisOrigenId),
        String(analisis._id)
    );

    assert.equal(parametro.fechaValidacion, null);

    assert.equal(parametro.fechaActivacion, null);

    assert.equal(parametro.validadoPor, null);

    assert.equal(parametro.activadoPor, null);

    for (const [campo, valor] of Object.entries(
        obtenerIdentidad(analisis)
    )) {

        assert.equal(parametro[campo], valor);

    }

}

// verificar la vinculacion definitiva

async function verificarVinculacion(
    analisisOriginal,
    parametroId
) {

    const analisis = await Analisis.findById(
        analisisOriginal._id
    ).lean();

    const parametro = await ParametroControl.findById(
        parametroId
    ).lean();

    assert.equal(analisis.estado, "completo");

    assert.equal(
        analisis.totalMedicionesValidas,
        20
    );

    assert.equal(
        analisis.totalMediciones,
        analisisOriginal.totalMediciones
    );

    assert.equal(parametro.estado, "validado");

    assert.equal(parametro.activo, true);

    assert.equal(parametro.validadoPor, RESPONSABLE);

    assert.equal(parametro.activadoPor, RESPONSABLE);

    assert.ok(parametro.fechaValidacion);

    assert.ok(parametro.fechaActivacion);

    assert.ok(
        parametro.fechaActivacion.getTime() >=
        parametro.fechaValidacion.getTime()
    );

    assert.ok(analisis.parametrosUtilizados);

    const vinculados = analisis.parametrosUtilizados;

    assert.equal(
        String(vinculados.parametroId),
        String(parametroId)
    );

    assert.equal(
        vinculados.version,
        parametro.version
    );

    assert.equal(
        vinculados.media,
        analisisOriginal.media
    );

    assert.equal(
        vinculados.desviacionEstandar,
        analisisOriginal.desviacionEstandar
    );

    assert.equal(vinculados.validadoPor, RESPONSABLE);

    assert.equal(vinculados.activadoPor, RESPONSABLE);

    assert.ok(vinculados.fechaVinculacion);

    assert.equal(
        vinculados.fechaValidacion.getTime(),
        parametro.fechaValidacion.getTime()
    );

    assert.equal(
        vinculados.fechaActivacion.getTime(),
        parametro.fechaActivacion.getTime()
    );

    const totalActivos =
        await ParametroControl.countDocuments({

            ...obtenerIdentidad(analisis),

            activo: true

        });

    assert.equal(totalActivos, 1);

    return parametro;

}

// ejecutar todas las pruebas

async function ejecutarPruebas() {

    try {

        assert.equal(
            process.env.MODO_PRUEBAS,
            "true"
        );

        await mongoose.connect(
            process.env.MONGODB_URI,
            {

                dbName: BASE_DATOS,

                autoIndex: false,

                autoCreate: false,

                serverSelectionTimeoutMS: 10000

            }
        );

        assert.equal(
            mongoose.connection.name,
            BASE_DATOS
        );

        console.log(
            "Base de datos:",
            mongoose.connection.name
        );

        // recuperar los tres analisis anteriores

        const analisisEncontrados =
            await Analisis.find({

                prueba: {
                    $regex: IDENTIFICADOR
                }

            }).lean();

        assert.equal(analisisEncontrados.length, 3);

        const normal = analisisEncontrados.find(
            a => a.prueba.includes("Sin Atipicos")
        );

        const reemplazado = analisisEncontrados.find(
            a => a.prueba.includes("Con Atipico")
        );

        const empate = analisisEncontrados.find(
            a => a.prueba.includes("Empate")
        );

        assert.ok(normal);
        assert.ok(reemplazado);
        assert.ok(empate);

        assert.equal(normal.estado, "completo");

        assert.equal(reemplazado.estado, "completo");

        assert.equal(
            empate.estado,
            "requiere_revision_empate"
        );

        assert.equal(normal.totalMediciones, 20);

        assert.equal(reemplazado.totalMediciones, 21);

        // comprobar que los escenarios no tengan parametros

        const parametrosPrevios =
            await ParametroControl.countDocuments({

                analisisOrigenId: {
                    $in: [
                        normal._id,
                        reemplazado._id,
                        empate._id
                    ]
                }

            });

        assert.equal(
            parametrosPrevios,
            0,
            "Los escenarios ya tienen parametros registrados."
        );

        const rutaNormal =
            `/analisis/${normal._id}/registrar-parametros`;

        const rutaReemplazado =
            `/analisis/${reemplazado._id}/registrar-parametros`;

        const rutaEmpate =
            `/analisis/${empate._id}/registrar-parametros`;

        let parametroNormal;
        let parametroReemplazado;

        // prueba 1: verificar indices reales

        await probar(
            1,
            "verificar indices unicos de mongodb",
            async () => {

                const indices =
                    await ParametroControl.collection.indexes();

                const nombres = [

                    "parametros_version_unica",

                    "parametros_activos_unicos",

                    "parametros_origen_unico"

                ];

                for (const nombre of nombres) {

                    const indice = indices.find(
                        i => i.name === nombre
                    );

                    assert.ok(
                        indice,
                        `No existe el indice ${nombre}`
                    );

                    assert.equal(indice.unique, true);

                }

                const indiceActivo = indices.find(
                    i => i.name === "parametros_activos_unicos"
                );

                assert.equal(
                    indiceActivo.partialFilterExpression.activo,
                    true
                );

                const indiceOrigen = indices.find(
                    i => i.name === "parametros_origen_unico"
                );

                assert.equal(
                    indiceOrigen.partialFilterExpression
                        .analisisOrigenId.$type,
                    "objectId"
                );

            }
        );

        // prueba 2: impedir parametros desde empate

        await probar(
            2,
            "rechazar parametros desde analisis con empate",
            async () => {

                await solicitar(
                    "POST",
                    rutaEmpate,
                    409,
                    {}
                );

                assert.equal(

                    await ParametroControl.countDocuments({
                        analisisOrigenId: empate._id
                    }),

                    0

                );

            }
        );

        // prueba 3: registrar parametros candidatos

        await probar(
            3,
            "registrar parametros desde grubbs completo",
            async () => {

                await solicitar(
                    "POST",
                    rutaNormal,
                    201,
                    {}
                );

                parametroNormal =
                    await obtenerParametroOrigen(normal._id);

                verificarCandidato(
                    parametroNormal,
                    normal
                );

                console.log(
                    "Parametro normal:",
                    String(parametroNormal._id)
                );

            }
        );

        // prueba 4: impedir duplicados

        await probar(
            4,
            "repetir registro sin duplicar parametros",
            async () => {

                await solicitar(
                    "POST",
                    rutaNormal,
                    200,
                    {}
                );

                const parametro =
                    await obtenerParametroOrigen(normal._id);

                assert.equal(
                    String(parametro._id),
                    String(parametroNormal._id)
                );

            }
        );

        const rutaValidacion =
            `/parametros/${parametroNormal._id}/validar`;

        const rutaActivacion =
            `/parametros/${parametroNormal._id}/activar`;

        // prueba 5: impedir activacion anticipada

        await probar(
            5,
            "rechazar activacion sin validacion",
            async () => {

                await solicitar(
                    "PATCH",
                    rutaActivacion,
                    409,
                    {
                        activadoPor: RESPONSABLE
                    }
                );

                const parametro =
                    await obtenerParametroOrigen(normal._id);

                verificarCandidato(parametro, normal);

            }
        );

        // prueba 6: exigir responsable de validacion

        await probar(
            6,
            "rechazar validacion sin responsable",
            async () => {

                await solicitar(
                    "PATCH",
                    rutaValidacion,
                    400,
                    {}
                );

            }
        );

        // prueba 7: validar parametros

        await probar(
            7,
            "validar parametros correctamente",
            async () => {

                const respuesta = await solicitar(
                    "PATCH",
                    rutaValidacion,
                    200,
                    {
                        validadoPor: RESPONSABLE
                    }
                );

                assert.equal(
                    respuesta.requiereActivacion,
                    true
                );

                assert.equal(
                    respuesta.parametro.estado,
                    "validado"
                );

                assert.equal(
                    respuesta.parametro.activo,
                    false
                );

                assert.equal(
                    respuesta.parametro.validadoPor,
                    RESPONSABLE
                );

                assert.ok(
                    respuesta.parametro.fechaValidacion
                );

            }
        );

        // prueba 8: impedir doble validacion

        await probar(
            8,
            "rechazar una segunda validacion",
            async () => {

                await solicitar(
                    "PATCH",
                    rutaValidacion,
                    409,
                    {
                        validadoPor: RESPONSABLE
                    }
                );

            }
        );

        // prueba 9: exigir responsable de activacion

        await probar(
            9,
            "rechazar activacion sin responsable",
            async () => {

                await solicitar(
                    "PATCH",
                    rutaActivacion,
                    400,
                    {}
                );

            }
        );

        // prueba 10: activar parametros

        await probar(
            10,
            "activar parametros correctamente",
            async () => {

                const respuesta = await solicitar(
                    "PATCH",
                    rutaActivacion,
                    200,
                    {
                        activadoPor: RESPONSABLE
                    }
                );

                assert.equal(
                    respuesta.versionActivada,
                    1
                );

                assert.equal(
                    respuesta.versionDesactivada,
                    null
                );

                assert.equal(
                    respuesta.totalVersionesActivas,
                    1
                );

                assert.equal(
                    respuesta.vinculacionRealizada,
                    true
                );

                assert.equal(
                    respuesta.parametro.activo,
                    true
                );

                assert.equal(
                    String(respuesta.analisisVinculadoId),
                    String(normal._id)
                );

            }
        );

        // prueba 11: impedir doble activacion

        await probar(
            11,
            "rechazar una segunda activacion",
            async () => {

                await solicitar(
                    "PATCH",
                    rutaActivacion,
                    409,
                    {
                        activadoPor: RESPONSABLE
                    }
                );

            }
        );

        // prueba 12: comprobar vinculacion

        await probar(
            12,
            "verificar vinculacion con analisis de grubbs",
            async () => {

                await verificarVinculacion(
                    normal,
                    parametroNormal._id
                );

            }
        );

        // prueba 13: recuperar parametros vigentes

        await probar(
            13,
            "recuperar parametros objetivo vigentes",
            async () => {

                const vigentes =
                    await obtenerParametrosVigentes({

                        ...obtenerIdentidad(normal)

                    });

                assert.equal(
                    String(vigentes.parametroId),
                    String(parametroNormal._id)
                );

                assert.equal(vigentes.version, 1);

                assert.equal(vigentes.activo, true);

                assert.equal(vigentes.estado, "validado");

                assert.equal(vigentes.media, normal.media);

                assert.equal(
                    vigentes.desviacionEstandar,
                    normal.desviacionEstandar
                );

            }
        );

        // prueba 14: comprobar transicion a westgard

        await probar(
            14,
            "clasificar automaticamente como seguimiento",
            async () => {

                const fechaCorrida =
                    new Date().toISOString().slice(0, 10);

                const clasificacion =
                    await clasificarNivelesControl({

                        prueba: normal.prueba,

                        lote: normal.lote,

                        equipo: normal.equipo,

                        fechaCorrida,

                        niveles: [

                            {
                                nombre: normal.nivelControl,
                                tipo: "normal"
                            }

                        ]

                    });

                assert.equal(
                    clasificacion.clasificacionCompleta,
                    true
                );

                assert.equal(
                    clasificacion.tipoCorrida,
                    "seguimiento"
                );

                assert.equal(
                    clasificacion.aplicaGrubbs,
                    false
                );

                assert.equal(
                    clasificacion.aplicaWestgard,
                    true
                );

                assert.equal(
                    clasificacion.totalNivelesSeguimiento,
                    1
                );

                assert.equal(
                    clasificacion.totalNivelesIniciales,
                    0
                );

                assert.equal(
                    clasificacion.parametrosPorNivel[0].media,
                    normal.media
                );

                assert.equal(
                    clasificacion.parametrosPorNivel[0]
                        .desviacionEstandar,
                    normal.desviacionEstandar
                );

            }
        );

        // prueba 15: registrar parametros con reemplazo

        await probar(
            15,
            "registrar parametros desde analisis con reemplazo",
            async () => {

                await solicitar(
                    "POST",
                    rutaReemplazado,
                    201,
                    {}
                );

                parametroReemplazado =
                    await obtenerParametroOrigen(
                        reemplazado._id
                    );

                verificarCandidato(
                    parametroReemplazado,
                    reemplazado
                );

                console.log(
                    "Parametro con reemplazo:",
                    String(parametroReemplazado._id)
                );

            }
        );

        // prueba 16: validar y activar segundo conjunto

        await probar(
            16,
            "validar y activar parametros con reemplazo",
            async () => {

                const id = parametroReemplazado._id;

                await solicitar(
                    "PATCH",
                    `/parametros/${id}/validar`,
                    200,
                    {
                        validadoPor: RESPONSABLE
                    }
                );

                const respuesta = await solicitar(
                    "PATCH",
                    `/parametros/${id}/activar`,
                    200,
                    {
                        activadoPor: RESPONSABLE
                    }
                );

                assert.equal(
                    respuesta.vinculacionRealizada,
                    true
                );

                assert.equal(
                    respuesta.totalVersionesActivas,
                    1
                );

                await verificarVinculacion(
                    reemplazado,
                    id
                );

            }
        );

        // prueba 17: comprobar persistencia definitiva

        await probar(
            17,
            "verificar persistencia de ambos conjuntos",
            async () => {

                const parametroA =
                    await verificarVinculacion(
                        normal,
                        parametroNormal._id
                    );

                const parametroB =
                    await verificarVinculacion(
                        reemplazado,
                        parametroReemplazado._id
                    );

                const totalParametros =
                    await ParametroControl.countDocuments({

                        analisisOrigenId: {

                            $in: [
                                normal._id,
                                reemplazado._id,
                                empate._id
                            ]

                        }

                    });

                assert.equal(totalParametros, 2);

                const totalValidas =
                    await Medicion.countDocuments({

                        analisisId: reemplazado._id,

                        estado: "valida"

                    });

                const totalExcluidas =
                    await Medicion.countDocuments({

                        analisisId: reemplazado._id,

                        estado: "excluida"

                    });

                assert.equal(totalValidas, 20);

                assert.equal(totalExcluidas, 1);

                const analisisEmpate =
                    await Analisis.findById(
                        empate._id
                    ).lean();

                assert.equal(
                    analisisEmpate.estado,
                    "requiere_revision_empate"
                );

                assert.equal(
                    analisisEmpate.parametrosUtilizados,
                    null
                );

                console.log("\nPARAMETROS OBJETIVO VIGENTES");

                console.table([

                    {
                        escenario: "Sin atipicos",
                        media: parametroA.media,
                        DE: parametroA.desviacionEstandar,
                        version: parametroA.version,
                        activo: parametroA.activo
                    },

                    {
                        escenario: "Con reemplazo",
                        media: parametroB.media,
                        DE: parametroB.desviacionEstandar,
                        version: parametroB.version,
                        activo: parametroB.activo
                    }

                ]);

            }
        );

    } catch (error) {

        console.error(
            "\nPRUEBAS INTERRUMPIDAS:",
            error.message
        );

        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();

        console.log(
            "\nConexion con MongoDB cerrada."
        );

        console.log(
            "\nRESUMEN FINAL H9.2.6"
        );

        console.log({

            baseDatos: BASE_DATOS,

            identificadorPrueba: IDENTIFICADOR,

            totalPruebas: TOTAL_PRUEBAS,

            pruebasExitosas,

            pruebasFallidas,

            pruebasNoEjecutadas:
                TOTAL_PRUEBAS -
                pruebasExitosas -
                pruebasFallidas,

            validacionesExitosas:
                pruebasExitosas === TOTAL_PRUEBAS &&
                pruebasFallidas === 0

        });

    }

}

ejecutarPruebas();
