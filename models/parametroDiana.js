const mongoose = require('mongoose');
const { validarIdentidadEstadisticaCCI_V2 } = require('../utils/validarIdentidadEstadisticaCCI_V2');
const { validarLimitesDiana } = require('../utils/evaluacionDiana');
const id = ref => ({ type: mongoose.Schema.Types.ObjectId, ref, required: true, immutable: true });
const numero = () => ({ type: Number, required: true, immutable: true, validate: Number.isFinite });
const entero = () => ({ type: Number, required: true, immutable: true, validate: v => Number.isSafeInteger(v) && v >= 1 });
const texto = maxlength => ({ type: String, required: true, trim: true, maxlength, immutable: true });
const schema = new mongoose.Schema({
    departamentoId: id('Departamento'),
    analitoId: id('Analito'),
    equipoId: id('Equipo'),
    cicloEstadisticoId: id('CicloEstadistico'),
    claveEstadistica: { ...texto(64), match: /^[a-f0-9]{64}$/ },
    loteControl: texto(100),
    versionConfiguracion: entero(),
    nivelControl: { ...texto(10), enum: ['Nivel 1', 'Nivel 2', 'Nivel 3'] },
    minimo: numero(),
    media: numero(),
    maximo: numero(),
    desviacionEstandarDiana: { type: Number, immutable: true, validate: v => Number.isFinite(v) && v > 0 },
    unidadMedida: texto(100),
    fechaCaducidad: { type: Date, required: true, immutable: true },
    version: entero(),
    activo: { type: Boolean, default: true, required: true },
    creadoPor: texto(128),
    desactivadoPor: { type: String, trim: true, maxlength: 128, default: null },
    fechaDesactivacion: { type: Date, default: null }
}, { collection: 'parametrosDiana', timestamps: true, strict: 'throw', optimisticConcurrency: true, autoCreate: false, autoIndex: false });

// comprobar identidad y coherencia de los limites
schema.pre('validate', function () {
    validarIdentidadEstadisticaCCI_V2(this);
    validarLimitesDiana(this);
    if (this.activo ? (this.desactivadoPor != null || this.fechaDesactivacion != null) : (!this.desactivadoPor || !this.fechaDesactivacion)) throw new Error('Trazabilidad de desactivacion DIANA invalida.');
});
schema.index({ claveEstadistica: 1, nivelControl: 1, version: 1 }, { unique: true, name: 'diana_version_unica' });
schema.index({ claveEstadistica: 1, nivelControl: 1 }, { unique: true, partialFilterExpression: { activo: true }, name: 'diana_activo_unico' });
schema.index({ analitoId: 1, cicloEstadisticoId: 1, nivelControl: 1 }, { name: 'diana_historial_ciclo' });
require("../utils/protegerTrazabilidadDiana").protegerTrazabilidadDiana(schema, ["departamentoId", "analitoId", "equipoId", "cicloEstadisticoId", "claveEstadistica", "loteControl", "versionConfiguracion", "nivelControl", "minimo", "media", "maximo", "desviacionEstandarDiana", "unidadMedida", "fechaCaducidad", "version", "creadoPor"]);

module.exports = mongoose.model('ParametroDiana', schema);
