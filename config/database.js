
const mongoose = require("mongoose");
const { validarEntornoCCI_V2 } = require("./entornoCCI_V2");

const conectarDB = async () => {
    try {
        // exigir la base exclusiva sin conexiones alternativas
        const baseDatos = validarEntornoCCI_V2();
        const uri = process.env.MONGODB_URI_CCI_V2;
        if (!uri || !uri.trim()) {
            throw new Error("Falta configurar MONGODB_URI_CCI_V2.");
        }
        await mongoose.connect(uri, { dbName: baseDatos });
        if (mongoose.connection.readyState !== 1 ||
            mongoose.connection.name !== baseDatos) {
            throw new Error("La conexion no corresponde a CCI V2.");
        }
        await mongoose.connection.db.command({ ping: 1 });
        console.log("MongoDB conectado correctamente");
        console.log("Base de datos:", mongoose.connection.name);
        console.log("Modo de ejecucion: PRUEBAS CCI V2 LOCAL");
    } catch (error) {
        await mongoose.disconnect().catch(() => {});
        console.error("Error al conectar con MongoDB:", error.name);
        throw new Error("No fue posible establecer la conexion exclusiva CCI V2.");
    }
};

module.exports = conectarDB;