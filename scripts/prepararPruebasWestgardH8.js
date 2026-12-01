const mongoose = require("mongoose");
const assert = require("node:assert/strict");

require("dotenv").config();

const ParametroControl = require("../models/parametroControl");

async function prepararPruebas() {

    try {

        // conectar exclusivamente a la base de pruebas

        await mongoose.connect(
            process.env.MONGODB_URI,
            {
                dbName: "westgard_integracion_test",
                autoIndex: false,
                autoCreate: false
            }
        );

        assert.equal(
            mongoose.connection.name,
            "westgard_integracion_test"
        );

        // definir los escenarios de prueba

        const escenarios = [
            {
                prueba: "Glucosa H8 Sin Alertas",
                niveles: [1, 2]
            },
            {
                prueba: "Glucosa H8 Advertencia",
                niveles: [1, 2]
            },
            {
                prueba: "Glucosa H8 Rechazo",
                niveles: [1, 2]
            },
            {
                prueba: "Glucosa H8 Mixta",
                niveles: [1]
            }
        ];

        let insertados = 0;
        let existentes = 0;

        // preparar los parametros objetivo ficticios

        for (const escenario of escenarios) {

            for (const numero of escenario.niveles) {

                const identificacion = {
                    prueba: escenario.prueba,
                    nivelControl: `Nivel ${numero}`,
                    lote: "LOTE-H8-WESTGARD",
                    equipo: "Analizador Temporal"
                };

                const parametro =
                    await ParametroControl.findOne(
                        identificacion
                    ).lean();

                if (parametro) {

                    assert.equal(parametro.media, numero * 100);

                    assert.equal(
                        parametro.desviacionEstandar,
                        numero * 2
                    );

                    assert.equal(parametro.estado, "validado");
                    assert.equal(parametro.activo, true);
                    assert.equal(parametro.version, 1);

                    existentes++;

                    continue;

                }

                await ParametroControl.create({

                    ...identificacion,

                    media: numero * 100,

                    desviacionEstandar: numero * 2,

                    version: 1,

                    estado: "validado",

                    activo: true,

                    fechaValidacion:
                        new Date("2026-11-01T12:00:00.000Z"),

                    validadoPor:
                        "Usuario ficticio H8",

                    fechaActivacion:
                        new Date("2026-11-02T12:00:00.000Z"),

                    activadoPor:
                        "Usuario ficticio H8"

                });

                insertados++;

                console.log(
                    "PARAMETRO REGISTRADO:",
                    escenario.prueba,
                    identificacion.nivelControl
                );

            }

        }

        // comprobar el total de parametros preparados

        assert.equal(insertados + existentes, 7);

        console.log("\nRESUMEN FINAL");

        console.log({
            baseDatos: mongoose.connection.name,
            escenariosPreparados: escenarios.length,
            parametrosInsertados: insertados,
            parametrosExistentes: existentes,
            totalParametros: insertados + existentes,
            registrosModificados: 0,
            registrosEliminados: 0,
            preparacionExitosa: true
        });

    } catch (error) {

        console.error("ERROR:", error.message);

        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();

        console.log("Conexion con MongoDB cerrada.");

    }

}

prepararPruebas();