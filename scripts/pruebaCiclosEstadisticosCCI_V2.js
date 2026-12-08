
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const CicloEstadistico = require(
    "../models/cicloEstadistico"
);

const {
    generarIdentidadEstadistica
} = require("../utils/identidadEstadisticaCCI_V2");

// definir los identificadores de prueba

const ids = {
    departamento: "111111111111111111111111",
    analito: "222222222222222222222222",
    equipo: "333333333333333333333333",
    reactivoA: "444444444444444444444444",
    reactivoB: "555555555555555555555555",
    cicloA: "666666666666666666666666",
    cicloB: "777777777777777777777777",
    cicloC: "888888888888888888888888"
};

// definir los datos base de identidad

const identidadBase = {
    departamentoId: ids.departamento,
    analitoId: ids.analito,
    equipoId: ids.equipo,
    reactivoIds: [ids.reactivoA],
    loteControl: "LOTE-CONTROL-001",
    versionConfiguracion: 1,
    cicloEstadisticoId: ids.cicloA
};

// definir los datos base del modelo

const datosBase = {
    departamentoId: ids.departamento,
    analitoId: ids.analito,
    equipoId: ids.equipo,
    reactivoIds: [ids.reactivoA],
    loteControl: "LOTE-CONTROL-001",
    versionConfiguracion: 1,
    numeroCiclo: 1,
    motivoInicio: "inicio_control",
    creadoPor: "usuario-pruebas-cci-v2",
    fechaInicio: new Date(Date.now() - 60000)
};

// inicializar los contadores

let totalPruebas = 0;
let pruebasExitosas = 0;
let pruebasFallidas = 0;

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

// crear un ciclo independiente

function crearCiclo(cambios = {}) {

    return new CicloEstadistico({
        ...datosBase,
        ...cambios
    });
}

// ejecutar las pruebas funcionales

async function ejecutarPruebas() {

    console.log(
        "\nPRUEBAS DE CICLOS ESTADISTICOS CCI V2\n"
    );

    // bloque a: generacion de identidad

    console.log("BLOQUE A: IDENTIDAD ESTADISTICA\n");

    await probar("Generar una identidad valida", () => {

        const resultado =
            generarIdentidadEstadistica(identidadBase);

        assert.match(
            resultado.claveEstadistica,
            /^[a-f0-9]{64}$/
        );

        assert.equal(resultado.esquema, "cci-v2-2");
    });

    await probar("Mantener una identidad determinista", () => {

        const a =
            generarIdentidadEstadistica(identidadBase);

        const b =
            generarIdentidadEstadistica(identidadBase);

        assert.equal(
            a.claveEstadistica,
            b.claveEstadistica
        );
    });

    await probar("Cambiar la identidad al cambiar de reactivo", () => {

        const a =
            generarIdentidadEstadistica(identidadBase);

        const b = generarIdentidadEstadistica({
            ...identidadBase,
            reactivoIds: [ids.reactivoB]
        });

        assert.notEqual(
            a.claveEstadistica,
            b.claveEstadistica
        );
    });

    await probar("Cambiar la identidad al cambiar de ciclo", () => {

        const a =
            generarIdentidadEstadistica(identidadBase);

        const b = generarIdentidadEstadistica({
            ...identidadBase,
            cicloEstadisticoId: ids.cicloB
        });

        assert.notEqual(
            a.claveEstadistica,
            b.claveEstadistica
        );
    });

    await probar("Regresar a un reactivo anterior sin reutilizar identidad", () => {

        const cicloA =
            generarIdentidadEstadistica(identidadBase);

        const cicloB = generarIdentidadEstadistica({
            ...identidadBase,
            reactivoIds: [ids.reactivoB],
            cicloEstadisticoId: ids.cicloB
        });

        const cicloC = generarIdentidadEstadistica({
            ...identidadBase,
            cicloEstadisticoId: ids.cicloC
        });

        const claves = new Set([
            cicloA.claveEstadistica,
            cicloB.claveEstadistica,
            cicloC.claveEstadistica
        ]);

        assert.equal(claves.size, 3);
    });

    await probar("Mantener independencia del orden de reactivos", () => {

        const a = generarIdentidadEstadistica({
            ...identidadBase,
            reactivoIds: [
                ids.reactivoA,
                ids.reactivoB
            ]
        });

        const b = generarIdentidadEstadistica({
            ...identidadBase,
            reactivoIds: [
                ids.reactivoB,
                ids.reactivoA
            ]
        });

        assert.equal(
            a.claveEstadistica,
            b.claveEstadistica
        );
    });

    await probar("Rechazar un ciclo sin identificador", () => {

        assert.throws(() => {

            generarIdentidadEstadistica({
                ...identidadBase,
                cicloEstadisticoId: undefined
            });

        }, /cicloEstadisticoId/);
    });

    await probar("Rechazar un identificador de ciclo invalido", () => {

        assert.throws(() => {

            generarIdentidadEstadistica({
                ...identidadBase,
                cicloEstadisticoId: "incorrecto"
            });

        }, /cicloEstadisticoId/);
    });

    await probar("Rechazar reactivos duplicados", () => {

        assert.throws(() => {

            generarIdentidadEstadistica({
                ...identidadBase,
                reactivoIds: [
                    ids.reactivoA,
                    ids.reactivoA
                ]
            });

        }, /duplicados/);
    });

    await probar("Rechazar arreglos incompletos", () => {

        assert.throws(() => {

            generarIdentidadEstadistica({
                ...identidadBase,
                reactivoIds: [
                    ids.reactivoA,
                    ,
                    ids.reactivoB
                ]
            });

        }, /reactivoId/);
    });

    await probar("Cambiar identidad al cambiar lote de control", () => {

        const a =
            generarIdentidadEstadistica(identidadBase);

        const b = generarIdentidadEstadistica({
            ...identidadBase,
            loteControl: "LOTE-CONTROL-002"
        });

        assert.notEqual(
            a.claveEstadistica,
            b.claveEstadistica
        );
    });

    await probar("Cambiar identidad al cambiar configuracion", () => {

        const a =
            generarIdentidadEstadistica(identidadBase);

        const b = generarIdentidadEstadistica({
            ...identidadBase,
            versionConfiguracion: 2
        });

        assert.notEqual(
            a.claveEstadistica,
            b.claveEstadistica
        );
    });

    // bloque b: validacion del modelo

    console.log("\nBLOQUE B: MODELO DE CICLOS\n");

    await probar("Crear un primer ciclo valido", async () => {

        const ciclo = crearCiclo();

        await ciclo.validate();

        assert.equal(ciclo.numeroCiclo, 1);
        assert.equal(ciclo.activo, true);

        assert.match(
            ciclo.claveEstadistica,
            /^[a-f0-9]{64}$/
        );
    });

    await probar("Rechazar una clave estadistica incorrecta", async () => {

        const ciclo = crearCiclo({
            claveEstadistica: "a".repeat(64)
        });

        await assert.rejects(
            ciclo.validate(),
            /claveEstadistica/
        );
    });

    await probar("Rechazar un primer ciclo con ciclo anterior", async () => {

        const ciclo = crearCiclo({
            cicloAnteriorId: ids.cicloA
        });

        await assert.rejects(
            ciclo.validate(),
            /cicloAnteriorId/
        );
    });

    await probar("Crear un segundo ciclo valido", async () => {

        const ciclo = crearCiclo({
            numeroCiclo: 2,
            cicloAnteriorId: ids.cicloA,
            motivoInicio: "cambio_reactivo",
            reactivoIds: [ids.reactivoB]
        });

        await ciclo.validate();

        assert.equal(ciclo.numeroCiclo, 2);

        assert.equal(
            String(ciclo.cicloAnteriorId),
            ids.cicloA
        );
    });

    await probar("Rechazar un segundo ciclo sin ciclo anterior", async () => {

        const ciclo = crearCiclo({
            numeroCiclo: 2,
            motivoInicio: "cambio_reactivo"
        });

        await assert.rejects(
            ciclo.validate(),
            /cicloAnteriorId/
        );
    });

    await probar("Rechazar un ciclo que se referencia a si mismo", async () => {

        const ciclo = crearCiclo({
            numeroCiclo: 2,
            motivoInicio: "cambio_reactivo"
        });

        ciclo.cicloAnteriorId = ciclo._id;

        await assert.rejects(
            ciclo.validate(),
            /cicloAnteriorId/
        );
    });

    await probar("Cerrar un ciclo correctamente", async () => {

        const ciclo = crearCiclo({
            activo: false,
            fechaCierre: new Date(),
            cerradoPor: "usuario-pruebas-cci-v2"
        });

        await ciclo.validate();

        assert.equal(ciclo.activo, false);
        assert.ok(ciclo.fechaCierre);
    });

    await probar("Rechazar un ciclo cerrado sin responsable", async () => {

        const ciclo = crearCiclo({
            activo: false,
            fechaCierre: new Date()
        });

        await assert.rejects(
            ciclo.validate(),
            /cerradoPor/
        );
    });

    await probar("Rechazar un ciclo cerrado sin fecha", async () => {

        const ciclo = crearCiclo({
            activo: false,
            cerradoPor: "usuario-pruebas-cci-v2"
        });

        await assert.rejects(
            ciclo.validate(),
            /fechaCierre/
        );
    });

    await probar("Rechazar datos de cierre en un ciclo activo", async () => {

        const ciclo = crearCiclo({
            activo: true,
            fechaCierre: new Date(),
            cerradoPor: "usuario-pruebas-cci-v2"
        });

        await assert.rejects(
            ciclo.validate(),
            /activo/
        );
    });

    await probar("Rechazar una fecha de cierre anterior al inicio", async () => {

        const ciclo = crearCiclo({
            activo: false,
            fechaCierre: new Date(Date.now() - 120000),
            cerradoPor: "usuario-pruebas-cci-v2"
        });

        await assert.rejects(
            ciclo.validate(),
            /fechaCierre/
        );
    });

    await probar("Verificar la definicion del indice de ciclo activo unico", () => {

        const indice = CicloEstadistico.schema
            .indexes()
            .find(([, opciones]) =>
                opciones.name === "cci_v2_ciclo_activo_unico"
            );

        assert.ok(indice);
        assert.equal(indice[0].analitoId, 1);
        assert.equal(indice[1].unique, true);

        assert.deepEqual(
            indice[1].partialFilterExpression,
            { activo: true }
        );
    });

    // mostrar el resumen de resultados

    console.log("\n====================================");
    console.log("RESUMEN FINAL");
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
        conexionMongoDB: mongoose.connection.readyState,
        persistenciaRealizada: false
    });

    if (pruebasFallidas > 0) {
        process.exitCode = 1;
    }
}

// iniciar las pruebas

ejecutarPruebas().catch(error => {

    console.error(
        "Error general:",
        error.message
    );

    process.exitCode = 1;
});
