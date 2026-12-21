const mongoose = require('mongoose');

const catalogoCalibradorSchema = new mongoose.Schema({
    departamentoId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Departamento',
        required: true,
        immutable: true
    },
    nombre: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 150
    },
    activo: {
        type: Boolean,
        default: true,
        required: true
    },
    creadoPor: {
        type: String,
        required: true,
        trim: true,
        maxlength: 128
    },
    actualizadoPor: {
        type: String,
        trim: true,
        default: null,
        maxlength: 128
    }
}, {
    timestamps: true,
    collection: 'catalogoCalibradores',
    strict: 'throw'
});

catalogoCalibradorSchema.index(
    { departamentoId: 1, nombre: 1 },
    {
        unique: true,
        name: 'cci_v2_calibrador_departamento_nombre',
        collation: { locale: 'es', strength: 2 }
    }
);

catalogoCalibradorSchema.index({ departamentoId: 1, activo: 1, nombre: 1 });

module.exports = mongoose.model('CatalogoCalibrador', catalogoCalibradorSchema);
