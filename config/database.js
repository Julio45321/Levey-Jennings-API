
const mongoose = require("mongoose");

const conectarDB = async () => {

    try {

        // identificar el entorno de ejecucion

        const entornoDemo =
            process.env.ENTORNO_DEMO === "true";

        const modoPruebas =
            process.env.MODO_PRUEBAS === "true";

        const baseDatosPruebas =
            "westgard_integracion_test";

        // validar la configuracion del entorno

        if (
            ![undefined, "true", "false"].includes(
                process.env.ENTORNO_DEMO
            )
        ) {
            throw new Error(
                "Configuracion de ENTORNO_DEMO invalida."
            );
        }

        // impedir conexiones normales desde render

        if (process.env.RENDER === "true" && !entornoDemo) {
            throw new Error(
                "Render requiere ENTORNO_DEMO=true."
            );
        }

        // exigir el modo de pruebas en la demostracion

        if (entornoDemo && !modoPruebas) {
            throw new Error(
                "La demostracion requiere MODO_PRUEBAS=true."
            );
        }

        // mantener bloqueado el uso de datos reales

        if (!modoPruebas) {
            throw new Error(
                "El entorno de datos reales aun no esta habilitado."
            );
        }

        // seleccionar la cadena de conexion correspondiente

        const uri = entornoDemo
            ? process.env.MONGODB_URI_DEMO
            : process.env.MONGODB_URI;

        // comprobar que exista la cadena de conexion

        if (!uri || !uri.trim()) {
            throw new Error(
                entornoDemo
                    ? "Falta configurar MONGODB_URI_DEMO."
                    : "Falta configurar MONGODB_URI."
            );
        }

        // conectar exclusivamente con la base de pruebas

        await mongoose.connect(uri, {
            dbName: baseDatosPruebas
        });

        // verificar la conexion establecida

        if (
            mongoose.connection.readyState !== 1 ||
            mongoose.connection.name !== baseDatosPruebas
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
            "Modo de ejecucion: PRUEBAS"
        );

        console.log(
            "Entorno:",
            entornoDemo ? "DEMO" : "LOCAL"
        );

    } catch (error) {

        await mongoose.disconnect().catch(() => {});

        console.error(
            "Error al conectar con MongoDB:",
            error.name
        );

        throw error;

    }

};

module.exports = conectarDB;
