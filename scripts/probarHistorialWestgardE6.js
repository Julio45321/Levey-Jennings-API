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

const {
    recuperarHistorialMultinivelWestgard,
    obtenerCronologiaCorridasWestgard,
    verificarContinuidadMultinivelWestgard,
    prepararHistorialCombinadoWestgard,
    prepararMedicionesActualesWestgard,
    integrarHistorialesWestgard
} = require("../utils/historialWestgard");


// definir la fecha de la corrida actual

const FECHA_ACTUAL = "2026-11-26";


// crear los identificadores temporales

function crearId() {

    return new mongoose.Types.ObjectId();

}


// crear una fecha normalizada

function crearFecha(fecha) {

    return new Date(`${fecha}T12:00:00Z`);

}


// crear un escenario temporal de seguimiento

async function crearEscenarioTemporal({

    prueba,

    session

}) {

    assert.ok(session);

    assert.equal(session.inTransaction(), true);

    const lote = "LOTE-TEMPORAL-E6";

    const equipo = "Analizador Temporal E6";

    const responsable = "Responsable de prueba E6";

    const coleccionParametros =
        mongoose.connection.db.collection(
            "parametrocontrols"
        );

    const coleccionCorridas =
        mongoose.connection.db.collection(
            "corridasControl"
        );

    const coleccionMediciones =
        mongoose.connection.db.collection(
            "mediciones"
        );

    const parametrosPorNivel = [];

    const corridas = [];

    const mediciones = [];


    // crear los parametros objetivos temporales

    for (let i = 1; i <= 2; i++) {

        const parametro = {

            _id: crearId(),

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
                crearFecha("2026-11-01"),

            validadoPor: responsable,

            fechaActivacion:
                crearFecha("2026-11-02"),

            activadoPor: responsable,

            fechaDesactivacion: null,

            desactivadoPor: null,

            createdAt: new Date(),

            updatedAt: new Date()

        };

        await coleccionParametros.insertOne(

            parametro,

            { session }

        );

        const parametrosVigentes =
            await obtenerParametrosVigentes({

                prueba,

                nivelControl:
                    parametro.nivelControl,

                lote,

                equipo,

                session

            });

        parametrosPorNivel.push(
            parametrosVigentes
        );

    }


    // preparar los valores historicos

    const registros = [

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


    // construir las corridas y mediciones temporales

    for (const registro of registros) {

        const corridaId = crearId();

        const fecha = crearFecha(
            registro.fecha
        );

        const corrida = {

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

                estado: "evaluacion_parcial",

                evaluacionCompleta: false,

                fechaEvaluacion: fecha,

                versionEvaluacion: "1.0.0-prueba"

            },

            createdAt: new Date(),

            updatedAt: new Date()

        };

        corridas.push(corrida);


        // construir las mediciones de cada nivel

        for (
            let i = 0;
            i < parametrosPorNivel.length;
            i++
        ) {

            const parametros =
                parametrosPorNivel[i];

            const valor =
                registro.valores[i];

            const zScore =
                calcularZScoreDecimal(

                    valor,

                    parametros.media,

                    parametros.desviacionEstandar

                ).toNumber();

            mediciones.push({

                _id: crearId(),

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
                        new mongoose.Types.ObjectId(
                            parametros.parametroId
                        ),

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
                    "1.0.0-prueba",

                createdAt: new Date(),

                updatedAt: new Date()

            });

        }

    }


    // insertar las corridas temporales

    await coleccionCorridas.insertMany(

        corridas,

        { session }

    );


    // insertar las mediciones temporales

    await coleccionMediciones.insertMany(

        mediciones,

        { session }

    );


    // devolver los datos del escenario

    return {

        prueba,

        lote,

        equipo,

        parametrosPorNivel,

        corridas,

        mediciones,

        coleccionParametros,

        coleccionCorridas,

        coleccionMediciones

    };

}



// recuperar los historiales desde mongodb

async function recuperarHistorial({

    datos,

    session

}) {

    return await recuperarHistorialMultinivelWestgard({

        parametrosPorNivel:
            datos.parametrosPorNivel,

        fechaCorrida: FECHA_ACTUAL,

        session

    });

}



// recuperar la cronologia y verificar la continuidad

async function prepararContinuidad({

    datos,

    session

}) {

    const historialMultinivel =
        await recuperarHistorial({

            datos,

            session

        });

    const cronologia =
        await obtenerCronologiaCorridasWestgard({

            historialMultinivel,

            session

        });

    const continuidadMultinivel =
        verificarContinuidadMultinivelWestgard({

            historialMultinivel,

            cronologia

        });

    const historialCombinado =
        prepararHistorialCombinadoWestgard({

            continuidadMultinivel,

            cronologia

        });

    return {

        historialMultinivel,

        cronologia,

        continuidadMultinivel,

        historialCombinado

    };

}



// modificar exclusivamente una medicion temporal

async function modificarMedicionTemporal({

    datos,

    medicionId,

    cambios,

    session

}) {

    assert.ok(session.inTransaction());

    const resultado =
        await datos.coleccionMediciones.updateOne(

            {

                _id: medicionId,

                prueba: datos.prueba

            },

            {

                $set: cambios

            },

            { session }

        );

    assert.equal(

        resultado.matchedCount,

        1

    );

}



// modificar exclusivamente una corrida temporal

async function modificarCorridaTemporal({

    datos,

    corridaId,

    cambios,

    session

}) {

    assert.ok(session.inTransaction());

    const resultado =
        await datos.coleccionCorridas.updateOne(

            {

                _id: corridaId,

                prueba: datos.prueba

            },

            {

                $set: cambios

            },

            { session }

        );

    assert.equal(

        resultado.matchedCount,

        1

    );

}



// comprobar que no existan documentos temporales

async function comprobarLimpieza(prueba) {

    const conteos = {

        parametros:

            await mongoose.connection.db
                .collection("parametrocontrols")
                .countDocuments({ prueba }),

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

        conteos,

        {

            parametros: 0,

            corridas: 0,

            mediciones: 0

        }

    );

    return conteos;

}



// ejecutar cada escenario dentro de una transaccion independiente

async function ejecutarEscenario({

    nombre,

    comprobacion

}) {

    const prueba =
        `PRUEBA-HISTORIAL-E6-${crearId()}`;

    const session =
        await mongoose.startSession();

    let errorPrueba = null;

    try {

        session.startTransaction();

        const datos =
            await crearEscenarioTemporal({

                prueba,

                session

            });

        await comprobacion({

            datos,

            session

        });

    } catch (error) {

        errorPrueba = error;

    } finally {

        try {

            if (session.inTransaction()) {

                await session.abortTransaction();

            }

        } finally {

            await session.endSession();

        }

    }


    // comprobar la limpieza despues de cancelar

    await comprobarLimpieza(prueba);


    // informar cualquier error de la comprobacion

    if (errorPrueba) {

        throw errorPrueba;

    }

    console.log(`CORRECTO: ${nombre}`);

}



// definir las pruebas del bloque e6

function obtenerPruebas() {

    return [


        // prueba 1

        {

            nombre:
                "Recuperacion de cronologia",

            comprobacion: async ({

                datos,

                session

            }) => {

                const historialMultinivel =
                    await recuperarHistorial({

                        datos,

                        session

                    });

                const cronologia =
                    await obtenerCronologiaCorridasWestgard({

                        historialMultinivel,

                        session

                    });

                assert.equal(

                    cronologia.cronologiaRecuperada,

                    true

                );

                assert.equal(

                    cronologia.totalCorridasHistoricas,

                    4

                );

                assert.equal(

                    cronologia.ordenEntreCorridasDeterminado,

                    true

                );

                assert.deepEqual(

                    cronologia.corridas.map(

                        corrida =>
                            corrida.fechaCorrida
                                .toISOString()
                                .slice(0, 10)

                    ),

                    [

                        "2026-11-22",

                        "2026-11-23",

                        "2026-11-24",

                        "2026-11-25"

                    ]

                );

            }

        },


        // prueba 2

        {

            nombre:
                "Historial sin interrupciones",

            comprobacion: async ({

                datos,

                session

            }) => {

                const resultado =
                    await prepararContinuidad({

                        datos,

                        session

                    });

                const continuidad =
                    resultado.continuidadMultinivel;

                assert.equal(

                    continuidad.continuidadVerificada,

                    true

                );

                assert.equal(

                    continuidad.totalMedicionesContinuas,

                    8

                );

                assert.equal(

                    continuidad.tieneInterrupciones,

                    false

                );

            }

        },


        // prueba 3

        {

            nombre:
                "Preparacion del historial combinado",

            comprobacion: async ({

                datos,

                session

            }) => {

                const resultado =
                    await prepararContinuidad({

                        datos,

                        session

                    });

                const combinado =
                    resultado.historialCombinado;

                assert.equal(

                    combinado.historialCombinadoPreparado,

                    true

                );

                assert.equal(

                    combinado.totalCorridasCompatibles,

                    4

                );

                assert.equal(

                    combinado.totalMedicionesHistoricas,

                    8

                );

                assert.equal(

                    combinado.tieneInterrupcion,

                    false

                );

            }

        },


        // prueba 4

        {

            nombre:
                "Interrupcion por cambio de lote",

            comprobacion: async ({

                datos,

                session

            }) => {

                const corrida =
                    datos.corridas[2];

                const loteNuevo =
                    "LOTE-INCOMPATIBLE-E6";

                await modificarCorridaTemporal({

                    datos,

                    corridaId: corrida._id,

                    cambios: {

                        lote: loteNuevo

                    },

                    session

                });

                const resultadoActualizacion =
                    await datos.coleccionMediciones.updateMany(

                        {

                            prueba: datos.prueba,

                            corridaId: corrida._id

                        },

                        {

                            $set: {

                                lote: loteNuevo

                            }

                        },

                        { session }

                    );

                assert.equal(

                    resultadoActualizacion.matchedCount,

                    2

                );

                const resultado =
                    await prepararContinuidad({

                        datos,

                        session

                    });

                const continuidad =
                    resultado.continuidadMultinivel;

                assert.equal(

                    continuidad.tieneInterrupciones,

                    true

                );

                assert.equal(

                    continuidad.totalMedicionesContinuas,

                    2

                );

                assert.ok(

                    continuidad.interrupciones.every(

                        interrupcion =>
                            interrupcion.motivo ===
                            "cambio_de_lote"

                    )

                );

                assert.equal(

                    resultado.historialCombinado
                        .totalCorridasCompatibles,

                    1

                );

            }

        },


        // prueba 5

        {

            nombre:
                "Interrupcion por version incompatible",

            comprobacion: async ({

                datos,

                session

            }) => {

                const medicion =
                    datos.mediciones[4];

                await modificarMedicionTemporal({

                    datos,

                    medicionId: medicion._id,

                    cambios: {

                        "parametrosUtilizados.version": 2

                    },

                    session

                });

                const resultado =
                    await prepararContinuidad({

                        datos,

                        session

                    });

                const continuidad =
                    resultado.continuidadMultinivel;

                const nivel1 =
                    continuidad.continuidadPorNivel.find(

                        nivel =>
                            nivel.nivelControl ===
                            "Nivel 1"

                    );

                assert.ok(nivel1);

                assert.equal(

                    nivel1.tieneInterrupcion,

                    true

                );

                assert.equal(

                    nivel1.totalMedicionesContinuas,

                    1

                );

                assert.equal(

                    nivel1.interrupcion.motivo,

                    "medicion_compatible_no_recuperada"

                );

                assert.equal(

                    continuidad.totalMedicionesContinuas,

                    5

                );

            }

        },


        // prueba 6

        {

            nombre:
                "Interrupcion por corrida de etapa inicial",

            comprobacion: async ({

                datos,

                session

            }) => {

                const corrida =
                    datos.corridas[2];

                await modificarCorridaTemporal({

                    datos,

                    corridaId: corrida._id,

                    cambios: {

                        tipoCorrida: "inicial",

                        estado: "registrada",

                        evaluacionWestgard: null,

                        "niveles.0.tipoMedicion":
                            "inicial",

                        "niveles.1.tipoMedicion":
                            "inicial"

                    },

                    session

                });

                const resultadoActualizacion =
                    await datos.coleccionMediciones.updateMany(

                        {

                            prueba: datos.prueba,

                            corridaId: corrida._id

                        },

                        {

                            $set: {

                                tipoMedicion: "inicial",

                                parametrosUtilizados: null,

                                zScore: null,

                                fechaEvaluacion: null,

                                versionEvaluacion: null

                            }

                        },

                        { session }

                    );

                assert.equal(

                    resultadoActualizacion.matchedCount,

                    2

                );

                const resultado =
                    await prepararContinuidad({

                        datos,

                        session

                    });

                assert.equal(

                    resultado.continuidadMultinivel
                        .totalMedicionesContinuas,

                    2

                );

                assert.ok(

                    resultado.continuidadMultinivel
                        .interrupciones.every(

                            interrupcion =>
                                interrupcion.motivo ===
                                "medicion_de_etapa_inicial"

                        )

                );

            }

        },


        // prueba 7

        {

            nombre:
                "Interrupcion por medicion compatible faltante",

            comprobacion: async ({

                datos,

                session

            }) => {

                const medicion =
                    datos.mediciones[4];

                await modificarMedicionTemporal({

                    datos,

                    medicionId: medicion._id,

                    cambios: {

                        "parametrosUtilizados.parametroId":
                            crearId()

                    },

                    session

                });

                const resultado =
                    await prepararContinuidad({

                        datos,

                        session

                    });

                const nivel1 =
                    resultado.continuidadMultinivel
                        .continuidadPorNivel.find(

                            nivel =>
                                nivel.nivelControl ===
                                "Nivel 1"

                        );

                assert.ok(nivel1);

                assert.equal(

                    nivel1.tieneInterrupcion,

                    true

                );

                assert.equal(

                    nivel1.interrupcion.motivo,

                    "medicion_compatible_no_recuperada"

                );

                assert.equal(

                    nivel1.totalMedicionesContinuas,

                    1

                );

                assert.equal(

                    resultado.historialCombinado
                        .totalCorridasCompatibles,

                    1

                );

            }

        },


        // prueba 8

        {

            nombre:
                "Deteccion de medicion excluida",

            comprobacion: async ({

                datos,

                session

            }) => {

                await modificarMedicionTemporal({

                    datos,

                    medicionId:
                        datos.mediciones[4]._id,

                    cambios: {

                        estado: "excluida"

                    },

                    session

                });

                await assert.rejects(

                    async () => {

                        await recuperarHistorial({

                            datos,

                            session

                        });

                    },

                    /estado|valida|continuidad|excluida/i

                );

            }

        },


        // prueba 9

        {

            nombre:
                "Deteccion de z-score incorrecto",

            comprobacion: async ({

                datos,

                session

            }) => {

                await modificarMedicionTemporal({

                    datos,

                    medicionId:
                        datos.mediciones[4]._id,

                    cambios: {

                        zScore: 99

                    },

                    session

                });

                await assert.rejects(

                    async () => {

                        await recuperarHistorial({

                            datos,

                            session

                        });

                    },

                    /z.score|zscore|estadi|coheren/i

                );

            }

        },


        // prueba 10

        {

            nombre:
                "Deteccion de media objetivo incorrecta",

            comprobacion: async ({

                datos,

                session

            }) => {

                await modificarMedicionTemporal({

                    datos,

                    medicionId:
                        datos.mediciones[4]._id,

                    cambios: {

                        "parametrosUtilizados.media": 999

                    },

                    session

                });

                await assert.rejects(

                    async () => {

                        await recuperarHistorial({

                            datos,

                            session

                        });

                    },

                    /media|parametro|estadi/i

                );

            }

        },


        // prueba 11

        {

            nombre:
                "Deteccion de desviacion estandar incorrecta",

            comprobacion: async ({

                datos,

                session

            }) => {

                await modificarMedicionTemporal({

                    datos,

                    medicionId:
                        datos.mediciones[4]._id,

                    cambios: {

                        "parametrosUtilizados.desviacionEstandar":
                            99

                    },

                    session

                });

                await assert.rejects(

                    async () => {

                        await recuperarHistorial({

                            datos,

                            session

                        });

                    },

                    /desviacion|parametro|estadi/i

                );

            }

        },


        // prueba 12

        {

            nombre:
                "Deteccion de corrida relacionada inexistente",

            comprobacion: async ({

                datos,

                session

            }) => {

                await modificarMedicionTemporal({

                    datos,

                    medicionId:
                        datos.mediciones[4]._id,

                    cambios: {

                        corridaId: crearId()

                    },

                    session

                });

                await assert.rejects(

                    async () => {

                        await recuperarHistorial({

                            datos,

                            session

                        });

                    },

                    /corrida/i

                );

            }

        },


        // prueba 13

        {

            nombre:
                "Deteccion de orden cronologico indeterminado",

            comprobacion: async ({

                datos,

                session

            }) => {

                const corridaOriginal =
                    datos.corridas[2];

                const corridaDuplicada = {

                    ...corridaOriginal,

                    _id: crearId(),

                    tipoCorrida: null,

                    estado: "registrada",

                    evaluacionWestgard: null,

                    createdAt: new Date(),

                    updatedAt: new Date()

                };

                await datos.coleccionCorridas.insertOne(

                    corridaDuplicada,

                    { session }

                );

                const historialMultinivel =
                    await recuperarHistorial({

                        datos,

                        session

                    });

                const cronologia =
                    await obtenerCronologiaCorridasWestgard({

                        historialMultinivel,

                        session

                    });

                assert.equal(

                    cronologia.ordenEntreCorridasDeterminado,

                    false

                );

                assert.equal(

                    cronologia.fechasConMultiplesCorridas.length,

                    1

                );

           // comprobar que no se permita verificar una cronologia indeterminada

assert.throws(

    () => {

        verificarContinuidadMultinivelWestgard({

            historialMultinivel,

            cronologia

        });

    },

    {

        name: "Error",

        message: "No se puede verificar la continuidad de las corridas."

    }

);

            }

        },


        // prueba 14

        {

            nombre:
                "Integracion de mediciones actuales e historicas",

            comprobacion: async ({

                datos,

                session

            }) => {

                const resultado =
                    await prepararContinuidad({

                        datos,

                        session

                    });

                const corridaIdActual =
                    crearId();

                const medicionesActuales =
                    datos.parametrosPorNivel.map(

                        parametros => ({

                            _id: crearId(),

                            corridaId: corridaIdActual,

                            prueba: datos.prueba,

                            nivelControl:
                                parametros.nivelControl,

                            lote: datos.lote,

                            equipo: datos.equipo,

                            fecha:
                                crearFecha(FECHA_ACTUAL),

                            valor:
                                parametros.media +
                                parametros.desviacionEstandar,

                            tipoMedicion: "seguimiento",

                            estado: "valida"

                        })

                    );

                const medicionesActualesPreparadas =
                    prepararMedicionesActualesWestgard({

                        medicionesActuales,

                        parametrosPorNivel:
                            datos.parametrosPorNivel,

                        corridaId: corridaIdActual,

                        fechaCorrida: FECHA_ACTUAL

                    });

                assert.equal(

                    medicionesActualesPreparadas
                        .medicionesActualesPreparadas,

                    true

                );

                const historialIntegrado =
                    integrarHistorialesWestgard({

                        medicionesActualesPreparadas,

                        continuidadMultinivel:
                            resultado.continuidadMultinivel,

                        historialCombinado:
                            resultado.historialCombinado

                    });

                assert.equal(

                    historialIntegrado.historialIntegrado,

                    true

                );

                assert.equal(

                    historialIntegrado.totalMedicionesActuales,

                    2

                );

                assert.equal(

                    historialIntegrado
                        .totalMedicionesHistoricasIndividuales,

                    8

                );

                assert.equal(

                    historialIntegrado
                        .totalMedicionesHistoricasCombinadas,

                    8

                );

                assert.equal(

                    historialIntegrado.totalMedicionesIndividuales,

                    10

                );

                assert.equal(

                    historialIntegrado.totalMedicionesCombinadas,

                    10

                );

                assert.equal(

                    historialIntegrado
                        .medicionesIntracorrida.length,

                    2

                );

                assert.ok(

                    historialIntegrado
                        .medicionesIntracorrida.every(

                            medicion =>
                                medicion.esCorridaActual === true &&
                                medicion.zScore === 1

                        )

                );

                console.log(

                    "\nRESULTADO DE INTEGRACION HISTORICA\n"

                );

                console.log({

                    medicionesActuales:

                        historialIntegrado
                            .totalMedicionesActuales,

                    historicasIndividuales:

                        historialIntegrado
                            .totalMedicionesHistoricasIndividuales,

                    historicasCombinadas:

                        historialIntegrado
                            .totalMedicionesHistoricasCombinadas,

                    totalIndividuales:

                        historialIntegrado
                            .totalMedicionesIndividuales,

                    totalCombinadas:

                        historialIntegrado
                            .totalMedicionesCombinadas

                });

            }

        }

    ];

}



// recuperar los conteos generales de mongodb

async function obtenerConteosMongoDB() {

    return {

        mediciones:

            await Medicion.countDocuments(),

        corridas:

            await CorridaControl.countDocuments(),

        parametros:

            await mongoose.connection.db
                .collection("parametrocontrols")
                .countDocuments()

    };

}



// ejecutar todas las pruebas del bloque e6

async function ejecutarPruebas() {

    let pruebasExitosas = 0;

    let pruebasFallidas = 0;

    let pruebaExitosa = false;

    const errores = [];

    const pruebas = obtenerPruebas();

    const totalPruebas =
        pruebas.length + 1;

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

        console.log(

            "\nCONEXION ESTABLECIDA CORRECTAMENTE\n"

        );


        // recuperar los conteos iniciales

        const conteosIniciales =
            await obtenerConteosMongoDB();

        console.log(

            "\nESTADO INICIAL DE MONGODB\n"

        );

        console.log(conteosIniciales);

        console.log(

            "\nPRUEBAS DE CONTINUIDAD E INCONSISTENCIAS\n"

        );


        // ejecutar las pruebas individualmente

        for (
            let i = 0;
            i < pruebas.length;
            i++
        ) {

            const prueba = pruebas[i];

            try {

                console.log(

                    `\nPRUEBA ${i + 1}: ${prueba.nombre}`

                );

                await ejecutarEscenario({

                    nombre: prueba.nombre,

                    comprobacion:
                        prueba.comprobacion

                });

                pruebasExitosas++;

            } catch (error) {

                pruebasFallidas++;

                errores.push({

                    prueba: i + 1,

                    nombre: prueba.nombre,

                    error: error.message

                });

                console.error(

                    `ERROR: ${prueba.nombre}`,

                    error.message

                );

            }

        }


        // prueba 15

        try {

            console.log(

                "\nPRUEBA 15: Cancelacion y limpieza"

            );

            const conteosFinales =
                await obtenerConteosMongoDB();

            console.log(

                "\nESTADO FINAL DE MONGODB\n"

            );

            console.log(conteosFinales);

            assert.deepEqual(

                conteosFinales,

                conteosIniciales

            );

            pruebasExitosas++;

            console.log(

                "CORRECTO: Los conteos de MongoDB permanecen iguales."

            );

        } catch (error) {

            pruebasFallidas++;

            errores.push({

                prueba: 15,

                nombre:
                    "Cancelacion y limpieza",

                error: error.message

            });

            console.error(error.message);

        }

        pruebaExitosa =

            pruebasExitosas === totalPruebas &&

            pruebasFallidas === 0;

    } catch (error) {

        pruebaExitosa = false;

        console.error(

            "\nERROR GENERAL:",

            error.message

        );

        errores.push({

            nombre: "Error general",

            error: error.message

        });

    } finally {


        // cerrar la conexion con mongodb

        try {

            await mongoose.disconnect();

            console.log(

                "\nConexion con MongoDB cerrada."

            );

        } catch (error) {

            pruebaExitosa = false;

            errores.push({

                nombre: "Cierre de conexion",

                error: error.message

            });

        }


        // mostrar el resumen final

        console.log(

            "\nRESUMEN FINAL DEL BLOQUE E6\n"

        );

        console.log({

            totalPruebas,

            pruebasExitosas,

            pruebasFallidas,

            pruebasNoEjecutadas:

                totalPruebas -
                pruebasExitosas -
                pruebasFallidas,

            porcentajeExitoso:

                (pruebasExitosas / totalPruebas) * 100,

            pruebaExitosa

        });


        // mostrar los errores encontrados

        if (errores.length > 0) {

            console.log(

                "\nDETALLE DE ERRORES\n"

            );

            console.table(errores);

        }

        if (!pruebaExitosa) {

            process.exitCode = 1;

        }

    }

}



// iniciar las pruebas

ejecutarPruebas();