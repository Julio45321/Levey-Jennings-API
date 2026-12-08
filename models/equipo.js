const mongoose = require("mongoose");

// definir la estructura del catalogo de equipos
const equipoSchema = new mongoose.Schema({
    departamentoId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Departamento",
        required: true
    },
    nombre: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 100
    },
    codigo: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
        maxlength: 30,
        match: /^[A-Z0-9_-]+$/
    },
    numeroSerie: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100
    },
    modelo: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100
    },
    marca: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100
    },
    ubicacion: {
        type: String,
        required: true,
        trim: true,
        maxlength: 200
    },
    descripcion: {
        type: String,
        trim: true,
        maxlength: 500,
        default: ""
    },
    activo: {
        type: Boolean,
        required: true,
        default: true
    },
    creadoPor: {
        type: String,
        required: true,
        trim: true
    },
    actualizadoPor: {
        type: String,
        trim: true,
        default: null
    }
}, {
    timestamps: true,
    collection: "equipos",
    strict: "throw"
});

// garantizar la identidad interna del equipo
equipoSchema.index({ codigo: 1 }, { unique: true });

// facilitar las consultas por departamento y estado
equipoSchema.index({ departamentoId: 1, activo: 1, nombre: 1 });

module.exports = mongoose.model("Equipo", equipoSchema);