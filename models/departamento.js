const mongoose = require("mongoose");

const departamentoSchema = new mongoose.Schema({

    // referencia a la ubicacion; admite registros anteriores durante la transicion
    ubicacionId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Ubicacion",
        default: null,
        immutable: true
    },

    // nombre del departamento
    nombre: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 100
    },

    // codigo unico del departamento
    codigo: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
        maxlength: 30,
        match: /^[A-Z0-9_-]+$/
    },

    // descripcion opcional
    descripcion: {
        type: String,
        trim: true,
        maxlength: 500,
        default: ""
    },

    // orden de visualizacion
    orden: {
        type: Number,
        default: 0,
        min: 0,
        validate: {
            validator: Number.isSafeInteger,
            message: "El orden debe ser un numero entero."
        }
    },

    // estado del departamento
    activo: {
        type: Boolean,
        default: true
    },

    // usuario responsable del registro
    creadoPor: {
        type: String,
        required: true,
        trim: true
    },

    // usuario responsable de la ultima modificacion
    actualizadoPor: {
        type: String,
        default: null,
        trim: true
    }

}, {
    timestamps: true,
    collection: "departamentos",
    strict: "throw"
});

// impedir codigos duplicados
departamentoSchema.index(
    { codigo: 1 },
    { unique: true }
);

// impedir nombres duplicados dentro de la misma ubicacion
departamentoSchema.index(
    { ubicacionId: 1, nombre: 1 },
    {
        name: "cci_v2_departamento_nombre_ubicacion_unico",
        unique: true,
        collation: {
            locale: "es",
            strength: 2
        }
    }
);

// facilitar la consulta de departamentos activos
departamentoSchema.index({
    activo: 1,
    orden: 1,
    nombre: 1
});

module.exports = mongoose.model(
    "Departamento",
    departamentoSchema
);