const { calcularLimiteControlDecimal } = require("./precisionEstadistica");
const { ChartJSNodeCanvas } = require("chartjs-node-canvas");

const ancho = 1200;
const alto = 650;

const chartJSNodeCanvas = new ChartJSNodeCanvas({
  width: ancho,
  height: alto,
  backgroundColour: "white"
});

async function generarGraficaLeveyJennings(datos) {

  const {
    prueba,
    nivelControl,
    lote,
    equipo,
    version,
    media,
    desviacionEstandar,
    resultados,
    alertas = [],
    medicionesDestacadas = [],
    etapa = "inicial",
    sinLimites = false,
    notaPreliminar = ""
  } = datos;

  // validar los parametros estadisticos

  if (sinLimites && etapa !== "preliminar") throw new Error("Modo sin limites no permitido.");
  if (!sinLimites && (
    !Number.isFinite(media) ||
    !Number.isFinite(desviacionEstandar) ||
    desviacionEstandar <= 0
  )) {
    throw new Error(
      "Los parametros estadisticos no son validos."
    );
  }

  // validar las mediciones recibidas

  if (
    !Array.isArray(resultados) ||
    resultados.length === 0
  ) {
    throw new Error(
      "No existen mediciones para generar la grafica."
    );
  }

  for (const resultado of resultados) {

    if (
      !resultado ||
      !Number.isFinite(resultado.valor) ||
      !resultado.fecha ||
      !Number.isFinite(
        new Date(resultado.fecha).getTime()
      )
    ) {
      throw new Error(
        "Existe una medicion no valida."
      );
    }

  }

  if (!Array.isArray(alertas)) {
    throw new Error(
      "Las alertas deben proporcionarse como un arreglo."
    );
  }

  // preparar las fechas de las mediciones

  const fechas = resultados.map(resultado =>
    new Date(resultado.fecha).toLocaleDateString(
      "es-MX",
      {
        timeZone: "UTC"
      }
    )
  );

  const valores = resultados.map(
    resultado => resultado.valor
  );

  // identificar cuando existe una sola medicion

const medicionUnica = resultados.length === 1;

const etiquetasGrafica = medicionUnica
  ? ["", fechas[0], ""]
  : fechas;

const valoresGrafica = medicionUnica
  ? [null, valores[0], null]
  : valores;

const coloresGrafica = medicionUnica
  ? null
  : [];

  // calcular los limites de control

  const limites = sinLimites ? null : {
    menos3DE: calcularLimiteControlDecimal(media, desviacionEstandar, -3).toNumber(),
    menos2DE: calcularLimiteControlDecimal(media, desviacionEstandar, -2).toNumber(),
    menos1DE: calcularLimiteControlDecimal(media, desviacionEstandar, -1).toNumber(),
    media,
    mas1DE: calcularLimiteControlDecimal(media, desviacionEstandar, 1).toNumber(),
    mas2DE: calcularLimiteControlDecimal(media, desviacionEstandar, 2).toNumber(),
    mas3DE: calcularLimiteControlDecimal(media, desviacionEstandar, 3).toNumber()
  };

  if (!sinLimites && (
    Object.values(limites).some(
      limite => !Number.isFinite(limite)
    ) || new Set(Object.values(limites)).size !== 7
  )) {
    throw new Error(
      "Los limites de control no son validos."
    );
  }

  // preparar las alertas asociadas a cada medicion

  const alertasPorMedicion = new Map();

  for (const alerta of alertas) {

    if (
      !alerta ||
      !alerta.medicionId ||
      !["rechazo", "advertencia"].includes(
        alerta.tipo
      )
    ) {
      continue;
    }

    const id = String(alerta.medicionId);

    if (!alertasPorMedicion.has(id)) {
      alertasPorMedicion.set(id, []);
    }

    alertasPorMedicion.get(id).push(alerta);

  }

  // determinar el color de cada medicion

  const colores = resultados.map(resultado => {

    if (etapa === "preliminar" && resultado.estado === "pendiente_revision") return "#9333ea";
    const id = resultado.medicionId
      ? String(resultado.medicionId)
      : null;

    const alertasMedicion =
      alertasPorMedicion.get(id) || [];

    if (
      alertasMedicion.some(
        alerta => alerta.tipo === "rechazo"
      )
    ) {
      return "#dc2626";
    }

    if (
      alertasMedicion.some(
        alerta => alerta.tipo === "advertencia"
      )
    ) {
      return "#f59e0b";
    }

    return "#2563eb";

  });

  // calcular los limites visibles del eje vertical

  const minimo = Math.min(
    ...(sinLimites ? [] : [limites.menos3DE]),
    ...valores
  );

  const maximo = Math.max(
    ...(sinLimites ? [] : [limites.mas3DE]),
    ...valores
  );

  const margen = Math.max(
    sinLimites ? Math.max(Math.abs(maximo), Math.abs(minimo), 1) * 0.05 : desviacionEstandar * 0.5,
    (maximo - minimo) * 0.05
  );

  const minimoVisible = minimo - margen;
  const maximoVisible = maximo + margen;

  if (
    !Number.isFinite(minimoVisible) ||
    !Number.isFinite(maximoVisible)
  ) {
    throw new Error(
      "El rango de la grafica no es valido."
    );
  }

  // preparar las lineas horizontales

// extender los limites sobre todo el eje horizontal

const linea = valor =>
  etiquetasGrafica.map(() => valor);

  const formatearNumero = valor =>
    String(valor);

  function crearLineaControl(
    etiqueta,
    valor,
    color,
    segmentos = [6, 4]
  ) {

    return {
      label: `${etiqueta} (${formatearNumero(valor)})`,
      data: linea(valor),
      borderColor: color,
      borderDash: segmentos,
      borderWidth: 1.5,
      pointRadius: 0,
      fill: false,
      order: 2
    };

  }

  // preparar la identificacion de la grafica

  const titulo = [
    etapa === "preliminar" ? "Gráfica preliminar - no validada" : "Gráfica Levey-Jennings",
    prueba || "Control",
    nivelControl
  ].filter(Boolean).join(" - ");

  const subtitulo = [
    lote ? `Lote: ${lote}` : null,
    equipo ? `Equipo: ${equipo}` : null,
    version ? `Versión: ${version}` : null,
    etapa === "seguimiento"
      ? "Seguimiento"
      : etapa === "preliminar" ? notaPreliminar : "Conjunto inicial"
  ].filter(Boolean).join(" | ");

  // configurar la grafica

  const configuracion = {

    type: "line",

    data: {

    labels: etiquetasGrafica,

      datasets: [

        {
         label: etapa === "seguimiento"
  ? "Resultados de control (color segun corrida)"
  : "Resultados de control",
        data: valoresGrafica,
borderColor: "#2563eb",
pointBackgroundColor: medicionUnica
  ? colores[0]
  : colores,
pointBorderColor: medicionUnica
  ? colores[0]
  : colores,
          pointRadius: medicionesDestacadas.length ? (medicionUnica ? [0, 10, 0] : resultados.map(r => medicionesDestacadas.includes(String(r.medicionId)) ? 10 : 6)) : 6,
          pointHoverRadius: 9,
          pointBorderWidth: 2,
          borderWidth: 2,
          showLine: true,
          tension: 0,
          fill: false,
          order: 1
        },

        ...(!sinLimites ? [crearLineaControl(
          "+3 DE",
          limites.mas3DE,
          "#dc2626"
        ),

        crearLineaControl(
          "+2 DE",
          limites.mas2DE,
          "#f59e0b"
        ),

        crearLineaControl(
          "+1 DE",
          limites.mas1DE,
          "#94a3b8"
        ),

        crearLineaControl(
          "Media",
          media,
          "#16a34a",
          []
        ),

        crearLineaControl(
          "-1 DE",
          limites.menos1DE,
          "#94a3b8"
        ),

        crearLineaControl(
          "-2 DE",
          limites.menos2DE,
          "#f59e0b"
        ),

        crearLineaControl(
          "-3 DE",
          limites.menos3DE,
          "#dc2626"
        )] : [])

      ]

    },

    options: {

      responsive: false,

      animation: false,

      plugins: {

        title: {
          display: true,
          text: titulo,
          font: {
            size: 20
          }
        },

        subtitle: {
          display: true,
         text: etapa === "seguimiento"
  ? [
      subtitulo,
      "Azul: sin alertas | Naranja: advertencia | Rojo: rechazo",
      "El color representa la corrida, no la aceptacion individual del nivel."
    ]
  : subtitulo,
          padding: {
            bottom: 15
          },
          font: {
            size: 14
          }
        },

        legend: {
          position: "bottom"
        }

      },

      scales: {

        x: {

          title: {
            display: true,
            text: "Fecha de procesamiento",
            font: {
              size: 16,
              weight: "bold"
            }
          },

          ticks: {
            autoSkip: true,
            maxTicksLimit: 30,
            maxRotation: 60,
            minRotation: 45,
            font: {
              size: 12
            }
          }

        },

        y: {

          title: {
            display: true,
            text: "Valor del control",
            font: {
              size: 16,
              weight: "bold"
            }
          },

          min: minimoVisible,

          max: maximoVisible

        }

      }

    }

  };

  // generar la imagen png

  return await chartJSNodeCanvas.renderToBuffer(
    configuracion
  );

}

module.exports = {
  generarGraficaLeveyJennings
};