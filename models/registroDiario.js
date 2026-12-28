const { validarIdentidadEstadisticaCCI_V2, tieneIdentidadEstadisticaCCI_V2 } = require("../utils/validarIdentidadEstadisticaCCI_V2");
const { validarIdentidadesPorNivel } = require("../utils/identidadesCorridaPorNivel");
const mongoose = require('mongoose');
const { materialesCorridaSchema } = require('./materialesCorrida');
const { Schema } = mongoose;
const id = ref => ({ type: Schema.Types.ObjectId, ref, required: true });
const texto = maxlength => ({ type: String, trim: true, required: true, maxlength });
const opciones = { _id: false, strict: 'throw' };
const nivelSchema = new Schema({
    nivelControl: { type: String, required: true, enum: ['Nivel 1','Nivel 2','Nivel 3'] },
    tipoNivel: { type: String, required: true, enum: ['bajo','normal','alto'] }
}, opciones);
const equipoSchema = new Schema({
    nombre: texto(100), codigo: texto(30), numeroSerie: texto(100),
    modelo: texto(100), marca: texto(100), ubicacion: texto(200)
}, opciones);
const reactivoSchema = new Schema({
    reactivoId: id('Reactivo'), nombre: texto(150), codigoReactivo: texto(100),
    fechaCaducidad: { type: Date, required: true },
    fechaApertura: { type: Date, default: null }
}, opciones);
const controlSchema = new Schema({
    nivelControl: { type: String, required: true, enum: ['Nivel 1','Nivel 2','Nivel 3'] },
    loteControl: texto(100), cicloEstadisticoId: id('CicloEstadistico'),
    claveEstadistica: { type: String, required: true, match: /^[a-f0-9]{64}$/ }
}, opciones);
// Preparación de materiales sin corrida ni mediciones asociadas.
const preparacionSchema = new Schema({
    revision: { type: String, required: true, match: /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/ },
    actualizadoPor: texto(128),
    actualizadoEn: { type: Date, required: true },
    controles: { type: [new Schema({
        nivelControl: { type: String, required: true, enum: ['Nivel 1','Nivel 2','Nivel 3'] },
        loteControl: texto(100),
        cantidadMediciones: { type: Number, required: true, enum: [1,2] }
    }, opciones)], required: true, default: undefined },
    materialesPorNivel: { type: [materialesCorridaSchema], required: true, default: undefined }
}, opciones);
const filaSchema = new Schema({
    analitoId: id('Analito'), equipoId: id('Equipo'),
        // identidad estadistica de la fila registrada

    cicloEstadisticoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "CicloEstadistico",
      default: null
    },

    claveEstadistica: {
        type: String,
        default: null,
        match: /^[a-f0-9]{64}$/
    },

    versionConfiguracion: {
        type: Number,
        default: null,
        min: 1,
        validate: {
            validator: valor =>
                valor === null || Number.isSafeInteger(valor),
            message: 'La version de configuracion no es valida.'
        }
    },
    nombre: texto(100), codigo: texto(30), unidadMedida: texto(50),
    metodo: { type: String, trim: true, maxlength: 200, default: '' },
    equipo: { type: equipoSchema, required: true },
    nivelesControl: { type: [nivelSchema], required: true, default: undefined,
        validate: v => Array.isArray(v) && v.length >= 1 && v.length <= 3 && v.every(n => n && n.nivelControl && n.tipoNivel) && new Set(v.map(n => n.nivelControl)).size === v.length },
    medicionesPorNivel: { type: Number, required: true, enum: [1,2] },
    estado: { type: String, enum: ['pendiente','registrado'], default: 'pendiente', required: true },
    nivelesCapturados: { type: [new Schema({
        nivelControl: { type: String, required: true, enum: ['Nivel 1','Nivel 2','Nivel 3'] },
        tipoNivel: { type: String, required: true, enum: ['bajo','normal','alto'] },
        cantidadMediciones: { type: Number, required: true, enum: [1,2] }
    }, opciones)], default: [] },
    controles: { type: [controlSchema], default: [] },
    materialesPorNivel: { type: [materialesCorridaSchema], default: undefined },
    preparacionMateriales: { type: preparacionSchema, default: undefined },
    codigoReactivo: { type: String, trim: true, maxlength: 100, default: null, minlength: 1 },
    reactivos: { type: [reactivoSchema], default: [] },
    loteControl: { type: String, trim: true, maxlength: 100, default: null },
    corridaId: { type: Schema.Types.ObjectId, ref: 'CorridaControl', default: null },
    registradoPor: { type: String, trim: true, default: null },
    fechaCaptura: { type: Date, default: null }
}, opciones);
const registroSchema = new Schema({
    departamentoId: id('Departamento'), nombreDepartamento: texto(100),
    fechaRegistro: { type: Date, required: true, validate: d => d instanceof Date && Number.isFinite(d.getTime()) && d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0 },
    estado: { type: String, enum: ['abierto','cerrado'], default: 'abierto', required: true },
    analitos: { type: [filaSchema], required: true, default: undefined, validate: v => Array.isArray(v) && v.length > 0 },
    totalAnalitos: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    totalRegistrados: { type: Number, required: true, min: 0, default: 0, validate: Number.isSafeInteger },
    creadoPor: texto(128), actualizadoPor: { type: String, trim: true, default: null },
    cerradoPor: { type: String, trim: true, default: null }, fechaCierre: { type: Date, default: null }
}, { timestamps: true, strict: 'throw', collection: 'registrosDiarios', optimisticConcurrency: true });
// valida la coherencia del documento completo antes de guardarlo
registroSchema.pre('validate', function () {
    const filas = this.analitos || [];
    this.totalAnalitos = filas.length;
    this.totalRegistrados = filas.filter(f => f?.estado === 'registrado').length;
    const analitos = new Set(), corridas = new Set();
    for (const [i,f] of filas.entries()) {
        if (!f) { this.invalidate('analitos', 'Fila invalida.'); continue; }
        const clave = String(f.analitoId);
        if (analitos.has(clave)) this.invalidate('analitos', 'Analito duplicado.');
        analitos.add(clave);
        if (process.env.CCI_V2_ENABLED === "true" &&
            (!Number.isSafeInteger(f.versionConfiguracion) || f.versionConfiguracion < 1)) {
            this.invalidate(`analitos.${i}.versionConfiguracion`, 'La version de configuracion es obligatoria.');
        }
        const preparacion = f.preparacionMateriales;
        if (preparacion) {
            const configurados = new Set(f.nivelesControl.map(n => n.nivelControl));
            const controles = preparacion.controles || [], materiales = preparacion.materialesPorNivel || [];
            if (controles.length !== configurados.size || materiales.length !== configurados.size ||
                new Set(controles.map(c => c.nivelControl)).size !== configurados.size ||
                new Set(materiales.map(m => m.control?.nivelControl)).size !== configurados.size ||
                controles.some(c => !configurados.has(c.nivelControl) ||
                    !materiales.some(m => m.control?.nivelControl === c.nivelControl && m.control.lote === c.loteControl))) {
                this.invalidate(`analitos.${i}.preparacionMateriales`, 'Preparación incompatible con los niveles configurados.');
            }
        }
        const reactivos = f.reactivos || [];
        if (new Set(reactivos.map(r => String(r?.reactivoId))).size !== reactivos.length) this.invalidate(`analitos.${i}.reactivos`, 'Reactivo duplicado.');
        if (f.estado === 'registrado') {
            // reconstruir la identidad a partir de la jornada y la fila
            if (f.controles?.length) {
                try {
                    validarIdentidadesPorNivel({ ...f.toObject(), departamentoId: this.departamentoId }, (f.nivelesCapturados?.length ? f.nivelesCapturados : f.nivelesControl).map(n => n.nivelControl));
                } catch (error) { this.invalidate(`analitos.${i}.controles`, error.message); }
            } else if (f.cicloEstadisticoId != null || f.claveEstadistica != null ||
                f.versionConfiguracion != null || process.env.CCI_V2_ENABLED === "true") {
                try {
                    validarIdentidadEstadisticaCCI_V2({
                        departamentoId: this.departamentoId,
                        analitoId: f.analitoId,
                        equipoId: f.equipoId,
                        loteControl: f.loteControl,
                        versionConfiguracion: f.versionConfiguracion,
                        cicloEstadisticoId: f.cicloEstadisticoId,
                        claveEstadistica: f.claveEstadistica
                    });
                } catch (error) {
                    this.invalidate(`analitos.${i}.claveEstadistica`, error.message);
                }
            }
            const materiales = f.materialesPorNivel;
            if (materiales !== undefined) {
                const controles = f.controles || [];
                const niveles = f.nivelesCapturados || [];
                if (!materiales?.length || materiales.length !== controles.length || materiales.length !== niveles.length ||
                    new Set(materiales.map(m => m.control?.nivelControl)).size !== materiales.length ||
                    materiales.some(m => !controles.some(c => c.nivelControl === m.control?.nivelControl && c.loteControl === m.control?.lote) || !niveles.some(n => n.nivelControl === m.control?.nivelControl)) || reactivos.length || f.codigoReactivo) {
                    this.invalidate(`analitos.${i}.materialesPorNivel`, 'Materiales incompatibles con la corrida.');
                }
            }
            if (!f.corridaId || !f.registradoPor || !f.fechaCaptura || (!f.loteControl && !f.controles?.length) || (!reactivos.length && !f.codigoReactivo && !materiales?.length)) this.invalidate(`analitos.${i}.estado`, 'Registro incompleto.');
            if (f.corridaId && corridas.has(String(f.corridaId))) this.invalidate('analitos', 'Corrida duplicada.');
            if (f.corridaId) corridas.add(String(f.corridaId));
              } else if (
            f.corridaId ||
            f.registradoPor ||
            f.fechaCaptura ||
            f.loteControl ||
            reactivos.length ||
            f.codigoReactivo ||
            f.materialesPorNivel !== undefined ||
            f.controles?.length ||
            f.nivelesCapturados?.length ||
            f.claveEstadistica !== null ||
            f.cicloEstadisticoId !== null
        ) {
            this.invalidate(`analitos.${i}.estado`, 'Una fila pendiente no contiene datos de una corrida registrada.');
        }
    }
    if (this.estado === 'cerrado') {
        if (!this.cerradoPor || !this.fechaCierre || !this.totalRegistrados) this.invalidate('estado', 'El cierre requiere responsable, fecha y al menos una corrida.');
        if (this.fechaCierre && filas.some(f => f?.fechaCaptura && f.fechaCaptura > this.fechaCierre)) this.invalidate('fechaCierre', 'El cierre no puede preceder a la captura.');
    } else if (this.cerradoPor || this.fechaCierre) this.invalidate('estado', 'Un registro abierto no tiene datos de cierre.');
});
registroSchema.index({ departamentoId: 1, fechaRegistro: 1 }, { unique: true });
registroSchema.index({ fechaRegistro: -1, estado: 1 });
// optimizar la consulta historica por conjunto estadistico

registroSchema.index(
    {
        'analitos.claveEstadistica': 1,
        fechaRegistro: -1
    },
    {
        name: 'cci_v2_registros_por_conjunto'
    }
);
module.exports = mongoose.model('RegistroDiario', registroSchema);
