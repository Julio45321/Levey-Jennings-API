const mongoose = require('mongoose');

const nivelSchema = new mongoose.Schema({
    nivelControl: { type: String, required: true, enum: ['Nivel 1', 'Nivel 2', 'Nivel 3'] },
    tipoNivel: { type: String, required: true, enum: ['bajo', 'normal', 'alto'] }
}, { _id: false, strict: 'throw' });

const analitoSchema = new mongoose.Schema({
    departamentoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Departamento', required: true },
    equipoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Equipo', required: true },
    nombre: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    codigo: { type: String, required: true, trim: true, uppercase: true, maxlength: 30, match: /^[A-Z0-9_-]+$/ },
    unidadMedida: { type: String, required: true, trim: true, maxlength: 50 },
    metodo: { type: String, trim: true, maxlength: 200, default: '' },
    nivelesControl: {
        type: [nivelSchema], required: true, default: undefined,
        validate: {
            validator: niveles => Array.isArray(niveles) && niveles.length >= 1 && niveles.length <= 3 &&
                niveles.every(n => n && n.nivelControl && n.tipoNivel) &&
                new Set(niveles.map(n => n.nivelControl)).size === niveles.length,
            message: 'Se requieren entre uno y tres niveles de control diferentes.'
        }
    },
    medicionesPorNivel: { type: Number, required: true, enum: [1, 2] },
        // identificar la version de la configuracion analitica

    versionConfiguracion: {
        type: Number,
        required: true,
        default: 1,
        min: 1,
        validate: {
            validator: Number.isSafeInteger,
            message: 'La version de configuracion debe ser un entero positivo.'
        }
    },
    descripcion: { type: String, trim: true, maxlength: 500, default: '' },
    orden: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
    activo: { type: Boolean, default: true, required: true },
    creadoPor: { type: String, required: true, trim: true },
    actualizadoPor: { type: String, trim: true, default: null }
}, { timestamps: true, collection: 'analitos', strict: 'throw' });

analitoSchema.index({ codigo: 1 }, { unique: true });
analitoSchema.index({ departamentoId: 1, activo: 1, orden: 1, nombre: 1 });
analitoSchema.index({ equipoId: 1, activo: 1 });

module.exports = mongoose.model('Analito', analitoSchema);