const { jStat } = require("jstat");
const { convertirDecimal } = require("./precisionEstadistica");

// prueba de grubbs para detectar un posible valor atípico
function pruebaGrubbs(mediciones, nivelSignificancia = 0.05) {
  // validar el conjunto de datos
  if (!Array.isArray(mediciones) || mediciones.length < 3) {
    return {
      error:
        "Se necesitan al menos 3 mediciones para realizar la prueba de Grubbs.",
    };
  }

  // validar valores
  if (!mediciones.every((m) => Number.isFinite(m.valor))) {
    return {
      error: "Todas las mediciones deben contener valores numéricos válidos.",
    };
  }

  const n = mediciones.length;
  const valores = mediciones.map((m) => m.valor);

  // calcular media
  const suma = valores.reduce((a, b) => a + b, 0);
  const media = suma / n;

  // desviación estándar muestral
  const sumaCuadrados = valores.reduce(
    (suma, valor) => suma + Math.pow(valor - media, 2),
    0,
  );

  const desviacionEstandar = Math.sqrt(sumaCuadrados / (n - 1));

  if (desviacionEstandar === 0) {
    return {
      error:
        "No se puede realizar Grubbs porque todas las mediciones son iguales.",
    };
  }

  // identificar mínimo y máximo
  const valorMinimo = Math.min(...valores);
  const valorMaximo = Math.max(...valores);

  const medicionMinima = mediciones.find((m) => m.valor === valorMinimo);
  const medicionMaxima = mediciones.find((m) => m.valor === valorMaximo);

  // calcular distancias
  const distanciaInferior = media - valorMinimo;
  const distanciaSuperior = valorMaximo - media;

  const distanciaMaxima = Math.max(distanciaInferior, distanciaSuperior);

  // identificar el extremo más alejado
  const esExtremoInferior = distanciaInferior > distanciaSuperior;
  const esExtremoSuperior = distanciaSuperior > distanciaInferior;
  const hayEmpate = distanciaInferior === distanciaSuperior;

  let valorSospechoso = null;
  let medicionSospechosa = null;
  let ladoSospechoso = null;
  let indiceSospechoso = null;

  if (!hayEmpate) {
    valorSospechoso = esExtremoInferior ? valorMinimo : valorMaximo;

    medicionSospechosa = esExtremoInferior ? medicionMinima : medicionMaxima;

    indiceSospechoso = mediciones.indexOf(medicionSospechosa);

    ladoSospechoso = esExtremoInferior ? "Inferior" : "Superior";
  }

  // estadístico g
  const G = distanciaMaxima / desviacionEstandar;

  // valor crítico bilateral
  const alfa = nivelSignificancia;

  const tCritico = jStat.studentt.inv(1 - alfa / (2 * n), n - 2);

  const Gcritico =
    ((n - 1) / Math.sqrt(n)) *
    Math.sqrt(Math.pow(tCritico, 2) / (n - 2 + Math.pow(tCritico, 2)));


  // ==========================================
  // resultado de la prueba de grubbs
  // ==========================================

  const superaValorCritico = G > Gcritico;

  // un empate entre extremos requiere revisión
  // cuando el estadístico supera el valor crítico.
  const requiereRevisionEmpate =
    hayEmpate && superaValorCritico;

  // solo identificar un valor atípico individual
  // cuando no existe empate entre los extremos.
  const esAtipico =
    superaValorCritico && !hayEmpate;

  let resultado = "";

  if (requiereRevisionEmpate) {
    resultado =
      "Empate entre extremos con posible atipicidad: requiere revisión";
  } else if (esAtipico) {
    resultado = "Posible valor atípico detectado";
  } else {
    resultado = "No se detectaron valores atípicos";
  }

  return {
    metodo: "Prueba de Grubbs",
    numeroMediciones: n,

    media: Number(media.toFixed(4)),
    desviacionEstandar: Number(
      desviacionEstandar.toFixed(4)
    ),

    valorMinimo,
    fechaValorMinimo: medicionMinima.fecha,

    valorMaximo,
    fechaValorMaximo: medicionMaxima.fecha,

    distanciaInferior: Number(
      distanciaInferior.toFixed(4)
    ),
    distanciaSuperior: Number(
      distanciaSuperior.toFixed(4)
    ),
    distanciaMaxima: Number(
      distanciaMaxima.toFixed(4)
    ),

    valorSospechoso,
    indiceSospechoso,

    fechaValorSospechoso: medicionSospechosa
      ? medicionSospechosa.fecha
      : null,

    ladoSospechoso,
    hayEmpate,

    estadisticoG: G,
    valorCritico: Gcritico,

    nivelSignificancia: alfa,

    superaValorCritico,
    requiereRevisionEmpate,
    esAtipico,

    resultado,
  };
}

function pruebaGrubbsPrecisa(mediciones, nivelSignificancia = 0.05) {
  // validar el conjunto de datos
  if (!Array.isArray(mediciones) || mediciones.length < 3) {
    return {
      error:
        "Se necesitan al menos 3 mediciones para realizar la prueba de Grubbs.",
    };
  }

  // validar valores
  if (!Array.from(mediciones).every((m) => m && Number.isFinite(m.valor))) {
    return {
      error: "Todas las mediciones deben contener valores numéricos válidos.",
    };
  }

  const n = mediciones.length;
  const valores = mediciones.map((m) => m.valor);

  // calcular media
  if (!Number.isFinite(nivelSignificancia) || nivelSignificancia <= 0 || nivelSignificancia >= 1) return { error: "Nivel de significancia invalido." };
  const decimales = valores.map(v => convertirDecimal(v));
  const mediaDecimal = decimales.reduce((a,b) => a.plus(b), convertirDecimal(0)).div(n);
  const deDecimal = decimales.reduce((a,b) => a.plus(b.minus(mediaDecimal).pow(2)), convertirDecimal(0)).div(n-1).sqrt();
  const media = mediaDecimal.toNumber();
  const desviacionEstandar = deDecimal.toNumber();
  if (!Number.isFinite(media) || !Number.isFinite(desviacionEstandar) || (!mediaDecimal.isZero() && media === 0) || (deDecimal.gt(0) && desviacionEstandar === 0)) return { error: "Resultados fuera del rango numerico." };
  if (desviacionEstandar === 0) {
    return {
      error:
        "No se puede realizar Grubbs porque todas las mediciones son iguales.",
    };
  }

  // identificar mínimo y máximo
  const valorMinimo = Math.min(...valores);
  const valorMaximo = Math.max(...valores);

  const medicionMinima = mediciones.find((m) => m.valor === valorMinimo);
  const medicionMaxima = mediciones.find((m) => m.valor === valorMaximo);

  // calcular distancias
  const inferior = mediaDecimal.minus(convertirDecimal(valorMinimo));
  const superior = convertirDecimal(valorMaximo).minus(mediaDecimal);
  const comparacion = inferior.comparedTo(superior);
  const distanciaInferior = inferior.toNumber();
  const distanciaSuperior = superior.toNumber();
  const maxima = comparacion >= 0 ? inferior : superior;
  const distanciaMaxima = maxima.toNumber();
  if (![distanciaInferior, distanciaSuperior, distanciaMaxima].every(Number.isFinite)) return { error: "Distancias fuera del rango numerico." };
  const esExtremoInferior = comparacion > 0;
  const hayEmpate = comparacion === 0;

  let valorSospechoso = null;
  let medicionSospechosa = null;
  let ladoSospechoso = null;
  let indiceSospechoso = null;

  if (!hayEmpate) {
    valorSospechoso = esExtremoInferior ? valorMinimo : valorMaximo;

    medicionSospechosa = esExtremoInferior ? medicionMinima : medicionMaxima;

    indiceSospechoso = mediciones.indexOf(medicionSospechosa);

    ladoSospechoso = esExtremoInferior ? "Inferior" : "Superior";
  }

  // estadístico g
  const G = maxima.div(deDecimal).toNumber();

  // valor crítico bilateral
  const alfa = nivelSignificancia;

  const tCritico = jStat.studentt.inv(1 - alfa / (2 * n), n - 2);

  const Gcritico =
    ((n - 1) / Math.sqrt(n)) *
    Math.sqrt(Math.pow(tCritico, 2) / (n - 2 + Math.pow(tCritico, 2)));

  // ==========================================
  // resultado de la prueba de grubbs
  // ==========================================

  if (!Number.isFinite(G) || !Number.isFinite(Gcritico) || Gcritico <= 0) return { error: "Valor critico invalido." };
  const superaValorCritico = G > Gcritico;

  // un empate entre extremos requiere revisión
  // cuando el estadístico supera el valor crítico.
  const requiereRevisionEmpate =
    hayEmpate && superaValorCritico;

  // solo identificar un valor atípico individual
  // cuando no existe empate entre los extremos.
  const esAtipico =
    superaValorCritico && !hayEmpate;

  let resultado = "";

  if (requiereRevisionEmpate) {
    resultado =
      "Empate entre extremos con posible atipicidad: requiere revisión";
  } else if (esAtipico) {
    resultado = "Posible valor atípico detectado";
  } else {
    resultado = "No se detectaron valores atípicos";
  }

  return {
    metodo: "Prueba de Grubbs",
    numeroMediciones: n,

    media: media,
    desviacionEstandar: desviacionEstandar,

    valorMinimo,
    fechaValorMinimo: medicionMinima.fecha,

    valorMaximo,
    fechaValorMaximo: medicionMaxima.fecha,

    distanciaInferior: distanciaInferior,
    distanciaSuperior: distanciaSuperior,
    distanciaMaxima: distanciaMaxima,

    valorSospechoso,
    indiceSospechoso,

    fechaValorSospechoso: medicionSospechosa
      ? medicionSospechosa.fecha
      : null,

    ladoSospechoso,
    hayEmpate,

    estadisticoG: G,
    valorCritico: Gcritico,

    nivelSignificancia: alfa,

    superaValorCritico,
    requiereRevisionEmpate,
    esAtipico,

    resultado,
  };
}


module.exports = { pruebaGrubbs, pruebaGrubbsPrecisa };
