'use strict';
const { Schema } = require('mongoose');
const { obtenerConexionCCE_V2 } = require('../../config/databaseCCE_V2');
const t = (max, extra = {}) => ({ type: String, trim: true, required: true, maxlength: max, ...extra });
const opt = max => ({ type: String, trim: true, maxlength: max, default: null });
const num = () => ({ type: Number, default: null, validate: v => v === null || Number.isFinite(v) });
const fecha = () => ({ type: Date, default: null });
const sub = { _id: false, strict: 'throw' };
const tiposFuente = ['resultados_clinicos', 'variacion_biologica', 'estado_del_arte', 'normativa', 'criterio_externo_adoptado', 'fabricante', 'otra'];
const fuente = new Schema({ tipo: { type: String, enum: tiposFuente, required: true },
    nombre: t(200), version: t(150), referencia: t(1000) }, sub);
const tramo = new Schema({
    minimoIncluido: num(), maximoExcluido: num(),
    tipo: { type: String, enum: ['porcentual', 'absoluto', 'combinado'], required: true },
    porcentaje: num(), valorAbsoluto: num(), seleccion: { type: String, enum: ['mayor', 'menor', null], default: null }
}, sub);
tramo.pre('validate', function () {
    if (this.minimoIncluido !== null && this.maximoExcluido !== null && this.minimoIncluido >= this.maximoExcluido) this.invalidate('maximoExcluido', 'Rango invalido.');
    if (['porcentual', 'combinado'].includes(this.tipo)) {
        if (!(this.porcentaje > 0)) this.invalidate('porcentaje', 'Porcentaje positivo requerido.');
    } else if (this.porcentaje !== null) this.invalidate('porcentaje', 'Porcentaje no aplicable.');
    if (['absoluto', 'combinado'].includes(this.tipo)) {
        if (!(this.valorAbsoluto > 0)) this.invalidate('valorAbsoluto', 'Limite absoluto positivo requerido.');
    } else if (this.valorAbsoluto !== null) this.invalidate('valorAbsoluto', 'Limite absoluto no aplicable.');
    if (this.tipo === 'combinado') {
        if (!['mayor', 'menor'].includes(this.seleccion)) this.invalidate('seleccion', 'Defina expresamente mayor o menor.');
    } else if (this.seleccion !== null) this.invalidate('seleccion', 'Seleccion no aplicable.');
});
function sinSolapamiento(tramos) {
    if (!Array.isArray(tramos) || !tramos.length || tramos.length > 30 || tramos.some(x => !x)) return false;
    const rangos = tramos.map(x => [x.minimoIncluido ?? -Infinity, x.maximoExcluido ?? Infinity]).sort((a, b) => a[0] - b[0]);
    return rangos.every((x, i) => x[0] < x[1] && (i === 0 || rangos[i - 1][1] <= x[0]));
}
const schema = new Schema({
    procedimientoId: { type: Schema.Types.ObjectId, required: true, immutable: true },
    procedimientoVersion: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
    version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
    anteriorId: { type: Schema.Types.ObjectId, default: null, immutable: true },
    unidadMedida: t(80, { immutable: true }),
    fuente: { type: fuente, required: true },
    criterio: t(2000), justificacion: t(2000),
    tramos: { type: [tramo], default: undefined, required: true, validate: { validator: sinSolapamiento, message: 'Rangos vacios, invalidos o superpuestos.' } },
    estado: { type: String, required: true, enum: ['propuesta', 'autorizada', 'sustituida', 'retirada', 'descartada'], default: 'propuesta' },
    creadoPor: t(128, { immutable: true }),
    autorizadoPor: opt(128), motivoAutorizacion: opt(1000), fechaInicioVigencia: fecha(), fechaFinVigencia: fecha(),
    cerradoPor: opt(128), motivoCierre: opt(1000), fechaCierre: fecha()
}, { timestamps: true, strict: 'throw', collection: 'cce_v2_especificaciones_eta', autoCreate: false, autoIndex: false });
schema.pre('validate', function () {
    if ((this.version === 1 && this.anteriorId) || (this.version > 1 && !this.anteriorId) || this._id.equals(this.anteriorId)) this.invalidate('anteriorId', 'Version anterior invalida.');
    const autorizada = ['autorizada', 'sustituida', 'retirada'].includes(this.estado);
    if (autorizada && (!this.autorizadoPor || !this.motivoAutorizacion || !this.fechaInicioVigencia)) this.invalidate('autorizadoPor', 'Falta trazabilidad de autorizacion.');
    if (!autorizada && (this.autorizadoPor || this.motivoAutorizacion || this.fechaInicioVigencia)) this.invalidate('autorizadoPor', 'Autorizacion incompatible.');
    const cerrado = ['sustituida', 'retirada', 'descartada'].includes(this.estado);
    if (cerrado && (!this.cerradoPor || !this.motivoCierre || !this.fechaCierre)) this.invalidate('cerradoPor', 'Falta trazabilidad de cierre.');
    if (!cerrado && (this.cerradoPor || this.motivoCierre || this.fechaCierre || this.fechaFinVigencia)) this.invalidate('fechaCierre', 'Cierre incompatible.');
    if (['sustituida', 'retirada'].includes(this.estado)) {
        if (!this.fechaFinVigencia || !this.fechaCierre || this.fechaFinVigencia.getTime() !== this.fechaCierre.getTime() || this.fechaFinVigencia <= this.fechaInicioVigencia) this.invalidate('fechaFinVigencia', 'Fin de vigencia invalido.');
    } else if (this.fechaFinVigencia) this.invalidate('fechaFinVigencia', 'Fin de vigencia no aplicable.');
});
schema.index({ procedimientoId: 1, version: 1 }, { unique: true, name: 'eta_version_unica' });
schema.index({ procedimientoId: 1 }, { unique: true, partialFilterExpression: { estado: 'autorizada' }, name: 'eta_autorizada_unica' });
schema.index({ procedimientoId: 1, estado: 1 }, { unique: true, partialFilterExpression: { estado: 'propuesta' }, name: 'eta_propuesta_unica' });
schema.index({ procedimientoId: 1, fechaInicioVigencia: -1, fechaFinVigencia: 1 });
function obtenerModeloETaCCE_V2() {
    const cn = obtenerConexionCCE_V2();
    const existente = cn.models.EspecificacionETaCCE_V2;
    if (existente && existente.schema !== schema) throw new Error('Modelo ETa incompatible.');
    return existente || cn.model('EspecificacionETaCCE_V2', schema);
}
module.exports = { schema, obtenerModeloETaCCE_V2, tiposFuente };
