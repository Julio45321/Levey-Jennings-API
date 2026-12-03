const crypto = require("node:crypto");

// validar la configuracion antes de iniciar el servidor
function validarConfiguracionDemo() {
    if (process.env.ENTORNO_DEMO !== "true") return;

    if (
        process.env.MODO_PRUEBAS !== "true" ||
        process.env.DEMO_AUTH_ENABLED !== "true" ||
        !/^[a-zA-Z0-9_.-]{1,64}$/.test(process.env.DEMO_AUTH_USER || "") ||
        !/^[a-f0-9]{48}$/i.test(process.env.DEMO_AUTH_PASSWORD || "")
    ) {
        throw new Error("Configuracion de seguridad demo invalida.");
    }
}

// comparar credenciales mediante hashes de longitud fija
function compararSeguro(valor, esperado) {
    const hash = texto => crypto.createHash("sha256").update(texto).digest();
    return crypto.timingSafeEqual(hash(valor), hash(esperado));
}

// rechazar solicitudes sin credenciales validas
function denegarAcceso(res) {
    res.set("WWW-Authenticate", 'Basic realm="Abarca Demo", charset="UTF-8"');
    return res.status(401).json({ mensaje: "Acceso no autorizado." });
}

// proteger todas las solicitudes del entorno demo
function autenticarDemo(req, res, next) {
    if (process.env.ENTORNO_DEMO !== "true") return next();

    res.set("Cache-Control", "no-store");

    try {
        validarConfiguracionDemo();
    } catch {
        return res.status(503).json({ mensaje: "Demostracion no disponible." });
    }

    const encabezado = req.get("Authorization") || "";
    const coincidencia = /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(encabezado);

    if (!coincidencia || encabezado.length > 512) return denegarAcceso(res);

    const credenciales = Buffer.from(coincidencia[1], "base64").toString("utf8");
    const separador = credenciales.indexOf(":");

    if (separador < 0) return denegarAcceso(res);

    const usuarioCorrecto = compararSeguro(
        credenciales.slice(0, separador), process.env.DEMO_AUTH_USER
    );
    const contrasenaCorrecta = compararSeguro(
        credenciales.slice(separador + 1), process.env.DEMO_AUTH_PASSWORD
    );

    if (!usuarioCorrecto || !contrasenaCorrecta) return denegarAcceso(res);

    return next();
}

module.exports = { validarConfiguracionDemo, autenticarDemo };