const express = require("express");

const {
    registrarUbicacion,
    listarUbicaciones,
    consultarUbicacion,
    actualizarUbicacion,
    cambiarEstadoUbicacion
} = require("../services/ubicaciones.service");

const router = express.Router();

// verificar la identidad autenticada
router.use((req, res, next) => {
    const uid = req.usuarioFirebase?.uid;

    if (typeof uid !== "string" || !uid.trim()) {
        return res.status(401).json({
            mensaje: "Acceso no autorizado."
        });
    }

    next();
});

// controlar los errores del servicio
function manejarError(res, error) {
    const estadosPermitidos = [400, 401, 404, 409, 503];

    if (estadosPermitidos.includes(error.status)) {
        return res.status(error.status).json({
            mensaje: error.message
        });
    }

    console.error("Error en ubicaciones:", error.name);

    return res.status(500).json({
        mensaje: "Error interno del servidor."
    });
}

// registrar un ubicacion
router.post("/", async (req, res) => {
    try {
        const ubicacion = await registrarUbicacion(
            req.body,
            req.usuarioFirebase.uid
        );

        return res.status(201).json({
            mensaje: "Ubicacion registrado correctamente.",
            ubicacion
        });

    } catch (error) {
        return manejarError(res, error);
    }
});

// listar los ubicaciones
router.get("/", async (req, res) => {
    try {
        const filtro = req.query.incluirInactivos;

        if (Object.keys(req.query).some(k => k !== "incluirInactivos") || (filtro !== undefined &&
            filtro !== "true" &&
            filtro !== "false")) {

            return res.status(400).json({
                mensaje: "Filtro de estado invalido."
            });
        }

        const ubicaciones = await listarUbicaciones(
            filtro === "true"
        );

        return res.status(200).json({
            mensaje: "Ubicaciones consultados correctamente.",
            total: ubicaciones.length,
            ubicaciones
        });

    } catch (error) {
        return manejarError(res, error);
    }
});

// consultar un ubicacion por identificador
router.get("/:id", async (req, res) => {
    try {
        const ubicacion = await consultarUbicacion(
            req.params.id
        );

        return res.status(200).json({
            mensaje: "Ubicacion consultado correctamente.",
            ubicacion
        });

    } catch (error) {
        return manejarError(res, error);
    }
});

// actualizar los datos del ubicacion
router.patch("/:id", async (req, res) => {
    try {
        const ubicacion = await actualizarUbicacion(
            req.params.id,
            req.body,
            req.usuarioFirebase.uid
        );

        return res.status(200).json({
            mensaje: "Ubicacion actualizado correctamente.",
            ubicacion
        });

    } catch (error) {
        return manejarError(res, error);
    }
});

// activar o desactivar un ubicacion
router.patch("/:id/estado", async (req, res) => {
    try {
        const datos = req.body;

        if (!datos ||
            typeof datos !== "object" ||
            Array.isArray(datos) ||
            Object.keys(datos).length !== 1 ||
            typeof datos.activo !== "boolean") {

            return res.status(400).json({
                mensaje: "Estado invalido."
            });
        }

        const ubicacion = await cambiarEstadoUbicacion(
            req.params.id,
            datos.activo,
            req.usuarioFirebase.uid
        );

        return res.status(200).json({
            mensaje: datos.activo
                ? "Ubicacion activado correctamente."
                : "Ubicacion desactivado correctamente.",
            ubicacion
        });

    } catch (error) {
        return manejarError(res, error);
    }
});

module.exports = router;