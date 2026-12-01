
const assert = require("node:assert/strict");

// definir la direccion de nuestra api
const API_URL = "http://localhost:3000";

// definir el conjunto de control de prueba
const conjuntoControl = {
    prueba: "Glucosa Prueba Origen Grubbs 01",
    lote: "LOTE-ORIGEN-GRUBBS-001",
    equipo: "Analizador 01"
};

// definir los valores ficticios del nivel 1
const valoresNivel1 = [
    100, 101, 99, 102, 98,
    100, 101, 99, 100, 102,
    98, 101, 99, 100, 102,
    98, 100, 101, 99, 100
];

// definir los valores ficticios del nivel 2
const valoresNivel2 = [
    200, 202, 198, 201, 199,
    200, 198, 202, 200, 199,
    201, 202, 198, 200, 201,
    199, 202, 198, 200, 200
];

// contadores de corridas y mediciones
let corridasRegistradas = 0;
let medicionesRegistradas = 0;

// almacenar los analisis generados
const analisisGenerados = [];

// consultar las mediciones existentes
async function consultarMediciones() {

    const filtros = new URLSearchParams(conjuntoControl);

    const respuesta = await fetch(
        `${API_URL}/api/control/historial?${filtros}`
    );

    const resultado = await respuesta.json();

    if (!respuesta.ok) {

        throw new Error(
            resultado.mensaje ||
            "No se pudo consultar el historial."
        );

    }

    assert.ok(Array.isArray(resultado.mediciones));

    // verificar la identidad exacta de las mediciones
    return resultado.mediciones.filter(medicion =>

        medicion.prueba === conjuntoControl.prueba &&
        medicion.lote === conjuntoControl.lote &&
        medicion.equipo === conjuntoControl.equipo

    );

}

// comprobar las condiciones iniciales
async function verificarEstadoInicial() {

    const mediciones = await consultarMediciones();

    // exigir exclusivamente las dos mediciones iniciales
    assert.equal(
        mediciones.length,
        2,
        "El conjunto debe contener exactamente dos mediciones iniciales."
    );

    const nivel1 = mediciones.find(
        medicion => medicion.nivelControl === "Nivel 1"
    );

    const nivel2 = mediciones.find(
        medicion => medicion.nivelControl === "Nivel 2"
    );

    assert.ok(nivel1);
    assert.ok(nivel2);

    // verificar los valores iniciales
    assert.equal(nivel1.valor, 100);
    assert.equal(nivel2.valor, 200);

    // verificar las fechas iniciales
    assert.equal(
        new Date(nivel1.fecha).toISOString().slice(0, 10),
        "2026-11-01"
    );

    assert.equal(
        new Date(nivel2.fecha).toISOString().slice(0, 10),
        "2026-11-01"
    );

    // verificar la corrida original
    assert.equal(
        String(nivel1.corridaId),
        "6b0736a596bf50f3c918d913"
    );

    assert.equal(
        String(nivel2.corridaId),
        "6b0736a596bf50f3c918d913"
    );

    // verificar el estado de las mediciones
    assert.equal(nivel1.estado, "valida");
    assert.equal(nivel2.estado, "valida");

    assert.equal(nivel1.tipoMedicion, "inicial");
    assert.equal(nivel2.tipoMedicion, "inicial");

    assert.equal(nivel1.analisisId, null);
    assert.equal(nivel2.analisisId, null);

    console.log("[correcto] estado inicial verificado");

}

// registrar una corrida de control
async function registrarCorrida(dia) {

    const fecha =
        `2026-11-${String(dia).padStart(2, "0")}`;

    // comprobar que la fecha no se encuentre registrada
    const medicionesExistentes = await consultarMediciones();

    assert.equal(
        medicionesExistentes.length,
        (dia - 1) * 2,
        "La cantidad de mediciones existentes no es la esperada."
    );

    const fechaRegistrada = medicionesExistentes.some(
        medicion =>
            new Date(medicion.fecha)
                .toISOString()
                .slice(0, 10) === fecha
    );

    assert.equal(
        fechaRegistrada,
        false,
        `Ya existen mediciones para la fecha ${fecha}.`
    );

    // preparar los datos de la corrida
    const datosCorrida = {

        ...conjuntoControl,

        fechaCorrida: fecha,

        numeroNiveles: 2,

        medicionesPorNivel: 1,

        N: 2,

        mediciones: [

            {
                nivelControl: "Nivel 1",
                tipoNivel: "normal",
                numeroMedicion: 1,
                fecha,
                valor: valoresNivel1[dia - 1]
            },

            {
                nivelControl: "Nivel 2",
                tipoNivel: "alto",
                numeroMedicion: 1,
                fecha,
                valor: valoresNivel2[dia - 1]
            }

        ]

    };

    // enviar la corrida a nuestra api
    const respuesta = await fetch(
        `${API_URL}/api/control/registrar-corrida`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(datosCorrida)
        }
    );

    const resultado = await respuesta.json();

    if (respuesta.status !== 201) {

        throw new Error(
            `Error en la corrida ${dia}: ` +
            JSON.stringify(resultado)
        );

    }

    // contabilizar la respuesta de registro exitoso
    corridasRegistradas++;

    medicionesRegistradas +=
        resultado.totalMedicionesGuardadas;

    // verificar los datos generales de la respuesta
    assert.ok(resultado.corridaId);
    assert.equal(resultado.prueba, conjuntoControl.prueba);
    assert.equal(resultado.numeroNiveles, 2);
    assert.equal(resultado.medicionesPorNivel, 1);
    assert.equal(resultado.N, 2);
    assert.equal(resultado.totalMedicionesGuardadas, 2);
    assert.equal(resultado.estado, "registrada");

    // verificar el progreso de grubbs
    assert.ok(
        Array.isArray(resultado.progresoGrubbsPorNivel)
    );

    assert.equal(
        resultado.progresoGrubbsPorNivel.length,
        2
    );

    const nivelesVerificados = new Set();

    for (const progreso of resultado.progresoGrubbsPorNivel) {

        assert.ok(
            ["Nivel 1", "Nivel 2"].includes(
                progreso.nivelControl
            )
        );

        assert.equal(
            nivelesVerificados.has(progreso.nivelControl),
            false
        );

        nivelesVerificados.add(progreso.nivelControl);

        assert.equal(
            progreso.medicionesAcumuladas,
            dia
        );

        assert.equal(
            progreso.medicionesRequeridas,
            20
        );

        assert.equal(
            progreso.medicionesFaltantes,
            20 - dia
        );

        assert.equal(
            progreso.conjuntoCompleto,
            dia === 20
        );

        // comprobar que no se genere grubbs antes de tiempo
        if (dia < 20) {

            assert.equal(
                progreso.analisisAutomatico,
                null
            );

        }

        // comprobar los analisis generados
        if (dia === 20) {

            const analisis = progreso.analisisAutomatico;

            assert.ok(analisis);

            assert.equal(analisis.creado, true);
            assert.equal(analisis.estado, "completo");
            assert.equal(analisis.totalMediciones, 20);
            assert.equal(analisis.esAtipico, false);
            assert.equal(analisis.requiereRevisionEmpate, false);
            assert.ok(analisis.analisisId);

            analisisGenerados.push({

                nivelControl: progreso.nivelControl,

                analisisId: analisis.analisisId,

                estado: analisis.estado,

                totalMediciones: analisis.totalMediciones,

                esAtipico: analisis.esAtipico

            });

        }

    }

    console.log(
        `[correcto] corrida ${dia}/20 | ` +
        `${fecha} | ` +
        `nivel 1: ${valoresNivel1[dia - 1]} | ` +
        `nivel 2: ${valoresNivel2[dia - 1]}`
    );

}

// verificar las mediciones finales
async function verificarEstadoFinal() {

    const mediciones = await consultarMediciones();

    assert.equal(mediciones.length, 40);

    assert.equal(analisisGenerados.length, 2);

    assert.equal(
        new Set(
            analisisGenerados.map(
                analisis => String(analisis.analisisId)
            )
        ).size,
        2
    );

    const corridas = new Set();

    // verificar cada nivel de control
    for (const nivelControl of ["Nivel 1", "Nivel 2"]) {

        const medicionesNivel = mediciones.filter(
            medicion =>
                medicion.nivelControl === nivelControl
        );

        assert.equal(medicionesNivel.length, 20);

        const analisis = analisisGenerados.find(
            elemento =>
                elemento.nivelControl === nivelControl
        );

        assert.ok(analisis);

        const valoresEsperados =
            nivelControl === "Nivel 1"
                ? valoresNivel1
                : valoresNivel2;

        // comprobar los valores y fechas registrados
        for (let dia = 1; dia <= 20; dia++) {

            const fecha =
                `2026-11-${String(dia).padStart(2, "0")}`;

            const coincidencias = medicionesNivel.filter(
                medicion =>
                    new Date(medicion.fecha)
                        .toISOString()
                        .slice(0, 10) === fecha
            );

            assert.equal(coincidencias.length, 1);

            const medicion = coincidencias[0];

            assert.equal(
                medicion.valor,
                valoresEsperados[dia - 1]
            );

            assert.equal(medicion.estado, "valida");

            assert.equal(
                medicion.tipoMedicion,
                "inicial"
            );

            assert.equal(
                String(medicion.analisisId),
                String(analisis.analisisId)
            );

            assert.ok(medicion.corridaId);

            corridas.add(String(medicion.corridaId));

        }

        console.log(
            `[correcto] ${nivelControl}: ` +
            "20 mediciones verificadas y vinculadas"
        );

    }

    // comprobar las corridas registradas
    assert.equal(corridas.size, 20);

    // comprobar que cada corrida contiene ambos niveles
    for (const corridaId of corridas) {

        const medicionesCorrida = mediciones.filter(
            medicion =>
                String(medicion.corridaId) === corridaId
        );

        assert.equal(medicionesCorrida.length, 2);

        assert.equal(
            new Set(
                medicionesCorrida.map(
                    medicion => medicion.nivelControl
                )
            ).size,
            2
        );

        assert.equal(
            new Set(
                medicionesCorrida.map(
                    medicion =>
                        new Date(medicion.fecha)
                            .toISOString()
                            .slice(0, 10)
                )
            ).size,
            1
        );

    }

    console.log(
        "[correcto] 20 corridas y 40 mediciones verificadas"
    );

}

// ejecutar el proceso completo
async function ejecutarPrueba() {

    try {

        console.log(
            "\nIniciando prueba de origen de Grubbs...\n"
        );

        // verificar los datos antes de registrar corridas
        await verificarEstadoInicial();

        // registrar exclusivamente las 19 corridas restantes
        for (let dia = 2; dia <= 20; dia++) {

            await registrarCorrida(dia);

        }

        // verificar las mediciones guardadas
        await verificarEstadoFinal();

        // mostrar los resultados finales
        console.log("\n========================================");
        console.log("resumen de prueba de origen de grubbs");
        console.log("========================================");

        console.log({

            corridasIniciales: 1,

            corridasNuevas: corridasRegistradas,

            totalCorridas: corridasRegistradas + 1,

            medicionesIniciales: 2,

            medicionesNuevas: medicionesRegistradas,

            totalMediciones: medicionesRegistradas + 2,

            totalAnalisisGenerados: analisisGenerados.length,

            pruebaExitosa: true

        });

        console.log("\nAnalisis generados:");

        console.log(
            JSON.stringify(analisisGenerados, null, 4)
        );

    } catch (error) {

        console.error("\n[error]", error.message);

        console.error({

            corridasConfirmadasPorApi: corridasRegistradas,

            medicionesConfirmadasPorApi: medicionesRegistradas,

            pruebaExitosa: false

        });

        console.error(
            "\nNo vuelvas a ejecutar el script sin revisar el historial."
        );

        process.exitCode = 1;

    }

}

// iniciar la prueba
ejecutarPrueba();
