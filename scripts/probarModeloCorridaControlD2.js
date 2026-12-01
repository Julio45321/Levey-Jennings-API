require("dotenv").config();

const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const CorridaControl = require(
    "../models/corridaControl"
);

let exitosas = 0;
let fallidas = 0;

// generar un identificador exclusivo para las pruebas
const identificadorPrueba =
    new mongoose.Types.ObjectId().toString();

const nombrePrueba =
    `Glucosa Prueba Indice ${identificadorPrueba}`;

// generar los datos ficticios de una corrida
function crearDatosBase() {

    return {
        prueba: nombrePrueba,

        lote: "LOTE-PRUEBA-D",

        equipo: "Analizador 01",

        fechaCorrida: new Date(
            "2026-11-26T12:00:00.000Z"
        ),

        tipoCorrida: "inicial",

        niveles: [
            {
                nombre: "Nivel 1",
                tipo: "normal",
                tipoMedicion: "inicial"
            }
        ],

        medicionesPorNivel: 1,

        N: 1,

        estado: "registrada"
    };
}

// registrar una corrida dentro de una transaccion
async function registrarCorrida(datos, session) {

    const corrida = new CorridaControl(datos);

    await corrida.save({
        session
    });

    return corrida;
}

// verificar que mongodb rechace un duplicado
async function rechazarDuplicado(datos, session) {

    await assert.rejects(
        () => registrarCorrida(datos, session),
        error => {

            assert.equal(
                error.code,
                11000,
                `Se esperaba el error 11000: ${error.message}`
            );

            assert.deepEqual(
                error.keyPattern,
                {
                    prueba: 1,
                    equipo: 1,
                    fechaCorrida: 1
                }
            );

            return true;
        }
    );
}

// ejecutar una prueba con una transaccion independiente
async function probar(nombre, funcion) {

    const session = await mongoose.startSession();

    let errorPrueba = null;

    try {

        // iniciar una transaccion temporal
        session.startTransaction();

        await funcion(session);

    } catch (error) {

        errorPrueba = error;

    } finally {

        try {

            // cancelar cualquier transaccion activa
            if (session.inTransaction()) {

                await session.abortTransaction();
            }

        } finally {

            // liberar los recursos de la sesion
            await session.endSession();
        }
    }

    // registrar el resultado de la prueba
    if (errorPrueba) {

        fallidas++;

        console.error(`[error] ${nombre}`);

        console.error(errorPrueba.message);

    } else {

        exitosas++;

        console.log(`[correcto] ${nombre}`);
    }
}

// ejecutar las pruebas del indice unico
async function ejecutarPruebas() {

    console.log("\npruebas del modelo corridacontrol");

    console.log(
        "bloque d - parte 2: prevencion de duplicados\n"
    );

    try {

        // obtener la cadena de conexion
        const uri = process.env.MONGODB_URI
            || process.env.MONGO_URI;

        assert.ok(
            uri,
            "No se encontro la cadena de conexion."
        );

        // conectar sin modificar los indices
        await mongoose.connect(uri, {
            autoIndex: false,
            autoCreate: false
        });

        // verificar la base de datos
        assert.equal(
            mongoose.connection.name,
            "levey_jennings"
        );

        console.log("conexion establecida");

        console.log(
            "base de datos:",
            mongoose.connection.name
        );

        console.log(
            "identificador de prueba:",
            identificadorPrueba
        );

        // verificar que exista el indice unico
        const indices =
            await CorridaControl.collection.indexes();

        const indice = indices.find(
            elemento =>
                elemento.name === "corrida_diaria_unica"
        );

        assert.ok(
            indice,
            "No existe el indice corrida_diaria_unica."
        );

        assert.equal(indice.unique, true);

        // verificar que no existan registros de esta prueba
        const filtroPrueba = {
            prueba: {
                $in: [
                    nombrePrueba,
                    `${nombrePrueba} Alternativa`
                ]
            }
        };

        const documentosIniciales =
            await CorridaControl.countDocuments(
                filtroPrueba
            );

        assert.equal(documentosIniciales, 0);

        console.log("\nresultados de las pruebas:\n");

        // prueba 1
        await probar(
            "Registrar una corrida nueva",
            async session => {

                const corrida =
                    await registrarCorrida(
                        crearDatosBase(),
                        session
                    );

                assert.ok(corrida._id);

                const total =
                    await CorridaControl.countDocuments({
                        prueba: nombrePrueba
                    }).session(session);

                assert.equal(total, 1);
            }
        );

        // prueba 2
        await probar(
            "Rechazar corrida duplicada",
            async session => {

                await registrarCorrida(
                    crearDatosBase(),
                    session
                );

                await rechazarDuplicado(
                    crearDatosBase(),
                    session
                );
            }
        );

        // prueba 3
        await probar(
            "Rechazar duplicado con diferente lote",
            async session => {

                await registrarCorrida(
                    crearDatosBase(),
                    session
                );

                const datos = crearDatosBase();

                datos.lote = "LOTE-DIFERENTE";

                await rechazarDuplicado(
                    datos,
                    session
                );
            }
        );

        // prueba 4
        await probar(
            "Rechazar duplicado con diferentes niveles",
            async session => {

                await registrarCorrida(
                    crearDatosBase(),
                    session
                );

                const datos = crearDatosBase();

                datos.niveles.push({
                    nombre: "Nivel 2",
                    tipo: "alto",
                    tipoMedicion: "inicial"
                });

                datos.N = 2;

                await rechazarDuplicado(
                    datos,
                    session
                );
            }
        );

        // prueba 5
        await probar(
            "Rechazar duplicado con diferente hora",
            async session => {

                await registrarCorrida(
                    crearDatosBase(),
                    session
                );

                const datos = crearDatosBase();

                datos.fechaCorrida = new Date(
                    "2026-11-26T18:35:00.000Z"
                );

                await rechazarDuplicado(
                    datos,
                    session
                );
            }
        );

        // prueba 6
        await probar(
            "Permitir corrida con diferente equipo",
            async session => {

                await registrarCorrida(
                    crearDatosBase(),
                    session
                );

                const datos = crearDatosBase();

                datos.equipo = "Analizador 02";

                await registrarCorrida(
                    datos,
                    session
                );

                const total =
                    await CorridaControl.countDocuments({
                        prueba: nombrePrueba
                    }).session(session);

                assert.equal(total, 2);
            }
        );

        // prueba 7
        await probar(
            "Permitir corrida de diferente prueba",
            async session => {

                await registrarCorrida(
                    crearDatosBase(),
                    session
                );

                const datos = crearDatosBase();

                datos.prueba =
                    `${nombrePrueba} Alternativa`;

                await registrarCorrida(
                    datos,
                    session
                );

                const total =
                    await CorridaControl.countDocuments(
                        filtroPrueba
                    ).session(session);

                assert.equal(total, 2);
            }
        );

        // prueba 8
        await probar(
            "Permitir corrida de otro dia",
            async session => {

                await registrarCorrida(
                    crearDatosBase(),
                    session
                );

                const datos = crearDatosBase();

                datos.fechaCorrida = new Date(
                    "2026-11-25T12:00:00.000Z"
                );

                await registrarCorrida(
                    datos,
                    session
                );

                const total =
                    await CorridaControl.countDocuments({
                        prueba: nombrePrueba
                    }).session(session);

                assert.equal(total, 2);
            }
        );

        // prueba 9
        await probar(
            "Rechazar duplicado con diferente etapa",
            async session => {

                await registrarCorrida(
                    crearDatosBase(),
                    session
                );

                const datos = crearDatosBase();

                datos.tipoCorrida = "seguimiento";

                datos.niveles[0].tipoMedicion =
                    "seguimiento";

                datos.estado = "pendiente_evaluacion";

                await rechazarDuplicado(
                    datos,
                    session
                );
            }
        );

        // prueba 10
        await probar(
            "Conservar compatibilidad del indice parcial",
            async session => {

                await registrarCorrida(
                    crearDatosBase(),
                    session
                );

                const datos = crearDatosBase();

                datos.tipoCorrida = null;

                datos.niveles[0].tipoMedicion = null;

                await registrarCorrida(
                    datos,
                    session
                );

                const total =
                    await CorridaControl.countDocuments({
                        prueba: nombrePrueba
                    }).session(session);

                assert.equal(total, 2);
            }
        );

        // comprobar que las transacciones fueron canceladas
        const documentosRestantes =
            await CorridaControl.countDocuments(
                filtroPrueba
            );

        const pruebaExitosa =
            exitosas === 10 &&
            fallidas === 0 &&
            documentosRestantes === 0;

        // mostrar el resumen de resultados
        console.log("\n==============================");

        console.log(
            "resumen del bloque d - parte 2"
        );

        console.log("==============================");

        console.table({
            totalPruebas: exitosas + fallidas,
            exitosas,
            fallidas,
            documentosRestantes,
            pruebaExitosa
        });

        if (!pruebaExitosa) {

            process.exitCode = 1;
        }

    } finally {

        // cerrar la conexion con mongodb
        await mongoose.disconnect();

        console.log("\nconexion cerrada");
    }
}

// iniciar las pruebas
ejecutarPruebas().catch(error => {

    console.error(error);

    process.exitCode = 1;
});