const express = require("express");
const servicio = require("../services/analitos.service");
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
    console.error("Error en analitos:", error.name);
    return res.status(500).json({ mensaje: "Error interno del servidor." });
}

router.post("/", async (req, res) => {
    try {
        const analito = await servicio.registrarAnalito(req.body, req.usuarioFirebase.uid);
        res.status(201).json({ mensaje: "Analito registrado correctamente.", analito });
    } catch (error) { manejarError(res, error); }
});

router.get("/", async (req, res) => {
    try {
        const { departamentoId, equipoId, incluirInactivos } = req.query;
        if (Object.keys(req.query).some(k => !["departamentoId", "equipoId", "incluirInactivos"].includes(k)) ||
            (incluirInactivos !== undefined && !["true", "false"].includes(incluirInactivos)) ||
            [departamentoId, equipoId].some(id => id !== undefined && (typeof id !== "string" || !/^[a-f0-9]{24}$/i.test(id)))) {
            return res.status(400).json({ mensaje: "Filtros invalidos." });
        }
        const analitos = await servicio.listarAnalitos({ departamentoId, equipoId, incluirInactivos: incluirInactivos === "true" });
        res.json({ mensaje: "Analitos consultados correctamente.", total: analitos.length, analitos });
    } catch (error) { manejarError(res, error); }
});

router.get("/:id", async (req, res) => {
    try {
        const analito = await servicio.consultarAnalito(req.params.id);
        res.json({ mensaje: "Analito consultado correctamente.", analito });
    } catch (error) { manejarError(res, error); }
});

router.patch("/:id", async (req, res) => {
    try {
        const analito = await servicio.actualizarAnalito(req.params.id, req.body, req.usuarioFirebase.uid);
        res.json({ mensaje: "Analito actualizado correctamente.", analito });
    } catch (error) { manejarError(res, error); }
});

router.patch("/:id/estado", async (req, res) => {
    try {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) ||
            Object.keys(req.body).length !== 1 || typeof req.body.activo !== "boolean") {
            return res.status(400).json({ mensaje: "Estado invalido." });
        }
        const analito = await servicio.cambiarEstadoAnalito(req.params.id, req.body.activo, req.usuarioFirebase.uid);
        res.json({ mensaje: "Estado del analito actualizado correctamente.", analito });
    } catch (error) { manejarError(res, error); }
});

module.exports = router;