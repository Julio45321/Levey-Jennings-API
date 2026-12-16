const mongoose = require("mongoose");

const {
    generarIdentidadEstadistica,
    ESQUEMA_ANTERIOR,
    ESQUEMA_POR_NIVEL
} = require("../utils/identidadEstadisticaCCI_V2");

const { Schema } = mongoose;

// definir el modelo de ciclos estadisticos

const cicloEstadisticoSchema = new Schema({

    departamentoId: {
        type: Schema.Types.ObjectId,
        ref: "Departamento",
        required: true,
        immutable: true
    },

    analitoId: {
        type: Schema.Types.ObjectId,
        ref: "Analito",
        required: true,
        immutable: true
    },

    equipoId: {
        type: Schema.Types.ObjectId,
        ref: "Equipo",
        required: true,
        immutable: true
    },

    esquema: {
        type: String,
        enum: [ESQUEMA_ANTERIOR, ESQUEMA_POR_NIVEL],
        immutable: true
    },
    nivelControl: {
        type: String,
        enum: ["Nivel 1", "Nivel 2", "Nivel 3"],
        required: function () { return this.esquema === ESQUEMA_POR_NIVEL; },
        trim: true,
        immutable: true
    },
    loteControl: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100,
        immutable: true
    },

    versionConfiguracion: {
        type: Number,
        required: true,
        min: 1,
        immutable: true,
        validate: {
            validator: Number.isSafeInteger,
            message: "La version de configuracion no es valida."
        }
    },

    cantidadMedicionesDiarias: {
        type: Number,
        enum: [1, 2],
        default: null
    },

    numeroCiclo: {
        type: Number,
        required: true,
        min: 1,
        immutable: true,
        validate: {
            validator: Number.isSafeInteger,
            message: "El numero de ciclo no es valido."
        }
    },

    claveEstadistica: {
        type: String,
        required: true,
        immutable: true,
        match: /^[a-f0-9]{64}$/
    },

    cicloAnteriorId: {
        type: Schema.Types.ObjectId,
        ref: "CicloEstadistico",
        default: null,
        immutable: true
    },

    motivoInicio: {
        type: String,
        enum: [
            "inicio_control",
            "cambio_lote_control",
            "cambio_lote_reactivo",
            "cambio_lote_calibrador",
            "cambio_configuracion",
            "cambio_multiple"
        ],
        required: true,
        immutable: true
    },

    observaciones: {
        type: String,
        trim: true,
        maxlength: 1000,
        default: ""
    },

    fechaInicio: {
        type: Date,
        required: true,
        default: Date.now,
        immutable: true
    },

    motivoCierre: { type: String, enum: ["finalizacion_lote", "finalizacion_lote_reactivo", "finalizacion_lote_calibrador"], default: null },

    fechaCierre: {
        type: Date,
        default: null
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
        immutable: true
    },

    cerradoPor: {
        type: String,
        trim: true,
        default: null
    }

}, {
    timestamps: true,
    collection: "ciclosEstadisticos",
    strict: "throw",
    optimisticConcurrency: true,
    autoCreate: false,
    autoIndex: false
});

// validar la identidad estadistica del ciclo

cicloEstadisticoSchema.pre("validate", function () {

    try {

        const esquema = this.esquema ?? ESQUEMA_ANTERIOR;
        if (esquema === ESQUEMA_ANTERIOR && this.nivelControl != null) {
            throw new Error("El ciclo anterior no debe tener un nivel independiente.");
        }
        const identidad = generarIdentidadEstadistica({
            esquema,
            nivelControl: this.nivelControl,
            departamentoId: String(this.departamentoId),
            analitoId: String(this.analitoId),
            equipoId: String(this.equipoId),
            loteControl: this.loteControl,
            versionConfiguracion: this.versionConfiguracion,
            cicloEstadisticoId: String(this._id)
        });

        if (this.isNew && !this.claveEstadistica) {
            this.claveEstadistica = identidad.claveEstadistica;
        }

        if (
            this.claveEstadistica !== identidad.claveEstadistica
        ) {
            this.invalidate(
                "claveEstadistica",
                "La clave no corresponde a la identidad del ciclo."
            );
        }

    } catch (error) {

        this.invalidate(
            "claveEstadistica",
            error.message
        );
    }

    // validar la relacion con el ciclo anterior

    if (this.numeroCiclo === 1) {

        if (
            this.cicloAnteriorId ||
            this.motivoInicio !== "inicio_control"
        ) {
            this.invalidate(
                "cicloAnteriorId",
                "El primer ciclo no debe tener un ciclo anterior."
            );
        }

    } else if (this.numeroCiclo > 1) {

        if (
            !this.cicloAnteriorId ||
            String(this.cicloAnteriorId) === String(this._id) ||
            this.motivoInicio === "inicio_control"
        ) {
            this.invalidate(
                "cicloAnteriorId",
                "Debe identificarse un ciclo anterior valido."
            );
        }
    }

    // validar las fechas del ciclo

    if (
        !(this.fechaInicio instanceof Date) ||
        !Number.isFinite(this.fechaInicio.getTime()) ||
        this.fechaInicio.getTime() > Date.now()
    ) {
        this.invalidate(
            "fechaInicio",
            "La fecha de inicio no es valida."
        );
    }

    // validar el estado y la trazabilidad del cierre

    if (this.activo) {

        if (this.fechaCierre !== null || this.cerradoPor !== null || this.motivoCierre != null) {
            this.invalidate(
                "activo",
                "Un ciclo activo no debe contener datos de cierre."
            );
        }

    } else {

        if (
            !(this.fechaCierre instanceof Date) ||
            !Number.isFinite(this.fechaCierre.getTime()) ||
            !(this.fechaInicio instanceof Date) ||
            this.fechaCierre < this.fechaInicio ||
            this.fechaCierre.getTime() > Date.now()
        ) {
            this.invalidate(
                "fechaCierre",
                "La fecha de cierre no es valida."
            );
        }

        if (!this.cerradoPor || !this.cerradoPor.trim()) {
            this.invalidate(
                "cerradoPor",
                "Debe identificarse al responsable del cierre."
            );
        }
    }
});

// impedir claves estadisticas duplicadas

cicloEstadisticoSchema.index(
    { claveEstadistica: 1 },
    {
        unique: true,
        name: "cci_v2_clave_ciclo_unica"
    }
);

// impedir numeros de ciclo duplicados por analito y nivel

cicloEstadisticoSchema.index(
    {
        analitoId: 1,
        nivelControl: 1,
        numeroCiclo: 1
    },
    {
        unique: true,
        name: "cci_v2_numero_ciclo_nivel_unico"
    }
);

// permitir un solo ciclo activo por analito y nivel

cicloEstadisticoSchema.index(
    { analitoId: 1, nivelControl: 1 },
    {
        unique: true,
        name: "cci_v2_ciclo_activo_nivel_unico",
        partialFilterExpression: {
            activo: true
        }
    }
);

// optimizar la recuperacion del historial

cicloEstadisticoSchema.index(
    {
        departamentoId: 1,
        analitoId: 1,
        fechaInicio: -1
    },
    {
        name: "cci_v2_historial_ciclos"
    }
);

module.exports = mongoose.model(
    "CicloEstadistico",
    cicloEstadisticoSchema
);
