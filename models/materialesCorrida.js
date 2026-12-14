const mongoose = require('mongoose');
const texto = () => ({ type: String, required: true, trim: true, maxlength: 100 });
const fecha = () => ({ type: Date, required: true });
const numero = () => ({ type: Number, required: true, validate: Number.isFinite });
const opciones = { _id: false, strict: 'throw' };
const material = () => ({ referencia: texto(), lote: texto(), fechaCaducidad: fecha() });
const controlSchema = new mongoose.Schema({ ...material(), nivelControl: { type: String, required: true, enum: ['Nivel 1', 'Nivel 2', 'Nivel 3'] }, minimo: numero(), media: numero(), maximo: numero() }, opciones);
controlSchema.pre('validate', function () {
    if (!(this.minimo <= this.media && this.media <= this.maximo)) this.invalidate('media', 'Limites DIANA incoherentes.');
});
const calibradorSchema = new mongoose.Schema({ ...material(), valorAsignado: numero() }, opciones);
const reactivoSchema = new mongoose.Schema(material(), opciones);
const materialesCorridaSchema = new mongoose.Schema({
    control: { type: controlSchema, required: true },
    calibrador: { type: calibradorSchema, required: true },
    reactivo: { type: reactivoSchema, required: true }
}, opciones);
module.exports = { controlSchema, calibradorSchema, reactivoSchema, materialesCorridaSchema };
