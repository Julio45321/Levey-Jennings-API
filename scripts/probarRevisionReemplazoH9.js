const mongoose = require("mongoose");
const assert = require("node:assert/strict");

require("dotenv").config();

const Analisis = require("../models/analisis");
const Medicion = require("../models/medicion");

const BASE_DATOS = "westgard_integracion_test";
const API = "http://127.0.0.1:3000/api/control";

const IDENTIFICADOR_PRUEBA =
    new mongoose.Types.ObjectId().toString();

const { obtenerFechaLaboratorio } = require("../utils/fechasLaboratorio");
const TOTAL_PRUEBAS = 16;

let pruebasExitosas = 0;
let pruebasFallidas = 0;

// ejecutar y verificar una solicitud http

async function solicitar(
    metodo,
    ruta,
    estadoEsperado,
    cuerpo = null,
    encabezados = {}
) {
    const inicio = Date.now();
    console.log(`HTTP inicio: ${metodo} ${ruta}`);
    const respuesta = await fetch(`${API}${ruta}`, {
        signal: AbortSignal.timeout(120000),
        redirect: "error",
        method: metodo,
        headers: {
            "Content-Type": "application/json",
            ...encabezados
        },
        ...(cuerpo !== null
            ? { body: JSON.stringify(cuerpo) }
            : {})
    });

    const datos = await respuesta.json();
    console.log(`HTTP fin: ${metodo} ${ruta} | ${respuesta.status} | ${Date.now() - inicio} ms`);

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

// ejecutar las pruebas de revision y reemplazo

async function ejecutarPruebas() {

    let analisisId;
    let medicionId;
    let reemplazoId;

    const observaciones =
        "Investigacion ficticia de regresion H9.";

    const motivo =
        "Error de procesamiento simulado.";

    const autorizadoPor =
        "Responsable ficticio H9";

    const fechaReemplazo =
        obtenerFechaLaboratorio();

    const claveIdempotencia =
        `reemplazo-h9-${IDENTIFICADOR_PRUEBA}`;

    const cuerpoReemplazo = {
        fecha: fechaReemplazo,
        valor: 102
    };

    const encabezados = {
        "Idempotency-Key": claveIdempotencia
    };

    try {

        console.log(
            "\nINICIO DE PRUEBAS H9.2.4 Y H9.2.5\n"
        );

        // comprobar el modo de pruebas

        assert.equal(
            process.env.MODO_PRUEBAS,
            "true",
            "Debes activar MODO_PRUEBAS=true."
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

        // comprobar el servidor real antes de generar datos ficticios
        const estadoHttp = await fetch("http://127.0.0.1:3000/api/sistema/estado", {
            signal: AbortSignal.timeout(10000), cache: "no-store", redirect: "error"
        });
        assert.equal(estadoHttp.status, 200);
        const estado = await estadoHttp.json();
        assert.equal(estado.estado, "operativo");
        assert.equal(estado.modoPruebas, true);
        assert.equal(estado.baseDatos, BASE_DATOS);
        assert.equal(estado.mongoDBConectado, true);
        console.log("Identificador de prueba:", IDENTIFICADOR_PRUEBA);
        const identidad = {
            prueba: `Glucosa Revision H9 ${IDENTIFICADOR_PRUEBA}`,
            lote: "LOTE-FICTICIO-H9-REVISION",
            equipo: "Analizador ficticio H9"
        };
        const mediciones = Array.from({ length: 20 }, (_, i) => {
            const dia = new Date(`${fechaReemplazo}T12:00:00Z`);
            dia.setUTCDate(dia.getUTCDate() - 25 + i);
            return { fecha: dia.toISOString().slice(0, 10), valor: i === 19 ? 150 : i % 2 ? 101 : 99 };
        });
        const registro = await solicitar("POST", "/registrar-completo", 201, {
            ...identidad, niveles: [{ nombre: "Nivel 1", tipo: "normal", mediciones }]
        });
        assert.equal(registro.totalMedicionesGuardadas, 20);

        // prueba 1: recuperar el analisis pendiente

        await probar(
            1,
            "recuperar analisis pendiente de revision",
            async () => {

                const analisisEncontrados =
                    await Analisis.find({
                        prueba: {
                            $regex: IDENTIFICADOR_PRUEBA
                        },
                        estado: "pendiente_revision"
                    }).lean();

                assert.equal(
                    analisisEncontrados.length,
                    1,
                    "Debe existir un unico analisis pendiente."
                );

                const analisis =
                    analisisEncontrados[0];

                analisisId = String(analisis._id);

                const mediciones =
                    await Medicion.find({
                        analisisId
                    }).lean();

                assert.equal(mediciones.length, 20);

                const validas = mediciones.filter(
                    m => m.estado === "valida"
                );

                const pendientes = mediciones.filter(
                    m => m.estado === "pendiente_revision"
                );

                assert.equal(validas.length, 19);
                assert.equal(pendientes.length, 1);

                assert.equal(pendientes[0].valor, 150);

                medicionId = String(pendientes[0]._id);

                console.log("Analisis:", analisisId);
                console.log("Medicion sospechosa:", medicionId);
            }
        );

        const rutaRevision =
            `/revisar-medicion/${medicionId}`;

        const rutaReemplazo =
            `/agregar-reemplazo/${analisisId}`;

        const rutaReevaluacion =
            `/reevaluar-grubbs/${analisisId}`;

        // prueba 2: rechazar una decision incorrecta

        await probar(
            2,
            "rechazar decision incorrecta",
            async () => {

                await solicitar(
                    "PATCH",
                    rutaRevision,
                    400,
                    {
                        decision: "eliminar",
                        observaciones
                    }
                );
            }
        );

        // prueba 3: exigir observaciones

        await probar(
            3,
            "rechazar exclusion sin observaciones",
            async () => {

                await solicitar(
                    "PATCH",
                    rutaRevision,
                    400,
                    {
                        decision: "excluir",
                        motivo,
                        autorizadoPor
                    }
                );
            }
        );

        // prueba 4: exigir autorizacion

        await probar(
            4,
            "rechazar exclusion sin autorizacion",
            async () => {

                await solicitar(
                    "PATCH",
                    rutaRevision,
                    400,
                    {
                        decision: "excluir",
                        observaciones,
                        motivo
                    }
                );
            }
        );

        // prueba 5: excluir la medicion sospechosa

        await probar(
            5,
            "excluir correctamente el valor atipico",
            async () => {

                const respuesta = await solicitar(
                    "PATCH",
                    rutaRevision,
                    200,
                    {
                        decision: "excluir",
                        observaciones,
                        motivo,
                        autorizadoPor
                    }
                );

                assert.equal(
                    respuesta.medicion.estado,
                    "excluida"
                );
            }
        );

        // prueba 6: verificar la evidencia almacenada

        await probar(
            6,
            "verificar investigacion y exclusion",
            async () => {

                const medicion =
                    await Medicion.findById(
                        medicionId
                    ).lean();

                assert.equal(
                    medicion.estado,
                    "excluida"
                );

                assert.equal(
                    medicion.decisionRevision,
                    "excluir"
                );

                assert.equal(
                    medicion.investigacion.observaciones,
                    observaciones
                );

                assert.equal(
                    medicion.exclusion.motivo,
                    motivo
                );

                assert.equal(
                    medicion.exclusion.autorizadoPor,
                    autorizadoPor
                );

                assert.ok(
                    medicion.investigacion.fechaRevision
                );

                assert.ok(
                    medicion.exclusion.fechaExclusion
                );

                assert.equal(medicion.valor, 150);
            }
        );

        // prueba 7: impedir una segunda exclusion

        await probar(
            7,
            "impedir una segunda exclusion",
            async () => {

                await solicitar(
                    "PATCH",
                    rutaRevision,
                    409,
                    {
                        decision: "excluir",
                        observaciones,
                        motivo,
                        autorizadoPor
                    }
                );
            }
        );

        // prueba 8: verificar el estado del analisis

        await probar(
            8,
            "verificar estado requiere_reemplazo",
            async () => {

                const analisis =
                    await Analisis.findById(
                        analisisId
                    ).lean();

                assert.equal(
                    analisis.estado,
                    "requiere_reemplazo"
                );

                assert.equal(
                    analisis.totalMedicionesValidas,
                    19
                );

                assert.equal(analisis.media, null);

                assert.equal(
                    analisis.desviacionEstandar,
                    null
                );

                assert.equal(
                    analisis.coeficienteVariacion,
                    null
                );
            }
        );

        // prueba 9: impedir grubbs con 19 candidatas

        await probar(
            9,
            "rechazar reevaluacion con 19 mediciones",
            async () => {

                const respuesta = await solicitar(
                    "GET",
                    rutaReevaluacion,
                    409
                );

                assert.equal(
                    respuesta.totalCandidatas,
                    19
                );

                assert.equal(
                    respuesta.totalExcluidas,
                    1
                );
            }
        );

        // prueba 10: exigir clave de idempotencia

        await probar(
            10,
            "rechazar reemplazo sin clave de idempotencia",
            async () => {

                await solicitar(
                    "POST",
                    rutaReemplazo,
                    400,
                    cuerpoReemplazo
                );
            }
        );

        // prueba 11: registrar el reemplazo

        await probar(
            11,
            "registrar y evaluar medicion de reemplazo",
            async () => {

                const respuesta = await solicitar(
                    "POST",
                    rutaReemplazo,
                    201,
                    cuerpoReemplazo,
                    encabezados
                );

                reemplazoId =
                    String(respuesta.medicion._id);

                assert.equal(
                    respuesta.medicion.valor,
                    102
                );

                assert.equal(
                    respuesta.resumen.totalRegistradas,
                    21
                );

                assert.equal(
                    respuesta.resumen.totalValidas,
                    20
                );

                assert.equal(
                    respuesta.resumen.totalExcluidas,
                    1
                );

                assert.equal(
                    respuesta.resumen.totalPendientes,
                    0
                );

                assert.equal(
                    respuesta.resumen.estado,
                    "completo"
                );
            }
        );

        // prueba 12: verificar idempotencia

        await probar(
            12,
            "repetir reemplazo sin generar duplicados",
            async () => {

                const respuesta = await solicitar(
                    "POST",
                    rutaReemplazo,
                    200,
                    cuerpoReemplazo,
                    encabezados
                );

                assert.equal(
                    respuesta.codigo,
                    "SOLICITUD_REPETIDA"
                );

                assert.equal(
                    String(respuesta.medicion._id),
                    reemplazoId
                );

                const total =
                    await Medicion.countDocuments({
                        analisisId
                    });

                assert.equal(total, 21);
            }
        );

        // prueba 13: impedir reutilizar una clave

        await probar(
            13,
            "rechazar clave reutilizada con otro valor",
            async () => {

                const respuesta = await solicitar(
                    "POST",
                    rutaReemplazo,
                    409,
                    {
                        fecha: fechaReemplazo,
                        valor: 103
                    },
                    encabezados
                );

                assert.equal(
                    respuesta.codigo,
                    "CLAVE_IDEMPOTENCIA_EN_CONFLICTO"
                );
            }
        );

        // prueba 14: reevaluar grubbs

        await probar(
            14,
            "reevaluar grubbs sin valores atipicos",
            async () => {

                const respuesta = await solicitar(
                    "GET",
                    rutaReevaluacion,
                    200
                );

                assert.equal(
                    respuesta.totalRegistradas,
                    21
                );

                assert.equal(
                    respuesta.totalCandidatas,
                    20
                );

                assert.equal(
                    respuesta.totalExcluidas,
                    1
                );

                assert.equal(
                    respuesta.resultadoGrubbs.esAtipico,
                    false
                );

                assert.equal(
                    respuesta.resultadoGrubbs
                        .requiereRevisionEmpate,
                    false
                );
            }
        );

        // prueba 15: verificar persistencia definitiva

        await probar(
            15,
            "verificar las 21 mediciones almacenadas",
            async () => {

                const mediciones =
                    await Medicion.find({
                        analisisId
                    }).lean();

                assert.equal(mediciones.length, 21);

                const validas = mediciones.filter(
                    m => m.estado === "valida"
                );

                const excluidas = mediciones.filter(
                    m => m.estado === "excluida"
                );

                const pendientes = mediciones.filter(
                    m => m.estado === "pendiente_revision"
                );

                assert.equal(validas.length, 20);
                assert.equal(excluidas.length, 1);
                assert.equal(pendientes.length, 0);

                assert.equal(excluidas[0].valor, 150);

                assert.ok(
                    validas.every(m => m.valor !== 150)
                );

                assert.ok(
                    validas.some(
                        m => String(m._id) === reemplazoId
                    )
                );
            }
        );

        // prueba 16: verificar estadisticas definitivas

        await probar(
            16,
            "verificar estadisticas del analisis completo",
            async () => {

                const analisis =
                    await Analisis.findById(
                        analisisId
                    ).lean();

                const medicionesValidas =
                    await Medicion.find({
                        analisisId,
                        estado: "valida"
                    }).lean();

                const valores = medicionesValidas.map(
                    m => m.valor
                );

                const media = valores.reduce(
                    (suma, valor) => suma + valor,
                    0
                ) / valores.length;

                const desviacionEstandar = Math.sqrt(
                    valores.reduce(
                        (suma, valor) =>
                            suma + Math.pow(valor - media, 2),
                        0
                    ) / (valores.length - 1)
                );

                const coeficienteVariacion =
                    desviacionEstandar /
                    Math.abs(media) * 100;

                assert.equal(
                    analisis.estado,
                    "completo"
                );

                assert.equal(
                    analisis.totalMediciones,
                    21
                );

                assert.equal(
                    analisis.totalMedicionesValidas,
                    20
                );

                assert.equal(
                    analisis.mediciones.length,
                    20
                );

                assert.equal(
                    analisis.media,
                    Number(media.toFixed(4))
                );

                assert.equal(
                    analisis.desviacionEstandar,
                    Number(desviacionEstandar.toFixed(4))
                );

                assert.equal(
                    analisis.coeficienteVariacion,
                    Number(coeficienteVariacion.toFixed(4))
                );

                assert.equal(
                    analisis.analisisGrubbs.esAtipico,
                    false
                );

                console.log("\nESTADISTICAS DEFINITIVAS");

                console.log({
                    media: analisis.media,
                    desviacionEstandar:
                        analisis.desviacionEstandar,
                    coeficienteVariacion:
                        analisis.coeficienteVariacion,
                    totalRegistradas:
                        analisis.totalMediciones,
                    totalValidas:
                        analisis.totalMedicionesValidas,
                    estado: analisis.estado
                });
            }
        );

    } catch (error) {

        console.error(
            "\nPruebas interrumpidas:",
            error.message
        );

        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();

        console.log(
            "\nConexion con MongoDB cerrada."
        );

        console.log(
            "\nRESUMEN FINAL H9.2.4 Y H9.2.5"
        );

        console.log({
            baseDatos: BASE_DATOS,
            identificadorPrueba: IDENTIFICADOR_PRUEBA,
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