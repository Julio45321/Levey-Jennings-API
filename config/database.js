const mongoose = require("mongoose");

const conectarDB = async () => {

    try {

        // identificar el entorno de ejecucion

        const modoPruebas =
            process.env.MODO_PRUEBAS === "true";

        // configurar la conexion

        const opciones = modoPruebas
            ? {
                dbName: "westgard_integracion_test"
            }
            : {};

        // conectar con mongodb

        await mongoose.connect(
            process.env.MONGODB_URI,
            opciones
        );

        // verificar la base de datos de pruebas

        if (
            modoPruebas &&
            mongoose.connection.name !==
                "westgard_integracion_test"
        ) {
            await mongoose.disconnect();

            throw new Error(
                "La conexion no corresponde a la base de pruebas."
            );
        }

        // mostrar la informacion de la conexion

        console.log(
            "MongoDB conectado correctamente"
        );

        console.log(
            "Base de datos:",
            mongoose.connection.name
        );

        console.log(
            "Modo de ejecucion:",
            modoPruebas ? "PRUEBAS" : "NORMAL"
        );

    } catch (error) {

        console.error(
            "Error al conectar con MongoDB:",
            error.message
        );

        process.exit(1);

    }

};

module.exports = conectarDB;