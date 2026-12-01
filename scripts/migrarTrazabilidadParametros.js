require("dotenv").config();

const mongoose = require("mongoose");

// definir los campos de trazabilidad

const camposTrazabilidad = [
  "fechaActivacion",
  "activadoPor",
  "fechaDesactivacion",
  "desactivadoPor"
];

// funcion para ejecutar la migracion

async function migrarTrazabilidadParametros() {

  try {

    // obtener la cadena de conexion

    const uri =
      process.env.MONGODB_URI ||
      process.env.MONGO_URI;

    if (!uri) {
      throw new Error(
        "No se encontro la cadena de conexion a mongodb."
      );
    }

    // establecer la conexion con mongodb

    await mongoose.connect(uri, {
      autoIndex: false,
      autoCreate: false
    });

    console.log("Conexion establecida con MongoDB.");

    // obtener la coleccion de parametros

    const coleccion = mongoose.connection.db.collection(
      "parametrocontrols"
    );

    // obtener los documentos originales

    const documentosAntes = await coleccion
      .find({})
      .sort({ _id: 1 })
      .toArray();

    const totalDocumentosAntes =
      documentosAntes.length;

    // almacenar el resultado de cada actualizacion

    const detalleMigracion = [];

    // agregar solamente los campos inexistentes

    for (const campo of camposTrazabilidad) {

      const resultado = await coleccion.updateMany(
        {
          [campo]: {
            $exists: false
          }
        },
        {
          $set: {
            [campo]: null
          }
        }
      );

      detalleMigracion.push({
        campo,
        documentosEncontrados:
          resultado.matchedCount,
        documentosActualizados:
          resultado.modifiedCount
      });

    }

    // obtener los documentos despues de la migracion

    const documentosDespues = await coleccion
      .find({})
      .sort({ _id: 1 })
      .toArray();

    const totalDocumentosDespues =
      documentosDespues.length;

    // comprobar si existen documentos pendientes

    const documentosPendientes =
      await coleccion.countDocuments({
        $or: camposTrazabilidad.map(campo => ({
          [campo]: {
            $exists: false
          }
        }))
      });

    // comprobar que los datos originales se conservaron

    const documentosDespuesPorId = new Map(
      documentosDespues.map(documento => [
        documento._id.toString(),
        documento
      ])
    );

    const datosOriginalesConservados =
      documentosAntes.every(documentoOriginal => {

        const documentoActualizado =
          documentosDespuesPorId.get(
            documentoOriginal._id.toString()
          );

        if (!documentoActualizado) {
          return false;
        }

        return Object.keys(documentoOriginal)
          .every(campo => {

            return (
              JSON.stringify(documentoOriginal[campo]) ===
              JSON.stringify(documentoActualizado[campo])
            );

          });

      });

    // consultar los estados de los parametros

    const parametrosActivos =
      await coleccion.countDocuments({
        activo: true
      });

    const parametrosValidados =
      await coleccion.countDocuments({
        estado: "validado"
      });

    const parametrosPendientesValidacion =
      await coleccion.countDocuments({
        estado: "pendiente_validacion"
      });

    // determinar si la migracion fue exitosa

    const migracionExitosa =
      totalDocumentosAntes === totalDocumentosDespues &&
      documentosPendientes === 0 &&
      datosOriginalesConservados;

    // preparar el resumen de la migracion

    const resumen = {
      totalDocumentosAntes,
      totalDocumentosDespues,
      documentosPendientes,
      parametrosActivos,
      parametrosValidados,
      parametrosPendientesValidacion,
      datosOriginalesConservados,
      detalleMigracion,
      migracionExitosa
    };

    // mostrar el resultado de la migracion

    console.log(
      JSON.stringify(resumen, null, 2)
    );

    if (!migracionExitosa) {
      throw new Error(
        "No se pudo verificar correctamente la migracion."
      );
    }

    console.log(
      "Migracion de trazabilidad completada correctamente."
    );

  } catch (error) {

    console.error(
      "Error durante la migracion:",
      error.message
    );

    process.exitCode = 1;

  } finally {

    // cerrar la conexion con mongodb

    await mongoose.disconnect();

    console.log("Conexion con MongoDB cerrada.");

  }

}

// ejecutar la migracion

migrarTrazabilidadParametros();
