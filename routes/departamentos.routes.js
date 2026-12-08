const express = require("express");

const {
    registrarDepartamento,
    listarDepartamentos,
    consultarDepartamento,
    actualizarDepartamento,
    cambiarEstadoDepartamento
} = require("../services/departamentos.service");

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

    console.error("Error en departamentos:", error.name);

    return res.status(500).json({
        mensaje: "Error interno del servidor."
    });
}

// registrar un departamento
router.post("/", async (req, res) => {
    try {
        const departamento = await registrarDepartamento(
            req.body,
            req.usuarioFirebase.uid
        );

        return res.status(201).json({
            mensaje: "Departamento registrado correctamente.",
            departamento
        });

    } catch (error) {
        return manejarError(res, error);
    }
});

// listar los departamentos
router.get("/", async (req, res) => {
    try {
        const filtro = req.query.incluirInactivos;

        if (filtro !== undefined &&
            filtro !== "true" &&
            filtro !== "false") {

            return res.status(400).json({
                mensaje: "Filtro de estado invalido."
            });
        }

        const departamentos = await listarDepartamentos(
            filtro === "true"
        );

        return res.status(200).json({
            mensaje: "Departamentos consultados correctamente.",
            total: departamentos.length,
            departamentos
        });

    } catch (error) {
        return manejarError(res, error);
    }
});

// consultar un departamento por identificador
router.get("/:id", async (req, res) => {
    try {
        const departamento = await consultarDepartamento(
            req.params.id
        );

        return res.status(200).json({
            mensaje: "Departamento consultado correctamente.",
            departamento
        });

    } catch (error) {
        return manejarError(res, error);
    }
});

// actualizar los datos del departamento
router.patch("/:id", async (req, res) => {
    try {
        const departamento = await actualizarDepartamento(
            req.params.id,
            req.body,
            req.usuarioFirebase.uid
        );

        return res.status(200).json({
            mensaje: "Departamento actualizado correctamente.",
            departamento
        });

    } catch (error) {
        return manejarError(res, error);
    }
});

// activar o desactivar un departamento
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

        const departamento = await cambiarEstadoDepartamento(
            req.params.id,
            datos.activo,
            req.usuarioFirebase.uid
        );

        return res.status(200).json({
            mensaje: datos.activo
                ? "Departamento activado correctamente."
                : "Departamento desactivado correctamente.",
            departamento
        });

    } catch (error) {
        return manejarError(res, error);
    }
});

module.exports = router;