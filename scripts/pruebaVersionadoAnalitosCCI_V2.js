
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Analito = require("../models/analito");
const Equipo = require("../models/equipo");
const Departamento = require("../models/departamento");

const {
    actualizarAnalito
} = require("../services/analitos.service");

// definir los identificadores de prueba

const ids = {
    analito: "111111111111111111111111",
    departamento: "222222222222222222222222",
    equipo: "333333333333333333333333",
    otroEquipo: "444444444444444444444444"
};

const uid = "usuario-pruebas-cci-v2";

// definir la configuracion inicial

const datosBase = {
    _id: ids.analito,
    departamentoId: ids.departamento,
    equipoId: ids.equipo,
    nombre: "Glucosa",
    codigo: "GLU",
    unidadMedida: "mg/dL",
    metodo: "Hexoquinasa",
    nivelesControl: [
        {
            nivelControl: "Nivel 1",
            tipoNivel: "bajo"
        },
        {
            nivelControl: "Nivel 2",
            tipoNivel: "alto"
        }
    ],
    medicionesPorNivel: 1,
    descripcion: "Analito de prueba",
    orden: 1,
    activo: true,
    versionConfiguracion: 1
};

// conservar las funciones originales

const originales = {
    analitoFindById: Analito.findById,
    analitoFindOneAndUpdate: Analito.findOneAndUpdate,
    equipoFindById: Equipo.findById,
    departamentoFindById: Departamento.findById
};

const descriptorEstado =
    Object.getOwnPropertyDescriptor(
        mongoose.connection,
        "readyState"
    );

const descriptorNombre =
    Object.getOwnPropertyDescriptor(
        mongoose.connection,
        "name"
    );

// inicializar las variables de prueba

let documento;
let operaciones;
let simularConflicto;
let departamentoActivo;
let equipoActivo;

let totalPruebas = 0;
let pruebasExitosas = 0;
let pruebasFallidas = 0;

// reiniciar los datos entre pruebas

function reiniciar() {

    documento = structuredClone(datosBase);

    operaciones = [];

    simularConflicto = false;

    departamentoActivo = true;

    equipoActivo = true;
}

// simular el estado de conexion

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

// restaurar el estado de conexion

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

// instalar las operaciones simuladas

function instalarSimulaciones() {

    Analito.findById = function (id) {

        return {

            async lean() {

                if (
                    !documento ||
                    String(documento._id) !== String(id)
                ) {

                    return null;
                }

                return structuredClone(documento);
            }
        };
    };

    Departamento.findById = function (id) {

        return {

            select() {

                return this;
            },

            async lean() {

                if (String(id) !== ids.departamento) {

                    return null;
                }

                return {
                    _id: ids.departamento,
                    activo: departamentoActivo
                };
            }
        };
    };

    Equipo.findById = function (id) {

        return {

            select() {

                return this;
            },

            async lean() {

                if (String(id) !== ids.equipo) {

                    return null;
                }

                return {
                    _id: ids.equipo,
                    departamentoId: ids.departamento,
                    activo: equipoActivo
                };
            }
        };
    };

    Analito.findOneAndUpdate =
        async function (filtro, cambios, opciones) {

            operaciones.push({
                filtro: structuredClone(filtro),
                cambios: structuredClone(cambios),
                opciones: structuredClone(opciones)
            });

            if (simularConflicto) {

                documento.versionConfiguracion++;

                return null;
            }

            if (!documento) {

                return null;
            }

            const coincide = Object.entries(filtro)
                .every(([campo, valor]) => {

                    return (
                        String(documento[campo]) ===
                        String(valor)
                    );
                });

            if (!coincide) {

                return null;
            }

            const candidato = {
                ...documento,
                ...cambios.$set
            };

            // comprobar las validaciones del modelo

            const modelo = new Analito({
                ...candidato,
                creadoPor: uid
            });

            await modelo.validate();

            documento = structuredClone(candidato);

            return structuredClone(documento);
        };
}

// restaurar las funciones originales

function restaurarSimulaciones() {

    Analito.findById =
        originales.analitoFindById;

    Analito.findOneAndUpdate =
        originales.analitoFindOneAndUpdate;

    Equipo.findById =
        originales.equipoFindById;

    Departamento.findById =
        originales.departamentoFindById;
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

// solicitar una actualizacion

function actualizar(datos, responsable = uid) {

    return actualizarAnalito(
        ids.analito,
        datos,
        responsable
    );
}

// comprobar la version resultante

async function comprobarVersion(datos, esperada) {

    const resultado = await actualizar(datos);

    assert.equal(
        resultado.versionConfiguracion,
        esperada
    );

    assert.equal(
        documento.versionConfiguracion,
        esperada
    );

    return resultado;
}

// ejecutar todas las pruebas

async function ejecutarPruebas() {

    assert.equal(
        mongoose.connection.readyState,
        0,
        "No debe existir una conexion real."
    );

    simularConexion();

    instalarSimulaciones();

    try {

        console.log(
            "\nBLOQUE A: CAMBIOS ESTADISTICOS\n"
        );

        await probar("Cambio de unidad de medida", async () => {

            await comprobarVersion({
                unidadMedida: "mmol/L"
            }, 2);
        });

        await probar("Cambio de metodo analitico", async () => {

            await comprobarVersion({
                metodo: "Glucosa oxidasa"
            }, 2);
        });

        await probar("Cambio de cantidad de mediciones", async () => {

            await comprobarVersion({
                medicionesPorNivel: 2
            }, 2);
        });

        await probar("Agregar un nivel de control", async () => {

            await comprobarVersion({
                nivelesControl: [
                    ...datosBase.nivelesControl,
                    {
                        nivelControl: "Nivel 3",
                        tipoNivel: "normal"
                    }
                ]
            }, 2);
        });

        await probar("Eliminar un nivel de control", async () => {

            await comprobarVersion({
                nivelesControl: [
                    datosBase.nivelesControl[0]
                ]
            }, 2);
        });

        await probar("Cambiar el tipo de nivel", async () => {

            await comprobarVersion({
                nivelesControl: [
                    {
                        nivelControl: "Nivel 1",
                        tipoNivel: "normal"
                    },
                    datosBase.nivelesControl[1]
                ]
            }, 2);
        });

        await probar("Cambios multiples incrementan una sola version", async () => {

            await comprobarVersion({
                unidadMedida: "mmol/L",
                metodo: "Glucosa oxidasa",
                medicionesPorNivel: 2
            }, 2);
        });

        await probar("Cambios estadisticos sucesivos", async () => {

            await comprobarVersion({
                medicionesPorNivel: 2
            }, 2);

            await comprobarVersion({
                metodo: "Glucosa oxidasa"
            }, 3);

            await comprobarVersion({
                unidadMedida: "mmol/L"
            }, 4);
        });

        console.log(
            "\nBLOQUE B: CAMBIOS NO ESTADISTICOS\n"
        );

        await probar("Cambiar nombre conserva version", async () => {

            await comprobarVersion({
                nombre: "Glucosa serica"
            }, 1);
        });

        await probar("Cambiar descripcion conserva version", async () => {

            await comprobarVersion({
                descripcion: "Descripcion actualizada"
            }, 1);
        });

        await probar("Cambiar orden conserva version", async () => {

            await comprobarVersion({
                orden: 5
            }, 1);
        });

        await probar("Misma unidad conserva version", async () => {

            await comprobarVersion({
                unidadMedida: "mg/dL"
            }, 1);
        });

        await probar("Mismo metodo conserva version", async () => {

            await comprobarVersion({
                metodo: "Hexoquinasa"
            }, 1);
        });

        await probar("Misma cantidad conserva version", async () => {

            await comprobarVersion({
                medicionesPorNivel: 1
            }, 1);
        });

        await probar("Mismos niveles conservan version", async () => {

            await comprobarVersion({
                nivelesControl:
                    structuredClone(datosBase.nivelesControl)
            }, 1);
        });

        await probar("Reordenar niveles conserva version", async () => {

            await comprobarVersion({
                nivelesControl:
                    [...datosBase.nivelesControl].reverse()
            }, 1);
        });

        await probar("Espacios adicionales conservan version", async () => {

            await comprobarVersion({
                metodo: "  Hexoquinasa  ",
                unidadMedida: "  mg/dL  "
            }, 1);
        });

        console.log(
            "\nBLOQUE C: PROTECCIONES\n"
        );

        await probar("Rechazar version enviada por el usuario", async () => {

            await assert.rejects(
                actualizar({
                    versionConfiguracion: 50
                }),
                { status: 400 }
            );

            assert.equal(operaciones.length, 0);
        });

        await probar("Rechazar cambio de equipo", async () => {

            await assert.rejects(
                actualizar({
                    equipoId: ids.otroEquipo
                }),
                { status: 409 }
            );
        });

        await probar("Rechazar cambio de departamento", async () => {

            await assert.rejects(
                actualizar({
                    departamentoId: ids.otroEquipo
                }),
                { status: 409 }
            );
        });

        await probar("Rechazar cambio de codigo", async () => {

            await assert.rejects(
                actualizar({
                    codigo: "GLU-002"
                }),
                { status: 409 }
            );
        });

        await probar("Rechazar version almacenada inexistente", async () => {

            delete documento.versionConfiguracion;

            await assert.rejects(
                actualizar({
                    metodo: "Glucosa oxidasa"
                }),
                { status: 409 }
            );
        });

        await probar("Rechazar version almacenada igual a cero", async () => {

            documento.versionConfiguracion = 0;

            await assert.rejects(
                actualizar({
                    medicionesPorNivel: 2
                }),
                { status: 409 }
            );
        });

        await probar("Rechazar version almacenada decimal", async () => {

            documento.versionConfiguracion = 1.5;

            await assert.rejects(
                actualizar({
                    medicionesPorNivel: 2
                }),
                { status: 409 }
            );
        });

        await probar("Rechazar desbordamiento de version", async () => {

            documento.versionConfiguracion =
                Number.MAX_SAFE_INTEGER;

            await assert.rejects(
                actualizar({
                    medicionesPorNivel: 2
                }),
                { status: 409 }
            );
        });

        await probar("Rechazar niveles duplicados", async () => {

            await assert.rejects(
                actualizar({
                    nivelesControl: [
                        datosBase.nivelesControl[0],
                        datosBase.nivelesControl[0]
                    ]
                }),
                { status: 400 }
            );
        });

        await probar("Rechazar cantidad de mediciones invalida", async () => {

            await assert.rejects(
                actualizar({
                    medicionesPorNivel: 3
                }),
                { status: 400 }
            );
        });

        await probar("Rechazar actualizacion sin usuario", async () => {

            await assert.rejects(
                actualizar({
                    metodo: "Glucosa oxidasa"
                }, ""),
                { status: 401 }
            );
        });

        await probar("Rechazar departamento inactivo", async () => {

            departamentoActivo = false;

            await assert.rejects(
                actualizar({
                    medicionesPorNivel: 2
                }),
                { status: 409 }
            );
        });

        await probar("Rechazar equipo inactivo", async () => {

            equipoActivo = false;

            await assert.rejects(
                actualizar({
                    medicionesPorNivel: 2
                }),
                { status: 409 }
            );
        });

        console.log(
            "\nBLOQUE D: CONCURRENCIA Y TRAZABILIDAD\n"
        );

        await probar("Incluir version anterior en el filtro", async () => {

            await actualizar({
                medicionesPorNivel: 2
            });

            assert.equal(
                operaciones[0].filtro.versionConfiguracion,
                1
            );

            assert.equal(
                operaciones[0].cambios.$set.versionConfiguracion,
                2
            );
        });

        await probar("Detectar conflicto de actualizacion", async () => {

            simularConflicto = true;

            await assert.rejects(
                actualizar({
                    medicionesPorNivel: 2
                }),
                { status: 409 }
            );

            assert.equal(
                documento.medicionesPorNivel,
                1
            );
        });

        await probar("Registrar usuario responsable", async () => {

            const resultado = await actualizar({
                medicionesPorNivel: 2
            });

            assert.equal(
                resultado.actualizadoPor,
                uid
            );
        });

        await probar("Solicitar validadores en la actualizacion", async () => {

            await actualizar({
                medicionesPorNivel: 2
            });

            assert.equal(
                operaciones[0].opciones.runValidators,
                true
            );

            assert.equal(
                operaciones[0].opciones.new,
                true
            );
        });

        await probar("Regresar a configuracion anterior crea nueva version", async () => {

            await comprobarVersion({
                metodo: "Glucosa oxidasa"
            }, 2);

            await comprobarVersion({
                metodo: "Hexoquinasa"
            }, 3);
        });

    } finally {

        restaurarSimulaciones();

        restaurarConexion();
    }

    // mostrar el resumen final

    console.log("\n====================================");
    console.log("RESUMEN FINAL DEL VERSIONADO");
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
