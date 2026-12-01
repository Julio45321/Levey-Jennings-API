require("dotenv").config();

const assert = require("node:assert/strict");

const mongoose = require("mongoose");

const Medicion = require("../models/medicion");

const CorridaControl = require("../models/corridaControl");

// ejecutar la comprobacion de transacciones
async function probarTransaccion() {

    let session = null;

    let pruebaExitosa = false;

    const identificador =
        new mongoose.Types.ObjectId();

    const prueba =
        `PRUEBA-TEMPORAL-WESTGARD-${identificador}`;

    try {

        // recuperar la cadena de conexion
        const uri =
            process.env.MONGODB_URI ||
            process.env.MONGO_URI;

        if (!uri) {

            throw new Error(
                "No se encontro la cadena de conexion."
            );
        }

        // conectar con mongodb
        await mongoose.connect(uri, {

            autoIndex: false,

            autoCreate: false

        });

        // comprobar la base de datos
        assert.equal(

            mongoose.connection.name,

            "levey_jennings"

        );

        console.log(
            "\nCONEXION ESTABLECIDA CORRECTAMENTE\n"
        );

        // recuperar los conteos iniciales
        const conteosIniciales = {

            mediciones:
                await Medicion.countDocuments(),

            corridas:
                await CorridaControl.countDocuments(),

            parametros:
                await mongoose.connection.db
                    .collection("parametrocontrols")
                    .countDocuments()

        };

        console.log("ESTADO INICIAL");

        console.log(conteosIniciales);

        // comprobar que no exista la prueba temporal
        assert.equal(

            await CorridaControl.countDocuments({

                prueba

            }),

            0

        );

        // iniciar una sesion
        session = await mongoose.startSession();

        // iniciar la transaccion
        session.startTransaction();

        console.log(
            "\nTransaccion iniciada correctamente."
        );

        // crear una corrida temporal
        const corrida = new CorridaControl({

            prueba,

            lote: "LOTE-TEMPORAL-WESTGARD",

            equipo: "Analizador Temporal",

            fechaCorrida:
                new Date("2026-11-25T12:00:00Z"),

            tipoCorrida: "seguimiento",

            niveles: [

                {

                    nombre: "Nivel 1",

                    tipo: "normal",

                    tipoMedicion: "seguimiento"

                }

            ],

            medicionesPorNivel: 1,

            N: 1,

            estado: "pendiente_evaluacion"

        });

        // guardar exclusivamente dentro de la transaccion
        await corrida.save({

            session

        });

        console.log(
            "Corrida temporal creada correctamente."
        );

        // consultar la corrida dentro de la transaccion
        const corridaDentro =
            await CorridaControl.findById(

                corrida._id

            )
                .session(session)
                .lean()
                .exec();

        assert.ok(corridaDentro);

        assert.equal(

            corridaDentro.prueba,

            prueba

        );

        console.log(
            "CORRECTO: La corrida es visible dentro de la transaccion."
        );

        // consultar la corrida fuera de la transaccion
        const corridaFuera =
            await CorridaControl.findById(

                corrida._id

            )
                .lean()
                .exec();

        assert.equal(corridaFuera, null);

        console.log(
            "CORRECTO: La corrida no es visible fuera de la transaccion."
        );

        // cancelar la transaccion
        await session.abortTransaction();

        console.log(
            "Transaccion cancelada correctamente."
        );

        // comprobar que la corrida temporal no exista
        const corridaFinal =
            await CorridaControl.findById(

                corrida._id

            )
                .lean()
                .exec();

        assert.equal(corridaFinal, null);

        console.log(
            "CORRECTO: No quedo almacenada la corrida temporal."
        );

        // recuperar los conteos finales
        const conteosFinales = {

            mediciones:
                await Medicion.countDocuments(),

            corridas:
                await CorridaControl.countDocuments(),

            parametros:
                await mongoose.connection.db
                    .collection("parametrocontrols")
                    .countDocuments()

        };

        // comprobar que los conteos permanezcan iguales
        assert.deepEqual(

            conteosFinales,

            conteosIniciales

        );

        console.log("\nESTADO FINAL");

        console.log(conteosFinales);

        pruebaExitosa = true;

    } catch (error) {

        console.error(

            "\nERROR:",

            error.message

        );

        process.exitCode = 1;

    } finally {

        // cancelar cualquier transaccion pendiente
        try {

            if (
                session &&
                session.inTransaction()
            ) {

                await session.abortTransaction();
            }

        } catch (error) {

            pruebaExitosa = false;

            process.exitCode = 1;

            console.error(

                "Error al cancelar la transaccion:",

                error.message

            );
        }

        // finalizar la sesion
        try {

            if (session) {

                await session.endSession();
            }

        } finally {

            // cerrar la conexion
            await mongoose.disconnect();
        }

        console.log(
            "\nConexion con MongoDB cerrada."
        );

        // mostrar el resultado
        console.log(
            "\nRESUMEN DE AISLAMIENTO TRANSACCIONAL\n"
        );

        console.log({

            pruebaExitosa

        });
    }
}

// iniciar la comprobacion
probarTransaccion();