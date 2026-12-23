"use strict";
const fs = require("node:fs");
const path = require("node:path");

// Nunca imprime el contenido de archivos ni la configuracion privada.
function verificarArchivosRender(raiz) {
    try {
        const nombre = "/etc/secrets/cci-firebase-admin.json";
        if (process.env.GOOGLE_APPLICATION_CREDENTIALS !== nombre ||
            fs.existsSync(path.join(raiz, ".env"))) throw Error();
        const cred = JSON.parse(fs.readFileSync(nombre, "utf8"));
        if (cred.type !== "service_account" || cred.project_id !== "abarcausuarios" ||
            typeof cred.private_key !== "string" || !cred.private_key.startsWith("-----BEGIN PRIVATE KEY-----") ||
            typeof cred.client_email !== "string" || !cred.client_email.endsWith("@abarcausuarios.iam.gserviceaccount.com")) throw Error();
        for (const f of ["index.html", "estilos.css", "app.js", "autenticacion.js", "firebase-web.bundle.js"]) {
            if (!fs.statSync(path.join(raiz,"public",f)).isFile() || !fs.statSync(path.join(raiz,"public",f)).size) throw Error();
        }
    } catch {
        throw new Error("Render real: archivos publicos o credencial Firebase exclusiva no disponibles. No se inicia.");
    }
    console.log("CORRECTO: recursos publicos y archivo secreto Firebase comprobados; autenticacion real pendiente de prueba HTTP.");
}
module.exports = { verificarArchivosRender };
