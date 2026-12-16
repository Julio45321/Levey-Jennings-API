const { validarIdentidadEstadisticaCCI_V2, tieneIdentidadEstadisticaCCI_V2 } = require("../utils/validarIdentidadEstadisticaCCI_V2");
const mongoose = require("mongoose");

const parametroControlSchema = new mongoose.Schema(

  {
        // identidad estadistica de los parametros objetivo

    cicloEstadisticoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "CicloEstadistico",
      default: null,
      immutable: true
    },

    claveEstadistica: {
      type: String,
      default: null,
      match: /^[a-f0-9]{64}$/,
      immutable: true
    },

    departamentoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Departamento",
      default: null,
      immutable: true
    },

    analitoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Analito",
      default: null,
      immutable: true
    },

    equipoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Equipo",
      default: null,
      immutable: true
    },

    versionConfiguracion: {
      type: Number,
      default: null,
      min: 1,
      immutable: true,
      validate: {
        validator: valor =>
          valor === null || Number.isSafeInteger(valor),
        message: "La version de configuracion no es valida."
      }
    },
    prueba: {
      type: String,
      required: true,
    },

    nivelControl: {
      type: String,
      required: true,
    },

    lote: {
      type: String,
      required: true,
    },

    equipo: {
      type: String,
      required: true,
    },

    media: {
      type: Number,
      required: true,
    },

    desviacionEstandar: {
      type: Number,
      required: true,
    },

    analisisOrigenId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Analisis",
      default: null,
    },

    estado: {
      type: String,
      enum: ["pendiente_validacion", "validado"],
      default: "pendiente_validacion",
    },

    // version de los parametros objetivo

    version: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "La version debe ser un numero entero.",
      },
    },

    // identificar si los parametros estan vigentes

    activo: {
      type: Boolean,
      default: false,
    },

    // fecha de validacion de los parametros

    fechaValidacion: {
      type: Date,
      default: null,
    },

    // responsable de validar los parametros

    validadoPor: {
      type: String,
      trim: true,
      default: null,
    },

    // fecha de activacion de los parametros
    fechaActivacion: {
      type: Date,
      default: null,
    },

    // responsable de activar los parametros
    activadoPor: {
      type: String,
      trim: true,
      default: null,
    },

    // fecha de desactivacion de los parametros
    fechaDesactivacion: {
      type: Date,
      default: null,
    },

    // responsable de desactivar los parametros
    desactivadoPor: {
      type: String,
      trim: true,
      default: null,
    },

    // referencia a la version anterior

    versionAnteriorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ParametroControl",
      default: null,
    },
  },
  {
    timestamps: true,
  },
);


// evitar versiones duplicadas de los parametros objetivo
parametroControlSchema.index(
  {
    prueba: 1,
    nivelControl: 1,
    lote: 1,
    equipo: 1,
    version: 1,
  },
  {
    unique: true,
    name: "parametros_version_unica",
    partialFilterExpression: {
      claveEstadistica: null,
    },
  },
);

// permitir solamente una version activa por conjunto de control
parametroControlSchema.index(
  {
    prueba: 1,
    nivelControl: 1,
    lote: 1,
    equipo: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      claveEstadistica: null,
      activo: true,
    },
    name: "parametros_activos_unicos",
  },
);

// indice unico para evitar parametros duplicados por analisis de origen

parametroControlSchema.index(
  {
    analisisOrigenId: 1
  },
  {
    unique: true,
    partialFilterExpression: {
      analisisOrigenId: {
        $type: "objectId"
      }
    },
    name: "parametros_origen_unico"
  }
);
// impedir versiones duplicadas por conjunto estadistico y nivel

parametroControlSchema.index(
  {
    claveEstadistica: 1,
    nivelControl: 1,
    version: 1
  },
  {
    unique: true,
    name: "cci_v2_parametros_version_unica",
    partialFilterExpression: {
      claveEstadistica: {
        $type: "string"
      }
    }
  }
);

// permitir una sola version activa por conjunto estadistico y nivel

parametroControlSchema.index(
  {
    claveEstadistica: 1,
    nivelControl: 1
  },
  {
    unique: true,
    name: "cci_v2_parametros_activos_unicos",
    partialFilterExpression: {
      claveEstadistica: {
        $type: "string"
      },
      activo: true
    }
  }
);

// validar la identidad completa antes de persistir documentos
parametroControlSchema.pre("validate", function () {
    if (!tieneIdentidadEstadisticaCCI_V2(this) &&
        !(this.isNew && process.env.CCI_V2_ENABLED === "true")) return;
    try {
        validarIdentidadEstadisticaCCI_V2(this);
    } catch (error) {
        this.invalidate("claveEstadistica", error.message);
    }
});

// conservar los estadisticos y la identidad de cada version desde su registro
const { protegerTrazabilidadDiana } = require("../utils/protegerTrazabilidadDiana");
protegerTrazabilidadDiana(parametroControlSchema, [
    "media", "desviacionEstandar", "prueba", "nivelControl", "lote", "equipo",
    "analisisOrigenId", "version", "versionAnteriorId", "cicloEstadisticoId",
    "claveEstadistica", "departamentoId", "analitoId", "equipoId", "versionConfiguracion"
]);

module.exports = mongoose.model("ParametroControl", parametroControlSchema);
