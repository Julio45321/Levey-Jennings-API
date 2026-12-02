const { verificarServidor, solicitarSeguro } = require('./seguridadRegresionL987');
require("dotenv").config({ quiet: true });

const mongoose = require("mongoose");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Analisis = require("../models/analisis");
const Medicion = require("../models/medicion");
const CorridaControl = require("../models/corridaControl");

const {
  generarGraficaLeveyJennings
} = require("../utils/grafica");

const BASE_DATOS = "westgard_integracion_test";
const API = "http://127.0.0.1:3000";

const carpetaGraficas = path.join(
  __dirname,
  "graficasJ6", String(Date.now())
);

const resumen = {
  totalPruebas: 0,
  pruebasExitosas: 0,
  pruebasFallidas: 0,
  pruebasOmitidas: 0
};

// ejecutar una prueba individual

async function ejecutarPrueba(nombre, funcion) {

  resumen.totalPruebas++;

  try {

    const resultado = await funcion();

    if (resultado === false) {

      resumen.pruebasOmitidas++;

      console.log(`[OMITIDA] ${nombre}`);

      return;

    }

    resumen.pruebasExitosas++;

    console.log(`[CORRECTA] ${nombre}`);

  } catch (error) {
    if (error?.interrupcionHTTP) throw error;


    resumen.pruebasFallidas++;

    console.error(`[ERROR] ${nombre}`);
    console.error(error.message);

  }

}

// comprobar la estructura basica de una imagen png

function verificarPNG(buffer) {

  const firmaPNG = Buffer.from([
    137, 80, 78, 71, 13, 10, 26, 10
  ]);

  assert.ok(
    buffer.length > 24,
    "La imagen esta vacia o incompleta."
  );

  assert.ok(
    buffer.subarray(0, 8).equals(firmaPNG),
    "La firma del archivo PNG no es valida."
  );

  assert.equal(
    buffer.readUInt32BE(16),
    1200,
    "El ancho de la imagen no coincide."
  );

  assert.equal(
    buffer.readUInt32BE(20),
    650,
    "El alto de la imagen no coincide."
  );

}

// solicitar una imagen a la api

async function solicitarGrafica(ruta, nombreArchivo) {

  const respuesta = await solicitarSeguro(`${API}${ruta}`);

  if (respuesta.status !== 200) {

    throw new Error(
      `HTTP ${respuesta.status}: ${await respuesta.text()}`
    );

  }

  assert.match(
    respuesta.headers.get("content-type") || "",
    /^image\/png/
  );

  assert.equal(
    respuesta.headers.get("cache-control"),
    "no-store"
  );

  const buffer = Buffer.from(
    await respuesta.arrayBuffer()
  );

  verificarPNG(buffer);

  fs.writeFileSync(
    path.join(carpetaGraficas, nombreArchivo),
    buffer
  );

  return respuesta.headers;

}

// buscar un escenario de seguimiento

async function buscarEscenario(filtro) {

  const corrida = await CorridaControl.findOne({
    tipoCorrida: "seguimiento",
    ...filtro
  })
    .sort({ createdAt: -1 })
    .lean();

  if (!corrida) {
    return null;
  }

  const medicion = await Medicion.findOne({
    corridaId: corrida._id,
    tipoMedicion: "seguimiento"
  }).lean();

  if (!medicion?.parametrosUtilizados) {
    return null;
  }

  return {
    corrida,
    medicion,
    filtros: {
      prueba: medicion.prueba,
      nivelControl: medicion.nivelControl,
      lote: medicion.lote,
      equipo: medicion.equipo,
      version: String(
        medicion.parametrosUtilizados.version
      )
    }
  };

}

// construir la ruta de seguimiento

function construirRuta(filtros) {

  const parametros = new URLSearchParams(filtros);

  return `/api/control/grafica?${parametros.toString()}`;

}

// comprobar las cantidades de seguimiento contra los registros almacenados

async function verificarCantidadesSeguimiento(headers, escenario, fecha) {
  const { version, ...identidad } = escenario.filtros;
  const inicio = new Date(`${fecha}T00:00:00.000Z`);
  const fin = new Date(`${fecha}T23:59:59.999Z`);
  const mediciones = await Medicion.find({
    ...identidad,
    tipoMedicion: "seguimiento",
    "parametrosUtilizados.version": Number(version),
    fecha: { $gte: inicio, $lte: fin }
  }).lean();

  assert.ok(mediciones.length > 0, "No existen mediciones esperadas.");
  const ids = [...new Set(mediciones.map(m => String(m.corridaId)))];
  assert.deepEqual(ids, [String(escenario.corrida._id)],
    "Las mediciones del dia deben pertenecer a la corrida seleccionada.");

  const nivel = escenario.corrida.niveles.find(n => n.nombre === identidad.nivelControl);
  assert.ok(nivel, "No existe el nivel en la corrida.");
  const cantidad = nivel.cantidadMediciones ?? escenario.corrida.medicionesPorNivel;
  assert.ok([1, 2].includes(cantidad), "Cantidad configurada invalida.");
  assert.equal(mediciones.length, cantidad, "Cantidad almacenada distinta de la configurada.");
  assert.equal(headers.get("x-total-mediciones"), String(mediciones.length),
    "Total de mediciones de la grafica incorrecto.");
  assert.equal(headers.get("x-total-corridas-parciales"),
    escenario.corrida.evaluacionWestgard.evaluacionCompleta === true ? "0" : "1",
    "Total de corridas parciales incorrecto.");
}

// ejecutar las pruebas principales

async function main() {
  await verificarServidor();

  assert.equal(
    process.env.MODO_PRUEBAS,
    "true",
    "Debes activar MODO_PRUEBAS=true."
  );

  await mongoose.connect(
    process.env.MONGODB_URI,
    {
      dbName: BASE_DATOS,
      autoIndex: false,
      autoCreate: false,
      serverSelectionTimeoutMS: 10000
    }
  );

  assert.equal(
    mongoose.connection.name,
    BASE_DATOS
  );

  console.log(
    `Base de datos: ${mongoose.connection.name}`
  );

  fs.mkdirSync(carpetaGraficas, {
    recursive: true
  });

  const escenarioAceptado = await buscarEscenario({
    estado: "aceptada"
  });

  const escenarioAdvertencia = await buscarEscenario({
    estado: "advertencia"
  });

  const escenarioRechazo = await buscarEscenario({
    estado: "rechazada"
  });

  const escenarioParcial = await buscarEscenario({
    estado: "evaluacion_parcial"
  });

  // prueba 1: grafica preliminar

  await ejecutarPrueba(
    "Grafica preliminar de 20 mediciones",
    async () => {

      const analisis = await Analisis.findOne({
        estado: "completo",
        totalMedicionesValidas: 20,
        "parametrosUtilizados.parametroId": null
      }).lean();

      if (!analisis) {
        return false;
      }

      const headers = await solicitarGrafica(
        `/api/control/analisis/${analisis._id}/grafica`,
        "01-preliminar.png"
      );

      assert.equal(
        headers.get("x-tipo-grafica"),
        "preliminar"
      );

    }
  );

  // prueba 2: grafica inicial versionada

  await ejecutarPrueba(
    "Grafica inicial con parametros vinculados",
    async () => {

      const analisis = await Analisis.findOne({
        estado: "completo",
        "parametrosUtilizados.parametroId": {
          $type: "objectId"
        }
      }).lean();

      if (!analisis) {
        return false;
      }

      const headers = await solicitarGrafica(
        `/api/control/analisis/${analisis._id}/grafica`,
        "02-inicial-versionada.png"
      );

      assert.equal(
        headers.get("x-tipo-grafica"),
        "inicial-versionada"
      );

      assert.equal(
        headers.get("x-version-parametros"),
        String(analisis.parametrosUtilizados.version)
      );

    }
  );

  // pruebas 3 a 6: escenarios de seguimiento

  const escenarios = [
    {
      nombre: "Seguimiento sin alertas",
      escenario: escenarioAceptado,
      archivo: "03-seguimiento-aceptado.png"
    },
    {
      nombre: "Seguimiento con advertencia",
      escenario: escenarioAdvertencia,
      archivo: "04-seguimiento-advertencia.png"
    },
    {
      nombre: "Seguimiento con rechazo",
      escenario: escenarioRechazo,
      archivo: "05-seguimiento-rechazo.png"
    },
    {
      nombre: "Seguimiento con evaluacion parcial",
      escenario: escenarioParcial,
      archivo: "06-seguimiento-parcial.png"
    }
  ];

  for (const caso of escenarios) {

    await ejecutarPrueba(
      caso.nombre,
      async () => {

        if (!caso.escenario) {
          return false;
        }

        const fecha = caso.escenario.medicion.fecha
          .toISOString()
          .slice(0, 10);

        const headers = await solicitarGrafica(
          construirRuta({
            ...caso.escenario.filtros,
            fechaDesde: fecha,
            fechaHasta: fecha
          }),
          caso.archivo
        );

        assert.equal(
          headers.get("x-tipo-grafica"),
          "seguimiento"
        );

        await verificarCantidadesSeguimiento(headers, caso.escenario, fecha);

      }
    );

  }

  // prueba 7: consulta por version

  await ejecutarPrueba(
    "Consulta por version de parametros",
    async () => {

      if (!escenarioAceptado) {
        return false;
      }

      const headers = await solicitarGrafica(
        construirRuta(escenarioAceptado.filtros),
        "07-historial-versionado.png"
      );

      assert.equal(
        headers.get("x-version-parametros"),
        escenarioAceptado.filtros.version
      );

      assert.equal(
        headers.get("x-parametro-control-id"),
        String(
          escenarioAceptado.medicion
            .parametrosUtilizados.parametroId
        )
      );

    }
  );

  // prueba 8: consulta por rango de fechas

  await ejecutarPrueba(
    "Consulta por rango de fechas",
    async () => {

      if (!escenarioAceptado) {
        return false;
      }

      const fecha = escenarioAceptado.medicion.fecha
        .toISOString()
        .slice(0, 10);

      const headers = await solicitarGrafica(
        construirRuta({
          ...escenarioAceptado.filtros,
          fechaDesde: fecha,
          fechaHasta: fecha
        }),
        "08-rango-fechas.png"
      );

      await verificarCantidadesSeguimiento(headers, escenarioAceptado, fecha);

    }
  );

  // prueba 9: generacion con valores extremos

  await ejecutarPrueba(
    "Generacion de grafica con valores extremos",
    async () => {

      const imagen = await generarGraficaLeveyJennings({
        prueba: "Glucosa ficticia J6",
        nivelControl: "Nivel 1",
        media: 100,
        desviacionEstandar: 3,
        resultados: [
          { fecha: "2026-11-01", valor: 100 },
          { fecha: "2026-11-02", valor: 101 },
          { fecha: "2026-11-03", valor: 150 },
          { fecha: "2026-11-04", valor: 50 },
          { fecha: "2026-11-05", valor: 99 }
        ],
        alertas: [],
        etapa: "inicial"
      });

      verificarPNG(imagen);

      fs.writeFileSync(
        path.join(
          carpetaGraficas,
          "09-valores-extremos.png"
        ),
        imagen
      );

    }
  );

  // prueba 10: filtros incorrectos

  await ejecutarPrueba(
    "Validacion de filtros incorrectos",
    async () => {

      const respuesta = await solicitarSeguro(
        `${API}/api/control/grafica`
      );

      assert.equal(respuesta.status, 400);

      const datos = await respuesta.json();

      assert.equal(
        datos.codigo,
        "FILTROS_INCOMPLETOS"
      );

      const filtros = {
        prueba: "Glucosa",
        nivelControl: "Nivel 1",
        lote: "LOTE-PRUEBAS",
        equipo: "Analizador Temporal",
        version: "0"
      };

      const versionInvalida = await solicitarSeguro(
        `${API}${construirRuta(filtros)}`
      );

      assert.equal(
        versionInvalida.status,
        400
      );

      const datosVersion =
        await versionInvalida.json();

      assert.equal(
        datosVersion.codigo,
        "VERSION_INVALIDA"
      );

      const rangoInvalido = await solicitarSeguro(
        `${API}${construirRuta({
          ...filtros,
          version: "1",
          fechaDesde: "2026-11-20",
          fechaHasta: "2026-11-01"
        })}`
      );

      assert.equal(rangoInvalido.status, 400);

      assert.equal(
        (await rangoInvalido.json()).codigo,
        "RANGO_FECHAS_INVALIDO"
      );

    }
  );

  // prueba 11: formato png

  await ejecutarPrueba(
    "Verificacion del formato PNG",
    async () => {

      const archivos = fs.readdirSync(
        carpetaGraficas
      ).filter(
        archivo => archivo.endsWith(".png")
      );

      assert.ok(
        archivos.length > 0,
        "No existen imagenes generadas."
      );

      for (const archivo of archivos) {

        verificarPNG(
          fs.readFileSync(
            path.join(carpetaGraficas, archivo)
          )
        );

      }

    }
  );

  // prueba 12: consulta retrospectiva sin modificaciones

  await ejecutarPrueba(
    "Consulta sin modificar los registros relacionados",
    async () => {

      if (!escenarioAceptado) {
        return false;
      }

      const identidad = {
        ...escenarioAceptado.filtros
      };

      delete identidad.version;

      const filtro = {
        ...identidad,
        tipoMedicion: "seguimiento",
        "parametrosUtilizados.version": Number(
          escenarioAceptado.filtros.version
        )
      };

      const antesMediciones = await Medicion.find(
        filtro
      ).sort({ _id: 1 }).lean();

      const ids = antesMediciones.map(
        medicion => medicion.corridaId
      );

      const antesCorridas = await CorridaControl.find({
        _id: { $in: ids }
      }).sort({ _id: 1 }).lean();

      await solicitarGrafica(
        construirRuta(escenarioAceptado.filtros),
        "12-consulta-retrospectiva.png"
      );

      const despuesMediciones = await Medicion.find(
        filtro
      ).sort({ _id: 1 }).lean();

      const despuesCorridas = await CorridaControl.find({
        _id: { $in: ids }
      }).sort({ _id: 1 }).lean();

      assert.deepEqual(
        despuesMediciones,
        antesMediciones
      );

      assert.deepEqual(
        despuesCorridas,
        antesCorridas
      );

    }
  );

  console.log("\nRESUMEN FINAL DEL BLOQUE J6");

  console.log(resumen);

  console.log(
    "\nCarpeta de imagenes:",
    carpetaGraficas
  );

  if (resumen.pruebasFallidas > 0 || resumen.pruebasOmitidas > 0 || resumen.pruebasExitosas !== 12) {
    process.exitCode = 1;
  }

}

// iniciar el procedimiento de pruebas

main()
  .catch(error => {

    console.error(
      "Error general:",
      error.message
    );

    process.exitCode = 1;

  })
  .finally(async () => {

    await mongoose.disconnect();

    console.log(
      "\nConexion con MongoDB cerrada."
    );

  });
