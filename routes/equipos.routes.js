const express = require("express");
const servicio = require("../services/equipos.service");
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
    console.error("Error en equipos:", error.name);
    return res.status(500).json({ mensaje: "Error interno del servidor." });
}

router.post("/", async (req, res) => {
    try {
        const equipo = await servicio.registrarEquipo(req.body, req.usuarioFirebase.uid);
        res.status(201).json({ mensaje: "Equipo registrado correctamente.", equipo });
    } catch (error) { manejarError(res, error); }
});

router.get("/", async (req, res) => {
    try {
        const { departamentoId, incluirInactivos } = req.query;
        if (Object.keys(req.query).some(k => !["departamentoId", "incluirInactivos"].includes(k)) ||
            (incluirInactivos !== undefined && !["true", "false"].includes(incluirInactivos)) ||
            (departamentoId !== undefined && (typeof departamentoId !== "string" || !/^[a-f0-9]{24}$/i.test(departamentoId)))) {
            return res.status(400).json({ mensaje: "Filtros invalidos." });
        }
        const equipos = await servicio.listarEquipos({ departamentoId, incluirInactivos: incluirInactivos === "true" });
        res.json({ mensaje: "Equipos consultados correctamente.", total: equipos.length, equipos });
    } catch (error) { manejarError(res, error); }
});

router.get("/:id", async (req, res) => {
    try {
        const equipo = await servicio.consultarEquipo(req.params.id);
        res.json({ mensaje: "Equipo consultado correctamente.", equipo });
    } catch (error) { manejarError(res, error); }
});

router.patch("/:id", async (req, res) => {
    try {
        const equipo = await servicio.actualizarEquipo(req.params.id, req.body, req.usuarioFirebase.uid);
        res.json({ mensaje: "Equipo actualizado correctamente.", equipo });
    } catch (error) { manejarError(res, error); }
});

router.patch("/:id/estado", async (req, res) => {
    try {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) ||
            Object.keys(req.body).length !== 1 || typeof req.body.activo !== "boolean") {
            return res.status(400).json({ mensaje: "Estado invalido." });
        }
        const equipo = await servicio.cambiarEstadoEquipo(req.params.id, req.body.activo, req.usuarioFirebase.uid);
        res.json({ mensaje: "Estado del equipo actualizado correctamente.", equipo });
    } catch (error) { manejarError(res, error); }
});

module.exports = router;