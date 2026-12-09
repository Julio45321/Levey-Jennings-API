
const mongoose = require("mongoose");

const {
    validarEntornoCCI_V2
} = require("./entornoCCI_V2");

// conectar exclusivamente con la base de pruebas cci v2

const conectarDB = async () => {

    try {

        // validar el entorno de ejecucion

        const baseDatos =
            validarEntornoCCI_V2();

        const uri =
            process.env.MONGODB_URI_CCI_V2;

        if (!uri || !uri.trim()) {

            throw new Error(
                "Falta configurar MONGODB_URI_CCI_V2."
            );
        }

        // impedir la creacion automatica de colecciones e indices

        await mongoose.connect(uri, {

            dbName: baseDatos,

            autoCreate: false,

            autoIndex: false,

            serverSelectionTimeoutMS: 15000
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

        await mongoose.connection.db.command({

            ping: 1
        });

        console.log(
            "MongoDB conectado correctamente"
        );

        console.log(
            "Base de datos:",
            mongoose.connection.name
        );

        console.log(
            "Modo de ejecucion: PRUEBAS CCI V2 LOCAL"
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
            error.name
        );

        throw new Error(
            "No fue posible establecer la conexion exclusiva CCI V2."
        );
    }
};

module.exports = conectarDB;
