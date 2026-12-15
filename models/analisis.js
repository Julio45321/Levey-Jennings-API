const { validarIdentidadEstadisticaCCI_V2, tieneIdentidadEstadisticaCCI_V2 } = require("../utils/validarIdentidadEstadisticaCCI_V2");
const mongoose = require("mongoose");

const analisisSchema = new mongoose.Schema(
  {

        // identidad estadistica del analisis de grubbs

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
      trim: true,
    },

    // Nivel del material de control
    nivelControl: {
      type: String,
      trim: true,
      default: null,
    },

    // Lote del material de control
    lote: {
      type: String,
      trim: true,
      default: null,
    },

    // Equipo utilizado
    equipo: {
      type: String,
      trim: true,
      default: null,
    },

    media: {
      type: Number,
      default: null,
    },

    desviacionEstandar: {
      type: Number,
      default: null,
    },

    coeficienteVariacion: {
      type: Number,
      default: null,
    },

    // parametros objetivo utilizados en el analisis

    parametrosUtilizados: {
      type: new mongoose.Schema(
        {
          // referencia a los parametros objetivo

          parametroId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "ParametroControl",
            required: true,
          },

          // numero de version utilizada

          version: {
            type: Number,
            required: true,
            min: 1,
            validate: {
              validator: Number.isSafeInteger,
              message: "La version debe ser un numero entero valido.",
            },
          },

          // media objetivo utilizada

          media: {
            type: Number,
            required: true,
            validate: {
              validator: Number.isFinite,
              message: "La media objetivo debe ser un numero finito.",
            },
          },

          // desviacion estandar objetivo utilizada

          desviacionEstandar: {
            type: Number,
            required: true,
            validate: {
              validator: (valor) => Number.isFinite(valor) && valor > 0,
              message: "La desviacion estandar debe ser mayor que cero.",
            },
          },

          // fecha de validacion de los parametros

          fechaValidacion: {
            type: Date,
            required: true,
          },

          // responsable de la validacion

          validadoPor: {
            type: String,
            required: true,
            trim: true,
          },

          // fecha de activacion de los parametros

          fechaActivacion: {
            type: Date,
            required: true,
          },

          // responsable de la activacion

          activadoPor: {
            type: String,
            required: true,
            trim: true,
          },

          // fecha en la que se vincularon los parametros

          fechaVinculacion: {
            type: Date,
            required: true,
          },
        },
        {
          _id: false,
        },
      ),

      default: null,
    },

    totalMediciones: {
      type: Number,
      default: 0,
    },

    mediciones: [
      {
        fecha: {
          type: Date,
          required: true,
        },
        valor: {
          type: Number,
          required: true,
        },
      },
    ],

    analisisGrubbs: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },


// conservar el historial de investigaciones de empates

investigacionesEmpate: [
  {
    firmaConjunto: {
      type: String,
      required: true,
    },

    decision: {
      type: String,
      enum: ["conservar", "excluir"],
      required: true,
    },

    observaciones: {
      type: String,
      required: true,
      trim: true,
    },

    motivo: {
      type: String,
      required: true,
      trim: true,
    },

    autorizadoPor: {
      type: String,
      required: true,
      trim: true,
    },

    fechaRevision: {
      type: Date,
      required: true,
      default: Date.now,
    },

    medicionesInvestigadas: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Medicion",
      },
    ],

    medicionExcluidaId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Medicion",
      default: null,
    },

    resultadoGrubbs: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
  },
],


    versionReemplazos: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Estado del anÃƒÂ¡lisis
    estado: {
      type: String,
      enum: [
        "en_recopilacion",
        "pendiente_revision",
        "requiere_reemplazo",
        "requiere_revision_empate",
        "completo",
        "interrumpido",
      ],
      default: "en_recopilacion",
    },

    // conservar la trazabilidad de la interrupcion del analisis
    interrupcion: {
      type: new mongoose.Schema({
        fecha: { type: Date, required: true },
        responsable: { type: String, required: true, trim: true, maxlength: 128 },
        material: { type: String, required: true, enum: ["control", "reactivo", "calibrador"] },
        estadoAnterior: { type: String, required: true, enum: ["en_recopilacion", "pendiente_revision", "requiere_reemplazo", "requiere_revision_empate"] }
      }, { _id: false }),
      default: undefined
    },

    // Cantidad de mediciones vÃƒÂ¡lidas necesarias
    medicionesRequeridas: {
      type: Number,
      default: 20,
    },

    // Cantidad de mediciones vÃƒÂ¡lidas registradas
    totalMedicionesValidas: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
    collection: "analisis",
  },
);

/*
 * Nuevo ÃƒÂ­ndice ÃƒÂºnico para proteger todos los
 * estados activos, incluyendo revisiÃƒÂ³n de empate.
 */
analisisSchema.index(
  {
    prueba: 1,
    nivelControl: 1,
    lote: 1,
    equipo: 1,
  },
  {
    unique: true,
    name: "unico_analisis_activo_v2",
    partialFilterExpression: {
      claveEstadistica: null,
      estado: {
        $in: [
          "en_recopilacion",
          "pendiente_revision",
          "requiere_reemplazo",
          "requiere_revision_empate",
        ],
      },
    },
  },
);

// impedir analisis activos duplicados por conjunto y nivel

analisisSchema.index(
  {
    claveEstadistica: 1,
    nivelControl: 1
  },
  {
    unique: true,
    name: "cci_v2_analisis_activo_unico",
    partialFilterExpression: {
      claveEstadistica: {
        $type: "string"
      },
      estado: {
        $in: [
          "en_recopilacion",
          "pendiente_revision",
          "requiere_reemplazo",
          "requiere_revision_empate"
        ]
      }
    }
  }
);

// optimizar la consulta del historial de analisis

analisisSchema.index(
  {
    claveEstadistica: 1,
    nivelControl: 1,
    createdAt: -1
  },
  {
    name: "cci_v2_historial_analisis",
    partialFilterExpression: {
      claveEstadistica: {
        $type: "string"
      }
    }
  }
);

// exigir trazabilidad cuando se interrumpe un analisis
analisisSchema.pre("validate", function () {
    if (this.estado === "interrumpido" && !this.interrupcion) {
        this.invalidate("interrupcion", "Debe documentarse la interrupcion del analisis.");
    }
    if (this.estado !== "interrumpido" && this.interrupcion) {
        this.invalidate("interrupcion", "La interrupcion requiere un analisis interrumpido.");
    }
});

// validar la identidad completa antes de persistir documentos
analisisSchema.pre("validate", function () {
    if (!tieneIdentidadEstadisticaCCI_V2(this) &&
        !(this.isNew && process.env.CCI_V2_ENABLED === "true")) return;
    try {
        validarIdentidadEstadisticaCCI_V2(this);
    } catch (error) {
        this.invalidate("claveEstadistica", error.message);
    }
});

module.exports = mongoose.model("Analisis", analisisSchema);
