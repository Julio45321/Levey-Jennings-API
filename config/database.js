
const mongoose = require("mongoose");

const {
    validarEntornoCCI_V2, BASE_CCI_REAL, escriturasRealesHabilitadas, esRenderReal
} = require("./entornoCCI_V2");

// conectar exclusivamente con la base de pruebas cci v2

const conectarDB = async () => {
    let etapa = "validacion del entorno y URI";

    try {

        // validar el entorno de ejecucion

        const baseDatos =
            validarEntornoCCI_V2();

        const real = baseDatos === BASE_CCI_REAL;
        const escrituras = real && escriturasRealesHabilitadas();
        const uri = real
            ? require("./politicaLecturaCCIReal").validarURIReal(process.env.MONGODB_URI_CCI_REAL)
            : process.env.MONGODB_URI_CCI_V2;

        if (!uri || !uri.trim()) {

            throw new Error(
                "Falta configurar MONGODB_URI_CCI_V2."
            );
        }

        // impedir la creacion automatica de colecciones e indices

        etapa = "conexion exclusiva";
        await mongoose.connect(uri, {

            dbName: baseDatos,

            autoCreate: false,

            autoIndex: false,

            serverSelectionTimeoutMS: 15000,
            ...(real ? { tls: true, readPreference: "primary", authSource: "admin" } : {})
        });

        // verificar la conexion exclusiva

        if (

            mongoose.connection.readyState !== 1 ||

            mongoose.connection.name !== baseDatos

        ) {

            throw new Error(
                "La conexion no corresponde a CCI V2."
            );
        }

        // comprobar la comunicacion con mongodb

        etapa = "ping";
        await mongoose.connection.db.command({

            ping: 1
        });

        if (real) {
            etapa = "rol exclusivo y estructura";
            await require("./verificarBaseCCIReal").verificarBaseCCIReal(mongoose.connection, escrituras);
        }

        console.log(
            "MongoDB conectado correctamente"
        );

        console.log(
            "Base de datos:",
            mongoose.connection.name
        );

        console.log(
            real ? ("Modo de ejecucion: CCI REAL " + (esRenderReal() ? "RENDER" : "LOCAL") + (escrituras ? " - CAPTURA AUTORIZADA" : " - SOLO LECTURA")) : "Modo de ejecucion: PRUEBAS CCI V2 (entorno conservado)"
        );

        console.log(
            "Creacion automatica de colecciones: DESHABILITADA"
        );

        console.log(
            "Creacion automatica de indices: DESHABILITADA"
        );

    } catch (error) {

        await mongoose.disconnect()
            .catch(() => {});

        console.error(
            "Error al conectar con MongoDB:",
            error.name, "| Etapa:", etapa
        );

        throw new Error(
            "No fue posible establecer la conexion exclusiva CCI V2."
        );
    }
};

module.exports = conectarDB;
