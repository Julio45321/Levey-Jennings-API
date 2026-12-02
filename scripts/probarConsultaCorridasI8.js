const { verificarServidor, solicitarSeguro } = require('./seguridadRegresionL987');
require("dotenv").config();

const mongoose = require("mongoose");
const assert = require("node:assert/strict");

const CorridaControl = require("../models/corridaControl");
const Medicion = require("../models/medicion");

const URL_API = "http://127.0.0.1:3000";
const BASE_PRUEBAS = "westgard_integracion_test";

let pruebasExitosas = 0;
let pruebasFallidas = 0;
let pruebasOmitidas = 0;

// normalizar los documentos para realizar comparaciones

function normalizar(documento) {

  return JSON.parse(JSON.stringify(documento));

}

// ejecutar una comprobacion

async function comprobar(nombre, funcion) {

  try {

    await funcion();

    pruebasExitosas++;

    console.log(`[correcto] ${nombre}`);

  } catch (error) {

    pruebasFallidas++;

    console.error(`[error] ${nombre}`);

    console.error(error.message);

  }

}

// consultar una corrida desde la api

async function consultarCorrida(corridaId) {

  const respuesta = await solicitarSeguro(
    `${URL_API}/api/control/corridas/${corridaId}`
  );

  const datos = await respuesta.json();

  return {
    codigo: respuesta.status,
    datos,
  };

}

// ejecutar las pruebas de consulta

async function ejecutarPruebas() {

  try {
    await verificarServidor();

    // comprobar que el entorno sea exclusivamente de pruebas

    if (process.env.MODO_PRUEBAS !== "true") {

      throw new Error(
        "El modo de pruebas debe estar activado."
      );

    }

    await mongoose.connect(
      process.env.MONGODB_URI,
      {
        dbName: BASE_PRUEBAS,
        autoIndex: false,
        autoCreate: false,
        serverSelectionTimeoutMS: 10000,
      }
    );

    assert.equal(
      mongoose.connection.name,
      BASE_PRUEBAS
    );

    console.log(
      "\nBase de datos:",
      mongoose.connection.name
    );

    // seleccionar diferentes tipos de corridas almacenadas

    const escenarios = [

      {
        nombre: "Corrida inicial",
        filtro: {
          tipoCorrida: "inicial",
        },
      },

      {
        nombre: "Corrida mixta",
        filtro: {
          tipoCorrida: "mixta",
        },
      },

      {
        nombre: "Seguimiento con evaluacion parcial",
        filtro: {
          tipoCorrida: "seguimiento",
          estado: "evaluacion_parcial",
        },
      },

      {
        nombre: "Seguimiento con advertencia",
        filtro: {
          tipoCorrida: "seguimiento",
          estado: "advertencia",
        },
      },

      {
        nombre: "Seguimiento rechazado",
        filtro: {
          tipoCorrida: "seguimiento",
          estado: "rechazada",
        },
      },

      {
        nombre: "Seguimiento aceptado",
        filtro: {
          tipoCorrida: "seguimiento",
          estado: "aceptada",
        },
      },

    ];

    for (const escenario of escenarios) {

      const corrida = await CorridaControl.findOne(
        escenario.filtro
      )
        .sort({ createdAt: -1, _id: -1 })
        .lean();

      if (!corrida) {

        pruebasOmitidas += 5;

        console.log(
          `\n[omitido] ${escenario.nombre}: no existe una corrida disponible.`
        );

        continue;

      }

      console.log(
        `\n========== ${escenario.nombre} ==========`
      );

      console.log(
        "Corrida:",
        String(corrida._id)
      );

      const mediciones = await Medicion.find({

        corridaId: corrida._id,

      })
        .sort({
          nivelControl: 1,
          numeroMedicion: 1,
          _id: 1,
        })
        .lean();

      const corridaOriginal = normalizar(corrida);

      const medicionesOriginales =
        normalizar(mediciones);

      const respuesta = await consultarCorrida(
        corrida._id
      );

      // comprobacion 1

      await comprobar(
        "Respuesta http e identidad de la corrida",
        async () => {

          assert.equal(respuesta.codigo, 200);

          assert.equal(
            respuesta.datos.corridaId,
            String(corrida._id)
          );

          assert.equal(
            respuesta.datos.prueba,
            corrida.prueba
          );

          assert.equal(
            respuesta.datos.lote,
            corrida.lote
          );

          assert.equal(
            respuesta.datos.equipo,
            corrida.equipo
          );

          assert.equal(
            respuesta.datos.estado,
            corrida.estado
          );

          assert.equal(
            respuesta.datos.tipoCorrida,
            corrida.tipoCorrida
          );

        }
      );

      // comprobacion 2

      await comprobar(
        "Integridad de las mediciones recuperadas",
        async () => {

          assert.equal(
            respuesta.datos.N,
            corrida.N
          );

          assert.equal(
            respuesta.datos.mediciones.length,
            corrida.N
          );

          assert.deepEqual(
            respuesta.datos.mediciones,
            medicionesOriginales
          );

        }
      );

      // comprobacion 3

      await comprobar(
        "Clasificacion correcta de grubbs y westgard",
        async () => {

          const iniciales = mediciones.filter(
            (m) => m.tipoMedicion === "inicial"
          );

          const seguimiento = mediciones.filter(
            (m) => m.tipoMedicion === "seguimiento"
          );

          assert.equal(
            respuesta.datos.aplicaGrubbs,
            iniciales.length > 0
          );

          assert.equal(
            respuesta.datos.aplicaWestgard,
            seguimiento.length > 0
          );

          assert.equal(
            respuesta.datos.resumen.totalIniciales,
            iniciales.length
          );

          assert.equal(
            respuesta.datos.resumen.totalSeguimiento,
            seguimiento.length
          );

        }
      );

      // comprobacion 4

      await comprobar(
        "Conservar la evaluacion original de westgard",
        async () => {

          const evaluacionEsperada =
  corrida.tipoCorrida === "inicial"
    ? null
    : corridaOriginal.evaluacionWestgard;

assert.deepEqual(
  respuesta.datos.evaluacionWestgard,
  evaluacionEsperada
);

          assert.equal(
            respuesta.datos.consultaRetrospectiva,
            true
          );

          assert.equal(
            respuesta.datos.evaluacionRecalculada,
            false
          );

          if (corrida.tipoCorrida === "inicial") {

            assert.equal(
              respuesta.datos.evaluacionWestgard,
              null
            );

          } else {

            assert.ok(
              respuesta.datos.evaluacionWestgard
            );

          }

        }
      );

      // comprobacion 5

      await comprobar(
        "La consulta no modifica los documentos",
        async () => {

          const segundaRespuesta =
            await consultarCorrida(corrida._id);

          assert.equal(
            segundaRespuesta.codigo,
            200
          );

          assert.deepEqual(
            segundaRespuesta.datos,
            respuesta.datos
          );

          const corridaActual =
            await CorridaControl.findById(
              corrida._id
            ).lean();

          const medicionesActuales =
            await Medicion.find({

              corridaId: corrida._id,

            })
              .sort({
                nivelControl: 1,
                numeroMedicion: 1,
                _id: 1,
              })
              .lean();

          assert.deepEqual(
            normalizar(corridaActual),
            corridaOriginal
          );

          assert.deepEqual(
            normalizar(medicionesActuales),
            medicionesOriginales
          );

        }
      );

    }

  } catch (error) {

    console.error(
      "\nError general:",
      error.message
    );

    process.exitCode = 1;

  } finally {

    await mongoose.disconnect();

    console.log("\nConexion con MongoDB cerrada.");

    console.log("\nRESUMEN FINAL DEL BLOQUE I8");

    console.log({

      pruebasPlanificadas: 30,

      pruebasEjecutadas:
        pruebasExitosas + pruebasFallidas,

      pruebasExitosas,

      pruebasFallidas,

      pruebasOmitidas,

      pruebasNoEjecutadas:
        30 -
        pruebasExitosas -
        pruebasFallidas -
        pruebasOmitidas,

    });

    if (
      pruebasFallidas > 0 ||
      pruebasExitosas !== 30 || pruebasOmitidas > 0
    ) {

      process.exitCode = 1;

    }

  }

}

ejecutarPruebas();
