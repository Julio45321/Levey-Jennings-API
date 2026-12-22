'use strict';
const { Schema } = require('mongoose');
const texto = (max = 200, extra = {}) => ({ type: String, required: true, trim: true, maxlength: max, ...extra });
const opcional = (max = 200) => ({ type: String, trim: true, maxlength: max, default: null });
const id = (extra = {}) => ({ type: Schema.Types.ObjectId, required: true, ...extra });
const fecha = (extra = {}) => ({ type: Date, required: true, ...extra });
const version = () => ({ type: Number, required: true, min: 1, validate: Number.isSafeInteger });
const numero = () => ({ type: Number, default: null, validate: v => v === null || Number.isFinite(v) });
const uid = () => texto(128, { immutable: true });
const codigo = () => texto(100);
const opciones = nombre => ({ collection: nombre, timestamps: true, strict: 'throw', autoCreate: false, autoIndex: false });
const sub = { _id: false, strict: 'throw' };
const sinCaso = { locale: 'es', strength: 2 };

const identidadCCI = new Schema({
    ubicacionId: id(), departamentoId: id(), equipoId: id(), analitoId: id(),
    versionConfiguracionCCI: version(),
    laboratorio: texto(100), departamento: texto(100), equipo: texto(100), analito: texto(100),
    numeroSerie: texto(100), metodoCCI: opcional(200), unidadCCI: texto(50)
}, sub);

// Cada version conserva los datos CCI originales. No hay populate entre bases.
const procedimiento = new Schema({
    identidadCCI: { type: identidadCCI, required: true, immutable: true },
    familiaId: id({ immutable: true }), version: { ...version(), immutable: true },
    versionAnteriorId: id({ required: false, default: null, immutable: true }),
    metodologia: texto(200, { immutable: true }),
    matriz: texto(150, { immutable: true }),
    tipoResultado: { type: String, enum: ['cuantitativo', 'cualitativo'], required: true, immutable: true },
    unidadMedida: { ...opcional(80), immutable: true },
    fechaInicioVigencia: fecha({ immutable: true }),
    fechaFinVigencia: fecha({ required: false, default: null }),
    activo: { type: Boolean, required: true, default: true },
    creadoPor: uid()
}, opciones('cce_v2_procedimientos'));
procedimiento.pre('validate', function () {
    if (this.tipoResultado === 'cuantitativo' && !this.unidadMedida) this.invalidate('unidadMedida', 'Unidad requerida.');
    if (this.tipoResultado === 'cualitativo' && this.unidadMedida !== null) this.invalidate('unidadMedida', 'No aplica unidad cuantitativa.');
    if ((this.version === 1 && this.versionAnteriorId) || (this.version > 1 && !this.versionAnteriorId) || this._id.equals(this.versionAnteriorId)) this.invalidate('versionAnteriorId', 'Version anterior invalida.');
    if (this.activo && this.fechaFinVigencia || !this.activo && !this.fechaFinVigencia) this.invalidate('fechaFinVigencia', 'Vigencia incompatible con el estado.');
    if (this.fechaInicioVigencia && this.fechaFinVigencia && this.fechaFinVigencia <= this.fechaInicioVigencia) this.invalidate('fechaFinVigencia', 'Fin posterior al inicio requerido.');
});
procedimiento.index({ familiaId: 1, version: 1 }, { unique: true, name: 'familia_version_unica' });
procedimiento.index({ familiaId: 1 }, { unique: true, partialFilterExpression: { activo: true }, name: 'familia_activa_unica' });
procedimiento.index({ 'identidadCCI.analitoId': 1, matriz: 1 }, { unique: true, partialFilterExpression: { activo: true }, collation: sinCaso, name: 'analito_matriz_activa_unica' });

const proveedor = new Schema({
    nombre: texto(), codigo: codigo(), contacto: opcional(200), correo: opcional(254),
    sitioWeb: opcional(500), activo: { type: Boolean, default: true, required: true }, creadoPor: uid()
}, opciones('cce_v2_proveedores'));
proveedor.index({ codigo: 1 }, { unique: true, collation: sinCaso, name: 'codigo_proveedor_unico' });

const programa = new Schema({
    proveedorId: id({ immutable: true }), codigo: codigo(), nombre: texto(),
    descripcion: opcional(2000), activo: { type: Boolean, default: true, required: true }, creadoPor: uid()
}, opciones('cce_v2_programas'));
programa.index({ proveedorId: 1, codigo: 1 }, { unique: true, collation: sinCaso, name: 'programa_proveedor_unico' });

const ronda = new Schema({
    programaId: id({ immutable: true }), ubicacionId: id({ immutable: true }),
    codigo: codigo(), periodo: texto(100),
    nombreProveedor: texto(), nombrePrograma: texto(), nombreLaboratorio: texto(100),
    fechaApertura: fecha(), fechaLimiteEnvio: fecha(), fechaCierre: fecha({ required: false, default: null }),
    cerradoPor: opcional(128), motivoCierreDocumental: opcional(1000),
    estado: { type: String, required: true, enum: ['abierta', 'cerrada', 'cancelada'], default: 'abierta' },
    creadoPor: uid()
}, opciones('cce_v2_rondas'));
ronda.pre('validate', function () {
    if (this.fechaApertura && this.fechaLimiteEnvio && this.fechaLimiteEnvio < this.fechaApertura) this.invalidate('fechaLimiteEnvio', 'Fecha limite anterior a apertura.');
    if (this.estado === 'cerrada' && !this.fechaCierre) this.invalidate('fechaCierre', 'Fecha de cierre requerida.');
    if (this.estado !== 'cerrada' && this.fechaCierre) this.invalidate('fechaCierre', 'Fecha de cierre no aplicable.');
    if (Boolean(this.cerradoPor) !== Boolean(this.motivoCierreDocumental) || (this.cerradoPor && this.estado !== 'cerrada')) this.invalidate('cerradoPor', 'Trazabilidad de cierre incompatible.');
    if (this.fechaCierre && this.fechaApertura && this.fechaCierre < this.fechaApertura) this.invalidate('fechaCierre', 'Fecha de cierre anterior a apertura.');
});
ronda.index({ programaId: 1, ubicacionId: 1, periodo: 1, codigo: 1 }, { unique: true, collation: sinCaso, name: 'ronda_unica' });

// PLAN DE PROCEDIMIENTOS CCE V2 - BLOQUE 2.3
const procedimientoPrevistoCCE = new Schema({
    procedimientoId: id(), familiaProcedimientoId: id(), procedimientoVersion: version(),
    analito: texto(100), equipo: texto(100), metodologia: texto(200),
    tipoResultado: { type: String, enum: ['cuantitativo', 'cualitativo'], required: true },
    unidadMedida: opcional(80)
}, sub);
procedimientoPrevistoCCE.pre('validate', function () {
    if (this.tipoResultado === 'cuantitativo' && !this.unidadMedida) this.invalidate('unidadMedida', 'Unidad requerida.');
    if (this.tipoResultado === 'cualitativo' && this.unidadMedida !== null) this.invalidate('unidadMedida', 'Unidad no aplicable.');
});
const muestra = new Schema({
    rondaId: id({ immutable: true }), codigo: codigo(), matriz: texto(150),
    fechaRecepcion: fecha(), observaciones: opcional(2000), creadoPor: uid(),
    // La API de muestras exige al menos uno. El valor vacio permite validar los fixtures base anteriores.
    procedimientosPrevistos: { type: [procedimientoPrevistoCCE], default: [],
        validate: v => Array.isArray(v) && v.length <= 200 && v.every(x => x && x.procedimientoId && x.familiaProcedimientoId) &&
            new Set(v.map(x => String(x.procedimientoId))).size === v.length &&
            new Set(v.map(x => String(x.familiaProcedimientoId))).size === v.length },
    estado: { type: String, required: true, enum: ['activa', 'anulada'], default: 'activa' },
    anuladoPor: opcional(128), motivoAnulacion: opcional(1000),
    fechaAnulacion: fecha({ required: false, default: null })
}, opciones('cce_v2_muestras'));
muestra.pre('validate', function () {
    if (this.estado === 'anulada' && (!this.anuladoPor || !this.motivoAnulacion || !this.fechaAnulacion))
        this.invalidate('estado', 'Falta trazabilidad de anulacion.');
    if (this.estado === 'activa' && (this.anuladoPor || this.motivoAnulacion || this.fechaAnulacion))
        this.invalidate('estado', 'Anulacion incompatible con muestra activa.');
});
muestra.index({ rondaId: 1, codigo: 1 }, { unique: true, collation: sinCaso, name: 'muestra_ronda_unica' });

const resultado = new Schema({
    muestraId: id({ immutable: true }), procedimientoId: id({ immutable: true }),
    familiaProcedimientoId: id({ immutable: true }), procedimientoVersion: { ...version(), immutable: true },
    tipoResultado: { type: String, required: true, enum: ['cuantitativo', 'cualitativo'], immutable: true },
    unidadMedida: { ...opcional(80), immutable: true },
    fechaProcesamiento: fecha(),
    valorReportado: numero(), valorReportadoOriginal: opcional(80), resultadoReportado: opcional(200),
    fechaEnvio: fecha({ required: false, default: null }),
    loteEnvioId: id({ required: false, default: null }), enviadoPor: opcional(128),
    referenciaEnvio: opcional(200), fechaLimiteEnvioRegistro: fecha({ required: false, default: null }),
    fueraPlazo: { type: Boolean, default: null }, motivoEnvioTardio: opcional(1000),
    fechaRecepcionInforme: fecha({ required: false, default: null }),
    informeId: id({ required: false, default: null }), informeVersion: { type: Number, default: null, min: 1, validate: v => v === null || Number.isSafeInteger(v) },
    valorAsignado: numero(), desviacionEstandarPEEC: numero(), resultadoEsperado: opcional(200),
    clasificacionProveedor: opcional(200), criterioProveedor: opcional(2000),
    puntajeZProveedor: numero(),
    estado: { type: String, required: true, enum: ['capturado', 'enviado', 'informe_recibido', 'revisado'], default: 'capturado' },
    revisadoPor: opcional(128), fechaRevision: fecha({ required: false, default: null }),
    observacionesRevisionDocumental: opcional(1000),
    observaciones: opcional(5000), creadoPor: uid()
}, opciones('cce_v2_resultados'));
// No calcula ni asigna dictamen: los calculos y la revision se implementan en servicios posteriores.
resultado.pre('validate', function () {
    const error = (campo, mensaje) => this.invalidate(campo, mensaje);
    if (this.tipoResultado === 'cuantitativo') {
        if (!this.unidadMedida) error('unidadMedida', 'Unidad requerida.');
        if (!Number.isFinite(this.valorReportado)) error('valorReportado', 'Valor requerido.');
        if (this.valorReportadoOriginal !== null && (!/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(this.valorReportadoOriginal) || Number(this.valorReportadoOriginal) !== this.valorReportado)) error('valorReportadoOriginal', 'Valor original incompatible.');
        for (const campo of ['resultadoReportado', 'resultadoEsperado']) if (this[campo] !== null) error(campo, 'No aplica a resultados cuantitativos.');
    } else if (this.tipoResultado === 'cualitativo') {
        if (!this.resultadoReportado) error('resultadoReportado', 'Resultado requerido.');
        for (const campo of ['unidadMedida', 'valorReportado', 'valorReportadoOriginal', 'valorAsignado', 'desviacionEstandarPEEC', 'puntajeZProveedor']) if (this[campo] !== null) error(campo, 'No aplica a resultados cualitativos.');
    }
    if (this.desviacionEstandarPEEC !== null && !(this.desviacionEstandarPEEC > 0)) error('desviacionEstandarPEEC', 'DE positiva requerida.');
    if (this.estado !== 'capturado' && !this.fechaEnvio) error('fechaEnvio', 'Envio requerido.');
    if (this.estado === 'capturado' && this.fechaEnvio) error('fechaEnvio', 'Envio incompatible con captura.');
    // Los fixtures anteriores conservan compatibilidad; la API de envio siempre registra el lote completo.
    if (this.loteEnvioId) {
        if (!this.fechaEnvio || !this.enviadoPor || !this.fechaLimiteEnvioRegistro || typeof this.fueraPlazo !== 'boolean') error('loteEnvioId', 'Datos del lote de envio incompletos.');
        if (this.fechaEnvio && this.fechaLimiteEnvioRegistro && this.fueraPlazo !== (this.fechaEnvio > this.fechaLimiteEnvioRegistro)) error('fueraPlazo', 'Plazo de envio incompatible.');
        if (this.fueraPlazo === true && !this.motivoEnvioTardio || this.fueraPlazo === false && this.motivoEnvioTardio) error('motivoEnvioTardio', 'Motivo de envio tardio incompatible.');
    } else {
        for (const campo of ['enviadoPor', 'referenciaEnvio', 'fechaLimiteEnvioRegistro', 'fueraPlazo', 'motivoEnvioTardio']) if (this[campo] !== null) error(campo, 'Falta el lote de envio.');
    }
    if (this.fechaEnvio && this.fechaProcesamiento && this.fechaEnvio < this.fechaProcesamiento) error('fechaEnvio', 'Envio anterior al procesamiento.');
    const informe = ['informe_recibido', 'revisado'].includes(this.estado);
    if (informe && !this.fechaRecepcionInforme) error('fechaRecepcionInforme', 'Recepcion requerida.');
    if (Boolean(this.informeId) !== (this.informeVersion !== null) || (this.informeId && !informe)) error('informeId', 'Referencia de informe incompatible.');
    if (!informe) {
        for (const campo of ['fechaRecepcionInforme', 'valorAsignado', 'desviacionEstandarPEEC', 'resultadoEsperado', 'clasificacionProveedor', 'criterioProveedor', 'puntajeZProveedor']) if (this[campo] !== null) error(campo, 'No se ha recibido el informe.');
    }
    if (this.fechaRecepcionInforme && this.fechaEnvio && this.fechaRecepcionInforme < this.fechaEnvio) error('fechaRecepcionInforme', 'Informe anterior al envio.');
    if (this.estado === 'revisado' && (!this.revisadoPor || !this.fechaRevision)) error('revisadoPor', 'Trazabilidad de revision requerida.');
    if (this.estado !== 'revisado' && (this.revisadoPor || this.fechaRevision)) error('revisadoPor', 'Revision incompatible con estado.');
    if (this.observacionesRevisionDocumental && (this.estado !== 'revisado' || !this.informeId)) error('observacionesRevisionDocumental', 'Revision documental incompatible.');
    if (this.fechaRevision && this.fechaRecepcionInforme && this.fechaRevision < this.fechaRecepcionInforme) error('fechaRevision', 'Revision anterior al informe.');
});
resultado.index({ muestraId: 1, familiaProcedimientoId: 1 }, { unique: true, name: 'resultado_muestra_procedimiento_unico' });
resultado.index({ procedimientoId: 1, fechaProcesamiento: -1 });

const auditoria = new Schema({
    entidad: { type: String, required: true, enum: ['procedimiento', 'proveedor', 'programa', 'ronda', 'muestra', 'resultado', 'especificacion', 'informe', 'evaluacion', 'estrategia', 'accion_correctiva'] },
    entidadId: id({ immutable: true }), accion: texto(100, { immutable: true }),
    usuarioUid: uid(), fecha: { type: Date, required: true, default: Date.now, immutable: true },
    detalle: texto(4000, { immutable: true })
}, opciones('cce_v2_auditoria'));
auditoria.index({ entidad: 1, entidadId: 1, fecha: -1 });

module.exports = Object.freeze({
    ProcedimientoCCE_V2: procedimiento, ProveedorCCE_V2: proveedor, ProgramaCCE_V2: programa,
    RondaCCE_V2: ronda, MuestraCCE_V2: muestra, ResultadoCCE_V2: resultado, AuditoriaCCE_V2: auditoria
});
