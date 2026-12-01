const mongoose = require("mongoose");
const assert = require("node:assert/strict");

require("dotenv").config();

const CorridaControl = require("../models/corridaControl");
const Medicion = require("../models/medicion");

async function verificarPersistencia() {

    try {

        // verificar que el modo de pruebas este activo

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

        // definir los resultados esperados

        const escenarios = [
            {
                prueba: "Glucosa Prueba H8 Inicial",
                tipoCorrida: "inicial",
                estado: "registrada",
                mediciones: 1,
                iniciales: 1,
                seguimiento: 0,
                alertas: 0,
                rechazos: 0,
                advertencias: 0
            },
            {
                prueba: "Glucosa Prueba H8 Dos Niveles",
                tipoCorrida: "inicial",
                estado: "registrada",
                mediciones: 2,
                iniciales: 2,
                seguimiento: 0,
                alertas: 0,
                rechazos: 0,
                advertencias: 0
            },
            {
                prueba: "Glucosa H8 Sin Alertas",
                tipoCorrida: "seguimiento",
                estado: "evaluacion_parcial",
                mediciones: 2,
                iniciales: 0,
                seguimiento: 2,
                alertas: 0,
                rechazos: 0,
                advertencias: 0
            },
            {
                prueba: "Glucosa H8 Advertencia",
                tipoCorrida: "seguimiento",
                estado: "advertencia",
                mediciones: 2,
                iniciales: 0,
                seguimiento: 2,
                alertas: 1,
                rechazos: 0,
                advertencias: 1
            },
            {
                prueba: "Glucosa H8 Rechazo",
                tipoCorrida: "seguimiento",
                estado: "rechazada",
                mediciones: 2,
                iniciales: 0,
                seguimiento: 2,
                alertas: 2,
                rechazos: 1,
                advertencias: 1
            },
            {
                prueba: "Glucosa H8 Mixta",
                tipoCorrida: "mixta",
                estado: "evaluacion_parcial",
                mediciones: 2,
                iniciales: 1,
                seguimiento: 1,
                alertas: 0,
                rechazos: 0,
                advertencias: 0
            }
        ];

        let corridasVerificadas = 0;
        let medicionesVerificadas = 0;
        let medicionesIniciales = 0;
        let medicionesSeguimiento = 0;
        let alertasVerificadas = 0;
        let rechazosVerificados = 0;
        let advertenciasVerificadas = 0;

        // verificar cada escenario registrado desde postman

        for (const escenario of escenarios) {

            const filtro = {
                prueba: escenario.prueba,
                equipo: "Analizador Temporal"
            };

            const corridas = await CorridaControl.find(
                filtro
            ).lean();

            // comprobar que no existan corridas duplicadas

            assert.equal(
                corridas.length,
                1,
                `cantidad incorrecta de corridas: ${escenario.prueba}`
            );

            const corrida = corridas[0];

            assert.equal(
                corrida.tipoCorrida,
                escenario.tipoCorrida
            );

            assert.equal(
                corrida.estado,
                escenario.estado
            );

            const mediciones = await Medicion.find(
                filtro
            ).lean();

            // comprobar que no existan mediciones adicionales

            assert.equal(
                mediciones.length,
                escenario.mediciones
            );

            const iniciales = mediciones.filter(
                m => m.tipoMedicion === "inicial"
            );

            const seguimiento = mediciones.filter(
                m => m.tipoMedicion === "seguimiento"
            );

            assert.equal(
                iniciales.length,
                escenario.iniciales
            );

            assert.equal(
                seguimiento.length,
                escenario.seguimiento
            );

            // verificar la relacion entre corrida y mediciones

            for (const medicion of mediciones) {

                assert.equal(
                    String(medicion.corridaId),
                    String(corrida._id)
                );

            }

            // verificar las mediciones iniciales

            for (const medicion of iniciales) {

                assert.equal(
                    medicion.parametrosUtilizados,
                    null
                );

                assert.equal(medicion.zScore, null);

            }

            // verificar las mediciones de seguimiento

            for (const medicion of seguimiento) {

                assert.ok(
                    medicion.parametrosUtilizados
                );

                assert.ok(
                    medicion.parametrosUtilizados.parametroId
                );

                assert.ok(
                    Number.isFinite(medicion.zScore)
                );

                assert.ok(medicion.fechaEvaluacion);

                assert.ok(medicion.versionEvaluacion);

            }

            // verificar las alertas almacenadas

            const evaluacion = corrida.evaluacionWestgard;

            const alertas = evaluacion?.alertas || [];

            assert.equal(
                alertas.length,
                escenario.alertas
            );

            assert.equal(
                evaluacion?.totalRechazos || 0,
                escenario.rechazos
            );

            assert.equal(
                evaluacion?.totalAdvertencias || 0,
                escenario.advertencias
            );

            for (const alerta of alertas) {

                assert.ok(alerta.regla);
                assert.ok(alerta.tipo);
                assert.ok(alerta.mensaje);
                assert.ok(alerta.origen);
                assert.ok(alerta.alcance);
                assert.ok(alerta.evidencia);

                assert.ok(
                    Object.keys(alerta.evidencia).length > 0
                );

            }

            corridasVerificadas++;
            medicionesVerificadas += mediciones.length;
            medicionesIniciales += iniciales.length;
            medicionesSeguimiento += seguimiento.length;
            alertasVerificadas += alertas.length;
            rechazosVerificados += escenario.rechazos;
            advertenciasVerificadas += escenario.advertencias;

            console.log(
                "PRUEBA SUPERADA:",
                escenario.prueba
            );

        }

        // comprobar los totales generales

        assert.equal(corridasVerificadas, 6);
        assert.equal(medicionesVerificadas, 11);
        assert.equal(medicionesIniciales, 4);
        assert.equal(medicionesSeguimiento, 7);
        assert.equal(alertasVerificadas, 3);
        assert.equal(rechazosVerificados, 1);
        assert.equal(advertenciasVerificadas, 2);

        console.log("\nRESUMEN FINAL H8.9.1");

        console.log({
            baseDatos: mongoose.connection.name,
            corridasVerificadas,
            medicionesVerificadas,
            medicionesIniciales,
            medicionesSeguimiento,
            alertasVerificadas,
            rechazosVerificados,
            advertenciasVerificadas,
            corridasDuplicadas: 0,
            medicionesAdicionales: 0,
            registrosInsertados: 0,
            registrosModificados: 0,
            registrosEliminados: 0,
            validacionesExitosas: true
        });

    } catch (error) {

        console.error(
            "ERROR DE VALIDACION:",
            error.message
        );

        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();

        console.log("Conexion con MongoDB cerrada.");

    }

}

verificarPersistencia();