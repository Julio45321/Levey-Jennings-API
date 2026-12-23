const { verificarTokenFirebase } = require("../config/firebaseAdmin");
const { validarEntornoCCI_V2, BASE_CCI_REAL } = require("../config/entornoCCI_V2");

// validar la configuracion de acceso demo
function obtenerUsuariosAutorizados() {
    const real = ["real","real-captura"].includes(process.env.CCI_V2_MODO);
    const lista = real ? process.env.FIREBASE_REAL_ALLOWED_UIDS : process.env.FIREBASE_DEMO_ALLOWED_UIDS;
    const usuarios = (lista || "")
        .split(",").map(uid => uid.trim());

    if (usuarios.some(uid => !uid || uid.length > 128 || /\s/.test(uid) || uid === "TU_UID_DE_FIREBASE") ||
        new Set(usuarios).size !== usuarios.length) {
        throw new Error("Lista de usuarios autorizados invalida.");
    }
    return new Set(usuarios);
}

// comprobar que el acceso solo este habilitado para pruebas
function validarAccesoFirebaseDemo() {
    const base = validarEntornoCCI_V2();
    if (base === BASE_CCI_REAL) return obtenerUsuariosAutorizados();
    if (process.env.FIREBASE_DEMO_ENABLED !== "true" ||
        process.env.MODO_PRUEBAS !== "true" ||
        process.env.FIREBASE_PROJECT_ID !== "abarcausuarios" ||
        process.env.FIREBASE_AUTH_EMULATOR_HOST !== undefined) {
        throw new Error("Acceso firebase demo no disponible.");
    }
    return obtenerUsuariosAutorizados();
}

// autenticar y autorizar cada solicitud protegida
async function autenticarFirebaseDemo(req, res, next) {
    res.set("Cache-Control", "no-store");
    let usuarios;
    try {
        usuarios = validarAccesoFirebaseDemo();
    } catch {
        return res.status(503).json({ mensaje: ["real","real-captura"].includes(process.env.CCI_V2_MODO) ? "Acceso Firebase real no disponible." : "Demostracion no disponible." });
    }

    const encabezado = req.get("Authorization") || "";
    const coincidencia = encabezado.length <= 16391 && /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(encabezado);
    if (!coincidencia) {
        return res.status(401).json({ mensaje: "Acceso no autorizado." });
    }

    let identidad;
    try {
        identidad = await verificarTokenFirebase(coincidencia[1]);
    } catch {
        return res.status(401).json({ mensaje: "Acceso no autorizado." });
    }

    if (!usuarios.has(identidad.uid)) {
        return res.status(403).json({ mensaje: ["real","real-captura"].includes(process.env.CCI_V2_MODO) ? "Usuario no autorizado para este entorno." : "Usuario no autorizado para la demostracion." });
    }

    req.usuarioFirebase = { uid: identidad.uid };
    return next();
}

module.exports = {
    obtenerUsuariosAutorizados,
    validarAccesoFirebaseDemo,
    autenticarFirebaseDemo
};