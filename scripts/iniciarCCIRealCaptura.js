"use strict";
// Arranque local de captura autorizada y separado: no modifica .env ni la configuracion de pruebas.
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const raiz = path.resolve(__dirname, "..");
try {
    if (process.argv.length !== 3 || process.argv[2] !== "--confirmar=cci_v2_laboratorio_real") throw new Error("Confirma con --confirmar=cci_v2_laboratorio_real.");
    if (!process.env.MONGODB_URI_CCI_REAL || !process.env.FIREBASE_REAL_ALLOWED_UIDS) throw new Error("Proporciona la URI exclusiva de escritura y un UID real de forma temporal antes de iniciar.");
    const uri = process.env.MONGODB_URI_CCI_REAL;
    const uids = process.env.FIREBASE_REAL_ALLOWED_UIDS;
    require("dotenv").config({ path: path.join(raiz, ".env"), quiet: true });
    if (process.env.RENDER !== undefined || process.env.FIREBASE_AUTH_EMULATOR_HOST !== undefined) throw new Error("El arranque real de captura solo admite el equipo local y Firebase real.");
    const env = {
        ...process.env, CCI_V2_MODO: "real-captura", CCI_V2_ENABLED: "true",
        MODO_PRUEBAS: "false", ENTORNO_DEMO: "false", DEMO_AUTH_ENABLED: "false",
        FIREBASE_DEMO_ENABLED: "false", FIREBASE_REAL_ENABLED: "true",
        CCI_REAL_ESCRITURAS: "true", CCI_REAL_CONFIRMACION: "cci_v2_laboratorio_real", HOST: "127.0.0.1", PORT: "3010",
        ZONA_HORARIA_LABORATORIO: "America/Mexico_City",
        MONGODB_URI_CCI_REAL: uri, FIREBASE_REAL_ALLOWED_UIDS: uids
    };
    // No propagar directamente las variables de pruebas; aunque .env las contenga, el modo real nunca las selecciona.
    delete env.MONGODB_URI_CCI_V2;
    delete env.FIREBASE_DEMO_ALLOWED_UIDS;
    Object.assign(process.env, env);
    require("../config/entornoCCI_V2").validarEntornoCCI_V2();
    require("../config/politicaLecturaCCIReal").validarURIReal(uri);
    console.log("ARRANQUE CCI REAL CAPTURA AUTORIZADA: http://127.0.0.1:3010/");
    const r = spawnSync(process.execPath, [path.join(raiz,"server.js")], { cwd: raiz, env, stdio: "inherit" });
    if (r.error) throw new Error("No se pudo iniciar el proceso CCI real.");
    process.exitCode = typeof r.status === "number" ? r.status : 1;
} catch (error) {
    console.error("ARRANQUE REAL DETENIDO:", error.message);
    process.exitCode = 1;
}
