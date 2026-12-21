const mongoose = require('mongoose');

const calibradorUsadoSchema = new mongoose.Schema({
    calibradorId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'CatalogoCalibrador',
        required: true
    },
    nombre: {
        type: String,
        required: true,
        trim: true,
        maxlength: 150
    }
}, {
    _id: false,
    strict: 'throw'
});

const usoCalibradorSchema = new mongoose.Schema({
    registroDiarioId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'RegistroDiario',
        required: true,
        immutable: true
    },
    departamentoId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Departamento',
        required: true,
        immutable: true
    },
    analitoId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Analito',
        required: true,
        immutable: true
    },
    equipoId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Equipo',
        required: true,
        immutable: true
    },
    fechaUso: {
        type: Date,
        required: true,
        immutable: true,
        validate: fecha =>
            fecha instanceof Date &&
            Number.isFinite(fecha.getTime()) &&
            fecha.getUTCHours() === 0 &&
            fecha.getUTCMinutes() === 0 &&
            fecha.getUTCSeconds() === 0 &&
            fecha.getUTCMilliseconds() === 0
    },
    calibradores: {
        type: [calibradorUsadoSchema],
        required: true,
        validate: calibradores =>
            Array.isArray(calibradores) &&
            calibradores.length > 0 &&
            new Set(calibradores.map(c => String(c.calibradorId))).size === calibradores.length
    },
    responsableUid: {
        type: String,
        required: true,
        trim: true,
        maxlength: 128,
        immutable: true
    }
}, {
    timestamps: true,
    collection: 'usosCalibradores',
    strict: 'throw'
});

usoCalibradorSchema.index({
    departamentoId: 1,
    analitoId: 1,
    equipoId: 1,
    fechaUso: 1
});

usoCalibradorSchema.index({
    registroDiarioId: 1,
    fechaUso: 1
});

module.exports = mongoose.model('UsoCalibrador', usoCalibradorSchema);
