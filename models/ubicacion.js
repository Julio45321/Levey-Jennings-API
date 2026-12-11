const mongoose = require("mongoose");

const ubicacionSchema = new mongoose.Schema({
    nombre: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    activo: { type: Boolean, default: true },
    creadoPor: { type: String, required: true, trim: true, maxlength: 128 },
    actualizadoPor: { type: String, default: null, trim: true, maxlength: 128 }
}, {
    timestamps: true,
    collection: "ubicaciones",
    strict: "throw"
});

// impedir nombres duplicados sin distinguir mayusculas
ubicacionSchema.index({ nombre: 1 }, {
    name: "cci_v2_ubicacion_nombre_unico",
    unique: true,
    collation: { locale: "es", strength: 2 }
});

ubicacionSchema.index({ activo: 1, nombre: 1 });

module.exports = mongoose.model("Ubicacion", ubicacionSchema);
