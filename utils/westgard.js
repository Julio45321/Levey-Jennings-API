const {
  calcularZScoreDecimal,
  compararLimiteZ,
} = require("./precisionEstadistica");

function evaluarWestgard({
  media,
  desviacionEstandar,
  resultados,
  corridaId = null,
}) {
  // validar la media objetivo
  if (typeof media !== "number" || !Number.isFinite(media)) {
    throw new Error("La media objetivo debe ser un número válido.");
  }

  // validar la desviación estándar objetivo
  if (
    typeof desviacionEstandar !== "number" ||
    !Number.isFinite(desviacionEstandar) ||
    desviacionEstandar <= 0
  ) {
    throw new Error("La desviación estándar debe ser mayor que cero.");
  }

  // validar las mediciones
  if (!Array.isArray(resultados) || resultados.length === 0) {
    throw new Error("Debes proporcionar mediciones para evaluar Westgard.");
  }

  // preparar el resultado de las reglas
  const alertas = [];

  // calcular la distancia de cada medición respecto a la media
  const medicionesEvaluadas = resultados.map((medicion, indice) => {
    if (
      !medicion ||
      typeof medicion.valor !== "number" ||
      !Number.isFinite(medicion.valor)
    ) {
      throw new Error(`La medición ${indice + 1} no es válida.`);
    }

    const zScore = calcularZScoreDecimal(
      medicion.valor,
      media,
      desviacionEstandar,
    ).toNumber();
    if (!Number.isFinite(zScore))
      throw new Error("Z-score fuera del rango numérico.");

    return {
      numero: indice + 1,
      fecha: medicion.fecha,
      valor: medicion.valor,
      zScore,
    };
  });

  // evaluar la regla 1-2s
  for (const medicion of medicionesEvaluadas) {
    if (
      compararLimiteZ(medicion.valor, media, desviacionEstandar, 2) >= 0 ||
      compararLimiteZ(medicion.valor, media, desviacionEstandar, -2) <= 0
    ) {
      alertas.push({
        regla: "1-2s",
        tipo: "advertencia",
        numeroMedicion: medicion.numero,
        fecha: medicion.fecha,
        valor: medicion.valor,
        zScore: medicion.zScore,
        mensaje: `La medición ${medicion.numero} supera el límite de ±2 DE.`,
      });
    }
  }

  // evaluar la regla 1-3s
  for (const medicion of medicionesEvaluadas) {
    if (
      compararLimiteZ(medicion.valor, media, desviacionEstandar, 3) >= 0 ||
      compararLimiteZ(medicion.valor, media, desviacionEstandar, -3) <= 0
    ) {
      alertas.push({
        regla: "1-3s",
        tipo: "rechazo",
        numeroMedicion: medicion.numero,
        fecha: medicion.fecha,
        valor: medicion.valor,
        zScore: medicion.zScore,
        tipoError: "aleatorio",
        mensaje: `La medición ${medicion.numero} supera el límite de ±3 DE.`,
      });
    }
  }

  // evaluar la regla 2-2s
  for (let i = 1; i < medicionesEvaluadas.length; i++) {
    // obtener dos mediciones consecutivas
    const anterior = medicionesEvaluadas[i - 1];
    const actual = medicionesEvaluadas[i];

    // comprobar si ambas superan +2 de
    const ambasSuperiores =
      compararLimiteZ(anterior.valor, media, desviacionEstandar, 2) >= 0 &&
      compararLimiteZ(actual.valor, media, desviacionEstandar, 2) >= 0;

    // comprobar si ambas superan -2 de
    const ambasInferiores =
      compararLimiteZ(anterior.valor, media, desviacionEstandar, -2) <= 0 &&
      compararLimiteZ(actual.valor, media, desviacionEstandar, -2) <= 0;

    // detectar la regla 2-2s
    if (ambasSuperiores || ambasInferiores) {
      alertas.push({
        regla: "2-2s",
        tipo: "rechazo",
        tipoError: "sistemático",
        mediciones: [
          {
            numero: anterior.numero,
            fecha: anterior.fecha,
            valor: anterior.valor,
            zScore: anterior.zScore,
          },
          {
            numero: actual.numero,
            fecha: actual.fecha,
            valor: actual.valor,
            zScore: actual.zScore,
          },
        ],
        mensaje:
          `Las mediciones ${anterior.numero} y ${actual.numero} ` +
          "superan consecutivamente el límite de ±2 DE " +
          "del mismo lado de la media.",
      });
    }
  }

  // devolver los resultados del análisis

  return {
    metodo: "Reglas de Westgard",
    corridaId,
    mediaObjetivo: media,
    desviacionEstandarObjetivo: desviacionEstandar,
    totalMediciones: medicionesEvaluadas.length,
    medicionesEvaluadas,
    alertas,

    estado: alertas.some((alerta) => alerta.tipo === "rechazo")
      ? "rechazo"
      : alertas.length > 0
        ? "advertencia"
        : "sin_alertas",
  };
}

function prepararCorridaWestgard({ corridaId, controles }) {
  // validar el identificador de la corrida.
  if (!corridaId) {
    throw new Error("Debes proporcionar el identificador de la corrida.");
  }

  // permitir uno, dos o tres niveles de control.
  if (
    !Array.isArray(controles) ||
    controles.length < 1 ||
    controles.length > 3
  ) {
    throw new Error("La corrida debe contener 1, 2 o 3 niveles de control.");
  }

  const medicionesNormalizadas = [];

  // evitar niveles duplicados.
  const nivelesRegistrados = new Set();

  // registrar la cantidad de mediciones de cada nivel
  const cantidadesPorNivel = [];

  for (const control of controles) {
    if (!control || typeof control !== "object") {
      throw new Error("Control inválido.");
    }

    const { nivelControl, media, desviacionEstandar, resultados } = control;

    // validar la identidad del nivel.
    if (typeof nivelControl !== "string" || !nivelControl.trim()) {
      throw new Error("Cada control debe tener un nivel identificado.");
    }

    const nombreNivel = nivelControl.trim();

    // evitar registrar dos veces el mismo nivel.
    if (nivelesRegistrados.has(nombreNivel)) {
      throw new Error(`El nivel ${nombreNivel} está duplicado.`);
    }

    nivelesRegistrados.add(nombreNivel);

    // validar los parámetros objetivo.
    if (
      !Number.isFinite(media) ||
      !Number.isFinite(desviacionEstandar) ||
      desviacionEstandar <= 0
    ) {
      throw new Error(`Parámetros inválidos para ${nombreNivel}.`);
    }

    // validar la cantidad de mediciones.
    if (
      !Array.isArray(resultados) ||
      resultados.length < 1 ||
      resultados.length > 2
    ) {
      throw new Error(`El nivel ${nombreNivel} debe tener 1 o 2 mediciones.`);
    }

    cantidadesPorNivel.push({ nivelControl: nombreNivel, cantidadMediciones: resultados.length });

    // normalizar cada medición.
    for (const medicion of resultados) {
      if (!medicion || !Number.isFinite(medicion.valor)) {
        throw new Error(`Medición inválida en ${nombreNivel}.`);
      }

      // calcular puntuación z.
      const zScore = calcularZScoreDecimal(
        medicion.valor,
        media,
        desviacionEstandar,
      ).toNumber();
      if (!Number.isFinite(zScore))
        throw new Error("Z-score fuera del rango numérico.");

      if (!Number.isFinite(zScore)) {
        throw new Error(`Puntuación Z inválida en ${nombreNivel}.`);
      }

      medicionesNormalizadas.push({
        corridaId,
        nivelControl: nombreNivel,
        fecha: medicion.fecha,
        valor: medicion.valor,
        mediaObjetivo: media,
        desviacionEstandarObjetivo: desviacionEstandar,
        zScore,
      });
    }
  }

  return {
    corridaId,
    totalNiveles: controles.length,
    cantidadesPorNivel,
    medicionesPorNivel: cantidadesPorNivel.every(nivel => nivel.cantidadMediciones === cantidadesPorNivel[0].cantidadMediciones)
      ? cantidadesPorNivel[0].cantidadMediciones : null,
    totalMediciones: medicionesNormalizadas.length,
    mediciones: medicionesNormalizadas,
  };
}

function evaluarReglaR4s(corrida) {
  // validar los datos de la corrida
  if (
    !corrida ||
    !corrida.corridaId ||
    !Array.isArray(corrida.mediciones) ||
    corrida.mediciones.length < 2
  ) {
    throw new Error(
      "La corrida debe contener al menos dos mediciones válidas.",
    );
  }

  const alertas = [];

  const mediciones = corrida.mediciones;

  // comprobar que todas pertenecen a la misma corrida
  for (const medicion of mediciones) {
    if (
      medicion.corridaId !== corrida.corridaId ||
      !Number.isFinite(medicion.zScore)
    ) {
      throw new Error(
        "Las mediciones deben pertenecer a la misma corrida y tener un Z-score válido.",
      );
    }
  }

  // comparar cada pareja de mediciones de la misma corrida
  for (let i = 0; i < mediciones.length - 1; i++) {
    for (let j = i + 1; j < mediciones.length; j++) {
      const primera = mediciones[i];
      const segunda = mediciones[j];

      const rangoDE = obtenerZDecimalWestgard(primera)
        .minus(obtenerZDecimalWestgard(segunda))
        .abs()
        .toNumber();

      // una medición debe estar en +2 de o más
      // y la otra en -2 de o menos
      const ladosOpuestos =
        (compararMedicionWestgard(primera, 2) >= 0 &&
          compararMedicionWestgard(segunda, -2) <= 0) ||
        (compararMedicionWestgard(primera, -2) <= 0 &&
          compararMedicionWestgard(segunda, 2) >= 0);

      // aplicar la regla r-4s
      if (ladosOpuestos) {
        alertas.push({
          regla: "R-4s",
          tipo: "rechazo",
          tipoError: "aleatorio",
          corridaId: corrida.corridaId,
          rangoDE,
          mediciones: [
            {
              nivelControl: primera.nivelControl,
              valor: primera.valor,
              zScore: primera.zScore,
            },
            {
              nivelControl: segunda.nivelControl,
              valor: segunda.valor,
              zScore: segunda.zScore,
            },
          ],
          mensaje:
            "Regla R-4s detectada: dos mediciones de la misma " +
            "corrida alcanzan o superan +2 DE y -2 DE, respectivamente, " +
            "en lados opuestos de sus medias (rango de al menos 4 DE).",
        });
      }
    }
  }

  return {
    metodo: "Regla R-4s de Westgard",
    corridaId: corrida.corridaId,
    totalMediciones: mediciones.length,
    alertas,
    estado: alertas.length > 0 ? "rechazo" : "sin_alertas_r4s",
  };
}

// los parámetros originales son la fuente de verdad. solo las llamadas
// antiguas sin ambos parámetros pueden utilizar un z-score ya calculado.
function compararMedicionWestgard(medicion, limite) {
  if (!medicion || !Number.isFinite(medicion.zScore)) {
    throw new Error("La medición debe tener un Z-score válido.");
  }
  if (
    !("mediaObjetivo" in medicion) &&
    !("desviacionEstandarObjetivo" in medicion)
  ) {
    return medicion.zScore < limite ? -1 : medicion.zScore > limite ? 1 : 0;
  }
  return compararLimiteZ(
    medicion.valor,
    medicion.mediaObjetivo,
    medicion.desviacionEstandarObjetivo,
    limite,
  );
}

function obtenerZDecimalWestgard(medicion) {
  if (
    !("mediaObjetivo" in medicion) &&
    !("desviacionEstandarObjetivo" in medicion)
  ) {
    return calcularZScoreDecimal(medicion.zScore, 0, 1);
  }
  return calcularZScoreDecimal(
    medicion.valor,
    medicion.mediaObjetivo,
    medicion.desviacionEstandarObjetivo,
  );
}

function evaluarCorridaWestgard(corrida) {
  // validar la corrida.
  if (!corrida || !corrida.corridaId || !Array.isArray(corrida.mediciones)) {
    throw new Error("Debes proporcionar una corrida válida.");
  }

  // identificar la configuración correspondiente.
  const configuracion = obtenerConfiguracionWestgard(
    corrida.totalNiveles,
    corrida.totalMediciones,
  );

  const mediciones = corrida.mediciones;

  if (mediciones.length !== corrida.totalMediciones) {
    throw new Error("El total de mediciones no coincide con la corrida.");
  }

  if (
    mediciones.some(
      (m) =>
        !m || m.corridaId !== corrida.corridaId || !Number.isFinite(m.zScore),
    )
  ) {
    throw new Error(
      "Las mediciones deben pertenecer a la misma corrida y tener Z-scores válidos.",
    );
  }

  // comprobar la composicion real antes de aplicar reglas a distribuciones mixtas
  if (corrida.totalMediciones !== corrida.totalNiveles &&
      corrida.totalMediciones !== corrida.totalNiveles * 2) {
    const cantidades = new Map();
    for (const m of mediciones) {
      if (typeof m.nivelControl !== "string" || !m.nivelControl.trim()) {
        throw new Error("Nivel de control invalido.");
      }
      cantidades.set(m.nivelControl, (cantidades.get(m.nivelControl) || 0) + 1);
    }
    if (cantidades.size !== corrida.totalNiveles ||
        [...cantidades.values()].some(n => ![1, 2].includes(n))) {
      throw new Error("Distribucion de mediciones invalida.");
    }
  }

  const alertas = [];

  const reglasEvaluadas = new Set();

  const reglasConfiguradas = [
    configuracion.advertencia,
    ...configuracion.reglas,
  ];

  // reglas individuales.
  reglasEvaluadas.add("1-2s");

  if (configuracion.reglas.includes("1-3s")) {
    reglasEvaluadas.add("1-3s");
  }

  for (const medicion of mediciones) {
    const z = medicion.zScore;

    const alcanzaLimite2DE =
      compararMedicionWestgard(medicion, 2) >= 0 ||
      compararMedicionWestgard(medicion, -2) <= 0;

    const alcanzaLimite3DE =
      compararMedicionWestgard(medicion, 3) >= 0 ||
      compararMedicionWestgard(medicion, -3) <= 0;

    // regla 1-2s: advertencia

if (alcanzaLimite2DE) {
    alertas.push({
        regla: "1-2s",
        tipo: "advertencia",
        nivelControl: medicion.nivelControl,
        fecha: medicion.fecha,
        valor: medicion.valor,
        zScore: z,
        mensaje: `Regla 1-2s detectada en ${medicion.nivelControl}. El resultado ${medicion.valor} alcanza o supera el límite de ±2 DE. Z-score: ${z}.`
    });
}

// regla 1-3s: rechazo

if (configuracion.reglas.includes("1-3s") && alcanzaLimite3DE) {
    alertas.push({
        regla: "1-3s",
        tipo: "rechazo",
        tipoError: "posible error aleatorio o sistemático",
        nivelControl: medicion.nivelControl,
        fecha: medicion.fecha,
        valor: medicion.valor,
        zScore: z,
        mensaje: `Regla 1-3s detectada en ${medicion.nivelControl}. El resultado ${medicion.valor} alcanza o supera el límite de ±3 DE. Z-score: ${z}.`
    });
}
  }

  // regla 2-2s dentro de la misma corrida.
  if (configuracion.reglas.includes("2-2s") && mediciones.length >= 2) {
    reglasEvaluadas.add("2-2s");

    for (let i = 0; i < mediciones.length - 1; i++) {
      const primera = mediciones[i];
      const segunda = mediciones[i + 1];

      const superiores =
        compararMedicionWestgard(primera, 2) >= 0 &&
        compararMedicionWestgard(segunda, 2) >= 0;

      const inferiores =
        compararMedicionWestgard(primera, -2) <= 0 &&
        compararMedicionWestgard(segunda, -2) <= 0;

      if (superiores || inferiores) {
        alertas.push({
          regla: "2-2s",
          tipo: "rechazo",
          tipoError: "sistemático",
          corridaId: corrida.corridaId,
          mediciones: [primera, segunda],
          mensaje: "Regla 2-2s detectada.",
        });
      }
    }
  }

  // regla 2de3-2s.
  if (configuracion.reglas.includes("2de3-2s") && mediciones.length >= 3) {
    const resultado = evaluarRegla2de3_2s(mediciones);

    alertas.push(...resultado.alertas);

    reglasEvaluadas.add("2de3-2s");
  }

  // regla r-4s dentro de la misma corrida.
  if (configuracion.reglas.includes("R-4s") && mediciones.length >= 2) {
    const resultado = evaluarReglaR4s(corrida);

    alertas.push(...resultado.alertas);

    reglasEvaluadas.add("R-4s");
  }

  // identificar reglas no evaluadas en esta etapa.
  const reglasNoEvaluadas = reglasConfiguradas.filter(
    (regla) => !reglasEvaluadas.has(regla),
  );

  // determinar el resultado de la evaluación parcial.
  const estado = alertas.some((a) => a.tipo === "rechazo")
    ? "rechazo"
    : alertas.length > 0
      ? "advertencia"
      : "sin_alertas";

  return {
    metodo: "Evaluación de Westgard por corrida",

    corridaId: corrida.corridaId,

    totalNiveles: corrida.totalNiveles,

    totalMediciones: corrida.totalMediciones,

    reglasConfiguradas,

    reglasEvaluadas: [...reglasEvaluadas],

    reglasNoEvaluadas,

    medicionesEvaluadas: mediciones,

    alertas,

    estado,

    requiereEvaluacionHistorica: true,

    evaluacionCompleta: false,
  };
}

function obtenerSecuenciasWestgard(mediciones) {
  if (!Array.isArray(mediciones)) {
    throw new Error("Las mediciones deben ser un arreglo.");
  }

  const secuencias = [];
  let secuenciaActual = [];

  for (const medicion of mediciones) {
    if (
      typeof medicion.zScore !== "number" ||
      !Number.isFinite(medicion.zScore)
    ) {
      throw new Error("Todas las mediciones deben tener un zScore válido.");
    }

    const lado =
      compararMedicionWestgard(medicion, 0) > 0
        ? "superior"
        : compararMedicionWestgard(medicion, 0) < 0
          ? "inferior"
          : "media";

    if (lado === "media") {
      if (secuenciaActual.length > 0) {
        secuencias.push(secuenciaActual);
      }

      secuenciaActual = [];
      continue;
    }

    if (secuenciaActual.length === 0) {
      secuenciaActual.push(medicion);
      continue;
    }

    const ultimo = secuenciaActual[secuenciaActual.length - 1];

    const mismoLado =
      (compararMedicionWestgard(ultimo, 0) > 0 &&
        compararMedicionWestgard(medicion, 0) > 0) ||
      (compararMedicionWestgard(ultimo, 0) < 0 &&
        compararMedicionWestgard(medicion, 0) < 0);

    if (mismoLado) {
      secuenciaActual.push(medicion);
    } else {
      secuencias.push(secuenciaActual);
      secuenciaActual = [medicion];
    }
  }

  if (secuenciaActual.length > 0) {
    secuencias.push(secuenciaActual);
  }

  return secuencias;
}

function evaluarRegla22sHistorica(mediciones, corridaIdActual) {
  if (!Array.isArray(mediciones)) {
    throw new Error("Las mediciones deben ser un arreglo.");
  }

  if (!corridaIdActual) {
    throw new Error(
      "Debes proporcionar el identificador de la corrida actual.",
    );
  }

  const alertas = [];

  // obtener secuencias del mismo lado de la media.
  const secuencias = obtenerSecuenciasWestgard(mediciones);

  for (const secuencia of secuencias) {
    for (let i = 0; i < secuencia.length - 1; i++) {
      const primera = secuencia[i];
      const segunda = secuencia[i + 1];

      // verificar los identificadores.
      if (!primera.corridaId || !segunda.corridaId) {
        continue;
      }

      // ambas mediciones deben ser del mismo nivel.
      if (
        !primera.nivelControl ||
        primera.nivelControl !== segunda.nivelControl
      ) {
        continue;
      }

      // deben pertenecer a corridas diferentes.
      if (String(primera.corridaId) === String(segunda.corridaId)) {
        continue;
      }

      // la segunda medición debe pertenecer
      // a la corrida que estamos evaluando.
      if (String(segunda.corridaId) !== String(corridaIdActual)) {
        continue;
      }

      // dos resultados superiores a +2 de.
      const superiores =
        compararMedicionWestgard(primera, 2) >= 0 &&
        compararMedicionWestgard(segunda, 2) >= 0;

      // dos resultados inferiores a -2 de.
      const inferiores =
        compararMedicionWestgard(primera, -2) <= 0 &&
        compararMedicionWestgard(segunda, -2) <= 0;

      if (superiores || inferiores) {
        alertas.push({
          regla: "2-2s",
          tipo: "rechazo",
          tipoError: "sistemático",
          alcance: "historico",
          corridaId: corridaIdActual,
          nivelControl: segunda.nivelControl,
          lado: superiores ? "superior" : "inferior",
          mediciones: [primera, segunda],
          mensaje:
            "Regla histórica 2-2s detectada entre corridas consecutivas.",
        });
      }
    }
  }

  return {
    regla: "2-2s",
    alcance: "historico",
    corridaId: corridaIdActual,
    detectada: alertas.length > 0,
    alertas,
  };
}

function evaluarRegla41s(mediciones) {
  if (!Array.isArray(mediciones)) {
    throw new Error("Las mediciones deben ser un arreglo.");
  }

  const alertas = [];

  // obtener secuencias del mismo lado de la media
  const secuencias = obtenerSecuenciasWestgard(mediciones);

  for (const secuencia of secuencias) {
    if (secuencia.length < 4) {
      continue;
    }

    // evaluar ventanas consecutivas de 4 mediciones
    for (let i = 0; i <= secuencia.length - 4; i++) {
      const grupo = secuencia.slice(i, i + 4);

      const cuatroSuperiores = grupo.every(
        (medicion) => compararMedicionWestgard(medicion, 1) >= 0,
      );

      const cuatroInferiores = grupo.every(
        (medicion) => compararMedicionWestgard(medicion, -1) <= 0,
      );

      if (cuatroSuperiores || cuatroInferiores) {
        alertas.push({
          regla: "4-1s",
          tipo: "rechazo",
          tipoError: "sistemático",
          mediciones: grupo.map((medicion) => ({
            nivelControl: medicion.nivelControl ?? null,
            fecha: medicion.fecha ?? null,
            valor: medicion.valor,
            zScore: medicion.zScore,
          })),
          mensaje:
            "Regla 4-1s detectada: cuatro mediciones " +
            "consecutivas alcanzan o superan 1 DE " +
            "del mismo lado de la media.",
        });
      }
    }
  }

  return {
    metodo: "Regla 4-1s de Westgard",
    totalMediciones: mediciones.length,
    alertas,
    estado: alertas.length > 0 ? "rechazo" : "sin_alertas_41s",
  };
}

function evaluarRegla10x(mediciones) {
  if (!Array.isArray(mediciones)) {
    throw new Error("Las mediciones deben ser un arreglo.");
  }

  const alertas = [];

  // obtener secuencias del mismo lado de la media
  const secuencias = obtenerSecuenciasWestgard(mediciones);

  for (const secuencia of secuencias) {
    if (secuencia.length < 10) {
      continue;
    }

    // evaluar ventanas consecutivas de 10 mediciones
    for (let i = 0; i <= secuencia.length - 10; i++) {
      const grupo = secuencia.slice(i, i + 10);

      const diezSuperiores = grupo.every(
        (medicion) => compararMedicionWestgard(medicion, 0) > 0,
      );

      const diezInferiores = grupo.every(
        (medicion) => compararMedicionWestgard(medicion, 0) < 0,
      );

      if (diezSuperiores || diezInferiores) {
        alertas.push({
          regla: "10x",
          tipo: "rechazo",
          tipoError: "sistemático",
          mediciones: grupo.map((medicion) => ({
            nivelControl: medicion.nivelControl ?? null,
            fecha: medicion.fecha ?? null,
            valor: medicion.valor,
            zScore: medicion.zScore,
          })),
          mensaje:
            "Regla 10x detectada: diez mediciones " +
            "consecutivas se encuentran del mismo " +
            "lado de la media.",
        });
      }
    }
  }

  return {
    metodo: "Regla 10x de Westgard",
    totalMediciones: mediciones.length,
    alertas,
    estado: alertas.length > 0 ? "rechazo" : "sin_alertas_10x",
  };
}

function prepararHistorialWestgard(mediciones) {
  if (!Array.isArray(mediciones)) {
    throw new Error("El historial debe ser un arreglo.");
  }

  const historial = mediciones.map((medicion, indice) => {
    if (
      typeof medicion.zScore !== "number" ||
      !Number.isFinite(medicion.zScore)
    ) {
      throw new Error(`La medición ${indice + 1} tiene un zScore inválido.`);
    }

    const fecha = new Date(medicion.fecha);

    if (Number.isNaN(fecha.getTime())) {
      throw new Error(`La medición ${indice + 1} tiene una fecha inválida.`);
    }

    return {
      ...medicion,
      fecha: fecha.toISOString(),
    };
  });

  // ordenar cronológicamente sin modificar el arreglo original
  historial.sort((a, b) => {
    return new Date(a.fecha) - new Date(b.fecha);
  });

  return {
    totalMediciones: historial.length,
    mediciones: historial,
  };
}

function evaluarHistorialWestgard(mediciones) {
  // validar y ordenar las mediciones
  const historial = prepararHistorialWestgard(mediciones);

  // evaluar la regla 4-1s
  const resultado41s = evaluarRegla41s(historial.mediciones);

  // evaluar la regla 10x
  const resultado10x = evaluarRegla10x(historial.mediciones);

  // reunir las alertas de ambas reglas
  const alertas = [...resultado41s.alertas, ...resultado10x.alertas];

  // determinar el estado general
  const estado = alertas.some((alerta) => alerta.tipo === "rechazo")
    ? "rechazo"
    : "sin_alertas";

  return {
    metodo: "Evaluación histórica de Westgard",
    totalMediciones: historial.totalMediciones,
    medicionesEvaluadas: historial.mediciones,
    reglasEvaluadas: ["4-1s", "10x"],
    alertas,
    estado,
  };
}

function evaluarRegla31s(mediciones) {
  const alertas = [];

  for (let i = 0; i <= mediciones.length - 3; i++) {
    const grupo = mediciones.slice(i, i + 3);

    const positivos = grupo.every(
      (medicion) => compararMedicionWestgard(medicion, 1) >= 0,
    );

    const negativos = grupo.every(
      (medicion) => compararMedicionWestgard(medicion, -1) <= 0,
    );

    if (positivos || negativos) {
      alertas.push({
        regla: "3-1s",
        tipo: "rechazo",
        tipoError: "sistemático",
        mediciones: grupo,
        mensaje:
          "Regla 3-1s detectada: tres mediciones consecutivas alcanzan o superan 1 DE del mismo lado de la media.",
      });
    }
  }

  return {
    metodo: "Regla 3-1s de Westgard",
    totalMediciones: mediciones.length,
    alertas,
    estado: alertas.length > 0 ? "rechazo" : "sin_alertas_31s",
  };
}

function evaluarRegla2de3_2s(mediciones) {
  const alertas = [];

  for (let i = 0; i <= mediciones.length - 3; i++) {
    const grupo = mediciones.slice(i, i + 3);

    const positivos = grupo.filter(
      (medicion) => compararMedicionWestgard(medicion, 2) >= 0,
    );

    const negativos = grupo.filter(
      (medicion) => compararMedicionWestgard(medicion, -2) <= 0,
    );

    if (positivos.length >= 2 || negativos.length >= 2) {
      const lado = positivos.length >= 2 ? "superior" : "inferior";

      alertas.push({
        regla: "2de3-2s",
        tipo: "rechazo",
        tipoError: "sistemático",
        lado,
        mediciones: grupo,
        mensaje:
          "Regla 2de3-2s detectada: al menos dos de tres mediciones consecutivas alcanzan o superan 2 DE del mismo lado de la media.",
      });
    }
  }

  return {
    metodo: "Regla 2de3-2s de Westgard",
    totalMediciones: mediciones.length,
    alertas,
    estado: alertas.length > 0 ? "rechazo" : "sin_alertas_2de3_2s",
  };
}

function obtenerConfiguracionWestgard(totalNiveles, totalMediciones) {
  const configuraciones = {
    // un nivel y una medición
    "1-1": ["1-3s", "2-2s", "4-1s", "10x"],

    // un nivel y dos mediciones
    "1-2": ["1-3s", "2-2s", "R-4s", "4-1s", "10x"],

    // dos niveles y una medición por nivel
    "2-2": ["1-3s", "2-2s", "R-4s", "4-1s", "10x"],

    // dos niveles con tres mediciones reales
    "2-3": ["1-3s", "2-2s", "R-4s", "4-1s", "10x"],

    // dos niveles y dos mediciones por nivel
    "2-4": ["1-3s", "2-2s", "R-4s", "4-1s", "10x"],

    // tres niveles y una medición por nivel
    "3-3": ["1-3s", "2de3-2s", "R-4s", "3-1s", "12x"],

    // tres niveles con cuatro o cinco mediciones reales
    "3-4": ["1-3s", "2de3-2s", "R-4s", "3-1s", "12x"],
    "3-5": ["1-3s", "2de3-2s", "R-4s", "3-1s", "12x"],

    // tres niveles y dos mediciones por nivel
    "3-6": ["1-3s", "2de3-2s", "R-4s", "3-1s", "12x"],
  };

  const clave = `${totalNiveles}-${totalMediciones}`;

  if (!configuraciones[clave]) {
    throw new Error("Configuración de Westgard no admitida.");
  }

  return {
    totalNiveles,
    totalMediciones,
    reglas: configuraciones[clave],
    advertencia: "1-2s",
  };
}

function obtenerConfiguracionDiariaWestgard(totalNiveles, totalMediciones) {
  // permitir uno, dos o tres niveles.
  if (![1, 2, 3].includes(totalNiveles)) {
    throw new Error("El control diario debe contener 1, 2 o 3 niveles.");
  }

  // admitir una o dos mediciones reales por nivel
  if (!Number.isInteger(totalMediciones) || totalMediciones < totalNiveles || totalMediciones > totalNiveles * 2) {
    throw new Error("Configuración diaria no admitida.");
  }

  // reutilizar las configuraciones existentes.
  const configuracion = obtenerConfiguracionWestgard(
    totalNiveles,
    totalMediciones,
  );

  return {
    ...configuracion,
    medicionesPorNivel: totalMediciones === totalNiveles || totalMediciones === totalNiveles * 2
      ? totalMediciones / totalNiveles : null,
    modalidad: "control_diario",
  };
}

function evaluarRegla12x(mediciones) {
  const alertas = [];

  for (let i = 0; i <= mediciones.length - 12; i++) {
    const grupo = mediciones.slice(i, i + 12);

    const positivos = grupo.every(
      (medicion) => compararMedicionWestgard(medicion, 0) > 0,
    );

    const negativos = grupo.every(
      (medicion) => compararMedicionWestgard(medicion, 0) < 0,
    );

    if (positivos || negativos) {
      alertas.push({
        regla: "12x",
        tipo: "rechazo",
        tipoError: "sistemático",
        mediciones: grupo,
        mensaje:
          "Regla 12x detectada: doce mediciones consecutivas se encuentran del mismo lado de la media.",
      });
    }
  }

  return {
    metodo: "Regla 12x de Westgard",
    totalMediciones: mediciones.length,
    alertas,
    estado: alertas.length > 0 ? "rechazo" : "sin_alertas_12x",
  };
}

function obtenerReglasHistoricasWestgard(totalNiveles, totalMediciones) {
  // obtener la configuración correspondiente.
  const configuracion = obtenerConfiguracionWestgard(
    totalNiveles,
    totalMediciones,
  );

  // reglas que pueden requerir mediciones históricas.
  const reglasHistoricasDisponibles = ["2-2s", "4-1s", "10x", "3-1s", "12x"];

  // seleccionar las reglas históricas correspondientes
  // a la configuración de la corrida.
  const reglas = configuracion.reglas.filter((regla) =>
    reglasHistoricasDisponibles.includes(regla),
  );

  return {
    totalNiveles,
    totalMediciones,
    reglasHistoricas: reglas,
  };
}

function validarOrdenCronologicoWestgard(mediciones) {
  // validar que exista un historial.
  if (!Array.isArray(mediciones) || mediciones.length === 0) {
    throw new Error(
      "Debes proporcionar mediciones para validar el orden cronológico.",
    );
  }

  let fechaAnterior = null;
  let medicionAnterior = null;

  for (const medicion of mediciones) {
    // validar que exista una fecha.
    if (
      !medicion ||
      (typeof medicion.fecha !== "string" && !(medicion.fecha instanceof Date))
    ) {
      throw new Error("Todas las mediciones deben tener una fecha válida.");
    }

    const fecha = new Date(medicion.fecha);

    // validar que la fecha pueda interpretarse.
    if (!Number.isFinite(fecha.getTime())) {
      throw new Error("Todas las mediciones deben tener una fecha válida.");
    }

    // obtener únicamente la fecha del registro.
    const fechaActual = fecha.toISOString().slice(0, 10);

    // evitar fechas de calendario inexistentes.
    if (
      typeof medicion.fecha === "string" &&
      medicion.fecha.slice(0, 10) !== fechaActual
    ) {
      throw new Error("La fecha de la medición no es válida.");
    }

    // validar el orden cronológico.
    if (fechaAnterior !== null && fechaActual < fechaAnterior) {
      throw new Error(
        "Las mediciones deben estar en orden cronológico ascendente.",
      );
    }

    // permitir dos mediciones ordenadas de un mismo nivel y corrida.
    if (fechaActual === fechaAnterior) {
      if (!medicion.corridaId || !medicionAnterior.corridaId ||
          String(medicion.corridaId) !== String(medicionAnterior.corridaId) ||
          !medicion.nivelControl || medicion.nivelControl !== medicionAnterior.nivelControl ||
          medicionAnterior.numeroMedicion !== 1 || medicion.numeroMedicion !== 2 ||
          !Number.isInteger(medicionAnterior.ordenAnalitico) ||
          !Number.isInteger(medicion.ordenAnalitico) ||
          medicionAnterior.ordenAnalitico < 1 || medicion.ordenAnalitico > 6 ||
          medicion.ordenAnalitico <= medicionAnterior.ordenAnalitico) {
        throw new Error(
          "Existe más de una medición del mismo conjunto de control en la misma fecha sin un orden analítico válido.",
        );
      }
    }

    medicionAnterior = medicion;
    fechaAnterior = fechaActual;
  }

  return true;
}

function validarIdentidadHistorialWestgard(mediciones) {
  // validar el historial recibido.
  if (!Array.isArray(mediciones) || mediciones.length === 0) {
    throw new Error("Debes proporcionar las mediciones del historial.");
  }

  // campos obligatorios para identificar
  // cada conjunto de control.
  const camposObligatorios = [
    "prueba",
    "nivelControl",
    "lote",
    "equipo",
    "versionParametros",
  ];

  // validar los campos de todas las mediciones.
  for (const medicion of mediciones) {
    for (const campo of camposObligatorios) {
      if (
        !medicion ||
        typeof medicion[campo] !== "string" ||
        !medicion[campo].trim()
      ) {
        throw new Error(
          `Todas las mediciones deben proporcionar un valor válido para ${campo}.`,
        );
      }
    }
  }

  // obtener el analito y equipo de referencia.
  const prueba = mediciones[0].prueba;
  const equipo = mediciones[0].equipo;

  const conjuntosPorNivel = new Map();

  for (const medicion of mediciones) {
    // evitar mezclar diferentes analitos.
    if (medicion.prueba !== prueba) {
      throw new Error(
        "No se pueden mezclar mediciones de diferentes analitos.",
      );
    }

    // evitar mezclar diferentes equipos.
    if (medicion.equipo !== equipo) {
      throw new Error("No se pueden mezclar mediciones de diferentes equipos.");
    }

    const nivelControl = medicion.nivelControl;

    // registrar el conjunto de referencia
    // correspondiente a cada nivel.
    if (!conjuntosPorNivel.has(nivelControl)) {
      conjuntosPorNivel.set(nivelControl, {
        prueba,
        nivelControl,
        lote: medicion.lote,
        equipo,
        versionParametros: medicion.versionParametros,
      });

      continue;
    }

    const conjunto = conjuntosPorNivel.get(nivelControl);

    // validar el lote dentro del mismo nivel.
    if (medicion.lote !== conjunto.lote) {
      throw new Error(
        `No se pueden mezclar diferentes lotes en ${nivelControl}.`,
      );
    }

    // validar la versión de parámetros
    // dentro del mismo nivel.
    if (medicion.versionParametros !== conjunto.versionParametros) {
      throw new Error(
        `No se pueden mezclar diferentes versiones de parámetros en ${nivelControl}.`,
      );
    }
  }

  return {
    prueba,
    equipo,
    totalNiveles: conjuntosPorNivel.size,
    conjuntosControl: Array.from(conjuntosPorNivel.values()),
  };
}

function agruparHistorialWestgardPorNivel(mediciones) {
  // validar el historial recibido.
  if (!Array.isArray(mediciones) || mediciones.length === 0) {
    throw new Error("Debes proporcionar las mediciones del historial.");
  }

  const grupos = new Map();

  // recorrer todas las mediciones.
  for (const medicion of mediciones) {
    if (
      !medicion ||
      typeof medicion.nivelControl !== "string" ||
      !medicion.nivelControl.trim() ||
      !medicion.corridaId ||
      !Number.isFinite(medicion.zScore)
    ) {
      throw new Error(
        "Todas las mediciones deben tener un nivel, una corrida y un Z-score válido.",
      );
    }

    const nivelControl = medicion.nivelControl;

    // crear el grupo si todavía no existe.
    if (!grupos.has(nivelControl)) {
      grupos.set(nivelControl, []);
    }

    // agregar la medición al nivel correspondiente.
    grupos.get(nivelControl).push(medicion);
  }

  const historialPorNivel = [];

  // validar el orden cronológico de cada nivel.
  for (const [nivelControl, medicionesNivel] of grupos) {
    validarOrdenCronologicoWestgard(medicionesNivel);

    historialPorNivel.push({
      nivelControl,
      totalMediciones: medicionesNivel.length,
      mediciones: medicionesNivel,
    });
  }

  return historialPorNivel;
}

function validarIdentificadoresCorridasWestgard(mediciones) {
  if (!Array.isArray(mediciones) || mediciones.length === 0) {
    throw new Error(
      "Debes proporcionar mediciones para validar los identificadores de corridas.",
    );
  }

  // almacenar las corridas identificadas.
  const corridas = new Map();

  for (const medicion of mediciones) {
    // validar la existencia del identificador.
    if (!medicion || !medicion.corridaId) {
      throw new Error(
        "Todas las mediciones deben tener un identificador de corrida válido.",
      );
    }

    const corridaId = String(medicion.corridaId);

    if (!corridaId.trim()) {
      throw new Error(
        "Todas las mediciones deben tener un identificador de corrida válido.",
      );
    }

    // validar el tipo de fecha.
    if (
      typeof medicion.fecha !== "string" &&
      !(medicion.fecha instanceof Date)
    ) {
      throw new Error(`La corrida ${corridaId} contiene una fecha inválida.`);
    }

    const fecha = new Date(medicion.fecha);

    if (!Number.isFinite(fecha.getTime())) {
      throw new Error(`La corrida ${corridaId} contiene una fecha inválida.`);
    }

    const fechaCorrida = fecha.toISOString().slice(0, 10);

    // registrar una corrida nueva.
    if (!corridas.has(corridaId)) {
      corridas.set(corridaId, {
        corridaId,

        fechaCorrida,

        totalMediciones: 0,

        niveles: new Set(),
      });
    }

    const corrida = corridas.get(corridaId);

    // comprobar que el identificador
    // corresponda a una sola fecha.
    if (corrida.fechaCorrida !== fechaCorrida) {
      throw new Error(
        `La corrida ${corridaId} contiene mediciones de diferentes fechas.`,
      );
    }

    // validar el nivel de control.
    if (
      typeof medicion.nivelControl !== "string" ||
      !medicion.nivelControl.trim()
    ) {
      throw new Error(
        `La corrida ${corridaId} contiene un nivel de control inválido.`,
      );
    }

    // registrar el nivel y la medición.
    corrida.niveles.add(medicion.nivelControl);

    corrida.totalMediciones++;
  }

  // preparar el resumen de corridas.
  const corridasValidadas = Array.from(corridas.values()).map((corrida) => ({
    corridaId: corrida.corridaId,

    fechaCorrida: corrida.fechaCorrida,

    totalMediciones: corrida.totalMediciones,

    totalNiveles: corrida.niveles.size,

    niveles: Array.from(corrida.niveles),
  }));

  // ordenar cronológicamente.
  corridasValidadas.sort((a, b) =>
    a.fechaCorrida.localeCompare(b.fechaCorrida),
  );

  // identificar fechas que contienen
  // más de una corrida independiente.
  const corridasPorFecha = new Map();

  for (const corrida of corridasValidadas) {
    const cantidad = corridasPorFecha.get(corrida.fechaCorrida) || 0;

    corridasPorFecha.set(corrida.fechaCorrida, cantidad + 1);
  }

  const fechasConMultiplesCorridas = Array.from(corridasPorFecha.entries())
    .filter(([fecha, cantidad]) => cantidad > 1)
    .map(([fecha]) => fecha);

  return {
    metodo: "Validación de identificadores de corridas de Westgard",

    totalMediciones: mediciones.length,

    totalCorridas: corridasValidadas.length,

    corridas: corridasValidadas,

    fechasConMultiplesCorridas,

    ordenEntreCorridasDeterminado: fechasConMultiplesCorridas.length === 0,

    identificadoresValidados: true,
  };
}

function prepararHistorialMultinivelWestgard(mediciones) {
  // validar la identidad de los conjuntos de control.
  const identidad = validarIdentidadHistorialWestgard(mediciones);

  // validar los parámetros estadísticos y z-score.
  const validacionEstadistica =
    validarParametrosEstadisticosWestgard(mediciones);

  // agrupar las mediciones por nivel
  // y validar su orden cronológico.
  const historialPorNivel = agruparHistorialWestgardPorNivel(mediciones);

  // validar la cantidad de niveles.
  if (![1, 2, 3].includes(identidad.totalNiveles)) {
    throw new Error(
      "El historial debe contener entre 1 y 3 niveles de control.",
    );
  }

  // nuevo:
  // validar la consistencia de los identificadores
  // de todas las corridas históricas.
  const validacionCorridas = validarIdentificadoresCorridasWestgard(mediciones);

  // validar que exista una sola corrida
  // diaria para el mismo analito y equipo.
  if (validacionCorridas.fechasConMultiplesCorridas.length > 0) {
    const fechas = validacionCorridas.fechasConMultiplesCorridas.join(", ");

    throw new Error(
      `Solo se permite una corrida diaria por analito y equipo. ` +
        `Se encontraron múltiples corridas de ${identidad.prueba} ` +
        `en las siguientes fechas: ${fechas}.`,
    );
  }

  // preparar el historial de cada nivel.
  const niveles = historialPorNivel.map((grupo) => {
    const conjuntoControl = identidad.conjuntosControl.find(
      (conjunto) => conjunto.nivelControl === grupo.nivelControl,
    );

    if (!conjuntoControl) {
      throw new Error(
        `No se encontró el conjunto de control para ${grupo.nivelControl}.`,
      );
    }

    // obtener los parámetros estadísticos
    // correspondientes al nivel.
    const parametrosObjetivo = validacionEstadistica.parametrosPorNivel.find(
      (parametro) => parametro.nivelControl === grupo.nivelControl,
    );

    if (!parametrosObjetivo) {
      throw new Error(
        `No se encontraron los parámetros objetivo para ${grupo.nivelControl}.`,
      );
    }

    return {
      nivelControl: grupo.nivelControl,

      conjuntoControl,

      parametrosObjetivo,

      totalMediciones: grupo.totalMediciones,

      fechaInicial: grupo.mediciones[0].fecha,

      fechaFinal: grupo.mediciones[grupo.mediciones.length - 1].fecha,

      mediciones: grupo.mediciones,
    };
  });

  return {
    metodo: "Preparación histórica multinivel de Westgard",

    prueba: identidad.prueba,

    equipo: identidad.equipo,

    totalNivelesHistoricos: identidad.totalNiveles,

    totalMedicionesHistoricas: mediciones.length,

    // nuevo:
    // cantidad de corridas históricas.
    totalCorridasHistoricas: validacionCorridas.totalCorridas,

    conjuntosControl: identidad.conjuntosControl,

    validacionEstadistica,

    // nuevo:
    // resultado completo de la validación
    // de identificadores.
    validacionCorridas,

    // nuevo:
    // fechas con diferentes corridas.
    fechasConMultiplesCorridas: validacionCorridas.fechasConMultiplesCorridas,

    // nuevo:
    // indicar si conocemos el orden
    // cronológico entre las corridas.
    ordenEntreCorridasDeterminado:
      validacionCorridas.ordenEntreCorridasDeterminado,

    niveles,

    parametrosValidados: validacionEstadistica.parametrosValidados,

    // nuevo:
    identificadoresValidados: validacionCorridas.identificadoresValidados,

    historialValidado: true,
  };
}

function validarCorridaActualWestgard({
  totalNiveles,
  totalMediciones,
  mediciones,
  corridaIdActual,
}) {
  // validar el identificador de la corrida actual.
  if (!corridaIdActual) {
    throw new Error(
      "Debes proporcionar el identificador de la corrida actual.",
    );
  }

  // obtener la configuración diaria correspondiente.
  const configuracion = obtenerConfiguracionDiariaWestgard(
    totalNiveles,
    totalMediciones,
  );

  // preparar y validar el historial multinivel.
  const historial = prepararHistorialMultinivelWestgard(mediciones);

  // identificar las mediciones de la corrida actual.
  const medicionesActuales = mediciones.filter(
    (medicion) => String(medicion.corridaId) === String(corridaIdActual),
  );

  // verificar que exista la corrida actual.
  if (medicionesActuales.length === 0) {
    throw new Error("No se encontraron mediciones de la corrida actual.");
  }

  // validar la cantidad de mediciones.
  if (medicionesActuales.length !== totalMediciones) {
    throw new Error(
      "Las mediciones de la corrida actual no coinciden con la configuración.",
    );
  }

  // identificar los niveles de la corrida actual.
  const nivelesActuales = [
    ...new Set(medicionesActuales.map((medicion) => medicion.nivelControl)),
  ];

  // validar la cantidad de niveles.
  if (nivelesActuales.length !== totalNiveles) {
    throw new Error(
      "Los niveles de la corrida actual no coinciden con la configuración.",
    );
  }

  // comprobar la distribucion real y los numeros de medicion
  for (const nivel of nivelesActuales) {
    const grupo = medicionesActuales.filter(m => m.nivelControl === nivel);
    const esperadas = grupo.length;
    const numeros = grupo.map(m => m.numeroMedicion ?? (esperadas === 1 ? 1 : null));
    if (![1, 2].includes(esperadas) ||
        numeros.some(n => !Number.isInteger(n) || n < 1 || n > esperadas) ||
        new Set(numeros).size !== esperadas) {
      throw new Error(`Distribucion de mediciones invalida para ${nivel}.`);
    }
  }

  // obtener la fecha de la corrida actual.
  const fechaCorrida = new Date(medicionesActuales[0].fecha)
    .toISOString()
    .slice(0, 10);

  // todas las mediciones actuales deben
  // pertenecer a la misma fecha.
  const fechasDiferentes = medicionesActuales.some(
    (medicion) =>
      new Date(medicion.fecha).toISOString().slice(0, 10) !== fechaCorrida,
  );

  if (fechasDiferentes) {
    throw new Error(
      "Todas las mediciones de la corrida actual deben pertenecer a la misma fecha.",
    );
  }

  // separar las mediciones anteriores.
  const medicionesAnteriores = mediciones.filter(
    (medicion) => String(medicion.corridaId) !== String(corridaIdActual),
  );

  // evitar utilizar mediciones futuras o de
  // otras corridas de la misma fecha.
  const historialInvalido = medicionesAnteriores.some(
    (medicion) =>
      new Date(medicion.fecha).toISOString().slice(0, 10) >= fechaCorrida,
  );

  if (historialInvalido) {
    throw new Error(
      "El historial contiene mediciones de otras corridas en la fecha actual o en fechas posteriores.",
    );
  }

  return {
    metodo: "Validación de corrida actual de Westgard",
    corridaId: corridaIdActual,
    fechaCorrida,
    prueba: historial.prueba,
    equipo: historial.equipo,
    configuracion,
    totalNiveles,
    totalMediciones,
    nivelesActuales,
    medicionesActuales,
    medicionesAnteriores,
    totalMedicionesAnteriores: medicionesAnteriores.length,
    historialPorNivel: historial.niveles,
    corridaValidada: true,
  };
}

function obtenerReglasHistoricasPorNivelWestgard(
  totalNiveles,
  totalMediciones,
) {
  // obtener la configuración de la corrida actual.
  const configuracion = obtenerConfiguracionDiariaWestgard(
    totalNiveles,
    totalMediciones,
  );

  // definir las reglas que pueden evaluarse
  // históricamente dentro de un mismo nivel.
  const reglasHistoricasDisponibles = ["2-2s", "4-1s", "10x", "3-1s", "12x"];

  // definir las mediciones necesarias
  // para evaluar cada regla.
  const medicionesRequeridas = {
    "2-2s": 2,
    "4-1s": 4,
    "10x": 10,
    "3-1s": 3,
    "12x": 12,
  };

  // seleccionar las reglas correspondientes
  // a la configuración de la corrida actual.
  const reglasHistoricas = configuracion.reglas.filter((regla) =>
    reglasHistoricasDisponibles.includes(regla),
  );

  // preparar el detalle de cada regla.
  const detalleReglas = reglasHistoricas.map((regla) => ({
    regla,
    medicionesRequeridas: medicionesRequeridas[regla],
    alcance: "historico_por_nivel",
  }));

  return {
    metodo: "Configuración histórica por nivel de Westgard",
    totalNiveles,
    totalMediciones,
    medicionesPorNivel: configuracion.medicionesPorNivel,
    reglasHistoricas,
    detalleReglas,
  };
}

function evaluarHistorialPorNivelWestgard({
  totalNiveles,
  totalMediciones,
  mediciones,
  corridaIdActual,
}) {
  // validar la corrida actual y su historial.
  const corrida = validarCorridaActualWestgard({
    totalNiveles,
    totalMediciones,
    mediciones,
    corridaIdActual,
  });

  // obtener las reglas históricas correspondientes
  // a la configuración de la corrida actual.
  const configuracion = obtenerReglasHistoricasPorNivelWestgard(
    totalNiveles,
    totalMediciones,
  );

  // asociar cada regla con su función estadística.
  const funciones = {
    "2-2s": evaluarRegla22sHistorica,
    "4-1s": evaluarRegla41s,
    "10x": evaluarRegla10x,
    "3-1s": evaluarRegla31s,
    "12x": evaluarRegla12x,
  };

  const resultadosPorNivel = [];
  const alertasGenerales = [];

  // evaluar solamente los niveles procesados
  // en la corrida actual.
  for (const nivelControl of corrida.nivelesActuales) {
    const grupo = corrida.historialPorNivel.find(
      (nivel) => nivel.nivelControl === nivelControl,
    );

    if (!grupo) {
      throw new Error(`No se encontró el historial de ${nivelControl}.`);
    }

    const historialNivel = grupo.mediciones;

    const alertasNivel = [];
    const reglasEvaluadas = [];
    const reglasNoEvaluadas = [];
    const detalleReglas = [];

    // evaluar las reglas correspondientes al nivel.
    for (const detalle of configuracion.detalleReglas) {
      const regla = detalle.regla;

      const minimo = detalle.medicionesRequeridas;

      const alertasRegla = [];
      let ventanasEvaluadas = 0;

      // evaluar cada ventana que termina en una medición actual.
      for (let i = 0; i < historialNivel.length; i++) {
        if (String(historialNivel[i].corridaId) !== String(corridaIdActual) || i + 1 < minimo) {
          continue;
        }
        const ventana = historialNivel.slice(i + 1 - minimo, i + 1);
        // la regla histórica 2-2s requiere corridas diferentes.
        if (regla === "2-2s" && String(ventana[0].corridaId) === String(ventana[1].corridaId)) {
          continue;
        }
        const resultado = funciones[regla](ventana, corridaIdActual);
        ventanasEvaluadas++;
        alertasRegla.push(...resultado.alertas.map((alerta) => ({
          ...alerta,
          alcance: "historico_por_nivel",
          corridaId: corridaIdActual,
          nivelControl,
          conjuntoControl: grupo.conjuntoControl,
          mediciones: ventana,
        })));
      }
      if (ventanasEvaluadas === 0) {
        reglasNoEvaluadas.push(regla);
        detalleReglas.push({
          regla,
          estado: "sin_ventana_historica",
          medicionesRequeridas: minimo,
          medicionesDisponibles: historialNivel.length,
          medicionesFaltantes: Math.max(0, minimo - historialNivel.length),
          alcance: "historico_por_nivel",
        });
        continue;
      }
      reglasEvaluadas.push(regla);
      alertasNivel.push(...alertasRegla);
      detalleReglas.push({
        regla,
        estado: alertasRegla.length > 0 ? "rechazo" : "sin_alertas",
        medicionesRequeridas: minimo,
        medicionesDisponibles: historialNivel.length,
        medicionesFaltantes: 0,
        ventanasEvaluadas,
        alcance: "historico_por_nivel",
      });
    }

    // determinar el estado histórico del nivel.
    const estadoNivel =
      alertasNivel.length > 0
        ? "rechazo"
        : reglasNoEvaluadas.length > 0
          ? "evaluacion_parcial"
          : "sin_alertas";

    resultadosPorNivel.push({
      nivelControl,
      conjuntoControl: grupo.conjuntoControl,
      totalMedicionesHistoricas: historialNivel.length,
      reglasConfiguradas: configuracion.reglasHistoricas,
      reglasEvaluadas,
      reglasNoEvaluadas,
      detalleReglas,
      alertas: alertasNivel,
      estado: estadoNivel,
      evaluacionCompleta: reglasNoEvaluadas.length === 0,
    });

    alertasGenerales.push(...alertasNivel);
  }

  // comprobar si todos los niveles completaron
  // sus evaluaciones históricas independientes.
  const evaluacionCompleta = resultadosPorNivel.every(
    (nivel) => nivel.evaluacionCompleta,
  );

  // determinar el resultado histórico general.
  const estadoGeneral =
    alertasGenerales.length > 0
      ? "rechazo"
      : !evaluacionCompleta
        ? "evaluacion_parcial"
        : "sin_alertas";

  return {
    metodo: "Evaluación histórica independiente por nivel de Westgard",
    alcance: "historico_por_nivel",
    corridaId: corridaIdActual,
    fechaCorrida: corrida.fechaCorrida,
    prueba: corrida.prueba,
    equipo: corrida.equipo,
    totalNiveles,
    totalMediciones,
    nivelesEvaluados: corrida.nivelesActuales,
    reglasConfiguradas: configuracion.reglasHistoricas,
    resultadosPorNivel,
    totalAlertas: alertasGenerales.length,
    alertas: alertasGenerales,
    estado: estadoGeneral,
    evaluacionCompleta,
  };
}

function agruparHistorialWestgardPorCorrida(mediciones) {
  // validar la identidad y el historial por nivel.
  const historial = prepararHistorialMultinivelWestgard(mediciones);

  const grupos = new Map();

  for (const medicion of mediciones) {
    const corridaId = String(medicion.corridaId);

    const fecha = new Date(medicion.fecha).toISOString().slice(0, 10);

    // crear la corrida si todavía no existe.
    if (!grupos.has(corridaId)) {
      grupos.set(corridaId, {
        corridaId,
        fechaCorrida: fecha,
        prueba: medicion.prueba,
        equipo: medicion.equipo,
        mediciones: [],
      });
    }

    const corrida = grupos.get(corridaId);

    // una corrida no puede contener
    // mediciones de diferentes fechas.
    if (corrida.fechaCorrida !== fecha) {
      throw new Error(
        `La corrida ${corridaId} contiene mediciones de diferentes fechas.`,
      );
    }

    // agregar la medición a su corrida.
    corrida.mediciones.push(medicion);
  }

  const corridas = [];

  for (const corrida of grupos.values()) {
    const niveles = [
      ...new Set(corrida.mediciones.map((medicion) => medicion.nivelControl)),
    ];

    const totalNiveles = niveles.length;

    const totalMediciones = corrida.mediciones.length;

    // validar la configuración diaria.
    const configuracion = obtenerConfiguracionDiariaWestgard(
      totalNiveles,
      totalMediciones,
    );

    corridas.push({
      ...corrida,
      niveles,
      totalNiveles,
      totalMediciones,
      configuracion,
    });
  }

  // organizar las corridas por fecha ascendente.
  corridas.sort((a, b) => a.fechaCorrida.localeCompare(b.fechaCorrida));

  // identificar fechas con más de una corrida.
  const corridasPorFecha = new Map();

  for (const corrida of corridas) {
    const fecha = corrida.fechaCorrida;

    const cantidad = corridasPorFecha.get(fecha) || 0;

    corridasPorFecha.set(fecha, cantidad + 1);
  }

  const fechasConMultiplesCorridas = [...corridasPorFecha.entries()]
    .filter(([fecha, cantidad]) => cantidad > 1)
    .map(([fecha]) => fecha);

  return {
    metodo: "Agrupación histórica por corrida de Westgard",
    prueba: historial.prueba,
    equipo: historial.equipo,
    totalCorridas: corridas.length,
    totalMediciones: mediciones.length,
    conjuntosControl: historial.conjuntosControl,
    fechasConMultiplesCorridas,
    ordenEntreCorridasDeterminado: fechasConMultiplesCorridas.length === 0,
    corridas,
    historialAgrupado: true,
  };
}

function prepararVentanasCombinadasWestgard({
  totalNiveles,
  totalMediciones,
  mediciones,
  corridaIdActual,
}) {
  // validar la corrida actual.
  const corridaActual = validarCorridaActualWestgard({
    totalNiveles,
    totalMediciones,
    mediciones,
    corridaIdActual,
  });

  // agrupar el historial por corrida.
  const historial = agruparHistorialWestgardPorCorrida(mediciones);

  // configuraciones de ventanas combinadas.
  const configuraciones = {
    1: [],
    2: [
      {
        regla: "4-1s",
        corridasRequeridas: 2,
        medicionesRequeridas: 4,
      },
      {
        regla: "10x",
        corridasRequeridas: 5,
        medicionesRequeridas: 10,
      },
    ],
    3: [
      {
        regla: "3-1s",
        corridasRequeridas: 1,
        medicionesRequeridas: 3,
      },
      {
        regla: "12x",
        corridasRequeridas: 4,
        medicionesRequeridas: 12,
      },
    ],
  };

  const reglasCombinadas = configuraciones[totalNiveles].filter((detalle) =>
    corridaActual.configuracion.reglas.includes(detalle.regla),
  );

  // identificar los niveles actuales.
  const nivelesActuales = [...corridaActual.nivelesActuales].sort();

  const ventanasDisponibles = [];
  const ventanasNoDisponibles = [];

  // preparar una ventana por cada medición actual y regla.
  for (const detalle of reglasCombinadas) {
    for (let posicion = 1; posicion <= totalMediciones; posicion++) {
    const corridasRequeridas = 1 + Math.ceil(
      Math.max(0, detalle.medicionesRequeridas - posicion) / totalMediciones,
    );

    // tomar las últimas corridas sin omitir
    // corridas intermedias.
    const corridasVentana = historial.corridas.slice(-corridasRequeridas);

    const medicionesDisponibles = corridasVentana.reduce(
      (total, corrida) => total + corrida.totalMediciones,
      0,
    ) - (totalMediciones - posicion);

    const datosVentana = {
      regla: detalle.regla,
      posicionActual: posicion,
      alcance:
        corridasRequeridas === 1
          ? "combinado_intracorrida"
          : "historico_combinado",
      corridasRequeridas,
      medicionesRequeridas: detalle.medicionesRequeridas,
      corridasDisponibles: corridasVentana.length,
      medicionesDisponibles,
    };

    // comprobar si existen suficientes corridas.
    if (corridasVentana.length < corridasRequeridas) {
      ventanasNoDisponibles.push({
        ...datosVentana,
        estado: "historial_insuficiente",
        corridasFaltantes: corridasRequeridas - corridasVentana.length,
      });

      continue;
    }

    // comprobar que la ventana termine
    // en la corrida actual.
    const ultimaCorrida = corridasVentana[corridasVentana.length - 1];

    if (ultimaCorrida.corridaId !== String(corridaIdActual)) {
      throw new Error(
        "La ventana combinada debe terminar en la corrida actual.",
      );
    }

    // comprobar que no existan corridas
    // con orden cronológico indeterminado
    // dentro de las fechas de la ventana.
    const fechaInicial = corridasVentana[0].fechaCorrida;

    const fechaFinal = ultimaCorrida.fechaCorrida;

    const ordenIndeterminado = historial.fechasConMultiplesCorridas.some(
      (fecha) => fecha >= fechaInicial && fecha <= fechaFinal,
    );

    if (ordenIndeterminado) {
      ventanasNoDisponibles.push({
        ...datosVentana,
        estado: "orden_indeterminado",
      });

      continue;
    }

    // verificar que todas las corridas
    // tengan exactamente los mismos niveles.
    const nivelesCompatibles = corridasVentana.every((corrida) => {
      const nivelesCorrida = [...corrida.niveles].sort();

      return (
        corrida.totalNiveles === totalNiveles &&
        corrida.totalMediciones === totalMediciones &&
        JSON.stringify(nivelesCorrida) === JSON.stringify(nivelesActuales) &&
        nivelesActuales.every(nivel => corrida.mediciones.filter(m => m.nivelControl === nivel).length ===
          corridaActual.medicionesActuales.filter(m => m.nivelControl === nivel).length)
      );
    });

    if (!nivelesCompatibles) {
      ventanasNoDisponibles.push({
        ...datosVentana,
        estado: "configuracion_incompatible",
      });

      continue;
    }

    // reunir las mediciones de las corridas.
    const medicionesOrdenadas = corridasVentana.flatMap((corrida) => {
      const ordenadas = [...corrida.mediciones];
      if (ordenadas.length > 1) {
        // permitir el orden por nivel solamente para corridas sin repeticiones
        const niveles = [...new Set(ordenadas.map(m => m.nivelControl))].sort();
        const sinRepeticiones = niveles.length === ordenadas.length;
        const obtenerOrden = m => m.ordenAnalitico ?? (
          sinRepeticiones ? niveles.indexOf(m.nivelControl) + 1 : null
        );
        const ordenes = ordenadas.map(obtenerOrden);
        if (ordenes.some(o => !Number.isInteger(o) || o < 1 || o > (corrida.corridaId === String(corridaIdActual) ? 6 : ordenadas.length)) ||
            new Set(ordenes).size !== ordenadas.length) {
          throw new Error("Orden analítico combinado inválido.");
        }
        ordenadas.sort((a, b) => obtenerOrden(a) - obtenerOrden(b));
      }
      return ordenadas;
    });
    const fin = medicionesOrdenadas.length - totalMediciones + posicion;
    const medicionesVentana = medicionesOrdenadas.slice(
      fin - detalle.medicionesRequeridas, fin,
    );

    if (medicionesVentana.length !== detalle.medicionesRequeridas) {
      throw new Error(
        "La cantidad de mediciones de la ventana combinada no es correcta.",
      );
    }

    // registrar la ventana disponible.
    ventanasDisponibles.push({
      ...datosVentana,
      estado: "disponible",
      fechaInicial,
      fechaFinal,
      niveles: nivelesActuales,
      corridas: corridasVentana.map((corrida) => ({
        corridaId: corrida.corridaId,
        fechaCorrida: corrida.fechaCorrida,
        niveles: corrida.niveles,
      })),
      mediciones: medicionesVentana,
    });
  }
    }

  return {
    metodo: "Preparación de ventanas combinadas de Westgard",
    corridaId: corridaIdActual,
    fechaCorrida: corridaActual.fechaCorrida,
    prueba: corridaActual.prueba,
    equipo: corridaActual.equipo,
    totalNiveles,
    totalMediciones,
    nivelesActuales,
    totalCorridasHistoricas: historial.totalCorridas,
    reglasCombinadas: reglasCombinadas.map((detalle) => detalle.regla),
    ventanasDisponibles,
    ventanasNoDisponibles,
    totalVentanasDisponibles: ventanasDisponibles.length,
    totalVentanasNoDisponibles: ventanasNoDisponibles.length,
    requiereEvaluacionCombinada: reglasCombinadas.length > 0,
    preparacionCompleta: ventanasNoDisponibles.length === 0,
  };
}

function evaluarHistorialCombinadoWestgard({
  totalNiveles,
  totalMediciones,
  mediciones,
  corridaIdActual,
}) {
  // preparar las ventanas estadísticas.
  const preparacion = prepararVentanasCombinadasWestgard({
    totalNiveles,
    totalMediciones,
    mediciones,
    corridaIdActual,
  });

  // límites estadísticos de cada regla.
  const criterios = {
    "4-1s": {
      limite: 1,
      inclusivo: true,
    },
    "10x": {
      limite: 0,
      inclusivo: false,
    },
    "3-1s": {
      limite: 1,
      inclusivo: true,
    },
    "12x": {
      limite: 0,
      inclusivo: false,
    },
  };

  const alertas = [];
  const reglasEvaluadas = [];
  const reglasNoEvaluadas = [];
  const detalleReglas = [];

  // evaluar cada ventana disponible.
  for (const ventana of preparacion.ventanasDisponibles) {
    const regla = ventana.regla;
    const criterio = criterios[regla];

    if (!criterio) {
      throw new Error(
        `No existe un criterio estadístico para la regla ${regla}.`,
      );
    }

    const medicionesVentana = ventana.mediciones;

    // validar las mediciones de la ventana.
    if (
      medicionesVentana.length !== ventana.medicionesRequeridas ||
      medicionesVentana.some((medicion) => !Number.isFinite(medicion.zScore))
    ) {
      throw new Error(
        `La ventana de la regla ${regla} contiene mediciones inválidas.`,
      );
    }

    // comprobar el lado superior.
    const superiores = medicionesVentana.every((medicion) => {
      return criterio.inclusivo
        ? compararMedicionWestgard(medicion, criterio.limite) >= 0
        : compararMedicionWestgard(medicion, criterio.limite) > 0;
    });

    // comprobar el lado inferior.
    const inferiores = medicionesVentana.every((medicion) => {
      return criterio.inclusivo
        ? compararMedicionWestgard(medicion, -criterio.limite) <= 0
        : compararMedicionWestgard(medicion, -criterio.limite) < 0;
    });

    const detectada = superiores || inferiores;

    const lado = superiores ? "superior" : inferiores ? "inferior" : null;

    if (!reglasEvaluadas.includes(regla)) reglasEvaluadas.push(regla);

    // generar una alerta si existe infracción.
    if (detectada) {
      const referencia =
        criterio.limite === 0
          ? "la media"
          : lado === "superior"
            ? "+1 DE"
            : "-1 DE";

      const direccion = lado === "superior" ? "superior" : "inferior";

      const mensaje =
        `Regla combinada ${regla} detectada: ` +
        `${medicionesVentana.length} mediciones ` +
        `en el lado ${direccion} respecto a ` +
        `${referencia}, cumpliendo el límite de la regla.`;

      alertas.push({
        regla,
        tipo: "rechazo",
        tipoError: "sistemático",
        alcance: ventana.alcance,
        corridaId: corridaIdActual,
        prueba: preparacion.prueba,
        equipo: preparacion.equipo,
        nivelesControl: ventana.niveles,
        lado,
        limiteZ: criterio.limite,
        limiteInclusivo: criterio.inclusivo,
        fechaInicial: ventana.fechaInicial,
        fechaFinal: ventana.fechaFinal,
        totalCorridas: ventana.corridas.length,
        totalMediciones: medicionesVentana.length,
        corridas: ventana.corridas,
        mediciones: medicionesVentana,
        mensaje,
      });
    }

    // documentar el resultado de la regla.
    detalleReglas.push({
      regla,
      posicionActual: ventana.posicionActual,
      alcance: ventana.alcance,
      estado: detectada ? "rechazo" : "sin_alertas",
      detectada,
      lado,
      limiteZ: criterio.limite,
      limiteInclusivo: criterio.inclusivo,
      corridasRequeridas: ventana.corridasRequeridas,
      medicionesRequeridas: ventana.medicionesRequeridas,
      corridasEvaluadas: ventana.corridas.length,
      medicionesEvaluadas: medicionesVentana.length,
      ventanasEvaluadas: 1,
      fechaInicial: ventana.fechaInicial,
      fechaFinal: ventana.fechaFinal,
    });
  }

  // documentar las reglas que todavía
  // no pueden evaluarse.
  for (const ventana of preparacion.ventanasNoDisponibles) {
    if (!reglasNoEvaluadas.includes(ventana.regla)) reglasNoEvaluadas.push(ventana.regla);

    detalleReglas.push({
      ...ventana,
      detectada: null,
      lado: null,
      ventanasEvaluadas: 0,
    });
  }

  // mantener el orden de las reglas configuradas.
  detalleReglas.sort(
    (a, b) =>
      preparacion.reglasCombinadas.indexOf(a.regla) -
      preparacion.reglasCombinadas.indexOf(b.regla),
  );

  // determinar si la evaluación está completa.
  const evaluacionCompleta = reglasNoEvaluadas.length === 0;

  // determinar el estado general.
  let estado;

  if (alertas.length > 0) {
    estado = "rechazo";
  } else if (!preparacion.requiereEvaluacionCombinada) {
    estado = "no_aplica";
  } else if (!evaluacionCompleta) {
    estado = "evaluacion_parcial";
  } else {
    estado = "sin_alertas";
  }

  return {
    metodo: "Evaluación estadística combinada de Westgard",

    alcance: "combinado",

    corridaId: corridaIdActual,

    fechaCorrida: preparacion.fechaCorrida,

    prueba: preparacion.prueba,

    equipo: preparacion.equipo,

    totalNiveles,

    totalMediciones,

    nivelesEvaluados: preparacion.nivelesActuales,

    totalCorridasHistoricas: preparacion.totalCorridasHistoricas,

    reglasConfiguradas: preparacion.reglasCombinadas,

    reglasEvaluadas,

    reglasNoEvaluadas,

    detalleReglas,

    totalAlertas: alertas.length,

    alertas,

    requiereEvaluacionCombinada: preparacion.requiereEvaluacionCombinada,

    estado,

    evaluacionCompleta,
  };
}

function validarParametrosEstadisticosWestgard(mediciones) {
  if (!Array.isArray(mediciones) || mediciones.length === 0) {
    throw new Error(
      "Debes proporcionar mediciones para validar los parámetros estadísticos.",
    );
  }

  // tolerancia para pequeñas diferencias
  // de precisión numérica.
  const tolerancia = 0.00000001;

  const parametrosPorNivel = new Map();

  for (const medicion of mediciones) {
    if (
      !medicion ||
      typeof medicion.nivelControl !== "string" ||
      !medicion.nivelControl.trim()
    ) {
      throw new Error(
        "Todas las mediciones deben tener un nivel de control válido.",
      );
    }

    const {
      nivelControl,
      valor,
      mediaObjetivo,
      desviacionEstandarObjetivo,
      zScore,
    } = medicion;

    // validar el valor de la medición.
    if (!Number.isFinite(valor)) {
      throw new Error(
        `El valor de la medición de ${nivelControl} no es válido.`,
      );
    }

    // validar la media objetivo.
    if (!Number.isFinite(mediaObjetivo)) {
      throw new Error(`La media objetivo de ${nivelControl} no es válida.`);
    }

    // validar la desviación estándar objetivo.
    if (
      !Number.isFinite(desviacionEstandarObjetivo) ||
      desviacionEstandarObjetivo <= 0
    ) {
      throw new Error(
        `La desviación estándar objetivo de ${nivelControl} debe ser mayor que cero.`,
      );
    }

    // validar el z-score recibido.
    if (!Number.isFinite(zScore)) {
      throw new Error(`El Z-score de ${nivelControl} no es válido.`);
    }

    // calcular nuevamente el z-score.
    const zScoreCalculado = calcularZScoreDecimal(
      valor,
      mediaObjetivo,
      desviacionEstandarObjetivo,
    ).toNumber();

    if (!Number.isFinite(zScoreCalculado)) {
      throw new Error(
        `No fue posible calcular un Z-score válido para ${nivelControl}.`,
      );
    }

    // comprobar la diferencia entre
    // el z-score recibido y el calculado.
    const diferencia = Math.abs(zScore - zScoreCalculado);

    if (diferencia > tolerancia) {
      throw new Error(
        `El Z-score de ${nivelControl} no coincide con sus parámetros objetivo.`,
      );
    }

    // el z-score recibido es informativo: la clasificación se realiza
    // exclusivamente con valor, media y de originales. la tolerancia
    // anterior solo comprueba consistencia numérica, no decide alertas.

    // registrar los parámetros del nivel.
    if (!parametrosPorNivel.has(nivelControl)) {
      parametrosPorNivel.set(nivelControl, {
        nivelControl,
        mediaObjetivo,
        desviacionEstandarObjetivo,
      });

      continue;
    }

    const parametros = parametrosPorNivel.get(nivelControl);

    // comprobar que no cambie la media
    // dentro del mismo conjunto de control.
    if (parametros.mediaObjetivo !== mediaObjetivo) {
      throw new Error(
        `No se pueden mezclar diferentes medias objetivo en ${nivelControl}.`,
      );
    }

    // comprobar que no cambie la de.
    if (parametros.desviacionEstandarObjetivo !== desviacionEstandarObjetivo) {
      throw new Error(
        `No se pueden mezclar diferentes desviaciones estándar objetivo en ${nivelControl}.`,
      );
    }
  }

  return {
    metodo: "Validación de parámetros estadísticos de Westgard",

    totalMediciones: mediciones.length,

    totalNiveles: parametrosPorNivel.size,

    parametrosPorNivel: Array.from(parametrosPorNivel.values()),

    toleranciaZScore: tolerancia,

    parametrosValidados: true,
  };
}

// validar la estructura del historial integrado de westgard

function validarHistorialIntegradoWestgard(historialIntegrado) {
  // validar la existencia del historial integrado

  if (
    !historialIntegrado ||
    typeof historialIntegrado !== "object" ||
    Array.isArray(historialIntegrado)
  ) {
    throw new Error("Debes proporcionar un historial integrado de Westgard.");
  }

  // comprobar que el historial haya sido integrado

  if (historialIntegrado.historialIntegrado !== true) {
    throw new Error(
      "El historial de Westgard no ha sido integrado correctamente.",
    );
  }

  // obtener los conjuntos de mediciones

  const {
    corridaIdActual,

    prueba,

    lote,
    lotesPorNivel,

    equipo,

    fechaCorrida,

    totalNiveles,

    nivelesControl,

    aplicaEvaluacionCombinada,

    medicionesIntracorrida,

    medicionesIndividuales,

    medicionesCombinadas,
  } = historialIntegrado;

  // validar los campos de identificacion

  const camposIdentidad = {
    corridaIdActual,

    prueba,

    ...(lotesPorNivel === undefined ? { lote } : {}),

    equipo,

    fechaCorrida,
  };

  for (const [campo, valor] of Object.entries(camposIdentidad)) {
    if (typeof valor !== "string" || !valor.trim()) {
      throw new Error(
        `El historial integrado requiere un valor valido para ${campo}.`,
      );
    }
  }

  // validar la fecha de la corrida actual

  const fecha = new Date(`${fechaCorrida}T00:00:00Z`);

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(fechaCorrida) ||
    !Number.isFinite(fecha.getTime()) ||
    fecha.toISOString().slice(0, 10) !== fechaCorrida
  ) {
    throw new Error("La fecha del historial integrado no es valida.");
  }

  // validar la cantidad de niveles

  if (![1, 2, 3].includes(totalNiveles)) {
    throw new Error(
      "El historial integrado debe contener entre 1 y 3 niveles.",
    );
  }

  // validar los niveles de control

  if (
    !Array.isArray(nivelesControl) ||
    nivelesControl.length !== totalNiveles
  ) {
    throw new Error(
      "Los niveles de control no coinciden con el historial integrado.",
    );
  }

  const nivelesPermitidos = ["Nivel 1", "Nivel 2", "Nivel 3"];

  if (nivelesControl.some((nivel) => !nivelesPermitidos.includes(nivel))) {
    throw new Error(
      "El historial integrado contiene niveles de control invalidos.",
    );
  }

  // validar el lote declarado para cada nivel sin admitir identidad global ambigua
  if (lotesPorNivel !== undefined) {
    if (lote != null || !lotesPorNivel || typeof lotesPorNivel !== "object" || Array.isArray(lotesPorNivel) ||
        Object.keys(lotesPorNivel).length !== totalNiveles || nivelesControl.some(nivel =>
          !Object.hasOwn(lotesPorNivel, nivel) || typeof lotesPorNivel[nivel] !== "string" || !lotesPorNivel[nivel].trim())) {
      throw new Error("Los lotes independientes no coinciden con los niveles de control.");
    }
  }

  // comprobar que no existan niveles duplicados

  if (new Set(nivelesControl).size !== totalNiveles) {
    throw new Error("El historial integrado contiene niveles duplicados.");
  }

  // validar los conjuntos de mediciones

  if (
    !Array.isArray(medicionesIntracorrida) ||
    !Array.isArray(medicionesIndividuales) ||
    !Array.isArray(medicionesCombinadas)
  ) {
    throw new Error("Los conjuntos de mediciones deben ser arreglos.");
  }

  // validar la cantidad de mediciones actuales

  const cantidadesPorNivel = new Map(nivelesControl.map(nivel => [nivel,
    medicionesIntracorrida.filter(m => m?.nivelControl === nivel).length]));
  if ([...cantidadesPorNivel.values()].some(n => ![1, 2].includes(n)) ||
      [...cantidadesPorNivel.values()].reduce((a,b) => a+b,0) !== medicionesIntracorrida.length) {
    throw new Error("La corrida actual requiere una o dos mediciones por nivel.");
  }

  // validar la cantidad de mediciones individuales

  if (medicionesIndividuales.length < medicionesIntracorrida.length) {
    throw new Error(
      "El historial individual no contiene todas las mediciones actuales.",
    );
  }

  // validar la aplicacion de las reglas combinadas

  if (
    typeof aplicaEvaluacionCombinada !== "boolean" ||
    aplicaEvaluacionCombinada !== totalNiveles > 1
  ) {
    throw new Error("La configuracion de evaluacion combinada no es valida.");
  }

  // comprobar las mediciones combinadas

  if (!aplicaEvaluacionCombinada && medicionesCombinadas.length !== 0) {
    throw new Error(
      "No deben existir mediciones combinadas para un solo nivel.",
    );
  }

  if (
    aplicaEvaluacionCombinada &&
    medicionesCombinadas.length < medicionesIntracorrida.length
  ) {
    throw new Error(
      "El historial combinado no contiene todas las mediciones actuales.",
    );
  }

  // comprobar los totales declarados

  const totalesEsperados = {
    totalMedicionesActuales: medicionesIntracorrida.length,

    totalMedicionesIndividuales: medicionesIndividuales.length,

    totalMedicionesCombinadas: medicionesCombinadas.length,

    totalMedicionesHistoricasIndividuales:
      medicionesIndividuales.length - medicionesIntracorrida.length,

    totalMedicionesHistoricasCombinadas: aplicaEvaluacionCombinada
      ? medicionesCombinadas.length - medicionesIntracorrida.length
      : 0,
  };

  for (const [campo, valor] of Object.entries(totalesEsperados)) {
    if (historialIntegrado[campo] !== valor) {
      throw new Error(
        `El total declarado en ${campo} no coincide con las mediciones recibidas.`,
      );
    }
  }

  // devolver el resultado de la validacion estructural

  return {
    estructuraValidada: true,

    corridaIdActual,

    prueba,

    lote,
    lotesPorNivel,

    equipo,

    fechaCorrida,

    totalNiveles,

    nivelesControl: [...nivelesControl],
    cantidadesPorNivel,

    aplicaEvaluacionCombinada,

    ...totalesEsperados,
  };
}

// validar las mediciones intracorrida del historial integrado

function validarMedicionesIntracorridaIntegradasWestgard(historialIntegrado) {
  // validar la estructura general del historial

  const estructura = validarHistorialIntegradoWestgard(historialIntegrado);

  // obtener las mediciones de la corrida actual

  const mediciones = historialIntegrado.medicionesIntracorrida;

  // preparar los conjuntos de identificadores

  const identificadoresMediciones = new Set();

  const identificadoresParametros = new Map();
  const parametrosPorNivel = new Map();
  const numerosPorNivel = new Map();

  const nivelesRegistrados = new Set();

  // validar cada medicion de la corrida actual

  for (const medicion of mediciones) {
    // validar la estructura de la medicion

    if (!medicion || typeof medicion !== "object" || Array.isArray(medicion)) {
      throw new Error("La corrida actual contiene una medicion invalida.");
    }

    // validar el identificador de la medicion

    if (
      typeof medicion.medicionId !== "string" ||
      !/^[a-fA-F0-9]{24}$/.test(medicion.medicionId)
    ) {
      throw new Error("La medicion actual contiene un identificador invalido.");
    }

    // evitar mediciones duplicadas

    const medicionId = medicion.medicionId.toLowerCase();

    if (identificadoresMediciones.has(medicionId)) {
      throw new Error("Existen mediciones duplicadas en la corrida actual.");
    }

    identificadoresMediciones.add(medicionId);

    // validar el identificador de la corrida

    if (
      typeof medicion.corridaId !== "string" ||
      !/^[a-fA-F0-9]{24}$/.test(medicion.corridaId) ||
      medicion.corridaId !== estructura.corridaIdActual
    ) {
      throw new Error("La medicion no pertenece a la corrida actual.");
    }

    // validar el nivel de control

    if (!estructura.nivelesControl.includes(medicion.nivelControl)) {
      throw new Error(
        "La medicion pertenece a un nivel de control incompatible.",
      );
    }

    // validar la cantidad y numeracion por nivel
    const cantidad = estructura.cantidadesPorNivel.get(medicion.nivelControl);
    const numero = medicion.numeroMedicion ?? (cantidad === 1 ? 1 : null);
    if (!Number.isInteger(numero) || numero < 1 || numero > cantidad) {
      throw new Error("Numero de medicion incompatible con la configuracion.");
    }
    const numeros = numerosPorNivel.get(medicion.nivelControl) || new Set();
    if (numeros.has(numero)) {
      throw new Error("Numero de medicion duplicado dentro del nivel.");
    }
    numeros.add(numero);
    numerosPorNivel.set(medicion.nivelControl, numeros);
    nivelesRegistrados.add(medicion.nivelControl);

    // validar la identidad del conjunto de control

    const camposIdentidad = ["prueba", "lote", "equipo"];

    for (const campo of camposIdentidad) {
      if (medicion[campo] !== (campo === "lote" && estructura.lotesPorNivel ? estructura.lotesPorNivel[medicion.nivelControl] : estructura[campo])) {
        throw new Error(
          `La medicion actual contiene un valor incompatible para ${campo}.`,
        );
      }
    }

    // validar el tipo de medicion

    if (medicion.tipoMedicion !== "seguimiento") {
      throw new Error("Westgard requiere mediciones de etapa de seguimiento.");
    }

    // comprobar que sea una medicion actual

    if (medicion.esCorridaActual !== true) {
      throw new Error(
        "La medicion no esta identificada como parte de la corrida actual.",
      );
    }

    // validar el tipo de fecha

    if (
      typeof medicion.fecha !== "string" &&
      !(medicion.fecha instanceof Date)
    ) {
      throw new Error("La medicion actual contiene una fecha invalida.");
    }

    // interpretar la fecha de la medicion

    const fechaMedicion = new Date(medicion.fecha);

    if (!Number.isFinite(fechaMedicion.getTime())) {
      throw new Error("La fecha de la medicion actual no es valida.");
    }

    // obtener la fecha normalizada

    const fechaNormalizada = fechaMedicion.toISOString().slice(0, 10);

    // evitar fechas de calendario inexistentes

    if (
      typeof medicion.fecha === "string" &&
      medicion.fecha.slice(0, 10) !== fechaNormalizada
    ) {
      throw new Error("La medicion contiene una fecha de calendario invalida.");
    }

    // comprobar la fecha de la corrida actual

    if (fechaNormalizada !== estructura.fechaCorrida) {
      throw new Error(
        "La fecha de la medicion no coincide con la corrida actual.",
      );
    }

    // validar el identificador de los parametros

    if (
      typeof medicion.parametroId !== "string" ||
      !/^[a-fA-F0-9]{24}$/.test(medicion.parametroId)
    ) {
      throw new Error(
        "La medicion contiene un identificador de parametros invalido.",
      );
    }

    // comprobar la identidad de la version

    if (medicion.versionParametros !== medicion.parametroId) {
      throw new Error(
        "El identificador de la version de parametros es inconsistente.",
      );
    }

    // evitar parametros compartidos entre niveles

    const parametroId = medicion.parametroId.toLowerCase();

    if (identificadoresParametros.has(parametroId) &&
        identificadoresParametros.get(parametroId) !== medicion.nivelControl) {
      throw new Error("Existen niveles con identificadores de parametros duplicados.");
    }
    identificadoresParametros.set(parametroId, medicion.nivelControl);
    const firma = JSON.stringify([parametroId, medicion.version,
      medicion.mediaObjetivo, medicion.desviacionEstandarObjetivo]);
    if (parametrosPorNivel.has(medicion.nivelControl) &&
        parametrosPorNivel.get(medicion.nivelControl) !== firma) {
      throw new Error("Los parametros del mismo nivel no coinciden.");
    }
    parametrosPorNivel.set(medicion.nivelControl, firma);

    // validar el numero de version

    if (!Number.isSafeInteger(medicion.version) || medicion.version < 1) {
      throw new Error("La version de los parametros objetivo no es valida.");
    }

    // validar el valor de la medicion

    if (!Number.isFinite(medicion.valor)) {
      throw new Error("El valor de la medicion actual no es valido.");
    }

    // validar la media objetivo

    if (!Number.isFinite(medicion.mediaObjetivo)) {
      throw new Error("La media objetivo de la medicion actual no es valida.");
    }

    // validar la desviacion estandar objetivo

    if (
      !Number.isFinite(medicion.desviacionEstandarObjetivo) ||
      medicion.desviacionEstandarObjetivo <= 0
    ) {
      throw new Error(
        "La desviacion estandar objetivo debe ser mayor que cero.",
      );
    }

    // validar el z-score almacenado

    if (!Number.isFinite(medicion.zScore)) {
      throw new Error("La medicion actual contiene un z-score invalido.");
    }

    // recalcular el z-score con precision decimal

    const zScoreCalculado = calcularZScoreDecimal(
      medicion.valor,

      medicion.mediaObjetivo,

      medicion.desviacionEstandarObjetivo,
    ).toNumber();

    // comprobar el resultado del calculo

    if (!Number.isFinite(zScoreCalculado)) {
      throw new Error("El z-score calculado esta fuera del rango numerico.");
    }

    // comprobar la consistencia estadistica

    if (medicion.zScore !== zScoreCalculado) {
      throw new Error(
        `El z-score de ${medicion.nivelControl} no coincide con los parametros objetivo.`,
      );
    }
  }

  // comprobar que todos los niveles esten representados

  if (
    nivelesRegistrados.size !== estructura.totalNiveles ||
    !estructura.nivelesControl.every((nivel) => nivelesRegistrados.has(nivel))
  ) {
    throw new Error(
      "No se encontraron todos los niveles de la corrida actual.",
    );
  }

  if ([...numerosPorNivel.entries()].some(([nivel, numeros]) =>
      numeros.size !== estructura.cantidadesPorNivel.get(nivel))) {
    throw new Error("Cantidad de mediciones incompatible por nivel.");
  }

  // devolver el resultado de la validacion

  return {
    medicionesIntracorridaValidadas: true,

    corridaIdActual: estructura.corridaIdActual,

    prueba: estructura.prueba,

    lote: estructura.lote,

    equipo: estructura.equipo,

    fechaCorrida: estructura.fechaCorrida,

    totalNiveles: estructura.totalNiveles,

    totalMediciones: mediciones.length,

    nivelesControl: [...estructura.nivelesControl],

    mediciones: mediciones.map((medicion) => ({
      ...medicion,
      fecha: new Date(medicion.fecha).toISOString(),
    })),
  };
}

// validar los historiales individuales del historial integrado

function validarMedicionesIndividualesIntegradasWestgard(historialIntegrado) {
  // validar la estructura general del historial

  const estructura = validarHistorialIntegradoWestgard(historialIntegrado);

  // validar las mediciones de la corrida actual

  const intracorrida =
    validarMedicionesIntracorridaIntegradasWestgard(historialIntegrado);

  // obtener las mediciones individuales

  const mediciones = historialIntegrado.medicionesIndividuales;

  // preparar los identificadores de referencia

  const actualesPorNivel = new Map();
  const actualesPorId = new Map();

  const identificadoresMediciones = new Set();

  const identificadoresActualesEncontrados = new Set();

  const medicionesPorNivel = new Map();

  const medicionesValidadas = [];

  // registrar las mediciones actuales de referencia

  for (const medicion of intracorrida.mediciones) {
    actualesPorId.set(medicion.medicionId.toLowerCase(), medicion);
    actualesPorNivel.set(
      medicion.nivelControl,

      medicion,
    );

    medicionesPorNivel.set(
      medicion.nivelControl,

      [],
    );
  }

  // obtener las reglas historicas correspondientes

  const configuracion = obtenerReglasHistoricasPorNivelWestgard(
    estructura.totalNiveles,

    intracorrida.totalMediciones,
  );

  // obtener el limite de mediciones por nivel

  const limiteMedicionesPorNivel = Math.max(
    ...configuracion.detalleReglas.map(
      (detalle) => detalle.medicionesRequeridas,
    ),
  );

  // validar el limite obtenido

  if (
    !Number.isSafeInteger(limiteMedicionesPorNivel) ||
    limiteMedicionesPorNivel < 2 ||
    limiteMedicionesPorNivel > 12
  ) {
    throw new Error("El limite de mediciones individuales no es valido.");
  }

  // validar cada medicion individual

  for (const medicion of mediciones) {
    // validar la estructura de la medicion

    if (!medicion || typeof medicion !== "object" || Array.isArray(medicion)) {
      throw new Error(
        "El historial individual contiene una medicion invalida.",
      );
    }

    // validar el identificador de la medicion

    if (
      typeof medicion.medicionId !== "string" ||
      !/^[a-fA-F0-9]{24}$/.test(medicion.medicionId)
    ) {
      throw new Error(
        "El historial individual contiene un identificador de medicion invalido.",
      );
    }

    // evitar identificadores duplicados

    const medicionId = medicion.medicionId.toLowerCase();

    if (identificadoresMediciones.has(medicionId)) {
      throw new Error(
        "El historial individual contiene mediciones duplicadas.",
      );
    }

    identificadoresMediciones.add(medicionId);

    // validar el identificador de la corrida

    if (
      typeof medicion.corridaId !== "string" ||
      !/^[a-fA-F0-9]{24}$/.test(medicion.corridaId)
    ) {
      throw new Error(
        "El historial individual contiene un identificador de corrida invalido.",
      );
    }

    // obtener la medicion actual del mismo nivel

    const referencia = medicion.esCorridaActual === true
      ? actualesPorId.get(medicionId)
      : actualesPorNivel.get(medicion.nivelControl);

    if (!referencia) {
      throw new Error(
        "El historial individual contiene un nivel de control incompatible.",
      );
    }

    // validar la identidad del conjunto de control

    const camposIdentidad = [
      "prueba",

      "nivelControl",

      "lote",

      "equipo",

      "parametroId",

      "versionParametros",

      "version",

      "mediaObjetivo",

      "desviacionEstandarObjetivo",
    ];

    for (const campo of camposIdentidad) {
      if (medicion[campo] !== referencia[campo]) {
        throw new Error(
          `El historial individual de ${medicion.nivelControl} contiene un valor incompatible para ${campo}.`,
        );
      }
    }

    // validar el tipo de medicion

    if (medicion.tipoMedicion !== "seguimiento") {
      throw new Error(
        "El historial individual contiene una medicion que no pertenece a la etapa de seguimiento.",
      );
    }

    // validar el valor de la medicion

    if (!Number.isFinite(medicion.valor)) {
      throw new Error(
        "El historial individual contiene un valor de medicion invalido.",
      );
    }

    // validar el z-score recibido

    if (!Number.isFinite(medicion.zScore)) {
      throw new Error("El historial individual contiene un z-score invalido.");
    }

    // recalcular el z-score con precision decimal

    const zScoreCalculado = calcularZScoreDecimal(
      medicion.valor,

      medicion.mediaObjetivo,

      medicion.desviacionEstandarObjetivo,
    ).toNumber();

    // comprobar la consistencia estadistica

    if (
      !Number.isFinite(zScoreCalculado) ||
      medicion.zScore !== zScoreCalculado
    ) {
      throw new Error(
        `El z-score individual de ${medicion.nivelControl} no coincide con sus parametros objetivo.`,
      );
    }

    // validar el tipo de fecha

    if (
      typeof medicion.fecha !== "string" &&
      !(medicion.fecha instanceof Date)
    ) {
      throw new Error("El historial individual contiene una fecha invalida.");
    }

    // interpretar la fecha

    const fechaMedicion = new Date(medicion.fecha);

    if (!Number.isFinite(fechaMedicion.getTime())) {
      throw new Error(
        "No se pudo interpretar la fecha de la medicion individual.",
      );
    }

    // normalizar la fecha

    const fechaISO = fechaMedicion.toISOString();

    const fechaNormalizada = fechaISO.slice(0, 10);

    // evitar fechas de calendario inexistentes

    if (
      typeof medicion.fecha === "string" &&
      medicion.fecha.slice(0, 10) !== fechaNormalizada
    ) {
      throw new Error(
        "El historial individual contiene una fecha de calendario invalida.",
      );
    }

    // validar el indicador de corrida actual

    if (typeof medicion.esCorridaActual !== "boolean") {
      throw new Error(
        "La medicion individual no contiene un indicador de corrida actual valido.",
      );
    }

    // identificar si pertenece a la corrida actual

    const perteneceCorridaActual =
      medicion.corridaId.toLowerCase() ===
      estructura.corridaIdActual.toLowerCase();

    // comprobar la consistencia del indicador

    if (medicion.esCorridaActual !== perteneceCorridaActual) {
      throw new Error("El indicador de corrida actual es inconsistente.");
    }

    // validar las mediciones actuales

    if (perteneceCorridaActual) {
      // comprobar la fecha actual

      if (fechaNormalizada !== estructura.fechaCorrida) {
        throw new Error(
          "La fecha individual no coincide con la corrida actual.",
        );
      }

      // comprobar la correspondencia exacta

      const camposActuales = [
        "medicionId",

        "corridaId",

        "valor",

        "zScore",

        "esCorridaActual",
      ];

      if ((medicion.numeroMedicion ?? 1) !== (referencia.numeroMedicion ?? 1) ||
          medicion.ordenAnalitico !== referencia.ordenAnalitico) {
        throw new Error("El orden de la medicion actual no coincide.");
      }

      for (const campo of camposActuales) {
        if (medicion[campo] !== referencia[campo]) {
          throw new Error(
            `La medicion individual actual de ${medicion.nivelControl} no coincide con la intracorrida en ${campo}.`,
          );
        }
      }

      // comprobar la fecha completa

      if (fechaISO !== referencia.fecha) {
        throw new Error(
          "La fecha individual actual no coincide con la medicion intracorrida.",
        );
      }

      // registrar la medicion actual encontrada

      identificadoresActualesEncontrados.add(medicionId);
    } else {
      // impedir mediciones historicas de la fecha actual o futuras

      if (fechaNormalizada >= estructura.fechaCorrida) {
        throw new Error(
          "El historial individual contiene una medicion historica de la fecha actual o posterior.",
        );
      }
    }

    // crear una copia normalizada de la medicion

    const medicionNormalizada = {
      ...medicion,

      fecha: fechaISO,
    };

    // agregar la medicion a su nivel correspondiente

    medicionesPorNivel.get(medicion.nivelControl).push(medicionNormalizada);

    // registrar la medicion validada

    medicionesValidadas.push(medicionNormalizada);
  }

  // comprobar que todas las mediciones actuales esten presentes

  if (
    identificadoresActualesEncontrados.size !== intracorrida.totalMediciones
  ) {
    throw new Error(
      "El historial individual no contiene todas las mediciones de la corrida actual.",
    );
  }

  // preparar los historiales validados por nivel

  const historialesPorNivel = [];

  // validar la secuencia de cada nivel

  for (const [nivelControl, historialNivel] of medicionesPorNivel) {
    // comprobar que existan mediciones

    if (historialNivel.length === 0) {
      throw new Error(
        `No se encontraron mediciones individuales para ${nivelControl}.`,
      );
    }

    // comprobar el limite de mediciones

    const totalActuales = historialNivel.filter(m => m.esCorridaActual).length;
    const totalHistoricas = historialNivel.length - totalActuales;
    const limiteNivel = limiteMedicionesPorNivel - 1 + totalActuales;
    if (totalHistoricas > limiteMedicionesPorNivel - 1) {
      throw new Error(
        `El historial individual de ${nivelControl} supera el limite permitido de mediciones.`,
      );
    }

    // validar el orden cronologico y las fechas duplicadas

    validarOrdenCronologicoWestgard(historialNivel);

    // obtener la ultima medicion del nivel

    const ultimaMedicion = historialNivel[historialNivel.length - 1];

    // comprobar que la secuencia termine en la corrida actual

    if (ultimaMedicion.esCorridaActual !== true) {
      throw new Error(
        `El historial individual de ${nivelControl} no termina en la corrida actual.`,
      );
    }

    // registrar el historial validado

    historialesPorNivel.push({
      nivelControl,

      totalMediciones: historialNivel.length,

      totalMedicionesHistoricas: totalHistoricas,

      totalMedicionesActuales: totalActuales,

      limiteMediciones: limiteNivel,

      ventanaCompleta: historialNivel.length >= limiteMedicionesPorNivel,

      mediciones: historialNivel,
    });
  }

  // reutilizar la validacion multinivel del motor

  const historialValidado =
    prepararHistorialMultinivelWestgard(medicionesValidadas);

  // comprobar la validacion general

  if (
    historialValidado.historialValidado !== true ||
    historialValidado.parametrosValidados !== true ||
    historialValidado.identificadoresValidados !== true ||
    historialValidado.ordenEntreCorridasDeterminado !== true
  ) {
    throw new Error(
      "No fue posible validar el historial individual multinivel.",
    );
  }

  // comprobar la cantidad de niveles validados

  if (historialValidado.totalNivelesHistoricos !== estructura.totalNiveles) {
    throw new Error(
      "La cantidad de niveles individuales validados es inconsistente.",
    );
  }

  // devolver el resultado de la validacion individual

  return {
    medicionesIndividualesValidadas: true,

    corridaIdActual: estructura.corridaIdActual,

    prueba: estructura.prueba,

    lote: estructura.lote,

    equipo: estructura.equipo,

    fechaCorrida: estructura.fechaCorrida,

    totalNiveles: estructura.totalNiveles,

    nivelesControl: [...estructura.nivelesControl],

    limiteMedicionesPorNivel,

    limiteHistoricoPorNivel: limiteMedicionesPorNivel - 1,

    totalMediciones: medicionesValidadas.length,

    totalMedicionesActuales: intracorrida.totalMediciones,

    totalMedicionesHistoricas:
      medicionesValidadas.length - intracorrida.totalMediciones,

    totalNivelesConVentanaCompleta: historialesPorNivel.filter(
      (historial) => historial.ventanaCompleta,
    ).length,

    configuracion,

    historialesPorNivel,

    mediciones: medicionesValidadas,
  };
}

// validar las mediciones combinadas del historial integrado

function validarMedicionesCombinadasIntegradasWestgard(historialIntegrado) {
  // validar la estructura general

  const estructura = validarHistorialIntegradoWestgard(historialIntegrado);

  // validar las mediciones individuales

  const individuales =
    validarMedicionesIndividualesIntegradasWestgard(historialIntegrado);

  // obtener las mediciones combinadas

  const mediciones = historialIntegrado.medicionesCombinadas;

  // preparar la configuracion combinada

  const configuraciones = {
    1: [],

    2: [
      {
        regla: "4-1s",
        corridasRequeridas: 2,
        medicionesRequeridas: 4,
      },

      {
        regla: "10x",
        corridasRequeridas: 5,
        medicionesRequeridas: 10,
      },
    ],

    3: [
      {
        regla: "3-1s",
        corridasRequeridas: 1,
        medicionesRequeridas: 3,
      },

      {
        regla: "12x",
        corridasRequeridas: 4,
        medicionesRequeridas: 12,
      },
    ],
  };

  // obtener las reglas correspondientes

  const cantidadesPorNivel = estructura.cantidadesPorNivel;
  const hayRepeticiones = [...cantidadesPorNivel.values()].some(n => n === 2);
  const configuracion = configuraciones[estructura.totalNiveles].map(detalle => ({
    ...detalle,
    corridasRequeridas: 1 + Math.ceil((detalle.medicionesRequeridas - 1) / estructura.totalMedicionesActuales),
  }));

  // obtener los limites de corridas

  const limiteCorridas =
    configuracion.length > 0
      ? Math.max(...configuracion.map((detalle) => detalle.corridasRequeridas))
      : 0;

  const limiteMediciones = limiteCorridas * estructura.totalMedicionesActuales;

  // comprobar si aplica la evaluacion combinada

  if (!estructura.aplicaEvaluacionCombinada) {
    return {
      medicionesCombinadasValidadas: true,

      aplicaEvaluacionCombinada: false,

      corridaIdActual: estructura.corridaIdActual,

      prueba: estructura.prueba,

      lote: estructura.lote,

      equipo: estructura.equipo,

      fechaCorrida: estructura.fechaCorrida,

      totalNiveles: estructura.totalNiveles,

      nivelesControl: [...estructura.nivelesControl],

      limiteCorridas: 0,

      limiteCorridasHistoricas: 0,

      limiteMediciones: 0,

      totalCorridas: 0,

      totalCorridasHistoricas: 0,

      totalMediciones: 0,

      totalMedicionesActuales: 0,

      totalMedicionesHistoricas: 0,

      ventanaCompleta: false,

      configuracion: [],

      ventanas: [],

      corridas: [],

      mediciones: [],
    };
  }

  // comprobar el limite de mediciones

  if (mediciones.length > limiteMediciones) {
    throw new Error(
      "El historial combinado supera el limite permitido de mediciones.",
    );
  }

  // preparar las referencias individuales

  const individualesPorId = new Map();

  for (const medicion of individuales.mediciones) {
    individualesPorId.set(
      medicion.medicionId.toLowerCase(),

      medicion,
    );
  }

  // preparar los conjuntos de validacion

  const identificadoresMediciones = new Set();

  const identificadoresActuales = new Set();

  const corridasPorId = new Map();

  const medicionesValidadas = [];

  // validar cada medicion combinada

  for (const medicion of mediciones) {
    // validar la estructura de la medicion

    if (!medicion || typeof medicion !== "object" || Array.isArray(medicion)) {
      throw new Error("El historial combinado contiene una medicion invalida.");
    }

    // validar el identificador de la medicion

    if (
      typeof medicion.medicionId !== "string" ||
      !/^[a-fA-F0-9]{24}$/.test(medicion.medicionId)
    ) {
      throw new Error(
        "El historial combinado contiene un identificador de medicion invalido.",
      );
    }

    // evitar identificadores duplicados

    const medicionId = medicion.medicionId.toLowerCase();

    if (identificadoresMediciones.has(medicionId)) {
      throw new Error("El historial combinado contiene mediciones duplicadas.");
    }

    identificadoresMediciones.add(medicionId);

    // obtener la medicion individual de referencia

    const referencia = individualesPorId.get(medicionId);

    if (!referencia) {
      throw new Error(
        "La medicion combinada no existe en el historial individual validado.",
      );
    }

    // comprobar la correspondencia de los campos

    const camposReferencia = [
      "medicionId",

      "corridaId",

      "prueba",

      "nivelControl",

      "lote",

      "equipo",

      "parametroId",

      "versionParametros",

      "version",

      "mediaObjetivo",

      "desviacionEstandarObjetivo",

      "valor",

      "zScore",

      "tipoMedicion",

      "esCorridaActual",
      "numeroMedicion",
      "ordenAnalitico",
    ];

    for (const campo of camposReferencia) {
      if (medicion[campo] !== referencia[campo]) {
        throw new Error(
          `La medicion combinada de ${medicion.nivelControl} no coincide con el historial individual en ${campo}.`,
        );
      }
    }

    // validar el tipo de fecha

    if (
      typeof medicion.fecha !== "string" &&
      !(medicion.fecha instanceof Date)
    ) {
      throw new Error("El historial combinado contiene una fecha invalida.");
    }

    // interpretar la fecha

    const fechaMedicion = new Date(medicion.fecha);

    if (!Number.isFinite(fechaMedicion.getTime())) {
      throw new Error(
        "No se pudo interpretar la fecha de la medicion combinada.",
      );
    }

    // normalizar la fecha

    const fechaISO = fechaMedicion.toISOString();

    const fechaNormalizada = fechaISO.slice(0, 10);

    // evitar fechas de calendario inexistentes

    if (
      typeof medicion.fecha === "string" &&
      medicion.fecha.slice(0, 10) !== fechaNormalizada
    ) {
      throw new Error(
        "El historial combinado contiene una fecha de calendario invalida.",
      );
    }

    // comprobar la fecha de referencia

    if (fechaISO !== referencia.fecha) {
      throw new Error(
        "La fecha combinada no coincide con el historial individual.",
      );
    }

    // utilizar la medicion individual ya validada

    const medicionNormalizada = {
      ...referencia,
    };

    // identificar la corrida correspondiente

    const corridaId = medicionNormalizada.corridaId;

    // crear el grupo de la corrida

    if (!corridasPorId.has(corridaId)) {
      corridasPorId.set(
        corridaId,

        {
          corridaId,

          fecha: fechaNormalizada,

          esCorridaActual: medicionNormalizada.esCorridaActual,

          niveles: new Set(),

          mediciones: [],
        },
      );
    }

    // obtener la corrida registrada

    const corrida = corridasPorId.get(corridaId);

    // comprobar la consistencia de la fecha

    if (corrida.fecha !== fechaNormalizada) {
      throw new Error(
        "Una corrida combinada contiene mediciones de diferentes fechas.",
      );
    }

    // comprobar el indicador de corrida actual

    if (corrida.esCorridaActual !== medicionNormalizada.esCorridaActual) {
      throw new Error(
        "La corrida combinada contiene indicadores de corrida actual inconsistentes.",
      );
    }

    // evitar numeros de medicion duplicados dentro del nivel
    const numero = medicionNormalizada.numeroMedicion ?? 1;
    if (!Number.isInteger(numero) || numero < 1 || numero > cantidadesPorNivel.get(medicionNormalizada.nivelControl) ||
        corrida.mediciones.some(m => m.nivelControl === medicionNormalizada.nivelControl && (m.numeroMedicion ?? 1) === numero)) {
      throw new Error("Numero de medicion combinado invalido o duplicado.");
    }

    // registrar el nivel de control

    corrida.niveles.add(medicionNormalizada.nivelControl);

    // registrar la medicion dentro de la corrida

    corrida.mediciones.push(medicionNormalizada);

    // registrar las mediciones actuales

    if (medicionNormalizada.esCorridaActual) {
      identificadoresActuales.add(medicionId);
    }

    // registrar la medicion validada

    medicionesValidadas.push(medicionNormalizada);
  }

  // comprobar que esten todas las mediciones actuales

  if (identificadoresActuales.size !== estructura.totalMedicionesActuales) {
    throw new Error(
      "El historial combinado no contiene todas las mediciones de la corrida actual.",
    );
  }

  // comprobar el limite de corridas

  if (corridasPorId.size > limiteCorridas) {
    throw new Error(
      "El historial combinado supera el limite permitido de corridas.",
    );
  }

  // validar el orden general de las mediciones

  for (let i = 1; i < medicionesValidadas.length; i++) {
    const anterior = medicionesValidadas[i - 1];

    const actual = medicionesValidadas[i];

    if (anterior.fecha.slice(0, 10) > actual.fecha.slice(0, 10)) {
      throw new Error(
        "Las mediciones combinadas no estan en orden cronologico.",
      );
    }
  }

  // preparar las corridas combinadas validadas

  const corridasValidadas = [];

  const fechasRegistradas = new Set();

  // validar la composicion de cada corrida

  for (const corrida of corridasPorId.values()) {
    // comprobar la cantidad de mediciones

    if (corrida.mediciones.length !== estructura.totalMedicionesActuales) {
      throw new Error(
        "El historial combinado contiene una corrida incompleta.",
      );
    }

    // comprobar la cantidad de niveles

    if (corrida.niveles.size !== estructura.totalNiveles) {
      throw new Error(
        "La cantidad de niveles de la corrida combinada es incorrecta.",
      );
    }

    // comprobar la cantidad por nivel
    for (const nivel of estructura.nivelesControl) {
      if (corrida.mediciones.filter(m => m.nivelControl === nivel).length !== cantidadesPorNivel.get(nivel)) {
        throw new Error("Distribucion de mediciones combinadas incompatible.");
      }
    }

    // comprobar la composicion de los niveles

    if (
      !estructura.nivelesControl.every((nivel) => corrida.niveles.has(nivel))
    ) {
      throw new Error(
        "La corrida combinada contiene una composicion de niveles incompatible.",
      );
    }

    // evitar corridas duplicadas en una misma fecha

    if (fechasRegistradas.has(corrida.fecha)) {
      throw new Error(
        "El historial combinado contiene multiples corridas en una misma fecha.",
      );
    }

    fechasRegistradas.add(corrida.fecha);

    // comprobar la identidad de la corrida actual

    if (
      corrida.esCorridaActual !==
      (corrida.corridaId === estructura.corridaIdActual)
    ) {
      throw new Error(
        "La identidad de la corrida actual combinada es inconsistente.",
      );
    }

    // comprobar la fecha de la corrida actual

    if (corrida.esCorridaActual && corrida.fecha !== estructura.fechaCorrida) {
      throw new Error("La fecha de la corrida actual combinada es incorrecta.");
    }

    // impedir corridas historicas actuales o futuras

    if (!corrida.esCorridaActual && corrida.fecha >= estructura.fechaCorrida) {
      throw new Error(
        "El historial combinado contiene una corrida historica de la fecha actual o posterior.",
      );
    }

    // comprobar el orden analitico cuando hay mediciones repetidas
    if (hayRepeticiones && corrida.mediciones.some((m, i, lista) =>
      !Number.isInteger(m.ordenAnalitico) || m.ordenAnalitico < 1 || m.ordenAnalitico > 6 ||
      (i > 0 && m.ordenAnalitico <= lista[i - 1].ordenAnalitico))) {
      throw new Error("Orden analitico combinado invalido.");
    }

    // registrar la corrida validada

    corridasValidadas.push({
      corridaId: corrida.corridaId,

      fecha: corrida.fecha,

      esCorridaActual: corrida.esCorridaActual,

      nivelesControl: Array.from(corrida.niveles).sort(),

      totalMediciones: corrida.mediciones.length,

      mediciones: corrida.mediciones,
    });
  }

  // comprobar que exista la corrida actual

  const ultimaCorrida = corridasValidadas[corridasValidadas.length - 1];

  if (!ultimaCorrida || ultimaCorrida.esCorridaActual !== true) {
    throw new Error("El historial combinado no termina en la corrida actual.");
  }

  // comprobar que no se hayan omitido corridas individuales

  const fechaInicialCombinada = corridasValidadas[0].fecha;

  for (const medicion of individuales.mediciones) {
    const fecha = medicion.fecha.slice(0, 10);

    if (
      fecha >= fechaInicialCombinada &&
      !identificadoresMediciones.has(medicion.medicionId.toLowerCase())
    ) {
      throw new Error(
        "El historial combinado omite mediciones individuales dentro de su secuencia.",
      );
    }
  }

  // reutilizar la validacion multinivel del motor

  const historialValidado =
    prepararHistorialMultinivelWestgard(medicionesValidadas);

  if (
    historialValidado.historialValidado !== true ||
    historialValidado.parametrosValidados !== true ||
    historialValidado.identificadoresValidados !== true ||
    historialValidado.ordenEntreCorridasDeterminado !== true ||
    historialValidado.totalNivelesHistoricos !== estructura.totalNiveles ||
    historialValidado.totalCorridasHistoricas !== corridasValidadas.length
  ) {
    throw new Error(
      "No fue posible validar el historial combinado multinivel.",
    );
  }

  // calcular la cantidad de corridas disponibles

  const totalCorridas = corridasValidadas.length;

  const totalCorridasHistoricas = totalCorridas - 1;

  // preparar las ventanas de evaluacion combinada

  const ventanas = configuracion.map((detalle) => {
    const historialSuficiente = totalCorridas >= detalle.corridasRequeridas;

    return {
      regla: detalle.regla,

      corridasRequeridas: detalle.corridasRequeridas,

      medicionesRequeridas: detalle.medicionesRequeridas,

      corridasHistoricasRequeridas: detalle.corridasRequeridas - 1,

      corridasHistoricasDisponibles: totalCorridasHistoricas,

      corridasDisponibles: totalCorridas,

      historialSuficiente,

      estado: historialSuficiente
        ? "disponible_para_evaluacion"
        : "historial_insuficiente",
    };
  });

  // devolver el resultado de la validacion combinada

  return {
    medicionesCombinadasValidadas: true,

    aplicaEvaluacionCombinada: true,

    corridaIdActual: estructura.corridaIdActual,

    prueba: estructura.prueba,

    lote: estructura.lote,

    equipo: estructura.equipo,

    fechaCorrida: estructura.fechaCorrida,

    totalNiveles: estructura.totalNiveles,

    nivelesControl: [...estructura.nivelesControl],

    limiteCorridas,

    limiteCorridasHistoricas: limiteCorridas - 1,

    limiteMediciones,

    totalCorridas,

    totalCorridasHistoricas,

    totalMediciones: medicionesValidadas.length,

    totalMedicionesActuales: identificadoresActuales.size,

    totalMedicionesHistoricas:
      medicionesValidadas.length - identificadoresActuales.size,

    ventanaCompleta: totalCorridas === limiteCorridas,

    configuracion,

    ventanas,

    corridas: corridasValidadas,

    mediciones: medicionesValidadas,
  };
}

function evaluarWestgardAutomatico({
  mediciones,

  corridaIdActual,

  historialIntegrado,
} = {}) {
  // identificar la modalidad de entrada

  const utilizaHistorialIntegrado = historialIntegrado !== undefined;

  // preparar los conjuntos validados

  let intracorridaIntegrada = null;

  let individualesIntegradas = null;

  let combinadasIntegradas = null;

  // validar la nueva modalidad de entrada

  if (utilizaHistorialIntegrado) {
    // evitar combinar las dos modalidades

    if (mediciones !== undefined || corridaIdActual !== undefined) {
      throw new Error(
        "No se permite combinar mediciones tradicionales con un historial integrado.",
      );
    }

    // validar las mediciones intracorrida

    intracorridaIntegrada =
      validarMedicionesIntracorridaIntegradasWestgard(historialIntegrado);

    // validar las mediciones individuales

    individualesIntegradas =
      validarMedicionesIndividualesIntegradasWestgard(historialIntegrado);

    // validar las mediciones combinadas

    combinadasIntegradas =
      validarMedicionesCombinadasIntegradasWestgard(historialIntegrado);

    // establecer el historial individual como referencia general

    mediciones = individualesIntegradas.mediciones;

    // establecer el identificador de la corrida actual

    corridaIdActual = intracorridaIntegrada.corridaIdActual;
  }

  // 1. validar las mediciones recibidas.
  if (!Array.isArray(mediciones) || mediciones.length === 0) {
    throw new Error(
      "Debes proporcionar mediciones para la evaluación automática de Westgard.",
    );
  }

  // validar el identificador de la corrida.
  if (!corridaIdActual || !String(corridaIdActual).trim()) {
    throw new Error(
      "Debes proporcionar el identificador de la corrida actual.",
    );
  }

  // 2. validar el historial completo.
  const historial = prepararHistorialMultinivelWestgard(mediciones);

  // 3. normalizar los z-score utilizando
  // los parámetros objetivo originales.
  const medicionesNormalizadas = mediciones.map((medicion) => ({
    ...medicion,

    corridaId: String(medicion.corridaId),

    zScore: obtenerZDecimalWestgard(medicion).toNumber(),
  }));

  const identificadorActual = String(corridaIdActual);

  // 4. identificar las mediciones
  // correspondientes a la corrida actual.
  const medicionesActuales = medicionesNormalizadas.filter(
    (medicion) => medicion.corridaId === identificadorActual,
  );

  if (medicionesActuales.length === 0) {
    throw new Error("No se encontraron mediciones de la corrida actual.");
  }

  // 5. identificar automáticamente
  // los niveles procesados.
  const nivelesActuales = [
    ...new Set(medicionesActuales.map((medicion) => medicion.nivelControl)),
  ];

  const totalNiveles = nivelesActuales.length;

  const totalMediciones = medicionesActuales.length;

  // 6. preparar los datos generales
  // de la evaluación.
  const datosEvaluacion = {
    totalNiveles,

    totalMediciones,

    mediciones: medicionesNormalizadas,

    corridaIdActual: identificadorActual,
  };

  // 7. validar la corrida actual.
  const corridaValidada = validarCorridaActualWestgard(datosEvaluacion);

  // obtener la configuración automática.
  const configuracion = corridaValidada.configuracion;

  // evaluar las reglas intracorrida

  const evaluacionIntracorrida = evaluarCorridaWestgard({
    corridaId: identificadorActual,

    totalNiveles,

    totalMediciones,

    mediciones: utilizaHistorialIntegrado
      ? intracorridaIntegrada.mediciones
      : corridaValidada.medicionesActuales,
  });

  // 9. evaluar las reglas históricas
  // preparar los datos de la evaluacion individual

  const datosEvaluacionIndividual = {
    ...datosEvaluacion,

    mediciones: utilizaHistorialIntegrado
      ? individualesIntegradas.mediciones
      : datosEvaluacion.mediciones,
  };

  // evaluar las reglas historicas independientes

  const evaluacionIndependiente = evaluarHistorialPorNivelWestgard(
    datosEvaluacionIndividual,
  );

  // 10. evaluar las reglas combinadas.
  // preparar los datos de la evaluacion combinada

  const datosEvaluacionCombinada = {
    ...datosEvaluacion,

    mediciones: utilizaHistorialIntegrado
      ? combinadasIntegradas.aplicaEvaluacionCombinada
        ? combinadasIntegradas.mediciones
        : intracorridaIntegrada.mediciones
      : datosEvaluacion.mediciones,
  };

  // evaluar las reglas combinadas

  const evaluacionCombinada = evaluarHistorialCombinadoWestgard(
    datosEvaluacionCombinada,
  );

  // 11. consolidar todas las alertas.
  const consolidacion = consolidarAlertasWestgard({
    evaluacionIntracorrida,

    evaluacionIndependiente,

    evaluacionCombinada,
  });

  // 12. obtener las reglas configuradas.
  const reglasConfiguradas = [
    ...new Set([configuracion.advertencia, ...configuracion.reglas]),
  ];

  // comprobar que las alertas correspondan
  // a la configuración de la corrida.
  for (const alerta of consolidacion.alertas) {
    if (!reglasConfiguradas.includes(alerta.regla)) {
      throw new Error(
        `La regla ${alerta.regla} no pertenece a la configuración de la corrida actual.`,
      );
    }
  }

  // 13. identificar las reglas evaluadas.
  const reglasEvaluadas = [
    ...new Set([
      ...evaluacionIntracorrida.reglasEvaluadas,

      ...evaluacionIndependiente.resultadosPorNivel.flatMap(
        (nivel) => nivel.reglasEvaluadas,
      ),

      ...evaluacionCombinada.reglasEvaluadas,
    ]),
  ];

  // 14. identificar las reglas pendientes
  // según el alcance de la evaluación.
  const evaluacionesPendientes = [];

  // reglas intracorrida aplicables.
  const reglasIntracorrida = ["1-2s", "1-3s"];

  if (totalNiveles === 2) {
    reglasIntracorrida.push("2-2s", "R-4s");
  }

  if (totalNiveles === 3) {
    reglasIntracorrida.push("2de3-2s", "R-4s");
  }

  const reglasIntracorridaAplicables = reglasIntracorrida.filter((regla) =>
    reglasConfiguradas.includes(regla),
  );

  for (const regla of reglasIntracorridaAplicables) {
    if (!evaluacionIntracorrida.reglasEvaluadas.includes(regla)) {
      evaluacionesPendientes.push({
        regla,

        origen: "intracorrida",

        motivo: "regla_no_evaluada",
      });
    }
  }

  // reglas pendientes por nivel.
  for (const nivel of evaluacionIndependiente.resultadosPorNivel) {
    for (const detalle of nivel.detalleReglas) {
      if (nivel.reglasNoEvaluadas.includes(detalle.regla)) {
        evaluacionesPendientes.push({
          ...detalle,

          origen: "historico_por_nivel",

          nivelControl: nivel.nivelControl,

          motivo: detalle.estado,
        });
      }
    }
  }

  // reglas combinadas pendientes.
  for (const detalle of evaluacionCombinada.detalleReglas) {
    if (detalle.ventanasEvaluadas === 0) {
      evaluacionesPendientes.push({
        ...detalle,

        origen: "combinado",

        motivo: detalle.estado,
      });
    }
  }

  // comprobar que ninguna regla configurada
  // haya quedado fuera de las evaluaciones.
  for (const regla of reglasConfiguradas) {
    const fueEvaluada = reglasEvaluadas.includes(regla);

    const estaPendiente = evaluacionesPendientes.some(
      (pendiente) => pendiente.regla === regla,
    );

    if (!fueEvaluada && !estaPendiente) {
      evaluacionesPendientes.push({
        regla,

        origen: "motor_general",

        motivo: "regla_sin_evaluacion",
      });
    }
  }

  // obtener las reglas pendientes distintas.
  const reglasPendientes = [
    ...new Set(evaluacionesPendientes.map((pendiente) => pendiente.regla)),
  ];

  // 15. determinar si todas las
  // evaluaciones aplicables están completas.
  const evaluacionCompleta =
    evaluacionesPendientes.length === 0 &&
    evaluacionIndependiente.evaluacionCompleta === true &&
    evaluacionCombinada.evaluacionCompleta === true;

  // 16. determinar el estado general.
  const estadoGeneral = determinarEstadoGeneralWestgard({
    alertas: consolidacion.alertas,

    evaluacionCompleta,
  });

  // 17. generar la respuesta general.
  return {
    metodo: "Evaluación automática general de Westgard",

    versionEvaluacion: "1.0.0-desarrollo",

    corridaId: identificadorActual,

    fechaCorrida: corridaValidada.fechaCorrida,

    prueba: historial.prueba,

    equipo: historial.equipo,

    modalidad: "control_diario",

    totalNiveles,

    totalMediciones,

    nivelesEvaluados: nivelesActuales,

    totalNivelesHistoricos: historial.totalNivelesHistoricos,

    totalMedicionesHistoricas: historial.totalMedicionesHistoricas,

    totalCorridasHistoricas: historial.totalCorridasHistoricas,

    configuracion,

    conjuntosControl: historial.conjuntosControl,

    parametrosUtilizados:
      historial.validacionEstadistica.parametrosPorNivel.filter((parametro) =>
        nivelesActuales.includes(parametro.nivelControl),
      ),

    medicionesEvaluadas: corridaValidada.medicionesActuales,

    reglasConfiguradas,

    reglasEvaluadas,

    reglasNoEvaluadas: reglasConfiguradas.filter(
      (regla) => !reglasEvaluadas.includes(regla),
    ),

    reglasPendientes,

    totalEvaluacionesPendientes: evaluacionesPendientes.length,

    evaluacionesPendientes,

    totalAlertas: consolidacion.totalAlertas,

    totalRechazos: consolidacion.totalRechazos,

    totalAdvertencias: consolidacion.totalAdvertencias,

    totalReglasDetectadas: consolidacion.totalReglasDetectadas,

    reglasDetectadas: consolidacion.reglasDetectadas,

    resumenPorOrigen: consolidacion.resumenPorOrigen,

    resumenPorRegla: consolidacion.resumenPorRegla,

    alertas: consolidacion.alertas,

    evaluacionIntracorrida,

    evaluacionIndependiente,

    evaluacionCombinada,

    estado: estadoGeneral.estado,

    tieneRechazos: estadoGeneral.tieneRechazos,

    tieneAdvertencias: estadoGeneral.tieneAdvertencias,

    evaluacionCompleta,

    mensaje: estadoGeneral.mensaje,
  };
}

function consolidarAlertasWestgard({
  evaluacionIntracorrida,
  evaluacionIndependiente,
  evaluacionCombinada,
}) {
  // identificar las tres fuentes de alertas.
  const evaluaciones = [
    {
      origen: "intracorrida",
      resultado: evaluacionIntracorrida,
    },
    {
      origen: "historico_por_nivel",
      resultado: evaluacionIndependiente,
    },
    {
      origen: "combinado",
      resultado: evaluacionCombinada,
    },
  ];

  // reglas disponibles en nuestro motor.
  const tiposPorRegla = {
    "1-2s": "advertencia",
    "1-3s": "rechazo",
    "2-2s": "rechazo",
    "R-4s": "rechazo",
    "4-1s": "rechazo",
    "10x": "rechazo",
    "2de3-2s": "rechazo",
    "3-1s": "rechazo",
    "12x": "rechazo",
  };

  const alertas = [];

  const resumenPorOrigen = [];

  // recorrer las tres evaluaciones.
  for (const evaluacion of evaluaciones) {
    const { origen, resultado } = evaluacion;

    // validar el resultado recibido.
    if (!resultado || !Array.isArray(resultado.alertas)) {
      throw new Error(
        `La evaluación ${origen} no contiene un arreglo de alertas válido.`,
      );
    }

    const alertasVistas = new Set();
    let totalRechazos = 0;

    let totalAdvertencias = 0;

    // recorrer las alertas de cada evaluación.
    for (const alerta of resultado.alertas) {
      // validar la estructura de la alerta.
      if (
        !alerta ||
        typeof alerta.regla !== "string" ||
        !Object.hasOwn(tiposPorRegla, alerta.regla)
      ) {
        throw new Error(
          `Se encontró una regla de Westgard inválida en la evaluación ${origen}.`,
        );
      }

      // validar que el tipo de alerta
      // corresponda a la regla detectada.
      if (alerta.tipo !== tiposPorRegla[alerta.regla]) {
        throw new Error(
          `El tipo de alerta de la regla ${alerta.regla} no es válido.`,
        );
      }

      // crear una copia de la alerta
      // para conservar sus evidencias.
      const alertaConsolidada = structuredClone(alerta);

      // identificar la evaluación de origen.
      alertaConsolidada.origen = origen;

      // conservar el alcance original,
      // cuando esté disponible.
      alertaConsolidada.alcance = alerta.alcance || origen;

      // eliminar solamente copias idénticas dentro del mismo origen.
      const firma = JSON.stringify(alertaConsolidada);
      if (alertasVistas.has(firma)) continue;
      alertasVistas.add(firma);

      // asignar un identificador local
      // dentro del resultado consolidado.
      alertaConsolidada.numeroAlerta = alertas.length + 1;

      alertas.push(alertaConsolidada);

      // clasificar las alertas.
      if (alerta.tipo === "rechazo") {
        totalRechazos++;
      } else {
        totalAdvertencias++;
      }
    }

    // generar el resumen de cada evaluación.
    resumenPorOrigen.push({
      origen,

      totalAlertas: totalRechazos + totalAdvertencias,

      totalRechazos,

      totalAdvertencias,
    });
  }

  // identificar las reglas distintas detectadas.
  const reglasDetectadas = [...new Set(alertas.map((alerta) => alerta.regla))];

  // agrupar las alertas por regla.
  const resumenPorRegla = reglasDetectadas.map((regla) => {
    const alertasRegla = alertas.filter((alerta) => alerta.regla === regla);

    const origenes = [...new Set(alertasRegla.map((alerta) => alerta.origen))];

    const alcances = [...new Set(alertasRegla.map((alerta) => alerta.alcance))];

    return {
      regla,

      tipo: tiposPorRegla[regla],

      totalAlertas: alertasRegla.length,

      origenes,

      alcances,

      numerosAlertas: alertasRegla.map((alerta) => alerta.numeroAlerta),
    };
  });

  // obtener las cantidades generales.
  const totalRechazos = alertas.filter(
    (alerta) => alerta.tipo === "rechazo",
  ).length;

  const totalAdvertencias = alertas.filter(
    (alerta) => alerta.tipo === "advertencia",
  ).length;

  return {
    metodo: "Consolidación de alertas y evidencias de Westgard",

    totalEvaluaciones: evaluaciones.length,

    totalAlertas: alertas.length,

    totalRechazos,

    totalAdvertencias,

    totalReglasDetectadas: reglasDetectadas.length,

    reglasDetectadas,

    resumenPorOrigen,

    resumenPorRegla,

    alertas,

    alertasConsolidadas: true,
  };
}

function determinarEstadoGeneralWestgard({ alertas, evaluacionCompleta }) {
  // validar el arreglo de alertas.
  if (!Array.isArray(alertas)) {
    throw new Error(
      "Las alertas de Westgard deben proporcionarse en un arreglo.",
    );
  }

  // validar el estado de completitud.
  if (typeof evaluacionCompleta !== "boolean") {
    throw new Error(
      "Debes indicar si la evaluación de Westgard está completa.",
    );
  }

  // validar todas las alertas recibidas.
  for (const alerta of alertas) {
    if (
      !alerta ||
      typeof alerta.regla !== "string" ||
      !alerta.regla.trim() ||
      !["advertencia", "rechazo"].includes(alerta.tipo)
    ) {
      throw new Error("Se encontró una alerta de Westgard inválida.");
    }
  }

  // identificar alertas de rechazo.
  const alertasRechazo = alertas.filter((alerta) => alerta.tipo === "rechazo");

  // identificar alertas de advertencia.
  const alertasAdvertencia = alertas.filter(
    (alerta) => alerta.tipo === "advertencia",
  );

  const totalRechazos = alertasRechazo.length;

  const totalAdvertencias = alertasAdvertencia.length;

  let estado;
  let mensaje;

  // prioridad 1:
  // rechazo.
  if (totalRechazos > 0) {
    estado = "rechazo";

    mensaje = "Se detectaron reglas de rechazo de Westgard.";

    // prioridad 2:
    // advertencia.
  } else if (totalAdvertencias > 0) {
    estado = "advertencia";

    mensaje = "Se detectaron advertencias de Westgard sin reglas de rechazo.";

    // prioridad 3:
    // evaluación parcial.
  } else if (!evaluacionCompleta) {
    estado = "evaluacion_parcial";

    mensaje =
      "No se detectaron alertas en las reglas evaluadas, pero existen evaluaciones pendientes.";

    // prioridad 4:
    // sin alertas.
  } else {
    estado = "sin_alertas";

    mensaje = "No se detectaron alertas en las reglas de Westgard aplicables.";
  }

  return {
    metodo: "Determinación del estado general de Westgard",

    estado,

    totalAlertas: alertas.length,

    totalRechazos,

    totalAdvertencias,

    tieneRechazos: totalRechazos > 0,

    tieneAdvertencias: totalAdvertencias > 0,

    alertasRechazo,

    alertasAdvertencia,

    evaluacionCompleta,

    mensaje,
  };
}

function evaluarReglasHistoricasAutomaticas({
  totalNiveles,
  totalMediciones,
  mediciones,
  corridaIdActual,
}) {
  // validar el identificador de la corrida actual.
  if (!corridaIdActual) {
    throw new Error(
      "Debes proporcionar el identificador de la corrida actual.",
    );
  }

  // obtener las reglas históricas configuradas.
  const configuracion = obtenerReglasHistoricasWestgard(
    totalNiveles,
    totalMediciones,
  );

  // validar el historial recibido.
  if (!Array.isArray(mediciones) || mediciones.length === 0) {
    throw new Error("Debes proporcionar las mediciones del historial.");
  }

  // por ahora, la nueva evaluación histórica
  // se limita a configuraciones de un solo nivel.
  if (totalNiveles !== 1) {
    throw new Error(
      "La evaluación histórica de múltiples niveles está pendiente de adaptación.",
    );
  }

  const nivelControl = mediciones[0]?.nivelControl;

  // evitar mezclar niveles de control.
  if (
    typeof nivelControl !== "string" ||
    !nivelControl.trim() ||
    mediciones.some(
      (m) =>
        !m ||
        !m.corridaId ||
        m.nivelControl !== nivelControl ||
        !Number.isFinite(m.zScore),
    )
  ) {
    throw new Error(
      "El historial debe contener mediciones válidas del mismo nivel.",
    );
  }

  // campos que identifican el conjunto de control.
  const camposConjunto = ["prueba", "lote", "equipo", "versionParametros"];

  // validar que todas las mediciones tengan
  // los datos necesarios del conjunto de control.
  for (const campo of camposConjunto) {
    const campoInvalido = mediciones.some(
      (m) => typeof m[campo] !== "string" || !m[campo].trim(),
    );

    if (campoInvalido) {
      throw new Error(
        `Todas las mediciones deben proporcionar un valor válido para ${campo}.`,
      );
    }
  }

  // obtener los datos del conjunto de referencia.
  const conjuntoControl = {
    prueba: mediciones[0].prueba,
    nivelControl,
    lote: mediciones[0].lote,
    equipo: mediciones[0].equipo,
    versionParametros: mediciones[0].versionParametros,
  };

  // evitar mezclar conjuntos de control diferentes.
  for (const campo of camposConjunto) {
    const existeDiferencia = mediciones.some(
      (m) => m[campo] !== conjuntoControl[campo],
    );

    if (existeDiferencia) {
      throw new Error(
        `No se pueden mezclar mediciones con diferente ${campo}.`,
      );
    }
  }
  // admitir una o dos mediciones actuales del mismo nivel.
  if (![1, 2].includes(totalMediciones)) {
    throw new Error(
      "La evaluación histórica diaria requiere una o dos mediciones por nivel.",
    );
  }

  // validar el orden cronológico antes de
  // ejecutar las reglas históricas.
  validarOrdenCronologicoWestgard(mediciones);

  // conservar el orden original del historial.
  const historial = [...mediciones];

  const esCorridaActual = (medicion) =>
    String(medicion.corridaId) === String(corridaIdActual);

  const medicionesActuales = historial.filter(esCorridaActual);

  if (medicionesActuales.length !== totalMediciones) {
    throw new Error(
      "Las mediciones de la corrida actual no coinciden con la configuración.",
    );
  }

  // la corrida actual debe estar al final del historial.
  if (!historial.slice(-totalMediciones).every(esCorridaActual)) {
    throw new Error(
      "La corrida actual debe encontrarse al final del historial.",
    );
  }

  // cantidad mínima de mediciones por regla.
  const minimos = {
    "2-2s": 2,
    "4-1s": 4,
    "10x": 10,
    "3-1s": 3,
    "12x": 12,
  };

  const funciones = {
    "2-2s": evaluarRegla22sHistorica,
    "4-1s": evaluarRegla41s,
    "10x": evaluarRegla10x,
    "3-1s": evaluarRegla31s,
    "12x": evaluarRegla12x,
  };

  const alertas = [];
  const reglasEvaluadas = [];
  const reglasNoEvaluadas = [];
  const detalleReglas = [];

  // ejecutar las reglas correspondientes.
  for (const regla of configuracion.reglasHistoricas) {
    const minimo = minimos[regla];

    let ventanasEvaluadas = 0;
    const alertasRegla = [];

    // evaluar únicamente ventanas que terminan
    // en una medición de la corrida actual.
    for (
      let i = historial.length - totalMediciones;
      i < historial.length;
      i++
    ) {
      if (i + 1 < minimo) {
        continue;
      }

      const ventana = historial.slice(i + 1 - minimo, i + 1);

      // la regla histórica 2-2s requiere
      // mediciones de corridas diferentes.
      if (
        regla === "2-2s" &&
        String(ventana[0].corridaId) === String(ventana[1].corridaId)
      ) {
        continue;
      }

      const resultado = funciones[regla](ventana, corridaIdActual);

      ventanasEvaluadas++;

      alertasRegla.push(
        ...resultado.alertas.map((alerta) => ({
          ...alerta,
          alcance: "historico",
          corridaId: corridaIdActual,
          nivelControl,
          mediciones: ventana,
        })),
      );
    }

    if (ventanasEvaluadas === 0) {
      reglasNoEvaluadas.push(regla);

      detalleReglas.push({
        regla,
        estado: "sin_ventana_historica",
        medicionesRequeridas: minimo,
        medicionesDisponibles: historial.length,
      });

      continue;
    }

    reglasEvaluadas.push(regla);

    alertas.push(...alertasRegla);

    detalleReglas.push({
      regla,
      estado: alertasRegla.length > 0 ? "rechazo" : "sin_alertas",
      ventanasEvaluadas,
    });
  }

  return {
    metodo: "Evaluación automática histórica de Westgard",
    corridaId: corridaIdActual,
    conjuntoControl,
    totalNiveles,
    totalMedicionesConfiguracion: totalMediciones,
    totalMedicionesHistoricas: historial.length,
    reglasConfiguradas: configuracion.reglasHistoricas,
    reglasEvaluadas,
    reglasNoEvaluadas,
    detalleReglas,
    alertas,
    estado:
      alertas.length > 0
        ? "rechazo"
        : reglasNoEvaluadas.length > 0
          ? "evaluacion_parcial"
          : "sin_alertas",
    evaluacionCompleta: reglasNoEvaluadas.length === 0,
  };
}

module.exports = {
  evaluarWestgard,
  prepararCorridaWestgard,
  evaluarReglaR4s,
  evaluarCorridaWestgard,
  obtenerSecuenciasWestgard,
  evaluarRegla41s,
  evaluarRegla10x,
  prepararHistorialWestgard,
  evaluarHistorialWestgard,
  evaluarRegla31s,
  evaluarRegla2de3_2s,
  obtenerConfiguracionWestgard,
  evaluarRegla12x,
  evaluarRegla22sHistorica,
  obtenerReglasHistoricasWestgard,
  evaluarReglasHistoricasAutomaticas,
  validarOrdenCronologicoWestgard,
  obtenerConfiguracionDiariaWestgard,
  agruparHistorialWestgardPorNivel,
  validarIdentidadHistorialWestgard,
  prepararHistorialMultinivelWestgard,
  validarCorridaActualWestgard,
  obtenerReglasHistoricasPorNivelWestgard,
  evaluarHistorialPorNivelWestgard,
  agruparHistorialWestgardPorCorrida,
  prepararVentanasCombinadasWestgard,
  evaluarHistorialCombinadoWestgard,
  validarParametrosEstadisticosWestgard,
  validarIdentificadoresCorridasWestgard,
  determinarEstadoGeneralWestgard,
  consolidarAlertasWestgard,
  evaluarWestgardAutomatico,
  validarHistorialIntegradoWestgard,
  validarMedicionesIntracorridaIntegradasWestgard,
  validarMedicionesIndividualesIntegradasWestgard,
  validarMedicionesCombinadasIntegradasWestgard,
};