const express = require("express");
const servicio = require("../services/reactivos.service");
const router = express.Router();

router.use((req, res, next) => {
    if (typeof req.usuarioFirebase?.uid !== "string" || !req.usuarioFirebase.uid.trim()) {
        return res.status(401).json({ mensaje: "Usuario no autenticado." });
    }
    next();
});

function manejarError(res, error) {
    if ([400, 401, 404, 409, 503].includes(error.status)) {
        return res.status(error.status).json({ mensaje: error.message });
    }
    console.error("Error en reactivos:", error.name);
    return res.status(500).json({ mensaje: "Error interno del servidor." });
}

router.post("/", async (req, res) => {
    try {
        const reactivo = await servicio.registrarReactivo(req.body, req.usuarioFirebase.uid);
        res.status(201).json({ mensaje: "Reactivo registrado correctamente.", reactivo });
    } catch (error) { manejarError(res, error); }
});

router.get("/", async (req, res) => {
    try {
        const { analitoId, incluirInactivos } = req.query;
        if (Object.keys(req.query).some(k => !["analitoId", "incluirInactivos"].includes(k)) ||
            (incluirInactivos !== undefined && !["true", "false"].includes(incluirInactivos)) ||
            [analitoId].some(id => id !== undefined && (typeof id !== "string" || !/^[a-f0-9]{24}$/i.test(id)))) {
            return res.status(400).json({ mensaje: "Filtros invalidos." });
        }
        const reactivos = await servicio.listarReactivos({ analitoId, incluirInactivos: incluirInactivos === "true" });
        res.json({ mensaje: "Reactivos consultados correctamente.", total: reactivos.length, reactivos });
    } catch (error) { manejarError(res, error); }
});

router.get("/:id", async (req, res) => {
    try {
        const reactivo = await servicio.consultarReactivo(req.params.id);
        res.json({ mensaje: "Reactivo consultado correctamente.", reactivo });
    } catch (error) { manejarError(res, error); }
});

router.patch("/:id", async (req, res) => {
    try {
        const reactivo = await servicio.actualizarReactivo(req.params.id, req.body, req.usuarioFirebase.uid);
        res.json({ mensaje: "Reactivo actualizado correctamente.", reactivo });
    } catch (error) { manejarError(res, error); }
});

router.patch("/:id/estado", async (req, res) => {
    try {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) ||
            Object.keys(req.body).length !== 1 || typeof req.body.activo !== "boolean") {
            return res.status(400).json({ mensaje: "Estado invalido." });
        }
        const reactivo = await servicio.cambiarEstadoReactivo(req.params.id, req.body.activo, req.usuarioFirebase.uid);
        res.json({ mensaje: "Estado del reactivo actualizado correctamente.", reactivo });
    } catch (error) { manejarError(res, error); }
});

module.exports = router;