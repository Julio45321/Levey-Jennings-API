const mongoose = require('mongoose');

const reactivoSchema = new mongoose.Schema({
    analitoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Analito', required: true },
    nombre: { type: String, required: true, trim: true, minlength: 2, maxlength: 150 },
    codigoReactivo: { type: String, required: true, trim: true, maxlength: 100 },
    loteReactivo: { type: String, required: true, trim: true, maxlength: 100 },
    fabricante: { type: String, trim: true, maxlength: 150, default: '' },
    fechaCaducidad: { type: Date, required: true },
    fechaApertura: { type: Date, default: null },
    fechaActivacion: { type: Date, default: null },
    fechaDesactivacion: { type: Date, default: null },
    observaciones: { type: String, trim: true, maxlength: 500, default: '' },
    activo: { type: Boolean, required: true, default: false },
    creadoPor: { type: String, required: true, trim: true },
    actualizadoPor: { type: String, trim: true, default: null }
}, { timestamps: true, collection: 'reactivos', strict: 'throw' });

// conserva las fechas historicas y valida su coherencia
reactivoSchema.pre('validate', function () {
    if (this.fechaApertura && this.fechaCaducidad && this.fechaApertura > this.fechaCaducidad) {
        this.invalidate('fechaApertura', 'La apertura no puede ser posterior a la caducidad.');
    }
    if (this.activo && !this.fechaActivacion) {
        this.invalidate('fechaActivacion', 'Un reactivo activo requiere fecha de activacion.');
    }
    if (this.activo && this.fechaDesactivacion) {
        this.invalidate('fechaDesactivacion', 'Un reactivo activo no puede tener fecha de desactivacion.');
    }
    if (this.fechaDesactivacion && (!this.fechaActivacion || this.fechaDesactivacion < this.fechaActivacion)) {
        this.invalidate('fechaDesactivacion', 'La desactivacion requiere una activacion anterior o simultanea.');
    }
});

reactivoSchema.index({ analitoId: 1, codigoReactivo: 1, loteReactivo: 1 }, { unique: true });
reactivoSchema.index({ analitoId: 1, activo: 1, fechaCaducidad: 1 });

module.exports = mongoose.model('Reactivo', reactivoSchema);