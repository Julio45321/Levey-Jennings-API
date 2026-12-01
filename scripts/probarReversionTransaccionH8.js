const mongoose = require("mongoose");
const assert = require("node:assert/strict");

require("dotenv").config();

const CorridaControl = require("../models/corridaControl");
const Medicion = require("../models/medicion");

async function probarReversion() {

    let session = null;

    try {

        // verificar el modo de pruebas

        assert.equal(process.env.MODO_PRUEBAS, "true");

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

        // generar identificadores exclusivos para la prueba

        const corridaId = new mongoose.Types.ObjectId();

        const medicionId = new mongoose.Types.ObjectId();

        const identificacion = {
            prueba: `Glucosa Reversion H8 ${corridaId}`,
            lote: "LOTE-H8-REVERSION",
            equipo: "Analizador Temporal"
        };

        const fechaCorrida =
            new Date("2026-11-26T12:00:00.000Z");

        // comprobar que los registros no existan

        assert.equal(
            await CorridaControl.countDocuments({
                _id: corridaId
            }),
            0
        );

        assert.equal(
            await Medicion.countDocuments({
                corridaId
            }),
            0
        );

        // iniciar la transaccion

        session = await mongoose.startSession();

        session.startTransaction();

        let errorIntencionalDetectado = false;

        let transaccionRevertida = false;

        let corridasDentroTransaccion = 0;

        let medicionesDentroTransaccion = 0;

        try {

            // insertar una corrida dentro de la transaccion

            await CorridaControl.create(
                [
                    {
                        _id: corridaId,

                        ...identificacion,

                        fechaCorrida,

                        niveles: [
                            {
                                nombre: "Nivel 1",
                                tipo: "normal",
                                tipoMedicion: "inicial"
                            }
                        ],

                        tipoCorrida: "inicial",

                        medicionesPorNivel: 1,

                        N: 1,

                        estado: "registrada"
                    }
                ],
                { session }
            );

            console.log(
                "Corrida insertada dentro de la transaccion."
            );

            // insertar una medicion dentro de la transaccion

            await Medicion.create(
                [
                    {
                        _id: medicionId,

                        ...identificacion,

                        nivelControl: "Nivel 1",

                        valor: 101,

                        fecha: fechaCorrida,

                        corridaId,

                        numeroMedicion: 1,

                        ordenAnalitico: 1,

                        tipoMedicion: "inicial",

                        estado: "valida"
                    }
                ],
                { session }
            );

            console.log(
                "Medicion insertada dentro de la transaccion."
            );

            // verificar que ambas inserciones existan

            corridasDentroTransaccion =
                await CorridaControl.countDocuments({
                    _id: corridaId
                }).session(session);

            medicionesDentroTransaccion =
                await Medicion.countDocuments({
                    corridaId
                }).session(session);

            assert.equal(corridasDentroTransaccion, 1);

            assert.equal(medicionesDentroTransaccion, 1);

            console.log(
                "Ambas inserciones verificadas correctamente."
            );

            // provocar un error intencional

            throw new Error("ERROR_INTENCIONAL_H8");

        } catch (error) {

            if (session.inTransaction()) {

                await session.abortTransaction();

                transaccionRevertida = true;

            }

            if (error.message !== "ERROR_INTENCIONAL_H8") {

                throw error;

            }

            errorIntencionalDetectado = true;

            console.log("Error intencional detectado.");

            console.log("Transaccion revertida correctamente.");

        }

        // consultar los registros fuera de la transaccion

        const corridasPersistidas =
            await CorridaControl.countDocuments({
                _id: corridaId
            });

        const medicionesPersistidas =
            await Medicion.countDocuments({
                corridaId
            });

        // verificar que no existan registros residuales

        assert.equal(corridasPersistidas, 0);

        assert.equal(medicionesPersistidas, 0);

        assert.equal(errorIntencionalDetectado, true);

        assert.equal(transaccionRevertida, true);

        console.log("\nRESUMEN FINAL H8.9.2");

        console.log({
            baseDatos: mongoose.connection.name,
            corridasDentroTransaccion,
            medicionesDentroTransaccion,
            errorIntencionalDetectado,
            transaccionRevertida,
            corridasPersistidas,
            medicionesPersistidas,
            registrosResiduales: 0,
            validacionesExitosas: true
        });

    } catch (error) {

        console.error(
            "ERROR DE VALIDACION:",
            error.message
        );

        process.exitCode = 1;

    } finally {

        if (session) {

            if (session.inTransaction()) {

                await session.abortTransaction();

            }

            await session.endSession();

        }

        await mongoose.disconnect();

        console.log("Conexion con MongoDB cerrada.");

    }

}

probarReversion();