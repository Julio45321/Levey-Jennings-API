// validar el entorno aislado de desarrollo y demostracion

const BASE_CCI_V2 = "cci_v2_integracion_test";
const PROYECTO_FIREBASE = "abarcausuarios";
const BASE_CCI_REAL = "cci_v2_laboratorio_real";

// Render se activa solamente con una decision independiente y explicita.
function esRenderReal() {
    return process.env.RENDER === "true" && process.env.CCI_REAL_RENDER === "true" &&
        ["real", "real-captura"].includes(process.env.CCI_V2_MODO);
}

// Solo el origen Android confirmado; deshabilitado por defecto.
function origenTabletaCCIReal() {
    return esRenderReal() && process.env.CCI_V2_MODO === "real-captura" &&
        process.env.CCI_REAL_TABLETA_ORIGEN === "https://localhost"
        ? "https://localhost" : null;
}

function validarEntornoCCI_V2() {
    const modo = process.env.CCI_V2_MODO;
    if (modo === "real" || modo === "real-captura") {
        const captura = modo === "real-captura";
        const render = esRenderReal();
        const puerto = process.env.PORT || "";
        const destinoValido = render
            ? process.env.HOST === "0.0.0.0" &&
              /^[1-9][0-9]{0,4}$/.test(puerto) && Number(puerto) <= 65535 &&
              !["18012", "18013", "19099"].includes(puerto) &&
              process.env.ZONA_HORARIA_LABORATORIO === "America/Mexico_City" &&
              process.env.GOOGLE_APPLICATION_CREDENTIALS === "/etc/secrets/cci-firebase-admin.json" &&
              process.env.MONGODB_URI_CCI_V2 === undefined &&
              process.env.FIREBASE_DEMO_ALLOWED_UIDS === undefined
            : process.env.RENDER === undefined &&
              process.env.CCI_REAL_RENDER === undefined &&
              process.env.HOST === "127.0.0.1" && puerto === "3010";
        if (!destinoValido ||
            (process.env.CCI_REAL_TABLETA_ORIGEN !== undefined && !origenTabletaCCIReal()) ||
            process.env.CCI_V2_ENABLED !== "true" ||
            process.env.MODO_PRUEBAS !== "false" ||
            process.env.ENTORNO_DEMO !== "false" ||
            process.env.FIREBASE_DEMO_ENABLED !== "false" ||
            process.env.FIREBASE_REAL_ENABLED !== "true" ||
            process.env.CCI_REAL_ESCRITURAS !== (captura ? "true" : "false") ||
            (captura ? process.env.CCI_REAL_CONFIRMACION !== BASE_CCI_REAL : process.env.CCI_REAL_CONFIRMACION !== undefined) ||
            process.env.DEMO_AUTH_ENABLED !== "false" ||
            process.env.FIREBASE_PROJECT_ID !== PROYECTO_FIREBASE ||
            process.env.FIREBASE_AUTH_EMULATOR_HOST !== undefined ||
            (process.env.ZONA_HORARIA_LABORATORIO !== undefined &&
             process.env.ZONA_HORARIA_LABORATORIO !== "America/Mexico_City")) {
            throw new Error("Configuracion real invalida: destino y permisos explicitos requeridos.");
        }
        return BASE_CCI_REAL;
    }
    if (process.env.CCI_REAL_TABLETA_ORIGEN !== undefined ||
        process.env.CCI_REAL_RENDER !== undefined ||
        (modo !== undefined && modo !== "pruebas") ||
        (process.env.FIREBASE_REAL_ENABLED !== undefined && process.env.FIREBASE_REAL_ENABLED !== "false") ||
        (process.env.CCI_REAL_ESCRITURAS !== undefined && process.env.CCI_REAL_ESCRITURAS !== "false") ||
        process.env.CCI_REAL_CONFIRMACION !== undefined) {
        throw new Error("Modalidad CCI V2 incompatible.");
    }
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

function escriturasRealesHabilitadas() {
    return validarEntornoCCI_V2() === BASE_CCI_REAL && process.env.CCI_V2_MODO === "real-captura";
}

module.exports = { BASE_CCI_V2, BASE_CCI_REAL, validarEntornoCCI_V2, escriturasRealesHabilitadas, esRenderReal, origenTabletaCCIReal };
