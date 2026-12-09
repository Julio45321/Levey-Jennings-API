
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const Module = require("node:module");
const mongoose = require("mongoose");

// comprobar que no exista una conexion activa

assert.equal(
    mongoose.connection.readyState,
    0
);

// localizar el archivo de pruebas aprobado

const rutaOriginal = path.join(

    __dirname,

    "pruebaCreacionGrubbsCCI_V2.js"
);

// comprobar que exista el archivo original

assert.ok(

    fs.existsSync(rutaOriginal),

    "No existe el archivo de pruebas original."
);

// recuperar el contenido del archivo

const codigoOriginal = fs.readFileSync(

    rutaOriginal,

    "utf8"
);

// localizar la simulacion de creacion

const patron =
    /documentosAnalisis\.push\(\s*\.\.\.documentos\s*\);/g;

// comprobar que exista exactamente una coincidencia

const coincidencias = [

    ...codigoOriginal.matchAll(patron)
];

assert.equal(

    coincidencias.length,

    1,

    "No se pudo identificar la simulacion de creacion."
);

// incorporar la validacion real de mongoose

const reemplazo = `
        // validar cada documento con el esquema real

        for (const datosDocumento of documentos) {

            const documento = new Analisis(
                datosDocumento
            );

            try {

                await documento.validate();

                console.log(
                    "ESQUEMA MONGOOSE: documento valido",
                    documento.estado
                );

            } catch (error) {

                console.error(
                    "ESQUEMA MONGOOSE: documento invalido"
                );

                console.error(error.message);

                if (error.errors) {

                    for (const [campo, detalle]
                        of Object.entries(error.errors)) {

                        console.error({

                            campo,

                            mensaje: detalle.message,

                            tipo: detalle.kind
                        });
                    }
                }

                throw error;
            }
        }

        documentosAnalisis.push(
            ...documentos
        );
`;

// preparar el codigo de pruebas en memoria

const codigoValidacion = codigoOriginal

    .replace(
        patron,
        reemplazo
    )

    .replace(

        "RESUMEN FINAL CREACION GRUBBS CCI V2",

        "RESUMEN FINAL ESQUEMA GRUBBS CCI V2"
    );

// preparar el modulo de pruebas

const moduloPruebas = new Module(

    rutaOriginal,

    module
);

moduloPruebas.filename = rutaOriginal;

moduloPruebas.paths = module.paths;

// informar las condiciones de ejecucion

console.log("\n====================================");

console.log("VALIDACION REAL DEL ESQUEMA GRUBBS");

console.log("====================================\n");

console.log({

    archivoOriginalModificado: false,

    validacionRealMongoose: true,

    consultasSimuladas: true,

    escriturasSimuladas: true,

    conexionMongoDB:
        mongoose.connection.readyState
});

// ejecutar las pruebas con la validacion adicional

moduloPruebas._compile(

    codigoValidacion,

    rutaOriginal
);
