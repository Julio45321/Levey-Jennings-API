const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const CicloEstadistico = require(
    "../models/cicloEstadistico"
);

const {
    generarIdentidadEstadistica
} = require("../utils/identidadEstadisticaCCI_V2");

const {
    obtenerOCrearCicloEstadistico,
    consultarCiclosEstadisticos,
    determinarMotivoCambio
} = require("../services/ciclosEstadisticos.service");

// definir los identificadores de prueba

const ids = {
    departamento: "111111111111111111111111",
    analito: "222222222222222222222222",
    equipo: "333333333333333333333333",
    reactivoA: "444444444444444444444444",
    reactivoB: "555555555555555555555555",
    ciclo: "666666666666666666666666"
};

// definir los datos base

const datosBase = {
    departamentoId: ids.departamento,
    analitoId: ids.analito,
    equipoId: ids.equipo,
    loteControl: "LOTE-CONTROL-001",
    versionConfiguracion: 1
};

const uid = "usuario-pruebas-cci-v2";

const session = {
    inTransaction: () => true
};

// conservar las funciones originales

const originales = {
    findOne: CicloEstadistico.findOne,
    find: CicloEstadistico.find,
    save: CicloEstadistico.prototype.save
};

const descriptorEstado = Object.getOwnPropertyDescriptor(
    mongoose.connection,
    "readyState"
);

const descriptorNombre = Object.getOwnPropertyDescriptor(
    mongoose.connection,
    "name"
);

// inicializar los contadores

let totalPruebas = 0;
let pruebasExitosas = 0;
let pruebasFallidas = 0;

let documentos = [];
let operaciones = [];
let fallarCreacion = false;

// simular exclusivamente el estado de conexion

function simularConexion() {

    Object.defineProperty(
        mongoose.connection,
        "readyState",
        {
            configurable: true,
            value: 1
        }
    );

    Object.defineProperty(
        mongoose.connection,
        "name",
        {
            configurable: true,
            value: "cci_v2_integracion_test"
        }
    );
}

// restaurar el estado original de conexion

function restaurarConexion() {

    if (descriptorEstado) {

        Object.defineProperty(
            mongoose.connection,
            "readyState",
            descriptorEstado
        );

    } else {

        delete mongoose.connection.readyState;
    }

    if (descriptorNombre) {

        Object.defineProperty(
            mongoose.connection,
            "name",
            descriptorNombre
        );

    } else {

        delete mongoose.connection.name;
    }
}

// crear una identidad de prueba

function identidad(cambios = {}) {

    return generarIdentidadEstadistica({
        ...datosBase,
        cicloEstadisticoId: ids.ciclo,
        ...cambios
    });
}

// crear un documento inicial simulado

function crearDocumentoBase(cambios = {}) {

    const documento = new CicloEstadistico({

        _id: ids.ciclo,

        ...datosBase,

        claveEstadistica:
            identidad().claveEstadistica,

        numeroCiclo: 1,

        motivoInicio: "inicio_control",

        creadoPor: uid,

        fechaInicio: new Date(
            Date.now() - 60000
        ),

        ...cambios
    });

    documento.isNew = false;

    return documento;
}

// comprobar filtros de consulta simulados

function coincide(documento, filtro) {

    return Object.entries(filtro).every(
        ([campo, valor]) => {

            // reproducir la semantica de null y $ne: null en mongodb
            if (valor === null) {
                return documento[campo] == null;
            }

            if (valor && typeof valor === "object") {
                assert.deepEqual(valor, { $ne: null });
                return documento[campo] != null;
            }

            if (typeof valor === "boolean") {

                return documento[campo] === valor;
            }

            return (
                String(documento[campo]) ===
                String(valor)
            );
        }
    );
}

// instalar las operaciones simuladas

function instalarSimulaciones() {

    CicloEstadistico.findOne = function (filtro) {

        let ordenar = false;

        return {

            sort() {

                ordenar = true;

                return this;
            },

            async session(sesionRecibida) {

                assert.equal(
                    sesionRecibida,
                    session
                );

                const resultados = documentos.filter(
                    documento =>
                        coincide(documento, filtro)
                );

                if (ordenar) {

                    resultados.sort(
                        (a, b) =>
                            b.numeroCiclo -
                            a.numeroCiclo
                    );
                }

                return resultados[0] || null;
            }
        };
    };

    CicloEstadistico.find = function (filtro) {

        let orden;

        return {

            sort(criterio) {

                orden = criterio;
                return this;
            },

            async lean() {

                return documentos
                    .filter(documento =>
                        coincide(documento, filtro)
                    )
                    .sort((a, b) => {
                        assert.deepEqual(orden, { nivelControl: 1, numeroCiclo: -1 });
                        return (a.nivelControl ?? "").localeCompare(b.nivelControl ?? "") ||
                            b.numeroCiclo - a.numeroCiclo;
                    })
                    .map(documento =>
                        documento.toObject()
                    );
            }
        };
    };

    CicloEstadistico.prototype.save =
        async function (opciones) {

            assert.equal(
                opciones.session,
                session
            );

            await this.validate();

            const nuevo = this.isNew;

            operaciones.push(
                nuevo ? "crear" : "actualizar"
            );

            if (nuevo && fallarCreacion) {

                throw new Error(
                    "Fallo simulado al crear el ciclo."
                );
            }

            if (nuevo) {

                documentos.push(this);

                this.isNew = false;
            }

            return this;
        };
}

// restaurar las funciones originales

function restaurarSimulaciones() {

    CicloEstadistico.findOne =
        originales.findOne;

    CicloEstadistico.find =
        originales.find;

    CicloEstadistico.prototype.save =
        originales.save;
}

// reiniciar los datos entre pruebas

function reiniciar() {

    documentos = [];
    operaciones = [];
    fallarCreacion = false;
}

// ejecutar una prueba individual

async function probar(nombre, funcion) {

    totalPruebas++;

    reiniciar();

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

// solicitar un ciclo al servicio

function solicitar(cambios = {}, opciones = {}) {

    return obtenerOCrearCicloEstadistico({

        datos: {
            ...datosBase,
            ...cambios
        },

        uid,
        session,

        ...opciones
    });
}

// ejecutar las pruebas

async function ejecutarPruebas() {

    assert.equal(
        mongoose.connection.readyState,
        0,
        "Las pruebas requieren una conexion real cerrada."
    );

    // configurar exclusivamente el entorno del proceso de pruebas
    const entornoPruebas = {
        CCI_V2_ENABLED: "true",
        MODO_PRUEBAS: "true",
        ENTORNO_DEMO: "false",
        HOST: "127.0.0.1",
        FIREBASE_DEMO_ENABLED: "true",
        DEMO_AUTH_ENABLED: "false",
        RENDER: undefined
    };
    const entornoOriginal = Object.fromEntries(
        Object.keys(entornoPruebas).map(clave => [clave, process.env[clave]])
    );

    try {
        for (const [clave, valor] of Object.entries(entornoPruebas)) {
            if (valor === undefined) delete process.env[clave];
            else process.env[clave] = valor;
        }
        simularConexion();
        instalarSimulaciones();

        console.log(
            "\nBLOQUE A: COMPARACION DE REACTIVOS\n"
        );

        await probar("Cambiar reactivo conserva el ciclo", async () => {
            const primero = await solicitar({reactivoIds:[ids.reactivoA]});
            const segundo = await solicitar({reactivoIds:[ids.reactivoB]});
            assert.equal(segundo.ciclo.claveEstadistica, primero.ciclo.claveEstadistica);
            assert.equal(segundo.cambioCiclo, false);
            assert.equal(documentos.length, 1);
        });
        await probar("Omitir reactivos conserva el ciclo", async () => {
            const primero = await solicitar({reactivoIds:[ids.reactivoA]});
            const segundo = await solicitar();
            assert.equal(segundo.ciclo.claveEstadistica, primero.ciclo.claveEstadistica);
        });

        console.log(
            "\nBLOQUE B: MOTIVOS DE CAMBIO\n"
        );

        await probar("Identificar el primer ciclo", () => {

            assert.equal(
                determinarMotivoCambio(
                    null,
                    identidad()
                ),
                "inicio_control"
            );
        });

        await probar("Identificar continuidad", () => {

            assert.equal(
                determinarMotivoCambio(
                    crearDocumentoBase(),
                    identidad()
                ),
                null
            );
        });

        await probar("Ignorar cambio de reactivo", () => {

            assert.equal(
                determinarMotivoCambio(
                    crearDocumentoBase(),
                    identidad({
                        reactivoIds: [ids.reactivoB]
                    })
                ),
                null
            );
        });

        await probar("Identificar cambio de lote de control", () => {

            assert.equal(
                determinarMotivoCambio(
                    crearDocumentoBase(),
                    identidad({
                        loteControl: "LOTE-CONTROL-002"
                    })
                ),
                "cambio_lote_control"
            );
        });

        await probar("Identificar cambio de configuracion", () => {

            assert.equal(
                determinarMotivoCambio(
                    crearDocumentoBase(),
                    identidad({
                        versionConfiguracion: 2
                    })
                ),
                "cambio_configuracion"
            );
        });

        await probar("Identificar cambios multiples", () => {

            assert.equal(
                determinarMotivoCambio(
                    crearDocumentoBase(),
                    identidad({
                        loteControl: "LOTE-CONTROL-002",
                        versionConfiguracion: 2
                    })
                ),
                "cambio_multiple"
            );
        });

        await probar("Rechazar una identidad incompatible", () => {

            assert.throws(() => {

                determinarMotivoCambio(
                    crearDocumentoBase(),
                    identidad({
                        equipoId: ids.reactivoB
                    })
                );

            }, { status: 409 });
        });

        console.log(
            "\nBLOQUE C: CREACION Y CONTINUIDAD\n"
        );

        await probar("Crear el primer ciclo", async () => {

            const resultado = await solicitar();

            assert.equal(
                resultado.cicloCreado,
                true
            );

            assert.equal(
                resultado.ciclo.numeroCiclo,
                1
            );

            assert.equal(
                resultado.motivo,
                "inicio_control"
            );

            assert.equal(documentos.length, 1);

            assert.deepEqual(
                operaciones,
                ["crear"]
            );
        });

        await probar("Conservar el ciclo activo", async () => {

            documentos.push(
                crearDocumentoBase()
            );

            const resultado = await solicitar();

            assert.equal(
                resultado.cicloCreado,
                false
            );

            assert.equal(
                resultado.ciclo.claveEstadistica,
                identidad().claveEstadistica
            );

            assert.equal(operaciones.length, 0);
        });

        await probar("Crear un ciclo por cambio de lote alternativo", async () => {

            documentos.push(
                crearDocumentoBase()
            );

            const resultado = await solicitar({
                loteControl: "LOTE-CONTROL-002"
            });

            assert.equal(
                resultado.cambioCiclo,
                true
            );

            assert.equal(
                resultado.ciclo.numeroCiclo,
                2
            );

            assert.equal(
                resultado.motivo,
                "cambio_lote_control"
            );

            assert.equal(documentos.length, 2);
        });

        await probar("Cerrar el ciclo anterior", async () => {

            const anterior =
                crearDocumentoBase();

            documentos.push(anterior);

            await solicitar({
                loteControl: "LOTE-CONTROL-002"
            });

            assert.equal(
                anterior.activo,
                false
            );

            assert.equal(
                anterior.cerradoPor,
                uid
            );

            assert.ok(anterior.fechaCierre);
        });

        await probar("Mantener trazabilidad entre ciclos", async () => {

            documentos.push(
                crearDocumentoBase()
            );

            const resultado = await solicitar({
                loteControl: "LOTE-CONTROL-002"
            });

            assert.equal(
                String(
                    resultado.ciclo.cicloAnteriorId
                ),
                ids.ciclo
            );

            assert.equal(
                resultado.cicloAnteriorId,
                ids.ciclo
            );

            assert.deepEqual(
                operaciones,
                ["actualizar", "crear"]
            );
        });

        await probar("Crear un ciclo por cambio de lote de control", async () => {

            documentos.push(
                crearDocumentoBase()
            );

            const resultado = await solicitar({
                loteControl: "LOTE-CONTROL-002"
            });

            assert.equal(
                resultado.motivo,
                "cambio_lote_control"
            );

            assert.equal(
                resultado.ciclo.numeroCiclo,
                2
            );
        });

        await probar("Crear un ciclo por cambio de configuracion", async () => {

            documentos.push(
                crearDocumentoBase()
            );

            const resultado = await solicitar({
                versionConfiguracion: 2
            });

            assert.equal(
                resultado.motivo,
                "cambio_configuracion"
            );

            assert.equal(
                resultado.ciclo.versionConfiguracion,
                2
            );
        });

        await probar("Regresar al lote anterior con una clave nueva", async () => {

            const primero = await solicitar();

            const segundo = await solicitar({
                loteControl: "LOTE-CONTROL-002"
            });

            const tercero = await solicitar();

            assert.equal(
                tercero.ciclo.numeroCiclo,
                3
            );

            const claves = new Set([
                primero.ciclo.claveEstadistica,
                segundo.ciclo.claveEstadistica,
                tercero.ciclo.claveEstadistica
            ]);

            assert.equal(claves.size, 3);

            assert.equal(
                documentos.filter(
                    documento => documento.activo
                ).length,
                1
            );

            assert.equal(documentos.length, 3);
        });

        console.log(
            "\nBLOQUE D: VALIDACIONES Y SEGURIDAD\n"
        );

        await probar("Rechazar una operacion sin transaccion", async () => {

            await assert.rejects(
                solicitar({}, {
                    session: null
                }),
                { status: 500 }
            );

            assert.equal(operaciones.length, 0);
        });

        await probar("Rechazar una transaccion inactiva", async () => {

            await assert.rejects(
                solicitar({}, {
                    session: {
                        inTransaction: () => false
                    }
                }),
                { status: 500 }
            );
        });

        await probar("Rechazar una operacion sin usuario", async () => {

            await assert.rejects(
                solicitar({}, {
                    uid: ""
                }),
                { status: 401 }
            );
        });

        await probar("Rechazar datos de identidad invalidos", async () => {

            await assert.rejects(
                solicitar({
                    loteControl: ""
                }),
                { status: 400 }
            );
        });

        await probar("Rechazar una configuracion desactualizada", async () => {

            documentos.push(
                crearDocumentoBase({
                    versionConfiguracion: 2
                })
            );

            await assert.rejects(
                solicitar(),
                { status: 409 }
            );

            assert.equal(operaciones.length, 0);
        });

        await probar("Rechazar historial sin ciclo activo", async () => {

            documentos.push(
                crearDocumentoBase({
                    activo: false,
                    fechaCierre: new Date(),
                    cerradoPor: uid
                })
            );

            await assert.rejects(
                solicitar(),
                { status: 409 }
            );
        });

        await probar("Rechazar una clave activa inconsistente", async () => {

            documentos.push(
                crearDocumentoBase({
                    claveEstadistica: "a".repeat(64)
                })
            );

            await assert.rejects(
                solicitar(),
                { status: 409 }
            );
        });

        await probar("Propagar un fallo de creacion al controlador transaccional", async () => {

            documentos.push(
                crearDocumentoBase()
            );

            fallarCreacion = true;

            await assert.rejects(
                solicitar({
                    loteControl: "LOTE-CONTROL-002"
                }),
                /Fallo simulado/
            );

            assert.deepEqual(
                operaciones,
                ["actualizar", "crear"]
            );
        });

        console.log(
            "\nBLOQUE E: CONSULTA DEL HISTORIAL\n"
        );

        await probar("Recuperar los ciclos en orden descendente", async () => {

            await solicitar();

            await solicitar({
                loteControl: "LOTE-CONTROL-002"
            });

            await solicitar();

            const historial =
                await consultarCiclosEstadisticos(
                    ids.analito
                );

            assert.deepEqual(
                historial.map(
                    ciclo => ciclo.numeroCiclo
                ),
                [3, 2, 1]
            );

            assert.equal(
                historial[0].activo,
                true
            );

            assert.equal(
                historial[1].activo,
                false
            );

            assert.equal(
                historial[2].activo,
                false
            );
        });

        await probar("Rechazar un identificador de consulta invalido", async () => {

            await assert.rejects(
                consultarCiclosEstadisticos(
                    "identificador-invalido"
                ),
                { status: 400 }
            );
        });

    } finally {

        restaurarSimulaciones();

        restaurarConexion();
        for (const [clave, valor] of Object.entries(entornoOriginal)) {
            if (valor === undefined) delete process.env[clave];
            else process.env[clave] = valor;
        }
    }

    // mostrar el resumen final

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

        conexionMongoDB:
            mongoose.connection.readyState,

        persistenciaRealizada: false,

        operacionesSimuladas: true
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