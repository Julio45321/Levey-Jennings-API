
require("dotenv").config();

const mongoose = require("mongoose");

// funcion para crear el indice unico de analisis de origen

async function crearIndiceOrigenParametros() {

  try {

    // recuperar la cadena de conexion

    const uri =
      process.env.MONGODB_URI ||
      process.env.MONGO_URI;

    if (!uri) {
      throw new Error(
        "No se encontro la cadena de conexion de MongoDB."
      );
    }

    // establecer la conexion sin crear indices automaticamente

    await mongoose.connect(uri, {
      autoIndex: false,
      autoCreate: false
    });

    const db = mongoose.connection.db;

    // verificar la base de datos

    if (db.databaseName !== "levey_jennings") {
      throw new Error(
        "La base de datos seleccionada no es la esperada."
      );
    }

    // recuperar la coleccion

    const coleccion = db.collection("parametrocontrols");

    // recuperar los indices existentes

    const indicesAntes = await coleccion.indexes();

    const totalDocumentosAntes =
      await coleccion.countDocuments();

    // comprobar los tipos de datos del campo de origen

    const tiposOrigen = await coleccion.aggregate([
      {
        $group: {
          _id: {
            $type: "$analisisOrigenId"
          },
          total: {
            $sum: 1
          }
        }
      }
    ]).toArray();

    // verificar que los tipos de datos sean compatibles

    const tiposInvalidos = tiposOrigen.filter(
      tipo =>
        tipo._id !== "null" &&
        tipo._id !== "objectId"
    );

    if (tiposInvalidos.length > 0) {
      throw new Error(
        "Existen campos de origen con tipos de datos incompatibles."
      );
    }

    // buscar identificadores de origen duplicados

    const duplicados = await coleccion.aggregate([
      {
        $match: {
          analisisOrigenId: {
            $type: "objectId"
          }
        }
      },
      {
        $group: {
          _id: "$analisisOrigenId",
          total: {
            $sum: 1
          }
        }
      },
      {
        $match: {
          total: {
            $gt: 1
          }
        }
      }
    ]).toArray();

    if (duplicados.length > 0) {
      throw new Error(
        "Existen analisis de origen duplicados."
      );
    }

    // crear el indice unico parcial

    await coleccion.createIndex(
      {
        analisisOrigenId: 1
      },
      {
        unique: true,
        partialFilterExpression: {
          analisisOrigenId: {
            $type: "objectId"
          }
        },
        name: "parametros_origen_unico"
      }
    );

    // recuperar los indices despues de la creacion

    const indicesDespues = await coleccion.indexes();

    // localizar el nuevo indice

    const indiceOrigen = indicesDespues.find(
      indice =>
        indice.name === "parametros_origen_unico"
    );

    // comprobar la configuracion del nuevo indice

    const indiceOrigenCorrecto = Boolean(
      indiceOrigen &&
      indiceOrigen.unique === true &&
      indiceOrigen.key.analisisOrigenId === 1 &&
      Object.keys(indiceOrigen.key).length === 1 &&
      indiceOrigen.partialFilterExpression
        ?.analisisOrigenId?.$type === "objectId"
    );

    // comprobar que los indices anteriores se conservaron

    const indicesOriginalesConservados =
      indicesAntes.every(
        indiceAnterior =>
          indicesDespues.some(
            indiceActual =>
              indiceActual.name === indiceAnterior.name &&
              JSON.stringify(indiceActual) ===
                JSON.stringify(indiceAnterior)
          )
      );

    // verificar que no se eliminaron documentos

    const totalDocumentosDespues =
      await coleccion.countDocuments();

    const totalDocumentosConservado =
      totalDocumentosAntes === totalDocumentosDespues;

    // determinar el resultado de la operacion

    const actualizacionExitosa =
      indiceOrigenCorrecto &&
      indicesOriginalesConservados &&
      totalDocumentosConservado;

    // mostrar el resumen de la operacion

    console.log({
      totalIndicesAntes: indicesAntes.length,
      totalIndicesDespues: indicesDespues.length,
      totalDocumentosAntes,
      totalDocumentosDespues,
      tiposOrigen,
      totalOrigenesDuplicados: duplicados.length,
      indiceOrigenCorrecto,
      indicesOriginalesConservados,
      totalDocumentosConservado,
      actualizacionExitosa
    });

    if (!actualizacionExitosa) {
      throw new Error(
        "No se pudo verificar correctamente la creacion del indice."
      );
    }

    console.log(
      "Indice unico de analisis de origen creado correctamente."
    );

  } catch (error) {

    console.error(
      "Error al crear el indice de origen:",
      error.message
    );

    process.exitCode = 1;

  } finally {

    // cerrar la conexion con mongodb

    await mongoose.disconnect();

    console.log(
      "Conexion con MongoDB cerrada."
    );

  }

}

crearIndiceOrigenParametros();
