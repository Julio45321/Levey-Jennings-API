const { verificarServidor, solicitarSeguro } = require('./seguridadRegresionL987');
require("dotenv").config();

const mongoose = require("mongoose");
const assert = require("node:assert/strict");

const Analisis = require("../models/analisis");
const Medicion = require("../models/medicion");

const {
  obtenerFechaLaboratorio,
  normalizarFechaLaboratorio,
} = require("../utils/fechasLaboratorio");

const URL_API = "http://127.0.0.1:3000";

const BASE_PRUEBAS = "westgard_integracion_test";

let pruebasExitosas = 0;

let pruebasFallidas = 0;

let analisisId = null;

// ejecutar una comprobacion

async function comprobar(nombre, funcion) {

  try {

    await funcion();

    pruebasExitosas++;

    console.log(`\n[correcto] ${nombre}`);

  } catch (error) {

    pruebasFallidas++;

    console.error(`\n[error] ${nombre}`);

    console.error(error.message);

    throw error;

  }

}

// realizar una solicitud a la api

async function solicitar(
  ruta,
  metodo = "GET",
  datos = null,
  encabezados = {}
) {

  const opciones = {

    method: metodo,

    headers: {
      "Content-Type": "application/json",
      ...encabezados,
    },

  };

  if (datos !== null) {

    opciones.body = JSON.stringify(datos);

  }

  const respuesta = await solicitarSeguro(
    `${URL_API}${ruta}`,
    opciones
  );

  const contenido = await respuesta.json();

  return {

    codigo: respuesta.status,

    datos: contenido,

  };

}

// ejecutar las pruebas de resolucion de empates

async function ejecutarPruebas() {

  try {
    await verificarServidor();

    // impedir la ejecucion fuera del modo de pruebas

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

    const identificador =
      new mongoose.Types.ObjectId();

    const prueba =
      `Glucosa Empate I6 ${identificador}`;

    const fecha = obtenerFechaLaboratorio();

    const fechaMedicion =
      normalizarFechaLaboratorio(fecha);

    const identidad = {

      prueba,

      nivelControl: "Nivel 1",

      lote: "LOTE-PRUEBAS-I6",

      equipo: "Analizador Temporal",

    };

    // preparar un analisis ficticio con empate significativo

    const analisis = await Analisis.create({

      ...identidad,

      estado: "requiere_revision_empate",

      medicionesRequeridas: 20,

      totalMediciones: 20,

      totalMedicionesValidas: 0,

      media: null,

      desviacionEstandar: null,

      coeficienteVariacion: null,

      versionReemplazos: 0,

    });

    analisisId = String(analisis._id);

    const valores = [

      50,

      ...Array(18).fill(100),

      150,

    ];

    await Medicion.insertMany(

      valores.map((valor) => ({

        ...identidad,

        analisisId: analisis._id,

        tipoMedicion: "inicial",

        fecha: fechaMedicion,

        valor,

        estado: "valida",

      }))

    );

    console.log("\nAnalisis ficticio:", analisisId);

    let evidencia;

    let medicionInferior;

    let medicionSuperior;

    // prueba 1

    await comprobar(
      "Consultar evidencia del empate",
      async () => {

        const respuesta = await solicitar(
          `/api/control/evidencia-empate/${analisisId}`
        );

        assert.equal(respuesta.codigo, 200);

        evidencia = respuesta.datos;

        assert.equal(
          evidencia.resultadoGrubbs.requiereRevisionEmpate,
          true
        );

        assert.equal(
          evidencia.resumen.totalCandidatas,
          20
        );

        assert.equal(
          evidencia.medicionesExtremas.length,
          2
        );

        assert.equal(
          evidencia.permiteGenerarParametros,
          false
        );

        assert.match(
          evidencia.firmaConjunto,
          /^[a-f0-9]{64}$/
        );

        medicionInferior =
          evidencia.medicionesExtremas.find(
            (m) => m.valor === 50
          );

        medicionSuperior =
          evidencia.medicionesExtremas.find(
            (m) => m.valor === 150
          );

        assert.ok(medicionInferior);

        assert.ok(medicionSuperior);

      }
    );

    const investigacion = {

      observaciones:
        "Investigacion simulada con datos ficticios.",

      motivo:
        "Motivo tecnico simulado para pruebas de software.",

      autorizadoPor:
        "Responsable ficticio I6",

      firmaConjunto:
        evidencia.firmaConjunto,

    };

    // prueba 2

    await comprobar(
      "Rechazar una firma incorrecta",
      async () => {

        const respuesta = await solicitar(

          `/api/control/resolver-empate/${analisisId}`,

          "PATCH",

          {
            ...investigacion,
            decision: "conservar",
            firmaConjunto: "firma-incorrecta",
          }

        );

        assert.equal(respuesta.codigo, 409);

        assert.equal(
          respuesta.datos.codigo,
          "CONJUNTO_MODIFICADO"
        );

      }
    );

    // prueba 3

    await comprobar(
      "Rechazar una investigacion sin observaciones",
      async () => {

        const respuesta = await solicitar(

          `/api/control/resolver-empate/${analisisId}`,

          "PATCH",

          {
            ...investigacion,
            decision: "conservar",
            observaciones: "",
          }

        );

        assert.equal(respuesta.codigo, 400);

      }
    );

    // prueba 4

    await comprobar(
      "Rechazar una exclusion sin responsable",
      async () => {

        const respuesta = await solicitar(

          `/api/control/resolver-empate/${analisisId}`,

          "PATCH",

          {
            ...investigacion,
            decision: "excluir",
            medicionId: medicionInferior.id,
            autorizadoPor: "",
          }

        );

        assert.equal(respuesta.codigo, 400);

      }
    );

    // prueba 5

    await comprobar(
      "Impedir excluir una medicion no extrema",
      async () => {

        const medicionNormal = await Medicion.findOne({

          analisisId,

          valor: 100,

        });

        const respuesta = await solicitar(

          `/api/control/resolver-empate/${analisisId}`,

          "PATCH",

          {
            ...investigacion,
            decision: "excluir",
            medicionId: String(medicionNormal._id),
          }

        );

        assert.equal(respuesta.codigo, 400);

      }
    );

    // prueba 6

    await comprobar(
      "Documentar la conservacion sin aprobar el empate",
      async () => {

        const respuesta = await solicitar(

          `/api/control/resolver-empate/${analisisId}`,

          "PATCH",

          {
            ...investigacion,
            decision: "conservar",
          }

        );

        assert.equal(respuesta.codigo, 200);

        assert.equal(
          respuesta.datos.estado,
          "requiere_revision_empate"
        );

        assert.equal(
          respuesta.datos.permiteGenerarParametros,
          false
        );

      }
    );

    // prueba 7

    await comprobar(
      "Verificar la investigacion guardada en mongodb",
      async () => {

        const documento =
          await Analisis.findById(analisisId);

        assert.equal(
          documento.investigacionesEmpate.length,
          1
        );

        assert.equal(
          documento.investigacionesEmpate[0].decision,
          "conservar"
        );

        assert.equal(documento.media, null);

        assert.equal(
          documento.totalMedicionesValidas,
          0
        );

      }
    );

    // prueba 8

    await comprobar(
      "Impedir generar parametros con empate significativo",
      async () => {

        const respuesta = await solicitar(

          `/api/control/analisis/${analisisId}/registrar-parametros`,

          "POST",

          {}

        );

        assert.equal(respuesta.codigo, 409);

      }
    );

    // prueba 9

    await comprobar(
      "Excluir una medicion extrema con documentacion",
      async () => {

        const respuesta = await solicitar(

          `/api/control/resolver-empate/${analisisId}`,

          "PATCH",

          {
            ...investigacion,
            decision: "excluir",
            medicionId: medicionInferior.id,
          }

        );

        assert.equal(respuesta.codigo, 200);

        assert.equal(
          respuesta.datos.estado,
          "requiere_reemplazo"
        );

        assert.equal(
          respuesta.datos.totalValidas,
          19
        );

      }
    );

    // prueba 10

    await comprobar(
      "Verificar el historial de ambas investigaciones",
      async () => {

        const documento =
          await Analisis.findById(analisisId);

        const excluida =
          await Medicion.findById(
            medicionInferior.id
          );

        assert.equal(
          documento.investigacionesEmpate.length,
          2
        );

        assert.equal(
          documento.investigacionesEmpate[1].decision,
          "excluir"
        );

        assert.equal(
          excluida.estado,
          "excluida"
        );

        assert.equal(
          excluida.exclusion.autorizadoPor,
          investigacion.autorizadoPor
        );

        assert.equal(
          documento.totalMediciones,
          20
        );

      }
    );

    let primerReemplazo;

    const claveReemplazo =
      `reemplazo-i6-${identificador}-1`;

    // prueba 11

    await comprobar(
      "Registrar el primer reemplazo con trazabilidad",
      async () => {

        const respuesta = await solicitar(

          `/api/control/agregar-reemplazo/${analisisId}`,

          "POST",

          {
            fecha,
            valor: 100,
          },

          {
            "Idempotency-Key": claveReemplazo,
          }

        );

        assert.equal(respuesta.codigo, 201);

        primerReemplazo = respuesta.datos.medicion;

        assert.equal(
          primerReemplazo.esReemplazo,
          true
        );

        assert.equal(
          String(primerReemplazo.reemplazaMedicionId),
          medicionInferior.id
        );

        assert.equal(
          primerReemplazo.numeroReemplazo,
          1
        );

      }
    );

    // prueba 12

    await comprobar(
      "Detectar el segundo valor atipico",
      async () => {

        const documento =
          await Analisis.findById(analisisId);

        const sospechosa =
          await Medicion.findById(
            medicionSuperior.id
          );

        assert.equal(
          documento.estado,
          "pendiente_revision"
        );

        assert.equal(
          sospechosa.estado,
          "pendiente_revision"
        );

        assert.equal(
          documento.totalMediciones,
          21
        );

      }
    );

    // prueba 13

    await comprobar(
      "Impedir duplicar el primer reemplazo",
      async () => {

        const respuesta = await solicitar(

          `/api/control/agregar-reemplazo/${analisisId}`,

          "POST",

          {
            fecha,
            valor: 100,
          },

          {
            "Idempotency-Key": claveReemplazo,
          }

        );

        assert.equal(respuesta.codigo, 200);

        const total = await Medicion.countDocuments({
          analisisId,
        });

        assert.equal(total, 21);

      }
    );

    // prueba 14

    await comprobar(
      "Excluir el segundo valor atipico",
      async () => {

        const respuesta = await solicitar(

          `/api/control/revisar-medicion/${medicionSuperior.id}`,

          "PATCH",

          {
            decision: "excluir",

            observaciones:
              "Segunda investigacion simulada.",

            motivo:
              "Exclusion ficticia para verificar el flujo.",

            autorizadoPor:
              "Responsable ficticio I6",
          }

        );

        assert.equal(respuesta.codigo, 200);

        const documento =
          await Analisis.findById(analisisId);

        assert.equal(
          documento.estado,
          "requiere_reemplazo"
        );

        assert.equal(
          documento.totalMedicionesValidas,
          19
        );

      }
    );

    // prueba 15

    await comprobar(
      "Registrar el segundo reemplazo",
      async () => {

        const respuesta = await solicitar(

          `/api/control/agregar-reemplazo/${analisisId}`,

          "POST",

          {
            fecha,
            valor: 101,
          },

          {
            "Idempotency-Key":
              `reemplazo-i6-${identificador}-2`,
          }

        );

        assert.equal(respuesta.codigo, 201);

        assert.equal(
          respuesta.datos.medicion.numeroReemplazo,
          2
        );

        assert.equal(
          String(
            respuesta.datos.medicion.reemplazaMedicionId
          ),
          medicionSuperior.id
        );

      }
    );

    // prueba 16

    await comprobar(
      "Detectar el nuevo atipico sin perder su trazabilidad",
      async () => {

        const documento =
          await Analisis.findById(analisisId);

        const reemplazo =
          await Medicion.findOne({

            analisisId,

            numeroReemplazo: 2,

          });

        assert.equal(
          documento.estado,
          "pendiente_revision"
        );

        assert.equal(
          reemplazo.estado,
          "pendiente_revision"
        );

        assert.equal(
          documento.totalMediciones,
          22
        );

        assert.equal(documento.media, null);

        assert.equal(
          documento.totalMedicionesValidas,
          19
        );

      }
    );

    // prueba 17

    await comprobar(
      "Conservar el segundo reemplazo tras su investigacion",
      async () => {

        const reemplazo =
          await Medicion.findOne({

            analisisId,

            numeroReemplazo: 2,

          });

        const respuesta = await solicitar(

          `/api/control/revisar-medicion/${reemplazo._id}`,

          "PATCH",

          {
            decision: "conservar",

            observaciones:
              "Conservacion simulada para verificar el flujo.",
          }

        );

        assert.equal(respuesta.codigo, 200);

      }
    );

    // prueba 18

    await comprobar(
      "Verificar las estadisticas y los conteos definitivos",
      async () => {

        const documento =
          await Analisis.findById(analisisId);

        const mediciones =
          await Medicion.find({ analisisId });

        const validas = mediciones.filter(
          (m) => m.estado === "valida"
        );

        const excluidas = mediciones.filter(
          (m) => m.estado === "excluida"
        );

        const pendientes = mediciones.filter(
          (m) => m.estado === "pendiente_revision"
        );

        assert.equal(mediciones.length, 22);

        assert.equal(validas.length, 20);

        assert.equal(excluidas.length, 2);

        assert.equal(pendientes.length, 0);

        assert.equal(
          documento.estado,
          "completo"
        );

        assert.equal(
          documento.totalMediciones,
          22
        );

        assert.equal(
          documento.totalMedicionesValidas,
          20
        );

        assert.equal(
          documento.mediciones.length,
          20
        );

        assert.equal(documento.media, 100.05);

        assert.equal(
          documento.desviacionEstandar,
          0.2236
        );

        console.log("\nEstadisticas finales:");

        console.log({

          media: documento.media,

          desviacionEstandar:
            documento.desviacionEstandar,

          coeficienteVariacion:
            documento.coeficienteVariacion,

          totalRegistradas: mediciones.length,

          totalValidas: validas.length,

          totalExcluidas: excluidas.length,

          totalPendientes: pendientes.length,

          estado: documento.estado,

        });

      }
    );

  } catch (error) {

    console.error(
      "\nEjecucion interrumpida:",
      error.message
    );

    process.exitCode = 1;

  } finally {

    await mongoose.disconnect();

    console.log("\nConexion con MongoDB cerrada.");

    console.log("\nRESUMEN FINAL DEL BLOQUE I6");

    console.log({

      pruebasPlanificadas: 18,

      pruebasEjecutadas:
        pruebasExitosas + pruebasFallidas,

      pruebasExitosas,

      pruebasFallidas,

      pruebasNoEjecutadas:
        18 - pruebasExitosas - pruebasFallidas,

      analisisId,

    });

  }

}

ejecutarPruebas();
