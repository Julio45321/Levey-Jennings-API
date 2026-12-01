const mongoose = require("mongoose");

const analisisSchema = new mongoose.Schema(
  {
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

    // Estado del análisis
    estado: {
      type: String,
      enum: [
        "en_recopilacion",
        "pendiente_revision",
        "requiere_reemplazo",
        "requiere_revision_empate",
        "completo",
      ],
      default: "en_recopilacion",
    },

    // Cantidad de mediciones válidas necesarias
    medicionesRequeridas: {
      type: Number,
      default: 20,
    },

    // Cantidad de mediciones válidas registradas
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
 * Nuevo índice único para proteger todos los
 * estados activos, incluyendo revisión de empate.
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

module.exports = mongoose.model("Analisis", analisisSchema);
