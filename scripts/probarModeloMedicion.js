const mongoose = require("mongoose");
const assert = require("node:assert/strict");
const Medicion = require("../models/medicion");

// inicializar los contadores de pruebas

let totalPruebas = 0;
let pruebasExitosas = 0;
let pruebasFallidas = 0;

// crear una medicion inicial valida

function crearMedicionInicial() {
  return {
    prueba: "Glucosa Prueba Modelo",
    nivelControl: "Nivel 1",
    lote: "LOTE-PRUEBA-MODELO",
    equipo: "Analizador 01",
    valor: 102,
    fecha: new Date("2026-11-26T12:00:00.000Z"),
    tipoMedicion: "inicial",
    estado: "valida"
  };
}

// crear una medicion de seguimiento valida

function crearMedicionSeguimiento() {
  return {
    ...crearMedicionInicial(),

    tipoMedicion: "seguimiento",

    corridaId: new mongoose.Types.ObjectId(),

    parametrosUtilizados: {
      parametroId: new mongoose.Types.ObjectId(),
      version: 1,
      media: 100,
      desviacionEstandar: 2
    },

    zScore: 1,

    fechaEvaluacion: new Date(),

    versionEvaluacion: "1.0.0"
  };
}

// verificar que una medicion sea aceptada

async function verificarMedicionValida(datos) {

  const medicion = new Medicion(datos);

  await medicion.validate();

  return medicion;

}

// verificar que una medicion sea rechazada

async function verificarMedicionInvalida(datos, campo) {

  const medicion = new Medicion(datos);

  await assert.rejects(
    () => medicion.validate(),
    (error) => {

      assert.equal(
        error.name,
        "ValidationError",
        "Se esperaba un error de validacion de mongoose."
      );

      assert.ok(
        error.errors[campo],
        `Se esperaba un error en el campo ${campo}.`
      );

      return true;

    }
  );

}

// ejecutar una prueba individual

async function ejecutarPrueba(nombre, prueba) {

  totalPruebas++;

  try {

    await prueba();

    pruebasExitosas++;

    console.log(`✔ prueba ${totalPruebas}: ${nombre}`);

  } catch (error) {

    pruebasFallidas++;

    console.error(`✘ prueba ${totalPruebas}: ${nombre}`);

    console.error(`  error: ${error.message}`);

  }

}

// ejecutar todas las pruebas del modelo

async function ejecutarPruebas() {

  console.log("==========================================");
  console.log("pruebas del modelo medicion");
  console.log("==========================================");
  console.log("");

  // prueba 1: medicion inicial valida

  await ejecutarPrueba(
    "medicion inicial valida",
    async () => {

      const medicion = await verificarMedicionValida(
        crearMedicionInicial()
      );

      assert.equal(medicion.tipoMedicion, "inicial");
      assert.equal(medicion.parametrosUtilizados, null);
      assert.equal(medicion.zScore, null);
      assert.equal(medicion.fechaEvaluacion, null);
      assert.equal(medicion.versionEvaluacion, null);

    }
  );

  // prueba 2: medicion inicial con valor infinito

  await ejecutarPrueba(
    "rechazar medicion inicial con valor infinito",
    async () => {

      const datos = crearMedicionInicial();

      datos.valor = Infinity;

      await verificarMedicionInvalida(datos, "valor");

    }
  );

  // prueba 3: medicion inicial sin valor

  await ejecutarPrueba(
    "rechazar medicion inicial sin valor",
    async () => {

      const datos = crearMedicionInicial();

      delete datos.valor;

      await verificarMedicionInvalida(datos, "valor");

    }
  );

  // prueba 4: medicion de seguimiento completa

  await ejecutarPrueba(
    "medicion de seguimiento completa",
    async () => {

      const medicion = await verificarMedicionValida(
        crearMedicionSeguimiento()
      );

      assert.equal(medicion.tipoMedicion, "seguimiento");

      assert.equal(medicion.parametrosUtilizados.version, 1);

      assert.equal(medicion.parametrosUtilizados.media, 100);

      assert.equal(
        medicion.parametrosUtilizados.desviacionEstandar,
        2
      );

      assert.equal(medicion.zScore, 1);

      assert.equal(medicion.versionEvaluacion, "1.0.0");

      assert.ok(medicion.corridaId);

      assert.ok(medicion.fechaEvaluacion instanceof Date);

    }
  );

  // prueba 5: seguimiento sin nivel de control

  await ejecutarPrueba(
    "rechazar seguimiento sin nivel de control",
    async () => {

      const datos = crearMedicionSeguimiento();

      delete datos.nivelControl;

      await verificarMedicionInvalida(datos, "nivelControl");

    }
  );

  // prueba 6: seguimiento sin lote

  await ejecutarPrueba(
    "rechazar seguimiento sin lote",
    async () => {

      const datos = crearMedicionSeguimiento();

      delete datos.lote;

      await verificarMedicionInvalida(datos, "lote");

    }
  );

  // prueba 7: seguimiento sin equipo

  await ejecutarPrueba(
    "rechazar seguimiento sin equipo",
    async () => {

      const datos = crearMedicionSeguimiento();

      delete datos.equipo;

      await verificarMedicionInvalida(datos, "equipo");

    }
  );

  // prueba 8: seguimiento sin corrida

  await ejecutarPrueba(
    "rechazar seguimiento sin corridaId",
    async () => {

      const datos = crearMedicionSeguimiento();

      delete datos.corridaId;

      await verificarMedicionInvalida(datos, "corridaId");

    }
  );

  // prueba 9: seguimiento con corrida invalida

  await ejecutarPrueba(
    "rechazar seguimiento con corridaId invalido",
    async () => {

      const datos = crearMedicionSeguimiento();

      datos.corridaId = "identificador-invalido";

      await verificarMedicionInvalida(datos, "corridaId");

    }
  );

  // prueba 10: seguimiento sin parametros objetivo

  await ejecutarPrueba(
    "rechazar seguimiento sin parametros objetivo",
    async () => {

      const datos = crearMedicionSeguimiento();

      datos.parametrosUtilizados = null;

      await verificarMedicionInvalida(
        datos,
        "parametrosUtilizados"
      );

    }
  );

  // prueba 11: parametros sin identificador

  await ejecutarPrueba(
    "rechazar parametros sin identificador",
    async () => {

      const datos = crearMedicionSeguimiento();

      delete datos.parametrosUtilizados.parametroId;

      await verificarMedicionInvalida(
        datos,
        "parametrosUtilizados.parametroId"
      );

    }
  );

  // prueba 12: parametros con version cero

  await ejecutarPrueba(
    "rechazar parametros con version cero",
    async () => {

      const datos = crearMedicionSeguimiento();

      datos.parametrosUtilizados.version = 0;

      await verificarMedicionInvalida(
        datos,
        "parametrosUtilizados.version"
      );

    }
  );

  // prueba 13: parametros con version decimal

  await ejecutarPrueba(
    "rechazar parametros con version decimal",
    async () => {

      const datos = crearMedicionSeguimiento();

      datos.parametrosUtilizados.version = 1.5;

      await verificarMedicionInvalida(
        datos,
        "parametrosUtilizados.version"
      );

    }
  );

  // prueba 14: parametros con media infinita

  await ejecutarPrueba(
    "rechazar parametros con media infinita",
    async () => {

      const datos = crearMedicionSeguimiento();

      datos.parametrosUtilizados.media = Infinity;

      await verificarMedicionInvalida(
        datos,
        "parametrosUtilizados.media"
      );

    }
  );

  // prueba 15: desviacion estandar igual a cero

  await ejecutarPrueba(
    "rechazar desviacion estandar igual a cero",
    async () => {

      const datos = crearMedicionSeguimiento();

      datos.parametrosUtilizados.desviacionEstandar = 0;

      await verificarMedicionInvalida(
        datos,
        "parametrosUtilizados.desviacionEstandar"
      );

    }
  );

  // prueba 16: desviacion estandar negativa

  await ejecutarPrueba(
    "rechazar desviacion estandar negativa",
    async () => {

      const datos = crearMedicionSeguimiento();

      datos.parametrosUtilizados.desviacionEstandar = -2;

      await verificarMedicionInvalida(
        datos,
        "parametrosUtilizados.desviacionEstandar"
      );

    }
  );

  // prueba 17: seguimiento sin valor z

  await ejecutarPrueba(
    "rechazar seguimiento sin valor z",
    async () => {

      const datos = crearMedicionSeguimiento();

      delete datos.zScore;

      await verificarMedicionInvalida(datos, "zScore");

    }
  );

  // prueba 18: seguimiento con valor z igual a cero

  await ejecutarPrueba(
    "aceptar seguimiento con valor z igual a cero",
    async () => {

      const datos = crearMedicionSeguimiento();

      datos.valor = 100;

      datos.zScore = 0;

      const medicion = await verificarMedicionValida(datos);

      assert.equal(medicion.zScore, 0);

      assert.equal(
        medicion.valor,
        medicion.parametrosUtilizados.media
      );

    }
  );

  // prueba 19: fecha de evaluacion futura

  await ejecutarPrueba(
    "rechazar fecha de evaluacion futura",
    async () => {

      const datos = crearMedicionSeguimiento();

      datos.fechaEvaluacion = new Date(
        Date.now() + 86400000
      );

      await verificarMedicionInvalida(
        datos,
        "fechaEvaluacion"
      );

    }
  );

  // prueba 20: seguimiento sin version de evaluacion

  await ejecutarPrueba(
    "rechazar seguimiento sin version de evaluacion",
    async () => {

      const datos = crearMedicionSeguimiento();

      delete datos.versionEvaluacion;

      await verificarMedicionInvalida(
        datos,
        "versionEvaluacion"
      );

    }
  );

  // calcular el porcentaje de pruebas exitosas

  const porcentajeExitoso =
    (pruebasExitosas / totalPruebas) * 100;

  // mostrar el resumen final

  console.log("");
  console.log("==========================================");
  console.log("resumen de pruebas");
  console.log("==========================================");

  console.log(`total de pruebas: ${totalPruebas}`);

  console.log(`pruebas exitosas: ${pruebasExitosas}`);

  console.log(`pruebas fallidas: ${pruebasFallidas}`);

  console.log(
    `porcentaje exitoso: ${porcentajeExitoso.toFixed(2)}%`
  );

  console.log("");

  if (pruebasFallidas === 0) {

    console.log("todas las pruebas finalizaron correctamente.");

  } else {

    console.error("se detectaron errores en el modelo medicion.");

    process.exitCode = 1;

  }

  console.log("no se realizaron operaciones en mongodb.");

}

// iniciar las pruebas automatizadas

ejecutarPruebas().catch((error) => {

  console.error("error inesperado:", error);

  process.exitCode = 1;

});