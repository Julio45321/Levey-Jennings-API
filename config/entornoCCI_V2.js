// validar el entorno aislado de desarrollo y demostracion

const BASE_CCI_V2 = "cci_v2_integracion_test";
const PROYECTO_FIREBASE = "abarcausuarios";

function validarEntornoCCI_V2() {
    const esRender = process.env.RENDER === "true";

    const configuracionComunValida =
        process.env.CCI_V2_ENABLED === "true" &&
        process.env.MODO_PRUEBAS === "true" &&
        process.env.FIREBASE_DEMO_ENABLED === "true" &&
        process.env.DEMO_AUTH_ENABLED === "false" &&
        process.env.FIREBASE_PROJECT_ID === PROYECTO_FIREBASE &&
        process.env.FIREBASE_AUTH_EMULATOR_HOST === undefined;

    if (!configuracionComunValida) {
        throw new Error("Configuracion comun CCI V2 invalida.");
    }

    if (esRender) {
        if (process.env.ENTORNO_DEMO !== "true") {
            throw new Error("Configuracion Render CCI V2 invalida.");
        }
    } else {
        if (
            process.env.RENDER !== undefined ||
            process.env.ENTORNO_DEMO !== "false" ||
            process.env.HOST !== "127.0.0.1"
        ) {
            throw new Error("Configuracion local CCI V2 invalida.");
        }
    }

    return BASE_CCI_V2;
}

module.exports = { BASE_CCI_V2, validarEntornoCCI_V2 };
