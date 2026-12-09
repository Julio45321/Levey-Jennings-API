
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Analisis = require("../models/analisis");
const Medicion = require("../models/medicion");

const {
    crearAnalisisGrubbsAutomatico
} = require("../services/grubbs.service");

const {
    generarIdentidadEstadistica
} = require("../utils/identidadEstadisticaCCI_V2");

const {
    calcularEstadisticas
} = require("../utils/estadisticas");

// conservar la configuracion original

const entornoAnterior = process.env.CCI_V2_ENABLED;

const originales = {

    findOne: Analisis.findOne,

    create: Analisis.create,

    find: Medicion.find,

    updateMany: Medicion.updateMany,

    updateOne: Medicion.updateOne
};

process.env.CCI_V2_ENABLED = "true";

// definir identificadores ficticios

const ids = {

    departamento: "111111111111111111111111",

    analito: "222222222222222222222222",

    equipo: "333333333333333333333333",

    reactivoA: "444444444444444444444444",

    reactivoB: "555555555555555555555555",

    cicloA: "666666666666666666666666",

    cicloB: "777777777777777777777777",

    corrida: "888888888888888888888888",

    analisis: "999999999999999999999999"
};

// inicializar contadores

let totalPruebas = 0;
let pruebasExitosas = 0;
let pruebasFallidas = 0;

let operaciones = [];
let documentosAnalisis = [];

// construir la identidad estadistica

function crearIdentidad(cambios = {}) {

    const datos = {

        departamentoId: ids.departamento,

        analitoId: ids.analito,

        equipoId: ids.equipo,

        reactivoIds: [ids.reactivoA],

        loteControl: "CONTROL-001",

        versionConfiguracion: 1,

        cicloEstadisticoId: ids.cicloA,

        ...cambios
    };

    return {

        ...datos,

        prueba: "Glucosa",

        equipo: "Analizador demo",

        lote: datos.loteControl,

        nivelControl: "Nivel 1",

        claveEstadistica:
            generarIdentidadEstadistica(datos)
                .claveEstadistica
    };
}

// construir mediciones ficticias

function crearMediciones(

    cantidad = 20,

    identidad = crearIdentidad(),

    conAtipico = false

) {

    return Array.from(

        { length: cantidad },

        (_, indice) => ({

            ...identidad,

            _id: (indice + 1)
                .toString(16)
                .padStart(24, "0"),

            valor:

                conAtipico && indice === 19

                    ? 150

                    : 98 + indice % 5,

            fecha: new Date(
                Date.UTC(2026, 10, indice + 1, 12)
            ),

            ordenAnalitico: 1,

            estado: "valida",

            tipoMedicion: "inicial",

            corridaId: ids.corrida,

            analisisId: null
        })
    );
}

// construir una sesion simulada

function crearSesion(activa = true) {

    return {

        inTransaction() {

            return activa;
        }
    };
}

// construir los datos de entrada

function crearDatos(cambios = {}) {

    return {

        ...crearIdentidad(),

        session: crearSesion(),

        ...cambios
    };
}

// comparar valores e identificadores

function iguales(a, b) {

    if (a == null || b == null) {

        return a == null && b == null;
    }

    return String(a) === String(b);
}

// comprobar un filtro simulado

function coincide(documento, filtro) {

    return Object.entries(filtro).every(
        ([campo, valor]) => {

            const actual = documento[campo];

            if (
                valor &&
                typeof valor === "object"
            ) {

                if (Object.hasOwn(valor, "$in")) {

                    return valor.$in.some(
                        elemento =>
                            iguales(actual, elemento)
                    );
                }

                if (Object.hasOwn(valor, "$ne")) {

                    return !iguales(
                        actual,
                        valor.$ne
                    );
                }
            }

            return iguales(actual, valor);
        }
    );
}

// construir una consulta simulada

function crearConsulta(documentos, filtro, unica) {

    let limite = Infinity;

    let orden = {};

    return {

        sort(valor) {

            orden = valor;

            return this;
        },

        limit(valor) {

            limite = valor;

            return this;
        },

        session(session) {

            operaciones.push({

                tipo: "session",

                session
            });

            return this;
        },

        async lean() {

            const resultados = documentos

                .filter(documento =>
                    coincide(documento, filtro)
                )

                .sort((a, b) => {

                    for (const [campo, direccion]
                        of Object.entries(orden)) {

                        if (a[campo] < b[campo]) {

                            return -direccion;
                        }

                        if (a[campo] > b[campo]) {

                            return direccion;
                        }
                    }

                    return 0;
                })

                .slice(0, limite);

            return unica

                ? resultados[0] || null

                : resultados;
        }
    };
}

// simular las operaciones de mongodb

function simularMongoDB({

    mediciones = crearMediciones(),

    analisisExistentes = [],

    falloVinculacion = false,

    falloSospechosa = false,

    errorCreacion = null

} = {}) {

    operaciones = [];

    documentosAnalisis = [
        ...analisisExistentes
    ];

    const documentosMedicion =
        mediciones.map(medicion => ({
            ...medicion
        }));

    Analisis.findOne = function(filtro) {

        operaciones.push({

            tipo: "buscarAnalisis",

            filtro
        });

        return crearConsulta(

            documentosAnalisis,

            filtro,

            true
        );
    };

    Medicion.find = function(filtro) {

        operaciones.push({

            tipo: "buscarMediciones",

            filtro
        });

        return crearConsulta(

            documentosMedicion,

            filtro,

            false
        );
    };

    Analisis.create = async function(
        documentos,
        opciones
    ) {

        operaciones.push({

            tipo: "crearAnalisis",

            documentos,

            opciones
        });

        if (errorCreacion) {

            throw errorCreacion;
        }

        documentosAnalisis.push(
            ...documentos
        );

        return documentos;
    };

    Medicion.updateMany = async function(
        filtro,
        actualizacion,
        opciones
    ) {

        operaciones.push({

            tipo: "vincularMediciones",

            filtro,

            actualizacion,

            opciones
        });

        if (falloVinculacion) {

            return {

                acknowledged: true,

                matchedCount: 19,

                modifiedCount: 19
            };
        }

        const seleccionadas =
            documentosMedicion.filter(
                documento =>
                    coincide(documento, filtro)
            );

        for (const documento of seleccionadas) {

            Object.assign(
                documento,
                actualizacion.$set
            );
        }

        return {

            acknowledged: true,

            matchedCount: seleccionadas.length,

            modifiedCount: seleccionadas.length
        };
    };

    Medicion.updateOne = async function(
        filtro,
        actualizacion,
        opciones
    ) {

        operaciones.push({

            tipo: "marcarSospechosa",

            filtro,

            actualizacion,

            opciones
        });

        if (falloSospechosa) {

            return {

                acknowledged: true,

                matchedCount: 0,

                modifiedCount: 0
            };
        }

        const documento =
            documentosMedicion.find(
                elemento =>
                    coincide(elemento, filtro)
            );

        if (documento) {

            Object.assign(
                documento,
                actualizacion.$set
            );
        }

        return {

            acknowledged: true,

            matchedCount: documento ? 1 : 0,

            modifiedCount: documento ? 1 : 0
        };
    };
}

// recuperar operaciones por tipo

function obtenerOperaciones(tipo) {

    return operaciones.filter(
        operacion => operacion.tipo === tipo
    );
}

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

        console.error(error.stack);
    }
}

// comprobar que no se realizaron escrituras

function comprobarSinEscrituras() {

    for (const tipo of [

        "crearAnalisis",

        "vincularMediciones",

        "marcarSospechosa"

    ]) {

        assert.equal(
            obtenerOperaciones(tipo).length,
            0
        );
    }
}

// comprobar el progreso de recopilacion

async function comprobarProgreso(cantidad) {

    simularMongoDB({

        mediciones:
            crearMediciones(cantidad)
    });

    const resultado =
        await crearAnalisisGrubbsAutomatico(
            crearDatos()
        );

    assert.equal(resultado.creado, false);

    assert.equal(
        resultado.medicionesAcumuladas,
        cantidad
    );

    assert.equal(
        resultado.medicionesFaltantes,
        20 - cantidad
    );

    comprobarSinEscrituras();
}

// ejecutar las pruebas

async function main() {

    assert.equal(
        mongoose.connection.readyState,
        0
    );

    console.log(
        "\nBLOQUE A: PROTECCION DE ENTRADA\n"
    );

    await probar(
        "Rechazar creacion sin sesion",
        async () => {

            simularMongoDB();

            await assert.rejects(

                () =>
                    crearAnalisisGrubbsAutomatico(
                        crearDatos({
                            session: null
                        })
                    ),

                error =>
                    error.codigo ===
                        "TRANSACCION_GRUBBS_REQUERIDA"
            );

            comprobarSinEscrituras();
        }
    );

    await probar(
        "Rechazar transaccion inactiva",
        async () => {

            simularMongoDB();

            await assert.rejects(

                () =>
                    crearAnalisisGrubbsAutomatico(
                        crearDatos({
                            session: crearSesion(false)
                        })
                    ),

                error =>
                    error.codigo ===
                        "TRANSACCION_GRUBBS_REQUERIDA"
            );

            comprobarSinEscrituras();
        }
    );

    await probar(
        "Rechazar identidad estadistica incompleta",
        async () => {

            simularMongoDB();

            const datos = crearDatos();

            delete datos.cicloEstadisticoId;

            await assert.rejects(

                () =>
                    crearAnalisisGrubbsAutomatico(datos),

                error => error.status === 400
            );

            assert.equal(operaciones.length, 0);
        }
    );

    await probar(
        "Rechazar identificacion descriptiva incompleta",
        async () => {

            simularMongoDB();

            await assert.rejects(

                () =>
                    crearAnalisisGrubbsAutomatico(
                        crearDatos({ prueba: "" })
                    ),

                error =>
                    error.codigo ===
                        "IDENTIFICACION_GRUBBS_INVALIDA"
            );

            comprobarSinEscrituras();
        }
    );

    console.log(
        "\nBLOQUE B: RECOPILACION DE MEDICIONES\n"
    );

    await probar(
        "Devolver progreso de cero mediciones",
        async () => {

            await comprobarProgreso(0);
        }
    );

    await probar(
        "Devolver progreso de una medicion",
        async () => {

            await comprobarProgreso(1);
        }
    );

    await probar(
        "Devolver progreso de diez mediciones",
        async () => {

            await comprobarProgreso(10);
        }
    );

    await probar(
        "No crear analisis con diecinueve mediciones",
        async () => {

            await comprobarProgreso(19);
        }
    );

    console.log(
        "\nBLOQUE C: ANALISIS EXISTENTES Y AISLAMIENTO\n"
    );

    await probar(
        "No duplicar un analisis completo",
        async () => {

            simularMongoDB({

                analisisExistentes: [{

                    ...crearIdentidad(),

                    _id: ids.analisis,

                    estado: "completo"
                }]
            });

            const resultado =
                await crearAnalisisGrubbsAutomatico(
                    crearDatos()
                );

            assert.equal(resultado.creado, false);

            assert.equal(
                resultado.analisisId,
                ids.analisis
            );

            comprobarSinEscrituras();
        }
    );

    await probar(
        "No duplicar analisis pendiente de revision",
        async () => {

            simularMongoDB({

                analisisExistentes: [{

                    ...crearIdentidad(),

                    _id: ids.analisis,

                    estado: "pendiente_revision"
                }]
            });

            const resultado =
                await crearAnalisisGrubbsAutomatico(
                    crearDatos()
                );

            assert.equal(resultado.creado, false);

            assert.equal(
                resultado.estado,
                "pendiente_revision"
            );

            comprobarSinEscrituras();
        }
    );

    await probar(
        "No reutilizar mediciones de un ciclo anterior",
        async () => {

            simularMongoDB();

            const identidadNueva = crearIdentidad({

                reactivoIds: [ids.reactivoB],

                cicloEstadisticoId: ids.cicloB
            });

            const resultado =
                await crearAnalisisGrubbsAutomatico({

                    ...identidadNueva,

                    session: crearSesion()
                });

            assert.equal(resultado.creado, false);

            assert.equal(
                resultado.medicionesAcumuladas,
                0
            );

            comprobarSinEscrituras();
        }
    );

    await probar(
        "Permitir analisis independiente en otro ciclo",
        async () => {

            const identidadNueva = crearIdentidad({

                reactivoIds: [ids.reactivoB],

                cicloEstadisticoId: ids.cicloB
            });

            simularMongoDB({

                mediciones:
                    crearMediciones(
                        20,
                        identidadNueva
                    ),

                analisisExistentes: [{

                    ...crearIdentidad(),

                    _id: ids.analisis,

                    estado: "completo"
                }]
            });

            const resultado =
                await crearAnalisisGrubbsAutomatico({

                    ...identidadNueva,

                    session: crearSesion()
                });

            assert.equal(resultado.creado, true);

            assert.equal(
                resultado.cicloEstadisticoId,
                ids.cicloB
            );

            assert.equal(
                documentosAnalisis.length,
                2
            );
        }
    );

    console.log(
        "\nBLOQUE D: CALCULOS Y CREACION AUTOMATICA\n"
    );

    await probar(
        "Crear analisis completo sin valores atipicos",
        async () => {

            simularMongoDB();

            const resultado =
                await crearAnalisisGrubbsAutomatico(
                    crearDatos()
                );

            assert.equal(resultado.creado, true);

            assert.equal(resultado.estado, "completo");

            assert.equal(resultado.esAtipico, false);

            assert.equal(
                obtenerOperaciones(
                    "vincularMediciones"
                ).length,
                1
            );
        }
    );

    await probar(
        "Guardar estadisticos calculados por el motor original",
        async () => {

            const mediciones = crearMediciones();

            simularMongoDB({ mediciones });

            await crearAnalisisGrubbsAutomatico(
                crearDatos()
            );

            const esperado =
                calcularEstadisticas(

                    mediciones.map(
                        medicion => medicion.valor
                    )
                );

            const analisis = documentosAnalisis[0];

            assert.equal(
                analisis.media,
                esperado.media
            );

            assert.equal(
                analisis.desviacionEstandar,
                esperado.desviacionEstandar
            );

            assert.equal(
                analisis.coeficienteVariacion,
                esperado.coeficienteVariacion
            );

            assert.equal(
                analisis.mediciones.length,
                20
            );
        }
    );

    await probar(
        "Guardar la identidad estadistica del analisis",
        async () => {

            simularMongoDB();

            const datos = crearDatos();

            await crearAnalisisGrubbsAutomatico(datos);

            const analisis = documentosAnalisis[0];

            for (const campo of [

                "claveEstadistica",

                "cicloEstadisticoId",

                "departamentoId",

                "analitoId",

                "equipoId",

                "versionConfiguracion",

                "nivelControl"

            ]) {

                assert.equal(
                    analisis[campo],
                    datos[campo]
                );
            }

            assert.deepEqual(
                analisis.reactivoIds,
                datos.reactivoIds
            );
        }
    );

    await probar(
        "Detectar y marcar un valor atipico",
        async () => {

            simularMongoDB({

                mediciones:
                    crearMediciones(
                        20,
                        crearIdentidad(),
                        true
                    )
            });

            const resultado =
                await crearAnalisisGrubbsAutomatico(
                    crearDatos()
                );

            assert.equal(resultado.creado, true);

            assert.equal(resultado.esAtipico, true);

            assert.equal(
                resultado.estado,
                "pendiente_revision"
            );

            const analisis = documentosAnalisis[0];

            assert.equal(analisis.media, null);

            assert.equal(
                analisis.desviacionEstandar,
                null
            );

            assert.equal(
                analisis.analisisGrubbs
                    .medicionSospechosa.valor,
                150
            );

            const actualizaciones =
                obtenerOperaciones(
                    "marcarSospechosa"
                );

            assert.equal(
                actualizaciones.length,
                1
            );

            assert.equal(

                actualizaciones[0]
                    .actualizacion.$set.estado,

                "pendiente_revision"
            );
        }
    );

    console.log(
        "\nBLOQUE E: TRANSACCIONES Y ERRORES\n"
    );

    await probar(
        "Utilizar la misma sesion en todas las operaciones",
        async () => {

            simularMongoDB({

                mediciones:
                    crearMediciones(
                        20,
                        crearIdentidad(),
                        true
                    )
            });

            const datos = crearDatos();

            await crearAnalisisGrubbsAutomatico(datos);

            for (const operacion of operaciones) {

                if (operacion.tipo === "session") {

                    assert.equal(
                        operacion.session,
                        datos.session
                    );
                }

                if (operacion.opciones) {

                    assert.equal(
                        operacion.opciones.session,
                        datos.session
                    );
                }
            }
        }
    );

    await probar(
        "Propagar error durante la creacion del analisis",
        async () => {

            const error = new Error(
                "Error de creacion simulado."
            );

            simularMongoDB({

                errorCreacion: error
            });

            await assert.rejects(

                () =>
                    crearAnalisisGrubbsAutomatico(
                        crearDatos()
                    ),

                recibido => recibido === error
            );

            assert.equal(

                obtenerOperaciones(
                    "vincularMediciones"
                ).length,

                0
            );
        }
    );

    await probar(
        "Propagar error de vinculacion incompleta",
        async () => {

            simularMongoDB({

                falloVinculacion: true
            });

            await assert.rejects(

                () =>
                    crearAnalisisGrubbsAutomatico(
                        crearDatos()
                    ),

                error =>
                    error.codigo ===
                        "VINCULACION_GRUBBS_INCOMPLETA"
            );

            assert.equal(

                obtenerOperaciones(
                    "marcarSospechosa"
                ).length,

                0
            );
        }
    );

    await probar(
        "Propagar error al marcar la medicion sospechosa",
        async () => {

            simularMongoDB({

                mediciones:
                    crearMediciones(
                        20,
                        crearIdentidad(),
                        true
                    ),

                falloSospechosa: true
            });

            await assert.rejects(

                () =>
                    crearAnalisisGrubbsAutomatico(
                        crearDatos()
                    ),

                error =>
                    error.codigo ===
                        "ACTUALIZACION_SOSPECHOSA_INCOMPLETA"
            );
        }
    );

    // mostrar el resumen final

    console.log("\n====================================");

    console.log(
        "RESUMEN FINAL CREACION GRUBBS CCI V2"
    );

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

        conexionMongoDB:
            mongoose.connection.readyState,

        persistenciaRealizada: false
    });

    if (pruebasFallidas > 0) {

        process.exitCode = 1;
    }
}

main()

    .catch(error => {

        console.error(error);

        process.exitCode = 1;
    })

    .finally(() => {

        // restaurar las funciones originales

        Analisis.findOne = originales.findOne;

        Analisis.create = originales.create;

        Medicion.find = originales.find;

        Medicion.updateMany =
            originales.updateMany;

        Medicion.updateOne =
            originales.updateOne;

        // restaurar la configuracion original

        if (entornoAnterior === undefined) {

            delete process.env.CCI_V2_ENABLED;

        } else {

            process.env.CCI_V2_ENABLED =
                entornoAnterior;
        }
    });
