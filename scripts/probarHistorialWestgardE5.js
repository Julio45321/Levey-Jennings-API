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
    obtenerHistorialCompatibleWestgard,
    validarMedicionesHistoricasWestgard,
    validarCorridasHistoricasWestgard,
    transformarMedicionesHistoricasWestgard,
    prepararHistorialPorNivelWestgard,
    recuperarHistorialMultinivelWestgard
} = require("../utils/historialWestgard");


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



// comprobar la recuperacion de los historiales

async function probarRecuperacionHistorica({

    datos,

    session

}) {


    // comprobar que exista una transaccion activa

    assert.ok(session);

    assert.equal(

        session.inTransaction(),

        true

    );

    const fechaCorrida = "2026-11-26";

    const fechasEsperadas = [

        "2026-11-22",

        "2026-11-23",

        "2026-11-24",

        "2026-11-25"

    ];

    const zScoresEsperados = [

        1,

        -1,

        2,

        0

    ];

    console.log(
        "\nPRUEBAS DE RECUPERACION HISTORICA\n"
    );


    // comprobar el historial de cada nivel

    for (const parametros of datos.parametrosPorNivel) {

        console.log(
            `\nEVALUANDO ${parametros.nivelControl}\n`
        );


        // recuperar las mediciones compatibles

        const historial =
            await obtenerHistorialCompatibleWestgard({

                prueba: parametros.prueba,

                nivelControl:
                    parametros.nivelControl,

                lote: parametros.lote,

                equipo: parametros.equipo,

                parametroId:
                    parametros.parametroId,

                version:
                    parametros.version,

                fechaCorrida,

                limite: 9,

                session

            });

        assert.equal(

            historial.totalMedicionesHistoricas,

            4

        );

        assert.equal(

            historial.mediciones.length,

            4

        );

        console.log(
            "CORRECTO: Recuperacion de cuatro mediciones."
        );


        // comprobar el orden cronologico

        const fechasRecuperadas =
            historial.mediciones.map(

                medicion =>
                    medicion.fecha
                        .toISOString()
                        .slice(0, 10)

            );

        assert.deepEqual(

            fechasRecuperadas,

            fechasEsperadas

        );

        console.log(
            "CORRECTO: Orden cronologico."
        );


        // validar los datos estadisticos

        const historialValidado =
            validarMedicionesHistoricasWestgard({

                historial,

                parametros

            });

        assert.equal(

            historialValidado.historialValidado,

            true

        );

        assert.equal(

            historialValidado.totalMedicionesValidadas,

            4

        );

        console.log(
            "CORRECTO: Validacion estadistica."
        );


        // validar las corridas relacionadas

        const corridasValidadas =
            await validarCorridasHistoricasWestgard({

                historialValidado,

                session

            });

        assert.equal(

            corridasValidadas.corridasValidadas,

            true

        );

        assert.equal(

            corridasValidadas.totalCorridasValidadas,

            4

        );

        console.log(
            "CORRECTO: Corridas relacionadas."
        );


        // transformar las mediciones historicas

        const historialTransformado =
            transformarMedicionesHistoricasWestgard({

                historialValidado,

                corridasValidadas

            });

        assert.equal(

            historialTransformado.historialTransformado,

            true

        );

        assert.equal(

            historialTransformado.totalMediciones,

            4

        );

        assert.deepEqual(

            historialTransformado.mediciones.map(

                medicion => medicion.zScore

            ),

            zScoresEsperados

        );

        assert.ok(

            historialTransformado.mediciones.every(

                medicion =>
                    medicion.esCorridaActual === false

            )

        );

        console.log(
            "CORRECTO: Transformacion de mediciones."
        );


        // comprobar la preparacion automatica

        const historialPreparado =
            await prepararHistorialPorNivelWestgard({

                parametros,

                fechaCorrida,

                limite: 9,

                session

            });

        assert.equal(

            historialPreparado.historialPreparado,

            true

        );

        assert.equal(

            historialPreparado.totalMedicionesHistoricas,

            4

        );

        assert.equal(

            historialPreparado.totalCorridasHistoricas,

            4

        );

        console.log(
            "CORRECTO: Preparacion automatica por nivel."
        );


        // mostrar los resultados recuperados

        console.table(

            historialPreparado.mediciones.map(

                medicion => ({

                    fecha:
                        medicion.fecha.slice(0, 10),

                    nivel:
                        medicion.nivelControl,

                    valor:
                        medicion.valor,

                    media:
                        medicion.mediaObjetivo,

                    DE:
                        medicion.desviacionEstandarObjetivo,

                    zScore:
                        medicion.zScore,

                    version:
                        medicion.version

                })

            )

        );

    }


    // recuperar el historial multinivel

    const historialMultinivel =
        await recuperarHistorialMultinivelWestgard({

            parametrosPorNivel:
                datos.parametrosPorNivel,

            fechaCorrida,

            session

        });

    assert.equal(

        historialMultinivel.historialRecuperado,

        true

    );

    assert.equal(

        historialMultinivel.totalNiveles,

        2

    );

    assert.equal(

        historialMultinivel.totalMedicionesHistoricas,

        8

    );

    assert.equal(

        historialMultinivel.limiteHistoricoPorNivel,

        9

    );

    assert.equal(

        historialMultinivel.historialesPorNivel.length,

        2

    );

    console.log(
        "\nCORRECTO: Recuperacion multinivel."
    );

    console.log(
        "\nRESUMEN DE RECUPERACION HISTORICA\n"
    );

    console.log({

        totalNiveles:
            historialMultinivel.totalNiveles,

        totalMedicionesHistoricas:
            historialMultinivel.totalMedicionesHistoricas,

        limiteHistoricoPorNivel:
            historialMultinivel.limiteHistoricoPorNivel,

        historialRecuperado:
            historialMultinivel.historialRecuperado,

        pruebaExitosa: true

    });

    return historialMultinivel;

}



// comprobar los filtros de recuperacion historica

async function probarFiltrosHistoricos({

    datos,

    session

}) {


    // comprobar que exista una transaccion activa

    assert.ok(session);

    assert.equal(

        session.inTransaction(),

        true

    );

    const parametros =
        datos.parametrosPorNivel[0];

    const fechaCorrida = "2026-11-26";

    const coleccionMediciones =
        mongoose.connection.db.collection(
            "mediciones"
        );

    let pruebasExitosas = 0;


    // recuperar una medicion compatible como referencia

    const medicionBase =
        await Medicion.findById(

            datos.medicionIds[0]

        )
            .session(session)
            .lean()
            .exec();

    assert.ok(medicionBase);

    assert.equal(

        medicionBase.nivelControl,

        parametros.nivelControl

    );


    // construir los criterios de recuperacion

    const criterios = {

        prueba: parametros.prueba,

        nivelControl:
            parametros.nivelControl,

        lote: parametros.lote,

        equipo: parametros.equipo,

        parametroId:
            parametros.parametroId,

        version:
            parametros.version,

        fechaCorrida,

        limite: 9,

        session

    };


    // recuperar el historial original

    const historialOriginal =
        await obtenerHistorialCompatibleWestgard(
            criterios
        );

    assert.equal(

        historialOriginal.totalMedicionesHistoricas,

        4

    );

    const idsEsperados =
        historialOriginal.mediciones.map(

            medicion =>
                medicion._id.toString()

        );


    // preparar los escenarios incompatibles

    const escenarios = [

        {

            nombre: "Diferente prueba",

            cambios: {

                prueba:
                    `${datos.prueba}-OTRA`

            }

        },

        {

            nombre: "Diferente nivel de control",

            cambios: {

                nivelControl: "Nivel 3"

            }

        },

        {

            nombre: "Diferente lote",

            cambios: {

                lote: "LOTE-INCOMPATIBLE"

            }

        },

        {

            nombre: "Diferente equipo",

            cambios: {

                equipo: "Analizador Incompatible"

            }

        },

        {

            nombre: "Medicion de etapa inicial",

            cambios: {

                tipoMedicion: "inicial"

            }

        },

        {

            nombre: "Diferente identificador de parametros",

            cambios: {

                parametrosUtilizados: {

                    ...medicionBase.parametrosUtilizados,

                    parametroId:
                        new mongoose.Types.ObjectId()

                }

            }

        },

        {

            nombre: "Diferente version de parametros",

            cambios: {

                parametrosUtilizados: {

                    ...medicionBase.parametrosUtilizados,

                    version:
                        parametros.version + 1

                }

            }

        },

        {

            nombre: "Medicion del dia actual",

            cambios: {

                fecha:
                    new Date(
                        "2026-11-26T12:00:00Z"
                    )

            }

        },

        {

            nombre: "Medicion con fecha futura",

            cambios: {

                fecha:
                    new Date(
                        "2026-11-27T12:00:00Z"
                    )

            }

        }

    ];

    console.log(
        "\nPRUEBAS DE FILTROS HISTORICOS\n"
    );


    // comprobar cada escenario incompatible

    for (const escenario of escenarios) {

        const medicionId =
            new mongoose.Types.ObjectId();


        // construir una medicion incompatible

        const medicionIncompatible = {

            ...medicionBase,

            ...escenario.cambios,

            _id: medicionId,

            corridaId:
                new mongoose.Types.ObjectId(),

            createdAt: new Date(),

            updatedAt: new Date()

        };


        // evitar duplicar una clave de idempotencia

        delete medicionIncompatible.claveIdempotencia;


        // insertar exclusivamente dentro de la transaccion

        await coleccionMediciones.insertOne(

            medicionIncompatible,

            { session }

        );


        // comprobar que el documento exista

        const documentoInsertado =
            await coleccionMediciones.findOne(

                {

                    _id: medicionId

                },

                { session }

            );

        assert.ok(documentoInsertado);


        // recuperar nuevamente el historial compatible

        const historial =
            await obtenerHistorialCompatibleWestgard(
                criterios
            );


        // comprobar que el total permanezca igual

        assert.equal(

            historial.totalMedicionesHistoricas,

            4,

            escenario.nombre

        );


        // recuperar los identificadores obtenidos

        const idsRecuperados =
            historial.mediciones.map(

                medicion =>
                    medicion._id.toString()

            );


        // comprobar que se recuperen los mismos documentos

        assert.deepEqual(

            idsRecuperados,

            idsEsperados,

            escenario.nombre

        );


        // comprobar que el documento incompatible no aparezca

        assert.equal(

            idsRecuperados.includes(
                medicionId.toString()
            ),

            false,

            escenario.nombre

        );

        pruebasExitosas++;

        console.log(

            `CORRECTO: ${escenario.nombre}`

        );

    }


    // comprobar el limite de recuperacion

    const historialLimitado =
        await obtenerHistorialCompatibleWestgard({

            ...criterios,

            limite: 2

        });

    assert.equal(

        historialLimitado.totalMedicionesHistoricas,

        2

    );


    // comprobar que se recuperen las mediciones mas recientes

    assert.deepEqual(

        historialLimitado.mediciones.map(

            medicion =>
                medicion._id.toString()

        ),

        idsEsperados.slice(-2)

    );


    // comprobar el orden cronologico del historial limitado

    assert.deepEqual(

        historialLimitado.mediciones.map(

            medicion =>
                medicion.fecha
                    .toISOString()
                    .slice(0, 10)

        ),

        [

            "2026-11-24",

            "2026-11-25"

        ]

    );

    pruebasExitosas++;

    console.log(
        "CORRECTO: Limite de recuperacion historica."
    );


    // comprobar que el historial multinivel permanezca intacto

    const historialMultinivel =
        await recuperarHistorialMultinivelWestgard({

            parametrosPorNivel:
                datos.parametrosPorNivel,

            fechaCorrida,

            session

        });

    assert.equal(

        historialMultinivel.totalMedicionesHistoricas,

        8

    );

    console.log(
        "CORRECTO: Historial multinivel sin registros incompatibles."
    );


    // comprobar el total de documentos temporales

    const totalMedicionesTemporales =
        await coleccionMediciones.countDocuments(

            {

                prueba: {

                    $in: [

                        datos.prueba,

                        `${datos.prueba}-OTRA`

                    ]

                }

            },

            { session }

        );

    assert.equal(

        totalMedicionesTemporales,

        17

    );

    console.log(
        "\nRESUMEN DE FILTROS HISTORICOS\n"
    );

    console.log({

        totalPruebas: 10,

        pruebasExitosas,

        pruebasFallidas:
            10 - pruebasExitosas,

        medicionesCompatibles: 8,

        medicionesIncompatibles: 9,

        totalMedicionesTemporales,

        porcentajeExitoso:
            (pruebasExitosas / 10) * 100,

        pruebaExitosa:
            pruebasExitosas === 10

    });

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


        // recuperar los conteos iniciales

        const conteosIniciales = {

            mediciones:
                await Medicion.countDocuments(),

            corridas:
                await CorridaControl.countDocuments(),

            parametros:
                await coleccionParametros.countDocuments()

        };

        console.log(
            "\nESTADO INICIAL DE MONGODB\n"
        );

        console.log(conteosIniciales);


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

        assert.equal(

            datos.corridaIds.length,

            4

        );

        assert.equal(

            datos.medicionIds.length,

            8

        );

        console.log(
            "\nCORRECTO: Documentos temporales creados."
        );


        // comprobar la recuperacion de los historiales

        await probarRecuperacionHistorica({

            datos,

            session

        });


        // comprobar los filtros de recuperacion historica

        await probarFiltrosHistoricos({

            datos,

            session

        });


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

                    prueba: {

                        $in: [

                            prueba,

                            `${prueba}-OTRA`

                        ]

                    }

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

                    prueba: {

                        $in: [

                            prueba,

                            `${prueba}-OTRA`

                        ]

                    }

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


        // recuperar los conteos finales de mongodb

        const conteosFinalesMongoDB = {

            mediciones:
                await Medicion.countDocuments(),

            corridas:
                await CorridaControl.countDocuments(),

            parametros:
                await coleccionParametros.countDocuments()

        };

        console.log(
            "\nESTADO FINAL DE MONGODB\n"
        );

        console.log(conteosFinalesMongoDB);


        // comprobar que los conteos permanezcan iguales

        assert.deepEqual(

            conteosFinalesMongoDB,

            conteosIniciales

        );

        console.log(
            "CORRECTO: Los conteos de MongoDB permanecen iguales."
        );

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


        // cerrar la sesion

        try {

            if (session) {

                await session.endSession();

            }

        } catch (error) {

            pruebaExitosa = false;

            process.exitCode = 1;

            console.error(

                "Error al cerrar la sesion:",

                error.message

            );

        } finally {


            // cerrar la conexion con mongodb

            try {

                await mongoose.disconnect();

                console.log(
                    "\nConexion con MongoDB cerrada."
                );

            } catch (error) {

                pruebaExitosa = false;

                process.exitCode = 1;

                console.error(

                    "Error al cerrar la conexion:",

                    error.message

                );

            }

        }

        console.log(
            "\nRESUMEN FINAL DEL BLOQUE E5\n"
        );

        console.log({

            pruebaExitosa

        });

    }

}



// iniciar la prueba

ejecutarPrueba();