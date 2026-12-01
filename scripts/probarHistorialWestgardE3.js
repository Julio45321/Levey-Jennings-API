require("dotenv").config();

const assert = require("node:assert/strict");

const mongoose = require("mongoose");

const Medicion = require("../models/medicion");

const CorridaControl = require("../models/corridaControl");

const {

    obtenerParametrosVigentes

} = require("../utils/parametrosControl");

const {

    calcularZScoreDecimal

} = require("../utils/precisionEstadistica");

// crear los datos temporales de seguimiento
async function crearDatosTemporales({

    prueba,

    session

}) {

    // comprobar que exista una transaccion activa
    if (!session || !session.inTransaction()) {

        throw new Error(
            "Se requiere una transaccion activa."
        );
    }

    const lote = "LOTE-HISTORIAL-TEMPORAL";

    const equipo = "Analizador Temporal";

    const responsable = "Responsable de prueba";

    const coleccionParametros =
        mongoose.connection.db.collection(
            "parametrocontrols"
        );

    const parametrosPorNivel = [];

    const corridaIds = [];

    const medicionIds = [];

    // crear los parametros objetivos temporales
    for (let i = 1; i <= 2; i++) {

        const parametro = {

            _id: new mongoose.Types.ObjectId(),

            prueba,

            nivelControl: `Nivel ${i}`,

            lote,

            equipo,

            media: i * 100,

            desviacionEstandar: i * 2,

            version: 1,

            estado: "validado",

            activo: true,

            analisisOrigenId: null,

            fechaValidacion:
                new Date("2026-11-01T12:00:00Z"),

            validadoPor: responsable,

            fechaActivacion:
                new Date("2026-11-02T12:00:00Z"),

            activadoPor: responsable,

            fechaDesactivacion: null,

            desactivadoPor: null,

            createdAt: new Date(),

            updatedAt: new Date()

        };

        // insertar el parametro dentro de la transaccion
        await coleccionParametros.insertOne(

            parametro,

            { session }

        );

        // recuperar los parametros vigentes
        const parametrosVigentes =
            await obtenerParametrosVigentes({

                prueba,

                nivelControl: parametro.nivelControl,

                lote,

                equipo,

                session

            });

        parametrosPorNivel.push(
            parametrosVigentes
        );
    }

    // preparar los valores historicos
    const valoresHistoricos = [

        {
            fecha: "2026-11-22",
            valores: [102, 204]
        },

        {
            fecha: "2026-11-23",
            valores: [98, 196]
        },

        {
            fecha: "2026-11-24",
            valores: [104, 208]
        },

        {
            fecha: "2026-11-25",
            valores: [100, 200]
        }

    ];

    // crear las corridas historicas
    for (const registro of valoresHistoricos) {

        const corridaId =
            new mongoose.Types.ObjectId();

        const fecha =
            new Date(
                `${registro.fecha}T12:00:00Z`
            );

        const medicionesEvaluadas = [];

        // preparar las mediciones de cada nivel
        for (
            let i = 0;
            i < parametrosPorNivel.length;
            i++
        ) {

            const parametros =
                parametrosPorNivel[i];

            const medicionId =
                new mongoose.Types.ObjectId();

            const valor = registro.valores[i];

            const zScore =
                calcularZScoreDecimal(

                    valor,

                    parametros.media,

                    parametros.desviacionEstandar

                ).toNumber();

            // preparar el documento de la medicion
            const medicion = new Medicion({

                _id: medicionId,

                corridaId,

                prueba,

                nivelControl:
                    parametros.nivelControl,

                lote,

                equipo,

                fecha,

                valor,

                numeroMedicion: 1,

                ordenAnalitico: i + 1,

                tipoMedicion: "seguimiento",

                estado: "valida",

                parametrosUtilizados: {

                    parametroId:
                        parametros.parametroId,

                    version:
                        parametros.version,

                    media:
                        parametros.media,

                    desviacionEstandar:
                        parametros.desviacionEstandar

                },

                zScore,

                fechaEvaluacion: fecha,

                versionEvaluacion:
                    "1.0.0-prueba"

            });

            // guardar la medicion temporal
            await medicion.save({

                session

            });

            medicionIds.push(medicionId);

            // preparar la evidencia de la medicion
            medicionesEvaluadas.push({

                medicionId,

                corridaId,

                nivelControl:
                    parametros.nivelControl,

                lote,

                fecha,

                valor,

                parametroId:
                    parametros.parametroId,

                version:
                    parametros.version,

                mediaObjetivo:
                    parametros.media,

                desviacionEstandarObjetivo:
                    parametros.desviacionEstandar,

                zScore,

                esCorridaActual: true

            });
        }

        // preparar los parametros de la evaluacion
        const parametrosUtilizados =
            parametrosPorNivel.map(parametros => ({

                parametroId:
                    parametros.parametroId,

                nivelControl:
                    parametros.nivelControl,

                lote,

                version:
                    parametros.version,

                media:
                    parametros.media,

                desviacionEstandar:
                    parametros.desviacionEstandar,

                fechaValidacion:
                    parametros.fechaValidacion,

                validadoPor:
                    parametros.validadoPor,

                fechaActivacion:
                    parametros.fechaActivacion,

                activadoPor:
                    parametros.activadoPor

            }));

        // crear una evaluacion parcial ficticia
        const corrida = new CorridaControl({

            _id: corridaId,

            prueba,

            lote,

            equipo,

            fechaCorrida: fecha,

            tipoCorrida: "seguimiento",

            niveles: [

                {

                    nombre: "Nivel 1",

                    tipo: "bajo",

                    tipoMedicion: "seguimiento"

                },

                {

                    nombre: "Nivel 2",

                    tipo: "alto",

                    tipoMedicion: "seguimiento"

                }

            ],

            medicionesPorNivel: 1,

            N: 2,

            estado: "evaluacion_parcial",

            evaluacionWestgard: {

                fechaEvaluacion: fecha,

                estado: "evaluacion_parcial",

                evaluacionCompleta: false,

                versionEvaluacion:
                    "1.0.0-prueba",

                reglasConfiguradas: [

                    "1-3s",

                    "2-2s",

                    "R-4s",

                    "4-1s",

                    "10x"

                ],

                reglasEvaluadas: [

                    "1-2s",

                    "1-3s"

                ],

                reglasNoEvaluadas: [

                    "2-2s",

                    "R-4s",

                    "4-1s",

                    "10x"

                ],

                reglasPendientes: [

                    "2-2s",

                    "R-4s",

                    "4-1s",

                    "10x"

                ],

                reglasDetectadas: [],

                totalAlertas: 0,

                totalRechazos: 0,

                totalAdvertencias: 0,

                totalEvaluacionesPendientes: 4,

                parametrosUtilizados,

                medicionesEvaluadas,

                alertas: [],

                mensaje:
                    "Evaluacion parcial ficticia para pruebas de historial."

            }

        });

        // guardar la corrida temporal
        await corrida.save({

            session

        });

        corridaIds.push(corridaId);
    }

    // devolver los identificadores temporales
    return {

        prueba,

        lote,

        equipo,

        parametrosPorNivel,

        corridaIds,

        medicionIds

    };
}

// ejecutar la prueba de creacion temporal
async function ejecutarPrueba() {

    let session = null;

    let pruebaExitosa = false;

    const prueba =
        `PRUEBA-HISTORIAL-${new mongoose.Types.ObjectId()}`;

    try {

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

        assert.equal(

            mongoose.connection.name,

            "levey_jennings"

        );

        const coleccionParametros =
            mongoose.connection.db.collection(
                "parametrocontrols"
            );

        console.log(
            "\nCONEXION ESTABLECIDA CORRECTAMENTE\n"
        );

        // iniciar la transaccion
        session = await mongoose.startSession();

        session.startTransaction();

        // crear los documentos temporales
        const datos =
            await crearDatosTemporales({

                prueba,

                session

            });

        // consultar los documentos dentro de la transaccion
        const conteosTemporales = {

            parametros:

                await coleccionParametros.countDocuments(

                    { prueba },

                    { session }

                ),

            corridas:

                await CorridaControl.countDocuments({

                    prueba

                }).session(session),

            mediciones:

                await Medicion.countDocuments({

                    prueba

                }).session(session)

        };

        console.log(
            "\nDOCUMENTOS DENTRO DE LA TRANSACCION\n"
        );

        console.log(conteosTemporales);

        assert.deepEqual(

            conteosTemporales,

            {

                parametros: 2,

                corridas: 4,

                mediciones: 8

            }

        );

        // comprobar los identificadores recuperados
        assert.equal(
            datos.parametrosPorNivel.length,
            2
        );

        assert.equal(datos.corridaIds.length, 4);

        assert.equal(datos.medicionIds.length, 8);

        console.log(
            "\nCORRECTO: Documentos temporales creados."
        );

        // comprobar el aislamiento de los documentos
        const conteosFuera = {

            parametros:

                await coleccionParametros.countDocuments({

                    prueba

                }),

            corridas:

                await CorridaControl.countDocuments({

                    prueba

                }),

            mediciones:

                await Medicion.countDocuments({

                    prueba

                })

        };

        assert.deepEqual(

            conteosFuera,

            {

                parametros: 0,

                corridas: 0,

                mediciones: 0

            }

        );

        console.log(
            "CORRECTO: Documentos aislados de otras sesiones."
        );

        // cancelar la transaccion
        await session.abortTransaction();

        console.log(
            "Transaccion cancelada correctamente."
        );

        // comprobar que no queden documentos temporales
        const conteosFinales = {

            parametros:

                await coleccionParametros.countDocuments({

                    prueba

                }),

            corridas:

                await CorridaControl.countDocuments({

                    prueba

                }),

            mediciones:

                await Medicion.countDocuments({

                    prueba

                })

        };

        assert.deepEqual(

            conteosFinales,

            {

                parametros: 0,

                corridas: 0,

                mediciones: 0

            }

        );

        console.log(
            "\nDOCUMENTOS TEMPORALES RESTANTES\n"
        );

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

            console.error(error.message);
        }

        // cerrar la sesion
        try {

            if (session) {

                await session.endSession();
            }

        } finally {

            await mongoose.disconnect();
        }

        console.log(
            "\nRESUMEN DE CREACION TEMPORAL\n"
        );

        console.log({

            pruebaExitosa

        });
    }
}

// iniciar la prueba
ejecutarPrueba();