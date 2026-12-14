const { materialesCorridaSchema } = require("./materialesCorrida");
const { validarIdentidadesPorNivel } = require("../utils/identidadesCorridaPorNivel");
const { validarIdentidadEstadisticaCCI_V2, tieneIdentidadEstadisticaCCI_V2 } = require("../utils/validarIdentidadEstadisticaCCI_V2");
const mongoose = require("mongoose");
// importar la funcion de precision estadistica
const { calcularZScoreDecimal } = require("../utils/precisionEstadistica");

// conservar el resumen independiente de diana
const resumenDianaSchema = new mongoose.Schema({
  totalMediciones: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
  dentroRango: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
  debajoRango: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
  encimaRango: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
  estado: { type: String, required: true, enum: ["dentro_rango", "fuera_rango"] },
  fechaEvaluacion: { type: Date, required: true }
}, { _id: false, strict: "throw" });

const corridaControlSchema = new mongoose.Schema(
  {

        // identidad estadistica de la corrida de control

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

    materialesPorNivel: { type: [materialesCorridaSchema], default: undefined, immutable: true, validate: { validator: filas => !filas || (filas.length >= 1 && filas.length <= 3 && new Set(filas.map(f => f.control?.nivelControl)).size === filas.length), message: "Materiales por nivel invalidos." } },
    codigoReactivo: { type: String, trim: true, maxlength: 100, minlength: 1, default: null, immutable: true },
    registroDiarioId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RegistroDiario",
      default: null,
      immutable: true
    },
    // nombre de la prueba
    prueba: {
      type: String,
      required: true,
      trim: true,
    },
    controles: { type: [new mongoose.Schema({
      nivelControl: { type: String, required: true, enum: ["Nivel 1", "Nivel 2", "Nivel 3"] },
      loteControl: { type: String, required: true, trim: true, maxlength: 100 },
      cicloEstadisticoId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: "CicloEstadistico" },
      claveEstadistica: { type: String, required: true, match: /^[a-f0-9]{64}$/ }
    }, { _id: false, strict: "throw" })], default: [], immutable: true },
    // lote del material de control
    lote: {
      type: String,
      required: function () { return !this.controles?.length; },
      trim: true,
    },
    // equipo utilizado
    equipo: {
      type: String,
      required: true,
      trim: true,
    },
    // fecha de la corrida
    fechaCorrida: {
      type: Date,
      required: true,
    },
    // niveles utilizados en la corrida
    // niveles utilizados en la corrida
    niveles: {
      type: [
        {
          nombre: {
            type: String,
            required: true,
            trim: true,
            enum: ["Nivel 1", "Nivel 2", "Nivel 3"],
          },
          tipo: {
            type: String,
            enum: ["bajo", "normal", "alto"],
            required: true,
          },
          // identificar la cantidad de mediciones configuradas para el nivel

          cantidadMediciones: {
            type: Number,
            enum: [1, 2],
            default: null,
          },
          // identificar la etapa estadistica del nivel de control
          tipoMedicion: {
            type: String,
            enum: ["inicial", "seguimiento"],
            default: null,
          },
        },
      ],
      required: true,
      validate: [
        {
          // validar la cantidad de niveles
          validator: function (niveles) {
            return (
              Array.isArray(niveles) &&
              niveles.length >= 1 &&
              niveles.length <= 3
            );
          },
          message:
            "La corrida debe contener entre uno y tres niveles de control.",
        },
        {
          // evitar niveles duplicados
          validator: function (niveles) {
            if (!Array.isArray(niveles)) {
              return false;
            }
            const nombres = niveles.map((nivel) => nivel?.nombre);
            const nombresUnicos = new Set(nombres);
            return nombresUnicos.size === nombres.length;
          },
          message:
            "No se permiten niveles de control duplicados en una misma corrida.",
        },
      ],
    },
    // identificar la etapa estadistica de la corrida
    tipoCorrida: {
      type: String,
      enum: ["inicial", "seguimiento", "mixta"],
      default: null,
    },

    // almacenar el numero de niveles de control
numeroNiveles: {
  type: Number,
  min: 1,
  max: 3,
  validate: {
    validator: Number.isSafeInteger,
    message: "El numero de niveles debe ser un entero."
  }
},
    // cantidad de mediciones por nivel
    // identificar la cantidad uniforme de mediciones por nivel

    medicionesPorNivel: {
      type: Number,
      enum: [1, 2],
      default: null,
    },
    // nÃƒÆ’Ã‚Âºmero total de resultados de control
    // identificar el total de resultados de control

    N: {
      type: Number,
      required: true,
      enum: [1, 2, 3, 4, 5, 6],
    },
    // estado general de la corrida de control
    estado: {
      type: String,
      enum: [
        "registrada",
        "pendiente_evaluacion",
        "evaluacion_parcial",
        "advertencia",
        "aceptada",
        "rechazada",
      ],
      default: "registrada",
      required: true,
    },
    // evaluaciÃƒÆ’Ã‚Â³n de westgard
    resumenDiana: { type: resumenDianaSchema, default: null, immutable: true },
    evaluacionWestgardInicial: { type: mongoose.Schema.Types.Mixed, default: null, immutable: true },
    evaluacionWestgard: {
      fechaEvaluacion: {
        type: Date,
        default: null,
      },
      reglasConfiguradas: {
        type: [String],
        default: [],
      },
      // almacenar el resultado estadistico de westgard
      estado: {
        type: String,
        enum: ["rechazo", "advertencia", "evaluacion_parcial", "sin_alertas"],
        default: null,
      },
      // identificar si la evaluacion estadistica fue completa
      evaluacionCompleta: {
        type: Boolean,
        default: null,
      },
      // almacenar el total de alertas detectadas
      totalAlertas: {
        type: Number,
        default: 0,
        min: 0,
        validate: {
          validator: Number.isSafeInteger,
          message: "El total de alertas debe ser un numero entero.",
        },
      },
      // almacenar el total de alertas de rechazo
      totalRechazos: {
        type: Number,
        default: 0,
        min: 0,
        validate: {
          validator: Number.isSafeInteger,
          message: "El total de rechazos debe ser un numero entero.",
        },
      },
      // almacenar el total de alertas de advertencia
      totalAdvertencias: {
        type: Number,
        default: 0,
        min: 0,
        validate: {
          validator: Number.isSafeInteger,
          message: "El total de advertencias debe ser un numero entero.",
        },
      },
      // almacenar el total de evaluaciones pendientes
      totalEvaluacionesPendientes: {
        type: Number,
        default: 0,
        min: 0,
        validate: {
          validator: Number.isSafeInteger,
          message:
            "El total de evaluaciones pendientes debe ser un numero entero.",
        },
      },
      reglasEvaluadas: {
        type: [String],
        default: [],
      },
      reglasNoEvaluadas: {
        type: [String],
        default: [],
      },
      // almacenar las reglas detectadas durante la evaluacion
      reglasDetectadas: {
        type: [String],
        default: [],
      },
      // almacenar las reglas pendientes de evaluacion
      reglasPendientes: {
        type: [String],
        default: [],
      },
      // almacenar los parametros objetivos utilizados por nivel
      parametrosUtilizados: {
        type: [
          new mongoose.Schema(
            {
              // identificar los parametros originales
              parametroId: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "ParametroControl",
                required: true,
              },
              // identificar el nivel de control
              nivelControl: {
                type: String,
                required: true,
                trim: true,
                enum: ["Nivel 1", "Nivel 2", "Nivel 3"],
              },
              // almacenar el lote del material de control
              lote: {
                type: String,
                required: true,
                trim: true,
              },
              // almacenar la version de los parametros
              version: {
                type: Number,
                required: true,
                min: 1,
                validate: {
                  validator: Number.isSafeInteger,
                  message: "La version debe ser un numero entero positivo.",
                },
              },
              // almacenar la media objetivo utilizada
              media: {
                type: Number,
                required: true,
                validate: {
                  validator: Number.isFinite,
                  message: "La media debe ser un numero finito.",
                },
              },
              // almacenar la desviacion estandar utilizada
              desviacionEstandar: {
                type: Number,
                required: true,
                validate: {
                  validator: function (valor) {
                    return Number.isFinite(valor) && valor > 0;
                  },
                  message: "La desviacion estandar debe ser mayor que cero.",
                },
              },
              // almacenar la fecha de validacion
              fechaValidacion: {
                type: Date,
                required: true,
              },
              // identificar al responsable de la validacion
              validadoPor: {
                type: String,
                required: true,
                trim: true,
              },
              // almacenar la fecha de activacion
              fechaActivacion: {
                type: Date,
                required: true,
              },
              // identificar al responsable de la activacion
              activadoPor: {
                type: String,
                required: true,
                trim: true,
              },
            },
            {
              _id: false,
            },
          ),
        ],
        default: [],
      },
      // almacenar las mediciones utilizadas durante la evaluacion
      medicionesEvaluadas: {
        type: [
          new mongoose.Schema(
            {
              // identificar la medicion original
              medicionId: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "Medicion",
                required: true,
              },
              // identificar la corrida de origen
              corridaId: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "CorridaControl",
                required: true,
              },
              // identificar el nivel de control
              nivelControl: {
                type: String,
                required: true,
                trim: true,
                enum: ["Nivel 1", "Nivel 2", "Nivel 3"],
              },
              // identificar el lote del material de control
              lote: {
                type: String,
                required: true,
                trim: true,
              },
              // almacenar la fecha de la medicion
              fecha: {
                type: Date,
                required: true,
              },
              // almacenar el resultado original
              valor: {
                type: Number,
                required: true,
                validate: {
                  validator: Number.isFinite,
                  message: "El valor debe ser un numero finito.",
                },
              },
              // identificar los parametros utilizados
              parametroId: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "ParametroControl",
                required: true,
              },
              // almacenar la version de los parametros
              version: {
                type: Number,
                required: true,
                min: 1,
                validate: {
                  validator: Number.isSafeInteger,
                  message: "La version debe ser un numero entero positivo.",
                },
              },
              // almacenar la media objetivo utilizada
              mediaObjetivo: {
                type: Number,
                required: true,
                validate: {
                  validator: Number.isFinite,
                  message: "La media objetivo debe ser un numero finito.",
                },
              },
              // almacenar la desviacion estandar objetivo
              desviacionEstandarObjetivo: {
                type: Number,
                required: true,
                validate: {
                  validator: function (valor) {
                    return Number.isFinite(valor) && valor > 0;
                  },
                  message: "La desviacion estandar debe ser mayor que cero.",
                },
              },
              // almacenar el valor z calculado
              zScore: {
                type: Number,
                required: true,
                validate: {
                  validator: Number.isFinite,
                  message: "El valor z debe ser un numero finito.",
                },
              },
              // identificar si pertenece a la corrida actual
              esCorridaActual: {
                type: Boolean,
                required: true,
              },
            },
            {
              _id: false,
            },
          ),
        ],
        default: [],
      },
      // almacenar las alertas detectadas por westgard
      alertas: {
        type: [
          new mongoose.Schema(
            {
              // identificar la alerta dentro de la evaluacion
              numeroAlerta: {
                type: Number,
                required: true,
                min: 1,
                validate: {
                  validator: Number.isSafeInteger,
                  message: "El numero de alerta debe ser un entero positivo.",
                },
              },
              // identificar la regla detectada
              regla: {
                type: String,
                required: true,
                enum: [
                  "1-2s",
                  "1-3s",
                  "2-2s",
                  "R-4s",
                  "4-1s",
                  "10x",
                  "2de3-2s",
                  "3-1s",
                  "12x",
                ],
              },
              // identificar la clasificacion de la alerta
              tipo: {
                type: String,
                required: true,
                enum: ["advertencia", "rechazo"],
              },
              // almacenar el tipo de error estadistico
              tipoError: {
                type: String,
                trim: true,
                default: null,
              },
              // identificar el origen de la evaluacion
              origen: {
                type: String,
                required: true,
                enum: ["intracorrida", "historico_por_nivel", "combinado"],
              },
              // identificar el alcance de la alerta
              alcance: {
                type: String,
                required: true,
                trim: true,
              },
              // almacenar el mensaje de la alerta
              mensaje: {
                type: String,
                required: true,
                trim: true,
              },
              // almacenar la evidencia estadistica original
              evidencia: {
                type: mongoose.Schema.Types.Mixed,
                required: true,
                validate: {
                  validator: function (valor) {
                    return (
                      valor !== null &&
                      typeof valor === "object" &&
                      !Array.isArray(valor) &&
                      Object.keys(valor).length > 0
                    );
                  },
                  message: "La alerta debe contener evidencia estadistica.",
                },
              },
            },
            {
              _id: false,
            },
          ),
        ],
        default: [],
      },
      // almacenar el resumen de los origenes de evaluacion
      resumenPorOrigen: {
        type: mongoose.Schema.Types.Mixed,
        default: null,
      },
      mensaje: {
        type: String,
        default: "",
      },
      versionEvaluacion: {
        type: String,
        default: null,
      },
    },
  },
  {
    timestamps: true,
    collection: "corridasControl",
  },
);
// normalizar la fecha de las corridas diarias
corridaControlSchema.pre("validate", function () {
  // conservar las fechas de los registros anteriores
  if (this.tipoCorrida == null) {
    return;
  }
  // validar que la fecha sea correcta
  if (
    !(this.fechaCorrida instanceof Date) ||
    !Number.isFinite(this.fechaCorrida.getTime())
  ) {
    this.invalidate("fechaCorrida", "La fecha de la corrida debe ser valida.");
    return;
  }
  // obtener una copia de la fecha registrada
  const fechaNormalizada = new Date(this.fechaCorrida.getTime());
  // establecer la hora de referencia en utc
  fechaNormalizada.setUTCHours(12, 0, 0, 0);
  // almacenar la fecha normalizada
  this.fechaCorrida = fechaNormalizada;
});
// validar la configuracion de las corridas de control

corridaControlSchema.pre("validate", function () {
  const niveles = Array.isArray(this.niveles) ? this.niveles : [];

  if (niveles.length < 1 || niveles.length > 3) {
    this.invalidate(
      "niveles",
      "La corrida debe contener entre uno y tres niveles.",
    );

    return;
  }

  // validar la cantidad de niveles registrados
if (
  this.numeroNiveles != null &&
  this.numeroNiveles !== niveles.length
) {
  this.invalidate(
    "numeroNiveles",
    "El numero de niveles no coincide con los niveles registrados."
  );

  return;
}

// almacenar la cantidad real de niveles
this.numeroNiveles = niveles.length;

  let totalEsperado = 0;

  const cantidades = [];

  for (let indice = 0; indice < niveles.length; indice++) {
    const nivel = niveles[indice];

    if (!nivel) {
      this.invalidate(
        `niveles.${indice}`,
        "El nivel de control no puede ser nulo.",
      );

      return;
    }

    // recuperar la cantidad individual o la configuracion anterior

    const cantidad = nivel.cantidadMediciones ?? this.medicionesPorNivel;

    // validar la cantidad de mediciones del nivel

    if (![1, 2].includes(cantidad)) {
      this.invalidate(
        `niveles.${indice}.cantidadMediciones`,
        "Cada nivel debe contener una o dos mediciones.",
      );

      return;
    }

    nivel.cantidadMediciones = cantidad;

    cantidades.push(cantidad);

    totalEsperado += cantidad;
  }

  // identificar si todos los niveles tienen la misma cantidad

  const configuracionUniforme = cantidades.every(
    (cantidad) => cantidad === cantidades[0],
  );

  const cantidadGeneralEsperada = configuracionUniforme ? cantidades[0] : null;

  // validar la coherencia de la configuracion general

  if (
    this.medicionesPorNivel != null &&
    this.medicionesPorNivel !== cantidadGeneralEsperada
  ) {
    this.invalidate(
      "medicionesPorNivel",
      "La cantidad general no coincide con la configuracion de los niveles.",
    );
  }

  // almacenar la configuracion general correspondiente

  this.medicionesPorNivel = cantidadGeneralEsperada;

  // validar el total de resultados de control

  if (this.N !== totalEsperado) {
    this.invalidate("N", `El total de resultados debe ser ${totalEsperado}.`);
  }

  // validar los limites permitidos de la corrida

  if (!Number.isSafeInteger(this.N) || this.N < 1 || this.N > 6) {
    this.invalidate(
      "N",
      "La corrida debe contener entre uno y seis resultados.",
    );
  }
});
corridaControlSchema.pre("validate", function () {
  const evaluacion = this.evaluacionWestgard;
  // omitir las corridas sin estructura de evaluacion
  if (!evaluacion) {
    return;
  }
  // verificar las corridas que todavia no han sido evaluadas
  if (evaluacion.estado == null) {
    const tieneDatosEvaluacion =
      evaluacion.fechaEvaluacion != null ||
      evaluacion.evaluacionCompleta != null ||
      evaluacion.versionEvaluacion != null ||
      evaluacion.totalAlertas !== 0 ||
      evaluacion.totalRechazos !== 0 ||
      evaluacion.totalAdvertencias !== 0 ||
      evaluacion.totalEvaluacionesPendientes !== 0 ||
      (evaluacion.alertas?.length ?? 0) > 0 ||
      (evaluacion.reglasEvaluadas?.length ?? 0) > 0 ||
      (evaluacion.reglasDetectadas?.length ?? 0) > 0 ||
      (evaluacion.reglasPendientes?.length ?? 0) > 0 ||
      (evaluacion.parametrosUtilizados?.length ?? 0) > 0 ||
      (evaluacion.medicionesEvaluadas?.length ?? 0) > 0 ||
      evaluacion.resumenPorOrigen != null;
    if (tieneDatosEvaluacion) {
      this.invalidate(
        "evaluacionWestgard.estado",
        "Una evaluacion con resultados debe tener un estado estadistico.",
      );
    }
    return;
  }
  // obtener las alertas almacenadas
  const alertas = Array.isArray(evaluacion.alertas) ? evaluacion.alertas : [];
  // validar los contadores de la evaluacion
  const camposContadores = [
    "totalAlertas",
    "totalRechazos",
    "totalAdvertencias",
    "totalEvaluacionesPendientes",
  ];
  for (const campo of camposContadores) {
    if (!Number.isSafeInteger(evaluacion[campo]) || evaluacion[campo] < 0) {
      this.invalidate(
        `evaluacionWestgard.${campo}`,
        "El contador debe ser un entero no negativo.",
      );
    }
  }
  // calcular el total real de alertas
  const totalAlertas = alertas.length;
  // calcular el total real de rechazos
  const totalRechazos = alertas.filter(
    (alerta) => alerta?.tipo === "rechazo",
  ).length;
  // calcular el total real de advertencias
  const totalAdvertencias = alertas.filter(
    (alerta) => alerta?.tipo === "advertencia",
  ).length;
  // validar el total de alertas
  if (evaluacion.totalAlertas !== totalAlertas) {
    this.invalidate(
      "evaluacionWestgard.totalAlertas",
      "El total de alertas no coincide con las alertas almacenadas.",
    );
  }
  // validar el total de rechazos
  if (evaluacion.totalRechazos !== totalRechazos) {
    this.invalidate(
      "evaluacionWestgard.totalRechazos",
      "El total de rechazos no coincide con las alertas almacenadas.",
    );
  }
  // validar el total de advertencias
  if (evaluacion.totalAdvertencias !== totalAdvertencias) {
    this.invalidate(
      "evaluacionWestgard.totalAdvertencias",
      "El total de advertencias no coincide con las alertas almacenadas.",
    );
  }
  // validar la suma de rechazos y advertencias
  if (totalAlertas !== totalRechazos + totalAdvertencias) {
    this.invalidate(
      "evaluacionWestgard.alertas",
      "Existen alertas con una clasificacion incorrecta.",
    );
  }
  // validar la numeracion y clasificacion de las alertas
  alertas.forEach((alerta, indice) => {
    if (!alerta) {
      this.invalidate(
        `evaluacionWestgard.alertas.${indice}`,
        "La alerta no puede ser nula.",
      );
      return;
    }
    if (alerta.numeroAlerta !== indice + 1) {
      this.invalidate(
        `evaluacionWestgard.alertas.${indice}.numeroAlerta`,
        "La numeracion de las alertas debe ser consecutiva.",
      );
    }
    const tipoEsperado = alerta.regla === "1-2s" ? "advertencia" : "rechazo";
    if (alerta.tipo !== tipoEsperado) {
      this.invalidate(
        `evaluacionWestgard.alertas.${indice}.tipo`,
        "La clasificacion de la alerta no corresponde con la regla.",
      );
    }
  });
  // validar que exista un indicador de evaluacion completa
  if (typeof evaluacion.evaluacionCompleta !== "boolean") {
    this.invalidate(
      "evaluacionWestgard.evaluacionCompleta",
      "Debe indicarse si la evaluacion fue completa.",
    );
  }
  // validar las evaluaciones pendientes
  if (
    evaluacion.evaluacionCompleta === true &&
    evaluacion.totalEvaluacionesPendientes !== 0
  ) {
    this.invalidate(
      "evaluacionWestgard.totalEvaluacionesPendientes",
      "Una evaluacion completa no puede tener evaluaciones pendientes.",
    );
  }
  // determinar el estado estadistico esperado
  let estadoEsperado;
  if (totalRechazos > 0) {
    estadoEsperado = "rechazo";
  } else if (totalAdvertencias > 0) {
    estadoEsperado = "advertencia";
  } else if (evaluacion.evaluacionCompleta === false) {
    estadoEsperado = "evaluacion_parcial";
  } else {
    estadoEsperado = "sin_alertas";
  }
  // validar el estado estadistico almacenado
  if (evaluacion.estado !== estadoEsperado) {
    this.invalidate(
      "evaluacionWestgard.estado",
      `El estado estadistico esperado es ${estadoEsperado}.`,
    );
  }
  // definir las reglas reconocidas por el motor estadistico
  const reglasPermitidas = new Set([
    "1-2s",
    "1-3s",
    "2-2s",
    "R-4s",
    "4-1s",
    "10x",
    "2de3-2s",
    "3-1s",
    "12x",
  ]);
  // definir los arreglos de reglas que deben validarse
  const camposReglas = [
    "reglasConfiguradas",
    "reglasEvaluadas",
    "reglasDetectadas",
    "reglasPendientes",
  ];
  // validar los arreglos de reglas
  for (const campo of camposReglas) {
    const reglas = evaluacion[campo];
    if (!Array.isArray(reglas)) {
      this.invalidate(
        `evaluacionWestgard.${campo}`,
        "Las reglas deben almacenarse en un arreglo.",
      );
      continue;
    }
    // validar que todas las reglas sean reconocidas
    if (reglas.some((regla) => !reglasPermitidas.has(regla))) {
      this.invalidate(
        `evaluacionWestgard.${campo}`,
        "Existen reglas de westgard no reconocidas.",
      );
    }
    // evitar reglas duplicadas dentro del mismo arreglo
    if (new Set(reglas).size !== reglas.length) {
      this.invalidate(
        `evaluacionWestgard.${campo}`,
        "El arreglo no debe contener reglas duplicadas.",
      );
    }
  }
  // obtener las reglas configuradas
  const reglasConfiguradas = new Set(evaluacion.reglasConfiguradas || []);
  // obtener las reglas evaluadas
  const reglasEvaluadas = new Set(evaluacion.reglasEvaluadas || []);
  // obtener las reglas detectadas
  const reglasDetectadas = new Set(evaluacion.reglasDetectadas || []);
  // obtener las reglas pendientes
  const reglasPendientes = new Set(evaluacion.reglasPendientes || []);
  // incluir la regla de advertencia reconocida por el motor
  const reglasAplicables = new Set([...reglasConfiguradas, "1-2s"]);
  // validar que exista una estrategia de control configurada
  if (reglasConfiguradas.size === 0) {
    this.invalidate(
      "evaluacionWestgard.reglasConfiguradas",
      "Debe existir una estrategia de control configurada.",
    );
  }
  // validar la pertenencia de las reglas evaluadas
  for (const regla of reglasEvaluadas) {
    if (!reglasAplicables.has(regla)) {
      this.invalidate(
        "evaluacionWestgard.reglasEvaluadas",
        `La regla ${regla} no pertenece a la estrategia configurada.`,
      );
    }
  }
  // validar la pertenencia de las reglas pendientes
  for (const regla of reglasPendientes) {
    if (!reglasAplicables.has(regla)) {
      this.invalidate(
        "evaluacionWestgard.reglasPendientes",
        `La regla ${regla} no pertenece a la estrategia configurada.`,
      );
    }
  }
  // obtener las reglas presentes en las alertas
  const reglasPresentesEnAlertas = new Set(
    alertas.filter((alerta) => alerta != null).map((alerta) => alerta.regla),
  );
  // validar la correspondencia entre reglas y alertas
  if (
    reglasDetectadas.size !== reglasPresentesEnAlertas.size ||
    [...reglasDetectadas].some((regla) => !reglasPresentesEnAlertas.has(regla))
  ) {
    this.invalidate(
      "evaluacionWestgard.reglasDetectadas",
      "Las reglas detectadas no coinciden con las alertas almacenadas.",
    );
  }
  // validar que las reglas detectadas hayan sido evaluadas
  for (const regla of reglasDetectadas) {
    if (!reglasEvaluadas.has(regla)) {
      this.invalidate(
        "evaluacionWestgard.reglasDetectadas",
        `La regla ${regla} fue detectada pero no aparece como evaluada.`,
      );
    }
  }
  // validar la correspondencia de las evaluaciones pendientes
  if (evaluacion.evaluacionCompleta === true && reglasPendientes.size > 0) {
    this.invalidate(
      "evaluacionWestgard.reglasPendientes",
      "Una evaluacion completa no puede tener reglas pendientes.",
    );
  }
  // validar que exista una fecha de evaluacion correcta
  if (
    !(evaluacion.fechaEvaluacion instanceof Date) ||
    !Number.isFinite(evaluacion.fechaEvaluacion.getTime())
  ) {
    this.invalidate(
      "evaluacionWestgard.fechaEvaluacion",
      "Debe existir una fecha de evaluacion valida.",
    );
  } else if (evaluacion.fechaEvaluacion.getTime() > Date.now()) {
    this.invalidate(
      "evaluacionWestgard.fechaEvaluacion",
      "La fecha de evaluacion no puede estar en el futuro.",
    );
  }
  // validar la version del motor estadistico
  if (
    typeof evaluacion.versionEvaluacion !== "string" ||
    evaluacion.versionEvaluacion.trim() === ""
  ) {
    this.invalidate(
      "evaluacionWestgard.versionEvaluacion",
      "Debe identificarse la version del motor estadistico.",
    );
  }
});
// validar la coherencia de los parametros y mediciones evaluadas
corridaControlSchema.pre("validate", function () {
  const evaluacion = this.evaluacionWestgard;
  // omitir las corridas que no tienen una evaluacion estadistica
  if (!evaluacion || evaluacion.estado == null) {
    return;
  }
  // obtener los parametros utilizados
  const parametros = evaluacion.parametrosUtilizados || [];
  // obtener las mediciones evaluadas
  const mediciones = evaluacion.medicionesEvaluadas || [];
  // obtener los niveles configurados en la corrida
  const nivelesCorrida = new Set(
    (this.niveles || []).map((nivel) => nivel?.nombre),
  );
  // crear un mapa de parametros por nivel
  const parametrosPorNivel = new Map();
  // crear un conjunto de identificadores de mediciones
  const identificadoresMediciones = new Set();
  // contabilizar las mediciones actuales evaluadas por nivel

  const nivelesActualesEvaluados = new Map();
  // validar que existan parametros utilizados
  if (parametros.length === 0) {
    this.invalidate(
      "evaluacionWestgard.parametrosUtilizados",
      "La evaluacion debe contener parametros objetivos.",
    );
  }
  // validar que existan mediciones evaluadas
  if (mediciones.length === 0) {
    this.invalidate(
      "evaluacionWestgard.medicionesEvaluadas",
      "La evaluacion debe contener mediciones.",
    );
  }
  // validar los parametros objetivos
  parametros.forEach((parametro, indice) => {
    const ruta = `evaluacionWestgard.parametrosUtilizados.${indice}`;
    // evitar parametros nulos
    if (!parametro) {
      this.invalidate(ruta, "Los parametros no pueden ser nulos.");
      return;
    }
    // validar el nivel de control
    if (!nivelesCorrida.has(parametro.nivelControl)) {
      this.invalidate(
        `${ruta}.nivelControl`,
        "El nivel no pertenece a la corrida actual.",
      );
    }
    // evitar parametros duplicados por nivel
    if (parametrosPorNivel.has(parametro.nivelControl)) {
      this.invalidate(
        `${ruta}.nivelControl`,
        "Existen parametros duplicados para el mismo nivel.",
      );
    }
    // validar el lote
    if (parametro.lote !== (this.controles?.length ? this.controles.find(c => c.nivelControl === parametro.nivelControl)?.loteControl : this.lote)) {
      this.invalidate(
        `${ruta}.lote`,
        "El lote no coincide con el lote de la corrida.",
      );
    }
    // validar la secuencia cronologica de los parametros
    const fechaValidacion = parametro.fechaValidacion;
    const fechaActivacion = parametro.fechaActivacion;
    const fechaEvaluacion = evaluacion.fechaEvaluacion;
    if (
      fechaValidacion instanceof Date &&
      fechaActivacion instanceof Date &&
      fechaEvaluacion instanceof Date
    ) {
      if (fechaValidacion.getTime() > fechaActivacion.getTime()) {
        this.invalidate(
          `${ruta}.fechaActivacion`,
          "La activacion no puede ser anterior a la validacion.",
        );
      }
      if (fechaActivacion.getTime() > fechaEvaluacion.getTime()) {
        this.invalidate(
          `${ruta}.fechaActivacion`,
          "Los parametros no estaban activos al evaluar.",
        );
      }
    }
    // almacenar los parametros correspondientes al nivel
    parametrosPorNivel.set(parametro.nivelControl, parametro);
  });
  // validar las mediciones evaluadas
  mediciones.forEach((medicion, indice) => {
    const ruta = `evaluacionWestgard.medicionesEvaluadas.${indice}`;
    // evitar mediciones nulas
    if (!medicion) {
      this.invalidate(ruta, "La medicion no puede ser nula.");
      return;
    }
    // obtener el identificador de la medicion
    const medicionId = medicion.medicionId?.toString();
    // evitar mediciones duplicadas
    if (medicionId) {
      if (identificadoresMediciones.has(medicionId)) {
        this.invalidate(
          `${ruta}.medicionId`,
          "La medicion se encuentra duplicada.",
        );
      }
      identificadoresMediciones.add(medicionId);
    }
    // obtener los parametros correspondientes al nivel
    const parametro = parametrosPorNivel.get(medicion.nivelControl);
    // validar la existencia de los parametros
    if (!parametro) {
      this.invalidate(
        `${ruta}.nivelControl`,
        "No existen parametros para el nivel evaluado.",
      );
    } else {
      // validar el identificador de los parametros
      if (
        medicion.parametroId?.toString() !== parametro.parametroId?.toString()
      ) {
        this.invalidate(
          `${ruta}.parametroId`,
          "El identificador de los parametros no coincide.",
        );
      }
      // validar la version utilizada
      if (medicion.version !== parametro.version) {
        this.invalidate(
          `${ruta}.version`,
          "La version de los parametros no coincide.",
        );
      }
      // validar la media objetivo
      if (medicion.mediaObjetivo !== parametro.media) {
        this.invalidate(
          `${ruta}.mediaObjetivo`,
          "La media objetivo no coincide.",
        );
      }
      // validar la desviacion estandar objetivo
      if (
        medicion.desviacionEstandarObjetivo !== parametro.desviacionEstandar
      ) {
        this.invalidate(
          `${ruta}.desviacionEstandarObjetivo`,
          "La desviacion estandar objetivo no coincide.",
        );
      }
      // validar el lote de la medicion
      if (medicion.lote !== parametro.lote) {
        this.invalidate(`${ruta}.lote`, "El lote de la medicion no coincide.");
      }
    }
    // validar matematicamente el valor z almacenado
    if (
      Number.isFinite(medicion.valor) &&
      Number.isFinite(medicion.mediaObjetivo) &&
      Number.isFinite(medicion.desviacionEstandarObjetivo) &&
      medicion.desviacionEstandarObjetivo > 0 &&
      Number.isFinite(medicion.zScore)
    ) {
      try {
        // calcular el valor z con precision decimal
        const valorZDecimal = calcularZScoreDecimal(
          medicion.valor,
          medicion.mediaObjetivo,
          medicion.desviacionEstandarObjetivo,
        );
        // convertir el resultado al formato numerico almacenado
        const valorZEsperado = valorZDecimal.toNumber();
        // verificar que el resultado sea finito
        if (!Number.isFinite(valorZEsperado)) {
          this.invalidate(
            `${ruta}.zScore`,
            "El valor z calculado debe ser un numero finito.",
          );
        } else if (medicion.zScore !== valorZEsperado) {
          // validar la coincidencia del valor z
          this.invalidate(
            `${ruta}.zScore`,
            "El valor z no coincide con los parametros objetivos utilizados.",
          );
        }
      } catch (error) {
        // registrar un error de calculo estadistico
        this.invalidate(
          `${ruta}.zScore`,
          `No fue posible validar el valor z: ${error.message}`,
        );
      }
    }
    // determinar si la medicion pertenece a la corrida actual
    const perteneceCorridaActual =
      medicion.corridaId?.toString() === this._id.toString();
    // validar el indicador de corrida actual
    if (medicion.esCorridaActual !== perteneceCorridaActual) {
      this.invalidate(
        `${ruta}.esCorridaActual`,
        "El indicador de corrida actual es incorrecto.",
      );
    }
    // validar la fecha de la medicion
    if (
      medicion.fecha instanceof Date &&
      this.fechaCorrida instanceof Date &&
      Number.isFinite(medicion.fecha.getTime()) &&
      Number.isFinite(this.fechaCorrida.getTime())
    ) {
      const fechaMedicion = medicion.fecha.toISOString().slice(0, 10);
      const fechaCorrida = this.fechaCorrida.toISOString().slice(0, 10);
      // validar la fecha de las mediciones actuales
      if (perteneceCorridaActual && fechaMedicion !== fechaCorrida) {
        this.invalidate(
          `${ruta}.fecha`,
          "La fecha no coincide con la corrida actual.",
        );
      }
      // validar la fecha de las mediciones historicas
      if (!perteneceCorridaActual && fechaMedicion >= fechaCorrida) {
        this.invalidate(
          `${ruta}.fecha`,
          "La medicion historica debe ser anterior a la corrida actual.",
        );
      }
    }
    // contabilizar las mediciones evaluadas de la corrida actual

    if (perteneceCorridaActual) {
      const cantidadActual =
        nivelesActualesEvaluados.get(medicion.nivelControl) || 0;

      nivelesActualesEvaluados.set(medicion.nivelControl, cantidadActual + 1);
    }
  });
  // verificar que cada nivel evaluado tenga una medicion actual
  // verificar la cantidad de mediciones evaluadas por nivel

  for (const nivelControl of parametrosPorNivel.keys()) {
    const nivelConfigurado = (this.niveles || []).find(
      (nivel) => nivel?.nombre === nivelControl,
    );

    const cantidadEsperada =
      nivelConfigurado?.cantidadMediciones ?? this.medicionesPorNivel;

    const cantidadEvaluada = nivelesActualesEvaluados.get(nivelControl) || 0;

    if (
      !nivelConfigurado ||
      ![1, 2].includes(cantidadEsperada) ||
      cantidadEvaluada !== cantidadEsperada
    ) {
      this.invalidate(
        "evaluacionWestgard.medicionesEvaluadas",
        `${nivelControl} debe contener ${cantidadEsperada} mediciones actuales evaluadas.`,
      );
    }
  }
});
// validar la clasificacion estadistica de la corrida
corridaControlSchema.pre("validate", function () {
  // obtener los niveles de control
  const niveles = Array.isArray(this.niveles) ? this.niveles : [];
  // validar que los niveles no sean nulos
  if (niveles.some((nivel) => nivel == null)) {
    this.invalidate("niveles", "Los niveles de control no pueden ser nulos.");
    return;
  }
  // conservar la compatibilidad con las corridas anteriores
  if (this.tipoCorrida == null) {
    const tieneNivelesClasificados = niveles.some(
      (nivel) => nivel.tipoMedicion != null,
    );
    if (tieneNivelesClasificados) {
      this.invalidate(
        "tipoCorrida",
        "Debe clasificarse la corrida cuando sus niveles tienen una etapa estadistica.",
      );
    }
    return;
  }
  // validar la etapa estadistica de cada nivel
  const tiposPermitidos = new Set(["inicial", "seguimiento"]);
  const nivelesSinClasificar = niveles.filter(
    (nivel) => !tiposPermitidos.has(nivel.tipoMedicion),
  );
  if (nivelesSinClasificar.length > 0) {
    this.invalidate(
      "niveles",
      "Todos los niveles deben tener una etapa estadistica valida.",
    );
    return;
  }
  // obtener las etapas estadisticas presentes
  const tiposMedicion = new Set(niveles.map((nivel) => nivel.tipoMedicion));
  // determinar la clasificacion esperada
  let tipoCorridaEsperado;
  if (tiposMedicion.has("inicial") && tiposMedicion.has("seguimiento")) {
    tipoCorridaEsperado = "mixta";
  } else if (tiposMedicion.has("seguimiento")) {
    tipoCorridaEsperado = "seguimiento";
  } else if (tiposMedicion.has("inicial")) {
    tipoCorridaEsperado = "inicial";
  } else {
    this.invalidate(
      "niveles",
      "No fue posible determinar la etapa estadistica.",
    );
    return;
  }
  // validar la clasificacion general
  if (this.tipoCorrida !== tipoCorridaEsperado) {
    this.invalidate(
      "tipoCorrida",
      `El tipo de corrida esperado es ${tipoCorridaEsperado}.`,
    );
  }
  // obtener los niveles que se encuentran en seguimiento
  const nivelesSeguimiento = new Set(
    niveles
      .filter((nivel) => nivel.tipoMedicion === "seguimiento")
      .map((nivel) => nivel.nombre),
  );
  // obtener la evaluacion estadistica
  const evaluacion = this.evaluacionWestgard;
  // determinar si existe una evaluacion de westgard
  const tieneEvaluacionWestgard =
    evaluacion != null && evaluacion.estado != null;
  // impedir evaluaciones de westgard en corridas iniciales
  if (this.tipoCorrida === "inicial" && tieneEvaluacionWestgard) {
    this.invalidate(
      "evaluacionWestgard",
      "Una corrida inicial no puede contener una evaluacion de westgard.",
    );
  }
  // validar los niveles utilizados en westgard
  if (tieneEvaluacionWestgard) {
    // obtener los parametros utilizados
    const parametros = evaluacion.parametrosUtilizados || [];
    // obtener las mediciones evaluadas
    const mediciones = evaluacion.medicionesEvaluadas || [];
    // identificar los niveles que tienen parametros
    const nivelesConParametros = new Set();
    // validar los parametros de cada nivel
    parametros.forEach((parametro, indice) => {
      if (!parametro) {
        return;
      }
      if (!nivelesSeguimiento.has(parametro.nivelControl)) {
        this.invalidate(
          `evaluacionWestgard.parametrosUtilizados.${indice}.nivelControl`,
          "Solo los niveles en seguimiento pueden utilizar parametros en westgard.",
        );
      }
      nivelesConParametros.add(parametro.nivelControl);
    });
    // validar las mediciones utilizadas
    mediciones.forEach((medicion, indice) => {
      if (!medicion) {
        return;
      }
      if (!nivelesSeguimiento.has(medicion.nivelControl)) {
        this.invalidate(
          `evaluacionWestgard.medicionesEvaluadas.${indice}.nivelControl`,
          "Solo los niveles en seguimiento pueden evaluarse mediante westgard.",
        );
      }
    });
    // verificar que todos los niveles en seguimiento tengan parametros
    for (const nivelControl of nivelesSeguimiento) {
      if (!nivelesConParametros.has(nivelControl)) {
        this.invalidate(
          "evaluacionWestgard.parametrosUtilizados",
          `Faltan los parametros objetivos de ${nivelControl}.`,
        );
      }
    }
  }
  // impedir la aceptacion general de una corrida mixta
  if (this.tipoCorrida === "mixta" && this.estado === "aceptada") {
    this.invalidate(
      "estado",
      "Una corrida mixta no puede aceptarse globalmente.",
    );
  }
  // impedir la aceptacion estadistica de una corrida inicial
  if (this.tipoCorrida === "inicial" && this.estado === "aceptada") {
    this.invalidate(
      "estado",
      "Una corrida inicial no cuenta con una evaluacion de westgard.",
    );
  }
  // impedir una aceptacion sin evaluacion estadistica
  if (
    this.estado === "aceptada" &&
    (!tieneEvaluacionWestgard ||
      evaluacion.estado !== "sin_alertas" ||
      evaluacion.evaluacionCompleta !== true)
  ) {
    this.invalidate(
      "estado",
      "La aceptacion requiere una evaluacion completa y sin alertas.",
    );
  }
});
// impedir corridas diarias duplicadas por analito y equipo
corridaControlSchema.index(
  {
    prueba: 1,
    equipo: 1,
    fechaCorrida: 1,
  },
  {
    name: "corrida_diaria_unica",
    unique: true,
    partialFilterExpression: {
      claveEstadistica: null,
      registroDiarioId: null,
      tipoCorrida: {
        $in: ["inicial", "seguimiento", "mixta"],
      },
    },
  },
);

// optimizar la recuperacion de corridas por conjunto estadistico

corridaControlSchema.index(
  {
    claveEstadistica: 1,
    fechaCorrida: -1
  },
  {
    name: "cci_v2_historial_corridas",
    partialFilterExpression: {
      claveEstadistica: {
        $type: "string"
      }
    }
  }
);

// impedir corridas duplicadas por analito dentro del registro diario

corridaControlSchema.index(
  {
    registroDiarioId: 1,
    analitoId: 1
  },
  {
    name: "cci_v2_corrida_unica_por_jornada",
    unique: true,
    partialFilterExpression: {
      registroDiarioId: {
        $type: "objectId"
      },
      analitoId: {
        $type: "objectId"
      }
    }
  }
);

// validar la identidad completa antes de persistir documentos
corridaControlSchema.pre("validate", function () {
    if (!tieneIdentidadEstadisticaCCI_V2(this) &&
        !(this.isNew && process.env.CCI_V2_ENABLED === "true")) return;
    try {
        if (this.controles?.length) {
            if (!this.registroDiarioId) throw new Error("Se requiere jornada para controles independientes.");
            validarIdentidadesPorNivel(this, this.niveles.map(n => n.nombre));
        } else validarIdentidadEstadisticaCCI_V2(this);
    } catch (error) {
        this.invalidate("claveEstadistica", error.message);
    }
});

// validar la coherencia del resumen diana sin modificar westgard
corridaControlSchema.pre("validate", function () {
  const r = this.resumenDiana;
  if (r == null) return;
  if (!this.controles?.length && (!this.claveEstadistica || !this.cicloEstadisticoId)) {
    this.invalidate("resumenDiana", "Se requiere identidad estadistica CCI V2.");
  }
  const cantidades = [r.totalMediciones, r.dentroRango, r.debajoRango, r.encimaRango];
  if (!cantidades.every(n => Number.isSafeInteger(n) && n >= 0) ||
      r.totalMediciones !== this.N || r.totalMediciones < 1 ||
      r.dentroRango + r.debajoRango + r.encimaRango !== r.totalMediciones) {
    this.invalidate("resumenDiana", "Los contadores DIANA no coinciden con la corrida.");
  }
  const esperado = r.debajoRango + r.encimaRango > 0 ? "fuera_rango" : "dentro_rango";
  if (r.estado !== esperado) this.invalidate("resumenDiana.estado", "Estado DIANA inconsistente.");
  if (!(r.fechaEvaluacion instanceof Date) || !Number.isFinite(r.fechaEvaluacion.getTime()) || r.fechaEvaluacion.getTime() > Date.now()) {
    this.invalidate("resumenDiana.fechaEvaluacion", "Fecha de evaluacion DIANA invalida.");
  }
});

require("../utils/protegerTrazabilidadDiana").protegerTrazabilidadDiana(corridaControlSchema, ["materialesPorNivel", "controles", "cicloEstadisticoId", "claveEstadistica", "departamentoId", "analitoId", "equipoId", "versionConfiguracion", "registroDiarioId", "lote", "prueba", "equipo", "resumenDiana", "evaluacionWestgardInicial", "fechaCorrida", "N", "niveles", "numeroNiveles", "medicionesPorNivel"]);

module.exports = mongoose.model("CorridaControl", corridaControlSchema);
