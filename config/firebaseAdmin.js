
const {
    initializeApp,
    getApps,
    applicationDefault
} = require("firebase-admin/app");

const {
    getAuth
} = require("firebase-admin/auth");

const NOMBRE_APP = "abarca-control-calidad";
const PROYECTO_ESPERADO = "abarcausuarios";

// validar la configuracion del proyecto firebase
function validarConfiguracionFirebase() {
    const proyecto = process.env.FIREBASE_PROJECT_ID;

    if (proyecto !== PROYECTO_ESPERADO) {
        throw new Error(
            "Configuracion del proyecto firebase invalida."
        );
    }

    return proyecto;
}

// inicializar firebase admin una sola vez
function obtenerFirebaseAdmin() {
    const proyecto = validarConfiguracionFirebase();

    let app = getApps().find(
        aplicacion => aplicacion.name === NOMBRE_APP
    );

    if (!app) {
    app = initializeApp({
        credential: applicationDefault(),
        projectId: proyecto
    }, NOMBRE_APP);
}

    if (app.options.projectId !== proyecto) {
        throw new Error(
            "El proyecto firebase inicializado no es valido."
        );
    }

    return app;
}

// obtener el servicio de autenticacion
function obtenerFirebaseAuth() {
    return getAuth(obtenerFirebaseAdmin());
}

// verificar la identidad mediante un token de firebase
async function verificarTokenFirebase(token) {
    if (
        typeof token !== "string" ||
        token.length === 0 ||
        token.length > 16384 ||
        !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)
    ) {
        throw new Error("Token firebase invalido.");
    }

   return obtenerFirebaseAuth().verifyIdToken(token, true);
}

module.exports = {
    validarConfiguracionFirebase,
    obtenerFirebaseAdmin,
    obtenerFirebaseAuth,
    verificarTokenFirebase
};
