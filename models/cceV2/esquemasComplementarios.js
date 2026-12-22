'use strict';
const { Schema } = require('mongoose');
const t = (max = 200, extra = {}) => ({ type: String, required: true, trim: true, maxlength: max, ...extra });
const opt = (max = 200) => ({ type: String, trim: true, maxlength: max, default: null });
const id = () => ({ type: Schema.Types.ObjectId, required: true, immutable: true });
const version = () => ({ type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true });
const fecha = (requerida = true) => ({ type: Date, required: requerida, ...(requerida ? {} : { default: null }) });
const num = (min) => ({ type: Number, required: true, ...(min === undefined ? {} : { min }), validate: Number.isFinite });
const uid = () => t(128, { immutable: true });
const opts = collection => ({ collection, timestamps: true, strict: 'throw', autoCreate: false, autoIndex: false });
const sub = { _id: false, strict: 'throw' };
function ids(max = 500) {
    return { type: [Schema.Types.ObjectId], required: true, default: undefined,
        validate: v => Array.isArray(v) && v.length >= 1 && v.length <= max && v.every(Boolean) && new Set(v.map(String)).size === v.length };
}

// Copia de valores originales del proveedor por resultado. No se recalcula el dictamen.
const numeroOpcional = () => ({ type: Number, default: null, validate: v => v === null || Number.isFinite(v) });
const filaInforme = new Schema({
    resultadoId: id(),
    tipoResultado: { type: String, required: true, enum: ['cuantitativo', 'cualitativo'] },
    unidadMedida: opt(80), valorAsignado: numeroOpcional(), desviacionEstandarPEEC: numeroOpcional(),
    resultadoEsperado: opt(200), clasificacionProveedor: opt(200), criterioProveedor: opt(2000),
    puntajeZProveedor: numeroOpcional(),
    valorAsignadoOriginal: opt(80), desviacionEstandarPEECOriginal: opt(80), puntajeZProveedorOriginal: opt(80)
}, sub);
filaInforme.pre('validate', function () {
    if (this.tipoResultado === 'cuantitativo') {
        if (!this.unidadMedida) this.invalidate('unidadMedida', 'Unidad requerida.');
        if (this.resultadoEsperado !== null) this.invalidate('resultadoEsperado', 'No aplica a cuantitativo.');
    } else {
        for (const campo of ['unidadMedida', 'valorAsignado', 'desviacionEstandarPEEC', 'puntajeZProveedor'])
            if (this[campo] !== null) this.invalidate(campo, 'No aplica a cualitativo.');
    }
    if (this.desviacionEstandarPEEC !== null && !(this.desviacionEstandarPEEC > 0)) this.invalidate('desviacionEstandarPEEC', 'DE positiva requerida.');
    for (const k of ['valorAsignado','desviacionEstandarPEEC','puntajeZProveedor']) {
        const original = this[k + 'Original'];
        if (original !== null && (this[k] === null || !/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(original) || Number(original) !== this[k])) this.invalidate(k + 'Original', 'Valor original incompatible.');
    }
});
// Informe transcrito o evidencia externa. No implementa almacenamiento de archivos.
const informe = new Schema({
    rondaId: id(), codigo: t(100, { immutable: true }), version: version(),
    anteriorId: { type: Schema.Types.ObjectId, default: null, immutable: true },
    fechaRecepcion: fecha(), resultadosIds: ids(),
    filas: { type: [filaInforme], required: true, default: undefined,
        validate: v => Array.isArray(v) && v.length > 0 && v.length <= 500 && v.every(x => x && x.resultadoId) && new Set(v.map(x => String(x.resultadoId))).size === v.length },
    origen: { type: String, enum: ['captura_manual', 'transcripcion_pdf', 'transcripcion_excel'], required: true },
    referenciaDocumento: opt(500), observaciones: opt(5000), motivoCorreccion: opt(1000), creadoPor: uid()
}, opts('cce_v2_informes'));
informe.pre('validate', function () {
    if ((this.version === 1 && this.anteriorId) || (this.version > 1 && !this.anteriorId) || this._id.equals(this.anteriorId))
        this.invalidate('anteriorId', 'Version anterior invalida.');
    if (this.filas && this.resultadosIds && (this.filas.length !== this.resultadosIds.length || this.filas.some(x => !x || !this.resultadosIds.some(r => String(r) === String(x.resultadoId))))) this.invalidate('filas', 'Las filas deben corresponder a todos los resultados del informe.');
    if (this.origen !== 'captura_manual' && !this.referenciaDocumento)
        this.invalidate('referenciaDocumento', 'Identifique el documento original.');
});
informe.index({ rondaId: 1, codigo: 1, version: 1 }, { unique: true, collation: { locale: 'es', strength: 2 }, name: 'informe_version_unica' });

// EVALUACION VERSIONADA CCE V2 - BLOQUE 3.7
const { schema: evaluacion } = require('./evaluacionVersionada');

// Planificacion en CCE: una estrategia autorizada aqui no cambia el CCI.
const estrategia = new Schema({
    anteriorId: { type: Schema.Types.ObjectId, default: null, immutable: true },
    planificacionJSON: { type: String, default: null, immutable: true, maxlength: 2097152 },
    huellaPlanificacion: { type: String, default: null, immutable: true, match: /^[a-f0-9]{64}$/ },
    solicitadoRevisionPor: opt(128), fechaSolicitudRevision: fecha(false), motivoSolicitudRevision: opt(1000),
    motivoAutorizacion: opt(1000), sustituidaPorId: { type: Schema.Types.ObjectId, default: null },
    sustituidaPorUid: opt(128), motivoSustitucion: opt(1000),
    procedimientoId: id(), version: version(), evaluacionesIds: ids(100),
    numeroMediciones: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    reglasPropuestas: { type: [String], default: undefined, required: true,
        validate: v => Array.isArray(v) && v.length >= 1 && v.length <= 30 && v.every(x => typeof x === 'string' && x.trim() === x && x.length > 0 && x.length <= 50) && new Set(v).size === v.length },
    metodoSeleccion: { type: String, required: true, enum: ['opspecs', 'sigma', 'delta_escrit', 'revision_tecnica'] },
    referencia: t(2000), justificacion: t(4000), estado: { type: String, required: true, enum: ['propuesta', 'en_revision', 'autorizada', 'sustituida'], default: 'propuesta' },
    autorizadoPor: opt(128), fechaAutorizacion: fecha(false), fechaSustitucion: fecha(false), creadoPor: uid()
}, opts('cce_v2_estrategias'));
estrategia.pre('validate', function () {
    // Los esquemas historicos sin instantanea se conservan solo para compatibilidad de pruebas previas.
    // El servicio nuevo exige siempre la instantanea y no admite autorizacion de registros legados.
    if (this.planificacionJSON !== null || this.huellaPlanificacion !== null || this.anteriorId !== null) {
        try {
            require('../../utils/propuestasEstrategiaCCE_V2').verificarPropuesta(this.toObject());
            require('../../utils/revisionEstrategiaCCE_V2').validarEstadoDocumental(this.toObject());
        }
        catch (e) { this.invalidate('planificacionJSON', 'Evidencia de propuesta incompatible.'); }
    }
    const autorizada = ['autorizada', 'sustituida'].includes(this.estado);
    if (autorizada && (!this.autorizadoPor || !this.fechaAutorizacion)) this.invalidate('autorizadoPor', 'Falta autorizacion.');
    if (!autorizada && (this.autorizadoPor !== null || this.fechaAutorizacion !== null)) this.invalidate('autorizadoPor', 'Autorizacion incompatible con el estado.');
    if (this.estado === 'sustituida' && (!this.fechaSustitucion || this.fechaSustitucion <= this.fechaAutorizacion)) this.invalidate('fechaSustitucion', 'Fecha de sustitucion invalida.');
    if (this.estado !== 'sustituida' && this.fechaSustitucion) this.invalidate('fechaSustitucion', 'Fecha de sustitucion no aplicable.');
});
estrategia.index({ procedimientoId: 1, version: 1 }, { unique: true, name: 'estrategia_version_unica' });
estrategia.index({ procedimientoId: 1 }, { unique: true, partialFilterExpression: { estado: 'autorizada' }, name: 'estrategia_autorizada_unica' });

const accion = new Schema({
    origenJSON: { type: String, default: null, immutable: true, maxlength: 500000 },
    huellaOrigen: { type: String, default: null, immutable: true, match: /^[a-f0-9]{64}$/ },
    versionPlan: { type: Number, default: 0, min: 0, max: 30, validate: Number.isSafeInteger },
    historialPlan: { type: [String], default: [], validate: v => Array.isArray(v) && v.length <= 30 },
    versionSeguimiento: { type: Number, default: 0, min: 0, max: 100, validate: Number.isSafeInteger },
    historialSeguimiento: { type: [String], default: [], validate: v => Array.isArray(v) && v.length <= 100 },
    procedimientoId: id(), resultadoId: id(),
    motivo: t(2000), responsableUid: t(128), fechaApertura: fecha(),
    investigacion: opt(8000), causa: opt(4000), accion: opt(8000), fechaSeguimiento: fecha(false),
    eficacia: { type: String, required: true, enum: ['pendiente', 'eficaz', 'no_eficaz'], default: 'pendiente' },
    evidenciaEficacia: opt(8000), verificadoPor: opt(128), fechaVerificacion: fecha(false),
    estado: { type: String, required: true, enum: ['abierta', 'en_seguimiento', 'cerrada'], default: 'abierta' },
    cerradoPor: opt(128), fechaCierre: fecha(false), creadoPor: uid()
}, opts('cce_v2_acciones_correctivas'));
accion.pre('validate', function () {
    if (this.origenJSON !== null || this.huellaOrigen !== null || this.versionPlan !== 0 || this.historialPlan.length !== 0 || this.versionSeguimiento !== 0 || this.historialSeguimiento.length !== 0) {
        try { require('../../utils/seguimientoAccionesCCE_V2').verificarSeguimiento(this.toObject()); }
        catch(e) { this.invalidate('origenJSON', 'Evidencia de accion incompatible.'); }
    } else if (this.fechaSeguimiento && this.fechaSeguimiento < this.fechaApertura) this.invalidate('fechaSeguimiento', 'Anterior a apertura.');
    if (this.eficacia !== 'pendiente' && (!this.evidenciaEficacia || !this.verificadoPor || !this.fechaVerificacion || this.fechaVerificacion < this.fechaApertura))
        this.invalidate('eficacia', 'Falta evidencia de verificacion.');
    if (this.eficacia === 'pendiente' && (this.evidenciaEficacia || this.verificadoPor || this.fechaVerificacion)) this.invalidate('eficacia', 'Verificacion no aplicable.');
    if (this.estado === 'cerrada' && (this.eficacia !== 'eficaz' || !this.investigacion || !this.causa || !this.accion || !this.cerradoPor || !this.fechaCierre || !this.fechaVerificacion || this.fechaCierre < this.fechaVerificacion))
        this.invalidate('estado', 'Falta documentacion del cierre eficaz.');
    if (this.estado !== 'cerrada' && (this.cerradoPor || this.fechaCierre)) this.invalidate('fechaCierre', 'Cierre no aplicable.');
});
accion.index({ resultadoId: 1, estado: 1 });
accion.index({ procedimientoId: 1, fechaSeguimiento: 1 });
module.exports = Object.freeze({ InformeCCE_V2: informe, EvaluacionCCE_V2: evaluacion, EstrategiaCCE_V2: estrategia, AccionCorrectivaCCE_V2: accion });
