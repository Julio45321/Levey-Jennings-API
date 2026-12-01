
const assert = require("node:assert/strict");

const mongoose = require("mongoose");

const {
    verificarContinuidadPorNivelWestgard,
    verificarContinuidadMultinivelWestgard,
    prepararHistorialCombinadoWestgard,
    prepararMedicionesActualesWestgard,
    integrarHistorialesWestgard
} = require("../utils/historialWestgard");

const {
    evaluarWestgardAutomatico
} = require("../utils/westgard");

const resultados = [];

// generar identificadores ficticios

function generarId() {

    return new mongoose.Types.ObjectId().toString();

}

// crear un escenario historico ficticio

function crearEscenario(
    totalNiveles = 2,
    totalCorridas = 3,
    cantidad = 1
) {

    const identidad = {

        prueba: "Glucosa Prueba Integracion Westgard F",

        lote: "LOTE-INTEGRACION-F",

        equipo: "Analizador Temporal",

        fechaCorrida: "2026-11-26"

    };

    const parametrosPorNivel = Array.from(

        { length: totalNiveles },

        (_, indice) => ({

            prueba: identidad.prueba,

            lote: identidad.lote,

            equipo: identidad.equipo,

            nivelControl: `Nivel ${indice + 1}`,

            parametroId: generarId(),

            version: 1,

            media: (indice + 1) * 100,

            desviacionEstandar: (indice + 1) * 2,

            estado: "validado",

            activo: true,

            fechaActivacion: new Date(
                "2026-11-01T12:00:00.000Z"
            )

        })

    );

    const historialesPorNivel =
        parametrosPorNivel.map(parametro => ({

            ...identidad,

            historialPreparado: true,

            nivelControl: parametro.nivelControl,

            parametroId: parametro.parametroId,

            version: parametro.version,

            limiteSolicitado: 9,

            mediciones: []

        }));

    const corridas = [];

    // generar las corridas historicas

    for (let i = 0; i < totalCorridas; i++) {

        const corridaId = generarId();

        const fecha = new Date(
            `${identidad.fechaCorrida}T12:00:00.000Z`
        );

        fecha.setUTCDate(

            fecha.getUTCDate() -
            (totalCorridas - i)

        );

        corridas.push({

            _id: corridaId,

            prueba: identidad.prueba,

            lote: identidad.lote,

            equipo: identidad.equipo,

            fechaCorrida: fecha,

            tipoCorrida: "seguimiento",

            medicionesPorNivel: cantidad,

            N: totalNiveles * cantidad,

            niveles: parametrosPorNivel.map(
                parametro => ({

                    nombre: parametro.nivelControl,
                    cantidadMediciones: cantidad,

                    tipoMedicion: "seguimiento"

                })
            )

        });

        // generar las mediciones de cada nivel

        parametrosPorNivel.forEach(
            (parametro, indice) => {

                for (let numero = 1; numero <= cantidad; numero++) {
                historialesPorNivel[indice]
                    .mediciones.push({
                        numeroMedicion: numero,
                        ordenAnalitico: indice * cantidad + numero,

                        medicionId: generarId(),

                        corridaId,

                        prueba: identidad.prueba,

                        lote: identidad.lote,

                        equipo: identidad.equipo,

                        nivelControl:
                            parametro.nivelControl,

                        fecha: fecha.toISOString(),

                        valor:
                            parametro.media +
                            parametro.desviacionEstandar,

                        parametroId:
                            parametro.parametroId,

                        versionParametros:
                            parametro.parametroId,

                        version: parametro.version,

                        mediaObjetivo:
                            parametro.media,

                        desviacionEstandarObjetivo:
                            parametro.desviacionEstandar,

                        zScore: 1,

                        tipoMedicion: "seguimiento",

                        esCorridaActual: false

                    });
                }

            }
        );

    }

    // preparar el historial multinivel recuperado

    const historialMultinivel = {

        ...identidad,

        historialRecuperado: true,

        totalNiveles,

        totalMedicionesHistoricas:
            totalCorridas * totalNiveles * cantidad,

        historialesPorNivel

    };

    // preparar la cronologia recuperada

    const cronologia = {

        cronologiaRecuperada: true,

        prueba: identidad.prueba,

        equipo: identidad.equipo,

        fechaCorridaActual:
            identidad.fechaCorrida,

        ordenEntreCorridasDeterminado: true,

        corridas

    };

    // preparar las mediciones actuales originales

    const corridaIdActual = generarId();

    const medicionesActuales =
        parametrosPorNivel.flatMap((parametro, indice) => Array.from({length: cantidad}, (_, j) => ({
            numeroMedicion: j + 1,
            ordenAnalitico: indice * cantidad + j + 1,
            _id: generarId(),

            corridaId: corridaIdActual,

            prueba: identidad.prueba,

            lote: identidad.lote,

            equipo: identidad.equipo,

            nivelControl:
                parametro.nivelControl,

            fecha: new Date(
                `${identidad.fechaCorrida}T12:00:00.000Z`
            ),

            valor:
                parametro.media +
                parametro.desviacionEstandar,

            tipoMedicion: "seguimiento",

            estado: "valida"

        })));

    return {

        identidad,

        historialMultinivel,

        cronologia,

        parametrosPorNivel,

        medicionesActuales,

        corridaIdActual

    };

}

// actualizar el contador de mediciones recuperadas

function actualizarContadores(escenario) {

    escenario.historialMultinivel
        .totalMedicionesHistoricas =

        escenario.historialMultinivel
            .historialesPorNivel.reduce(

                (total, historial) =>

                    total + historial.mediciones.length,

                0

            );

}

// verificar la continuidad de un nivel

function verificarNivel(escenario, indice = 0) {

    return verificarContinuidadPorNivelWestgard({

        historialPorNivel:

            escenario.historialMultinivel
                .historialesPorNivel[indice],

        cronologia:

            escenario.cronologia

    });

}

// verificar la continuidad de todos los niveles

function verificarMultinivel(escenario) {

    actualizarContadores(escenario);

    return verificarContinuidadMultinivelWestgard({

        historialMultinivel:

            escenario.historialMultinivel,

        cronologia:

            escenario.cronologia

    });

}

// integrar las funciones reales de westgard

function evaluarEscenario(escenario) {

    const continuidadMultinivel =
        verificarMultinivel(escenario);

    

    const medicionesActualesPreparadas =
        prepararMedicionesActualesWestgard({

            medicionesActuales:
                escenario.medicionesActuales,

            parametrosPorNivel:
                escenario.parametrosPorNivel,

            corridaId:
                escenario.corridaIdActual,

            fechaCorrida:
                escenario.identidad.fechaCorrida

        });

    const historialCombinado = prepararHistorialCombinadoWestgard({
        continuidadMultinivel, cronologia: escenario.cronologia, medicionesActualesPreparadas
    });
    const historialIntegrado =
        integrarHistorialesWestgard({

            medicionesActualesPreparadas,

            continuidadMultinivel,

            historialCombinado

        });

    const resultado =
        evaluarWestgardAutomatico({

            historialIntegrado

        });

    return {

        continuidadMultinivel,

        historialCombinado,

        historialIntegrado,

        resultado

    };

}


// comprobar configuraciones uniformes sin conexion a mongodb
for (const [niveles, cantidad] of [[1,1],[1,2],[2,1],[3,1],[2,2],[3,2]]) {
    for (const rechazo of [false,true]) {
        const nombre = `N${niveles*cantidad} (${niveles}x${cantidad}) ${rechazo ? "rechazo 1-3s" : "sin rechazo"}`;
        try {
            const escenario = crearEscenario(niveles, 8, cantidad);
            for (const historial of escenario.historialMultinivel.historialesPorNivel) {
                historial.mediciones.forEach(m => { m.valor = m.mediaObjetivo; m.zScore = 0; });
            }
            escenario.medicionesActuales.forEach((m,i) => {
                const parametro = escenario.parametrosPorNivel.find(p => p.nivelControl === m.nivelControl);
                m.valor = parametro.media + (rechazo && i === 0 ? 4 * parametro.desviacionEstandar : 0);
            });
            const {historialIntegrado, resultado} = evaluarEscenario(escenario);
            assert.equal(historialIntegrado.totalMedicionesActuales, niveles*cantidad);
            assert.equal(resultado.tieneRechazos, rechazo);
            if (rechazo) assert.ok(resultado.alertas.some(a => a.regla === "1-3s" && a.tipo === "rechazo"));
            resultados.push({nombre, estado:"correcto"});
        } catch (error) {
            resultados.push({nombre, estado:"fallido", error:error.message});
            console.error(error.stack);
        }
    }
}
console.table(resultados);
const exitosas = resultados.filter(r => r.estado === "correcto").length;
console.log({totalPruebas:12, pruebasExitosas:exitosas, pruebasFallidas:12-exitosas});
process.exitCode = exitosas === 12 ? 0 : 1;