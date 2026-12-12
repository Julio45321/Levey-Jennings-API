const { validarIdentidadEstadisticaCCI_V2, tieneIdentidadEstadisticaCCI_V2 } = require("../utils/validarIdentidadEstadisticaCCI_V2");
const mongoose = require("mongoose");

// conservar la evaluacion original del fabricante
const { evaluarDiana } = require("../utils/evaluacionDiana");
const evaluacionDianaSchema = new mongoose.Schema({
  parametroDianaId: { type: mongoose.Schema.Types.ObjectId, ref: "ParametroDiana", required: true },
  version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  claveEstadistica: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  cicloEstadisticoId: { type: mongoose.Schema.Types.ObjectId, required: true },
  nivelControl: { type: String, required: true, enum: ["Nivel 1", "Nivel 2", "Nivel 3"] },
  loteControl: { type: String, required: true, trim: true },
  unidadMedida: { type: String, required: true, trim: true },
  fechaCaducidad: { type: Date, required: true },
  valor: { type: Number, required: true, validate: Number.isFinite },
  minimo: { type: Number, required: true, validate: Number.isFinite },
  media: { type: Number, required: true, validate: Number.isFinite },
  maximo: { type: Number, required: true, validate: Number.isFinite },
  desviacionEstandarDiana: { type: Number, validate: v => Number.isFinite(v) && v > 0 },
  estado: { type: String, required: true, enum: ["debajo_rango", "dentro_rango", "encima_rango"] },
  dentroRango: { type: Boolean, required: true },
  fechaEvaluacion: { type: Date, required: true }
}, { _id: false, strict: "throw" });

const medicionSchema = new mongoose.Schema(
  {
        // identidad estadistica del conjunto de control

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

    registroDiarioId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RegistroDiario",
      default: null,
      immutable: true
    },
    evaluacionDiana: { type: evaluacionDianaSchema, default: null, immutable: true },
    prueba: {
      type: String,
      required: true,
      trim: true,
    },

    nivelControl: {
      type: String,
      required: false,
      trim: true,
    },

    valor: {
      type: Number,
      required: true,
    },

    fecha: {
      type: Date,
      required: true,
    },

    // Identificar la etapa de la mediciÃƒÆ’Ã‚Â³n
    tipoMedicion: {
      type: String,
      enum: ["inicial", "seguimiento"],
      default: "inicial",
      required: true,
    },

    lote: {
      type: String,
      required: false,
      trim: true,
    },

    equipo: {
      type: String,
      required: false,
      trim: true,
    },

    // Identificador del anÃƒÆ’Ã‚Â¡lisis al que pertenece la mediciÃƒÆ’Ã‚Â³n
    analisisId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Analisis",
      default: null,
    },


   // identificar el numero de medicion dentro del nivel

numeroMedicion: {
  type: Number,
  min: 1,
  max: 2,
  default: null,
  validate: {
    validator: (valor) =>
      valor === null || Number.isSafeInteger(valor),
    message: "El numero de medicion debe ser un entero valido."
  }
},
// identificar la posicion de la medicion dentro de la corrida

ordenAnalitico: {
  type: Number,
  min: 1,
  max: 6,
  default: null,
  validate: {
    validator: (valor) =>
      valor === null || Number.isSafeInteger(valor),
    message: "El orden analitico debe ser un entero valido."
  }
},

    // Fecha y hora real de procesamiento, cuando se conozca
    fechaHoraMedicion: {
      type: Date,
      default: null,
    },


    corridaId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "CorridaControl",
      default: null,
    },

    // conservar los parametros objetivo utilizados en la medicion
parametrosUtilizados: {
  type: new mongoose.Schema(
    {
      // identificar el documento de parametros objetivo
      parametroId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "ParametroControl",
        required: true,
      },

      // conservar el numero de version utilizado
      version: {
        type: Number,
        required: true,
        min: 1,
        validate: {
          validator: Number.isSafeInteger,
          message: "La version debe ser un numero entero valido.",
        },
      },

      // conservar la media objetivo utilizada
      media: {
        type: Number,
        required: true,
        validate: {
          validator: Number.isFinite,
          message: "La media objetivo debe ser un numero finito.",
        },
      },

      // conservar la desviacion estandar objetivo utilizada
      desviacionEstandar: {
        type: Number,
        required: true,
        validate: {
          validator: (valor) =>
            Number.isFinite(valor) && valor > 0,
          message: "La desviacion estandar debe ser mayor que cero.",
        },
      },
    },
    {
      _id: false,
    }
  ),
  default: null,
},

// conservar el valor z calculado durante la evaluacion
zScore: {
  type: Number,
  default: null,
  validate: {
    validator: (valor) =>
      valor === null || Number.isFinite(valor),
    message: "El valor Z debe ser un numero finito.",
  },
},

// registrar la fecha en que se realizo la evaluacion estadistica
fechaEvaluacion: {
  type: Date,
  default: null,
},

// identificar la version del motor de evaluacion estadistica
versionEvaluacion: {
  type: String,
  trim: true,
  default: null,
},

    // identificar de forma ÃƒÆ’Ã‚Âºnica una solicitud de reemplazo
    claveIdempotencia: {
      type: String,
      default: null,
      trim: true,
    },


// identificar si la medicion corresponde a un reemplazo
esReemplazo: {
  type: Boolean,
  default: false,
},

// identificar la medicion excluida que se reemplaza
reemplazaMedicionId: {
  type: mongoose.Schema.Types.ObjectId,
  ref: "Medicion",
  default: null,
},

// identificar el orden historico del reemplazo
numeroReemplazo: {
  type: Number,
  default: null,
  min: 1,
  validate: {
    validator: (valor) =>
      valor === null || Number.isSafeInteger(valor),
    message: "El numero de reemplazo debe ser un entero valido.",
  },
},


    // Estado de la mediciÃƒÆ’Ã‚Â³n
    estado: {
      type: String,
      enum: ["pendiente_revision", "valida", "excluida"],
      default: "valida",
    },

    decisionRevision: {
      type: String,
      enum: ["conservar", "excluir"],
      default: null,
    },

    firmaConjuntoRevision: {
      type: String,
      default: null,
    },

    // DocumentaciÃƒÆ’Ã‚Â³n de la investigaciÃƒÆ’Ã‚Â³n
    registradoReemplazoPor: { type: String, default: null, immutable: true },
    investigacion: {
      revisadoPor: { type: String, default: null },
      observaciones: {
        type: String,
        default: "",
      },
      fechaRevision: {
        type: Date,
        default: null,
      },
    },

    // DocumentaciÃƒÆ’Ã‚Â³n de una exclusiÃƒÆ’Ã‚Â³n autorizada
    exclusion: {
      motivo: {
        type: String,
        default: "",
      },
      autorizadoPor: {
        type: String,
        default: "",
      },
      fechaExclusion: {
        type: Date,
        default: null,
      },
    },
  },
  {
    timestamps: true,
    collection: "mediciones",
  },
);

// validar los datos segun el tipo de medicion
medicionSchema.pre("validate", function () {


// validar la trazabilidad de los reemplazos

if (this.esReemplazo) {

  if (this.tipoMedicion !== "inicial") {

    this.invalidate(
      "tipoMedicion",
      "Un reemplazo debe pertenecer a la etapa inicial."
    );

  }

  if (!this.analisisId) {

    this.invalidate(
      "analisisId",
      "El reemplazo debe pertenecer a un analisis."
    );

  }

  if (
    !this.reemplazaMedicionId ||
    !mongoose.isValidObjectId(this.reemplazaMedicionId) ||
    String(this.reemplazaMedicionId) === String(this._id)
  ) {

    this.invalidate(
      "reemplazaMedicionId",
      "Debes identificar una medicion excluida diferente."
    );

  }

  if (
    !Number.isSafeInteger(this.numeroReemplazo) ||
    this.numeroReemplazo < 1
  ) {

    this.invalidate(
      "numeroReemplazo",
      "El numero de reemplazo debe ser un entero positivo."
    );

  }

} else {

  if (
    this.reemplazaMedicionId != null ||
    this.numeroReemplazo != null
  ) {

    this.invalidate(
      "esReemplazo",
      "Una medicion ordinaria no debe contener datos de reemplazo."
    );

  }

}


  // verificar que el valor de la medicion sea valido
  if (!Number.isFinite(this.valor)) {
    this.invalidate(
      "valor",
      "El valor de la medicion debe ser un numero finito."
    );
  }

  // aplicar las validaciones obligatorias de seguimiento
  if (this.tipoMedicion === "seguimiento") {

    // validar los campos de identificacion del control
    const camposObligatorios = [
      "nivelControl",
      "lote",
      "equipo"
    ];

    for (const campo of camposObligatorios) {
      if (
        typeof this[campo] !== "string" ||
        this[campo].trim() === ""
      ) {
        this.invalidate(
          campo,
          `El campo ${campo} es obligatorio para una medicion de seguimiento.`
        );
      }
    }

    // verificar la vinculacion con una corrida de control
    if (
      !this.corridaId ||
      !mongoose.isValidObjectId(this.corridaId)
    ) {
      this.invalidate(
        "corridaId",
        "La medicion de seguimiento debe pertenecer a una corrida de control."
      );
    }

    // verificar que existan parametros objetivo
    if (!this.parametrosUtilizados) {
      this.invalidate(
        "parametrosUtilizados",
        "Los parametros objetivo son obligatorios para una medicion de seguimiento."
      );
    }

    // verificar que exista un valor z valido
    if (!Number.isFinite(this.zScore)) {
      this.invalidate(
        "zScore",
        "El valor Z es obligatorio y debe ser un numero finito."
      );
    }

    // verificar la fecha de evaluacion
    if (
      !(this.fechaEvaluacion instanceof Date) ||
      !Number.isFinite(this.fechaEvaluacion.getTime())
    ) {
      this.invalidate(
        "fechaEvaluacion",
        "La fecha de evaluacion es obligatoria y debe ser valida."
      );
    } else if (
      this.fechaEvaluacion.getTime() > Date.now()
    ) {
      this.invalidate(
        "fechaEvaluacion",
        "La fecha de evaluacion no puede ser futura."
      );
    }

    // verificar la version del motor de evaluacion
    if (
      typeof this.versionEvaluacion !== "string" ||
      this.versionEvaluacion.trim() === ""
    ) {
      this.invalidate(
        "versionEvaluacion",
        "La version de evaluacion es obligatoria."
      );
    }

  }

});

// impedir que una misma clave de reemplazo se registre dos veces
medicionSchema.index(
  { claveIdempotencia: 1 },
  {
    unique: true,
    partialFilterExpression: {
      claveIdempotencia: { $type: "string" }
    }
  }
);


medicionSchema.index({
  prueba: 1,
  lote: 1,
  equipo: 1,
  corridaId: 1,
  ordenAnalitico: 1
});

// optimizar la consulta del historial compatible de westgard
medicionSchema.index(
  {
    prueba: 1,
    nivelControl: 1,
    lote: 1,
    equipo: 1,
    "parametrosUtilizados.parametroId": 1,
    fecha: -1,
    _id: -1
  },
  {
    name: "historial_westgard_por_version",
    partialFilterExpression: {
      tipoMedicion: "seguimiento",
      "parametrosUtilizados.parametroId": {
        $type: "objectId"
      }
    }
  }
);


// impedir que una medicion excluida tenga dos reemplazos directos

medicionSchema.index(
  {
    reemplazaMedicionId: 1
  },
  {
    name: "reemplazo_directo_unico",
    unique: true,
    partialFilterExpression: {
      reemplazaMedicionId: {
        $type: "objectId"
      }
    }
  }
);

// impedir numeros de reemplazo duplicados dentro del analisis

medicionSchema.index(
  {
    analisisId: 1,
    numeroReemplazo: 1
  },
  {
    name: "numero_reemplazo_unico",
    unique: true,
    partialFilterExpression: {
      esReemplazo: true
    }
  }
);


// optimizar la recuperacion de mediciones iniciales

medicionSchema.index(
  {
    claveEstadistica: 1,
    nivelControl: 1,
    tipoMedicion: 1,
    estado: 1,
    fecha: 1
  },
  {
    name: "cci_v2_mediciones_por_conjunto",
    partialFilterExpression: {
      claveEstadistica: {
        $type: "string"
      }
    }
  }
);

// optimizar la consulta de mediciones por registro diario

medicionSchema.index(
  {
    registroDiarioId: 1,
    analitoId: 1
  },
  {
    name: "cci_v2_mediciones_por_jornada"
  }
);



// validar la identidad completa antes de persistir documentos
medicionSchema.pre("validate", function () {
    if (!tieneIdentidadEstadisticaCCI_V2(this) &&
        !(this.isNew && process.env.CCI_V2_ENABLED === "true")) return;
    try {
        validarIdentidadEstadisticaCCI_V2(this);
    } catch (error) {
        this.invalidate("claveEstadistica", error.message);
    }
});

// verificar la coherencia de la copia historica sin consultar parametros vigentes
medicionSchema.pre("validate", function () {
  const d = this.evaluacionDiana;
  if (!d) return;
  try {
    const identidad = validarIdentidadEstadisticaCCI_V2(this);
    if (d.claveEstadistica !== identidad.claveEstadistica ||
        String(d.cicloEstadisticoId) !== identidad.cicloEstadisticoId ||
        d.loteControl !== identidad.loteControl || d.nivelControl !== this.nivelControl ||
        d.valor !== this.valor) throw new Error("Evaluacion DIANA incompatible con la medicion.");
    const esperado = evaluarDiana(this.valor, d);
    if (d.estado !== esperado.estado || d.dentroRango !== esperado.dentroRango)
      throw new Error("Resultado DIANA incoherente.");
    if (!(d.fechaEvaluacion instanceof Date) || !Number.isFinite(d.fechaEvaluacion.getTime()) || d.fechaEvaluacion.getTime() > Date.now())
      throw new Error("Fecha de evaluacion DIANA invalida.");
    if (!(d.fechaCaducidad instanceof Date) || !Number.isFinite(d.fechaCaducidad.getTime()) ||
        !(this.fecha instanceof Date) || !Number.isFinite(this.fecha.getTime()) ||
        this.fecha.toISOString().slice(0,10) > d.fechaCaducidad.toISOString().slice(0,10))
      throw new Error("Material de control caducado o fecha invalida.");
  } catch (error) {
    this.invalidate("evaluacionDiana", error.message);
  }
});

require("../utils/protegerTrazabilidadDiana").protegerTrazabilidadDiana(medicionSchema, ["cicloEstadisticoId", "claveEstadistica", "departamentoId", "analitoId", "equipoId", "versionConfiguracion", "registroDiarioId", "lote", "prueba", "equipo", "evaluacionDiana", "valor", "fecha", "nivelControl", "corridaId", "numeroMedicion", "ordenAnalitico", "fechaHoraMedicion"]);

module.exports = mongoose.model("Medicion", medicionSchema);
