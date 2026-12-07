// validar el entorno aislado de desarrollo
const BASE_CCI_V2 = "cci_v2_integracion_test";

function validarEntornoCCI_V2() {
    if (process.env.CCI_V2_ENABLED !== "true" ||
        process.env.MODO_PRUEBAS !== "true" ||
        process.env.ENTORNO_DEMO !== "false" ||
        process.env.RENDER !== undefined ||
        process.env.HOST !== "127.0.0.1" ||
        process.env.FIREBASE_DEMO_ENABLED !== "true" ||
        process.env.DEMO_AUTH_ENABLED !== "false") {
        throw new Error("Configuracion local CCI V2 invalida.");
    }
    return BASE_CCI_V2;
}

module.exports = { BASE_CCI_V2, validarEntornoCCI_V2 };