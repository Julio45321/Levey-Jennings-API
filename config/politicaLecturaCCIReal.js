"use strict";
const { BASE_CCI_REAL } = require("./entornoCCI_V2");
const HOST_ATLAS = "clusterleveyjennings.qsjldwx.mongodb.net";

function validarURIReal(uri) {
    const error = () => new Error("URI real incompatible. Usa la cuenta exclusiva del modo real y el destino Atlas autorizado.");
    if (typeof uri !== "string" || uri.length > 8192 || /[\s#]/.test(uri)) throw error();
    let u;
    try { u = new URL(uri); } catch { throw error(); }
    if (u.protocol !== "mongodb+srv:" || u.hostname !== HOST_ATLAS || u.port ||
        !u.username || !u.password || u.pathname !== "/" + BASE_CCI_REAL ||
        u.hash) throw error();
    const admitidas = new Set(["retryWrites","w","appName","authSource","tls","readPreference"]);
    const vistos = new Set();
    for (const [k,v] of u.searchParams) {
        if (!admitidas.has(k) || vistos.has(k) ||
            (k === "retryWrites" && !["true","false"].includes(v)) ||
            (k === "w" && v !== "majority") ||
            (k === "authSource" && v !== "admin") ||
            (k === "tls" && v !== "true") ||
            (k === "readPreference" && v !== "primary") ||
            (k === "appName" && (!v || v.length > 100))) throw error();
        vistos.add(k);
    }
    return uri;
}

function verificarRolReal(estado, escrituras = false) {
    const rol = escrituras ? "readWrite" : "read";
    const usuarios = estado?.authInfo?.authenticatedUsers;
    const roles = estado?.authInfo?.authenticatedUserRoles;
    if (estado?.ok !== 1 || !Array.isArray(usuarios) || usuarios.length !== 1 ||
        !Array.isArray(roles) || roles.length !== 1 ||
        roles[0]?.role !== rol || roles[0]?.db !== BASE_CCI_REAL) {
        throw new Error("Atlas debe autorizar exclusivamente el rol " + rol + " sobre cci_v2_laboratorio_real.");
    }
}

const consultas = [
    /^\/api\/sistema\/estado$/,
    /^\/api\/(?:ubicaciones|departamentos|equipos|analitos|reactivos)(?:\/[a-f0-9]{24})?$/i,
    /^\/api\/control\/jornadas(?:\/rango)?$/,
    /^\/api\/control\/jornadas\/(?:graficas|calibradores)\/[a-f0-9]{24}$/i,
    /^\/api\/control\/jornadas\/[a-f0-9]{24}\/(?:contexto|materiales|historial|usos-calibrador|mediciones-tabla)\/[a-f0-9]{24}$/i
];
function verificarRolLectura(estado) { return verificarRolReal(estado, false); }

// Solo las operaciones V2 que usa la interfaz y los catalogos autorizados.
// No se habilitan DELETE, rutas heredadas, ni escrituras por GET.
const escriturasPermitidas = {
    POST: [
        /^\/api\/(?:ubicaciones|departamentos|equipos|analitos|reactivos)$/,
        /^\/api\/control\/jornadas\/(?:abrir|calibradores)$/,
        /^\/api\/control\/jornadas\/[a-f0-9]{24}\/(?:capturar|usos-calibrador)$/i,
        /^\/api\/control\/agregar-reemplazo\/[a-f0-9]{24}$/i
    ],
    PATCH: [
        /^\/api\/(?:ubicaciones|departamentos|equipos|analitos|reactivos)\/[a-f0-9]{24}(?:\/estado)?$/i,
        /^\/api\/control\/jornadas\/[a-f0-9]{24}\/(?:finalizar-material|cerrar|preparar-materiales)$/i,
        /^\/api\/control\/jornadas\/calibradores\/[a-f0-9]{24}\/estado$/i,
        /^\/api\/control\/revisar-medicion\/[a-f0-9]{24}$/i
    ]
};
function politicaLecturaReal(req, res, next, conexion, escrituras = false) {
    if (conexion.readyState !== 1 || conexion.name !== BASE_CCI_REAL) {
        return res.status(503).json({ mensaje: "Base real no disponible." });
    }
    if (req.get("X-CCI-Fecha-Prueba") !== undefined) {
        return res.status(403).json({ mensaje: "La simulacion de fechas esta prohibida en el entorno real." });
    }
    if (!["GET","HEAD"].includes(req.method)) {
        if (!escrituras) return res.status(423).json({ mensaje: "Entorno real de solo lectura. Las escrituras estan bloqueadas." });
        if (!Object.hasOwn(escriturasPermitidas, req.method) ||
            !escriturasPermitidas[req.method].some(p => p.test(req.path)) ||
            Object.keys(req.query || {}).length !== 0) {
            return res.status(403).json({ mensaje: "Escritura no habilitada para el CCI real." });
        }
        return next();
    }
    if (!consultas.some(p => p.test(req.path))) {
        return res.status(403).json({ mensaje: "Ruta no habilitada para esta fase del entorno real." });
    }
    return next();
}
module.exports = { validarURIReal, verificarRolLectura, verificarRolReal, politicaLecturaReal };
