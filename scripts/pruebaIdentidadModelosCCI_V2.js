
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Medicion = require("../models/medicion");
const CorridaControl = require("../models/corridaControl");
const Analisis = require("../models/analisis");
const ParametroControl = require("../models/parametroControl");
const RegistroDiario = require("../models/registroDiario");

const {
    generarIdentidadEstadistica
} = require("../utils/identidadEstadisticaCCI_V2");

// configurar el entorno de pruebas

const entornoAnterior = process.env.CCI_V2_ENABLED;

process.env.CCI_V2_ENABLED = "true";

const id = () => new mongoose.Types.ObjectId();

const ids = {

    departamento: id(),

    analito: id(),

    equipo: id(),

    reactivo: id(),

    ciclo: id()
};

// generar una identidad estadistica valida

function crearIdentidad() {

    const datos = {

        departamentoId: String(ids.departamento),

        analitoId: String(ids.analito),

        equipoId: String(ids.equipo),


        loteControl: "CONTROL-001",

        versionConfiguracion: 1,

        cicloEstadisticoId: String(ids.ciclo)
    };

    const identidad =
        generarIdentidadEstadistica(datos);

    return {

        departamentoId: ids.departamento,

        analitoId: ids.analito,

        equipoId: ids.equipo,


        lote: datos.loteControl,

        versionConfiguracion: 1,

        cicloEstadisticoId: ids.ciclo,

        claveEstadistica:
            identidad.claveEstadistica
    };
}

// definir los datos basicos de cada modelo

const modelos = [

    {
        nombre: "Medicion",
        modelo: Medicion,
        base: () => ({

            prueba: "Glucosa",

            nivelControl: "Nivel 1",

            equipo: "Analizador demo",

            lote: "CONTROL-001",

            valor: 100,

            fecha: new Date("2026-12-08"),

            tipoMedicion: "inicial",

            estado: "valida",

            registroDiarioId: id()
        })
    },

    {
        nombre: "CorridaControl",
        modelo: CorridaControl,
        base: () => ({

            prueba: "Glucosa",

            equipo: "Analizador demo",

            lote: "CONTROL-001",

            fechaCorrida:
                new Date("2026-12-08"),

            tipoCorrida: "inicial",

            niveles: [{

                nombre: "Nivel 1",

                tipo: "bajo",

                cantidadMediciones: 1,

                tipoMedicion: "inicial"
            }],

            numeroNiveles: 1,

            medicionesPorNivel: 1,

            N: 1,

            registroDiarioId: id()
        })
    },

    {
        nombre: "Analisis",
        modelo: Analisis,
        base: () => ({

            prueba: "Glucosa",

            nivelControl: "Nivel 1",

            equipo: "Analizador demo",

            lote: "CONTROL-001",

            estado: "en_recopilacion"
        })
    },

    {
        nombre: "ParametroControl",
        modelo: ParametroControl,
        base: () => ({

            prueba: "Glucosa",

            nivelControl: "Nivel 1",

            equipo: "Analizador demo",

            lote: "CONTROL-001",

            media: 100,

            desviacionEstandar: 2,

            version: 1,

            estado: "pendiente_validacion",

            activo: false
        })
    }
];

// inicializar los contadores

let totalPruebas = 0;
let pruebasExitosas = 0;
let pruebasFallidas = 0;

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

        console.error(error.message);
    }
}

// recuperar los errores de validacion

async function obtenerErrores(documento) {

    try {

        await documento.validate();

        return {};

    } catch (error) {

        if (error.name !== "ValidationError") {

            throw error;
        }

        return error.errors;
    }
}

// comprobar que la identidad no produce errores

async function identidadAceptada(
    documento,
    campo = "claveEstadistica"
) {

    const errores =
        await obtenerErrores(documento);

    assert.equal(

        errores[campo],

        undefined,

        errores[campo]?.message
    );
}

// comprobar que la identidad produce un error

async function identidadRechazada(
    documento,
    campo = "claveEstadistica"
) {

    const errores =
        await obtenerErrores(documento);

    assert.ok(

        errores[campo],

        `Se esperaba un error en ${campo}.`
    );
}

// crear una jornada con una fila pendiente

function crearJornadaPendiente() {

    return {

        departamentoId: ids.departamento,

        nombreDepartamento: "Quimica Clinica",

        fechaRegistro:
            new Date("2026-12-08"),

        creadoPor: "uid-pruebas",

        analitos: [{

            analitoId: ids.analito,

            equipoId: ids.equipo,

            nombre: "Glucosa",

            codigo: "GLU",

            unidadMedida: "mg/dL",

            equipo: {

                nombre: "Analizador demo",

                codigo: "EQ1",

                numeroSerie: "SERIE-001",

                modelo: "MODELO-001",

                marca: "Demo",

                ubicacion: "Quimica Clinica"
            },

            nivelesControl: [{

                nivelControl: "Nivel 1",

                tipoNivel: "bajo"
            }],

            medicionesPorNivel: 1,

            versionConfiguracion: 1,

            estado: "pendiente"
        }]
    };
}

// crear una jornada con una fila registrada

function crearJornadaRegistrada() {

    const jornada =
        crearJornadaPendiente();

    const identidad =
        crearIdentidad();

    Object.assign(jornada.analitos[0], {

        estado: "registrado",

        corridaId: id(),

        registradoPor: "uid-pruebas",

        fechaCaptura:
            new Date("2026-12-08T16:00:00Z"),

        loteControl: identidad.lote,

        cicloEstadisticoId:
            identidad.cicloEstadisticoId,

        claveEstadistica:
            identidad.claveEstadistica,

        reactivos: [{

            reactivoId: ids.reactivo,

            nombre: "Reactivo glucosa",

            codigoReactivo: "R-001",


            fechaCaducidad:
                new Date("2027-06-30")
        }]
    });

    return jornada;
}

// ejecutar las pruebas

async function main() {

    assert.equal(
        mongoose.connection.readyState,
        0
    );

    // ejecutar ocho pruebas por modelo

    for (const configuracion of modelos) {

        const {
            nombre,
            modelo,
            base
        } = configuracion;

        console.log(
            `\nBLOQUE: ${nombre}\n`
        );

        await probar(
            `${nombre}: identidad completa aceptada`,
            async () => {

                const documento = new modelo({

                    ...base(),

                    ...crearIdentidad()
                });

                await identidadAceptada(documento);
            }
        );

        await probar(
            `${nombre}: identidad ausente rechazada`,
            async () => {

                const documento =
                    new modelo(base());
                    documento.registroDiarioId = undefined;

                await identidadRechazada(documento);
            }
        );

        await probar(
            `${nombre}: identidad parcial rechazada`,
            async () => {

                const documento = new modelo({

                    ...base(),

                    cicloEstadisticoId: ids.ciclo
                });

                await identidadRechazada(documento);
            }
        );

        await probar(
            `${nombre}: clave incorrecta rechazada`,
            async () => {

                const documento = new modelo({

                    ...base(),

                    ...crearIdentidad(),

                    claveEstadistica:
                        "a".repeat(64)
                });

                await identidadRechazada(documento);
            }
        );

        await probar(
            `${nombre}: cambio de lote de control rechazado`,
            async () => {

                const documento = new modelo({

                    ...base(),

                    ...crearIdentidad(),

                    lote: "CONTROL-002"
                });

                await identidadRechazada(documento);
            }
        );

        await probar(
            `${nombre}: cambio de ciclo rechazado`,
            async () => {

                const documento = new modelo({

                    ...base(),

                    ...crearIdentidad(),

                    cicloEstadisticoId: id()
                });

                await identidadRechazada(documento);
            }
        );

        await probar(
            `${nombre}: cambio de version rechazado`,
            async () => {

                const documento = new modelo({

                    ...base(),

                    ...crearIdentidad(),

                    versionConfiguracion: 2
                });

                await identidadRechazada(documento);
            }
        );

        await probar(
            `${nombre}: compatibilidad con documentos anteriores`,
            async () => {

                process.env.CCI_V2_ENABLED =
                    "false";

                try {

                    const documento =
                        new modelo(base());
                    documento.registroDiarioId = undefined;

                    await identidadAceptada(documento);

                } finally {

                    process.env.CCI_V2_ENABLED =
                        "true";
                }
            }
        );
    }

    for (const {nombre, modelo, base} of modelos.slice(0, 2)) {
        await probar(`${nombre}: registro diario sin identidad rechazado`, async () => {
            process.env.CCI_V2_ENABLED = "false";
            try { await identidadRechazada(new modelo(base())); }
            finally { process.env.CCI_V2_ENABLED = "true"; }
        });
    }

    // ejecutar ocho pruebas del registro diario

    console.log(
        "\nBLOQUE: RegistroDiario\n"
    );

    await probar(
        "Fila pendiente con version y sin ciclo aceptada",
        async () => {

            const documento =
                new RegistroDiario(
                    crearJornadaPendiente()
                );

            await documento.validate();

            assert.equal(
                documento.analitos[0].estado,
                "pendiente"
            );
        }
    );

    await probar(
        "Fila registrada con identidad completa aceptada",
        async () => {

            const documento =
                new RegistroDiario(
                    crearJornadaRegistrada()
                );

            await documento.validate();

            assert.equal(
                documento.totalRegistrados,
                1
            );
        }
    );

    await probar(
        "Fila registrada sin ciclo rechazada",
        async () => {

            const datos =
                crearJornadaRegistrada();

            delete datos.analitos[0]
                .cicloEstadisticoId;

            await identidadRechazada(

                new RegistroDiario(datos),

                "analitos.0.claveEstadistica"
            );
        }
    );

    await probar(
        "Fila registrada con clave incorrecta rechazada",
        async () => {

            const datos =
                crearJornadaRegistrada();

            datos.analitos[0].claveEstadistica =
                "a".repeat(64);

            await identidadRechazada(

                new RegistroDiario(datos),

                "analitos.0.claveEstadistica"
            );
        }
    );

    await probar(
        "Fila registrada con reactivo diferente aceptada",
        async () => {

            const datos =
                crearJornadaRegistrada();

            datos.analitos[0].reactivos[0]
                .reactivoId = id();

            await identidadAceptada(

                new RegistroDiario(datos),

                "analitos.0.claveEstadistica"
            );
        }
    );

    await probar(
        "Fila registrada con version diferente rechazada",
        async () => {

            const datos =
                crearJornadaRegistrada();

            datos.analitos[0]
                .versionConfiguracion = 2;

            await identidadRechazada(

                new RegistroDiario(datos),

                "analitos.0.claveEstadistica"
            );
        }
    );

    await probar(
        "Fila registrada con lote diferente rechazada",
        async () => {

            const datos =
                crearJornadaRegistrada();

            datos.analitos[0].loteControl =
                "CONTROL-002";

            await identidadRechazada(

                new RegistroDiario(datos),

                "analitos.0.claveEstadistica"
            );
        }
    );

    await probar(
        "Fila pendiente con ciclo asignado rechazada",
        async () => {

            const datos =
                crearJornadaPendiente();

            datos.analitos[0]
                .cicloEstadisticoId = ids.ciclo;

            await identidadRechazada(

                new RegistroDiario(datos),

                "analitos.0.estado"
            );
        }
    );

    // mostrar el resumen final

    console.log("\n====================================");
    console.log("RESUMEN FINAL IDENTIDAD MODELOS CCI V2");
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

        if (entornoAnterior === undefined) {

            delete process.env.CCI_V2_ENABLED;

        } else {

            process.env.CCI_V2_ENABLED =
                entornoAnterior;
        }
    });
