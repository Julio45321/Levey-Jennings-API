document.addEventListener("DOMContentLoaded", () => {
  const inputPrueba = document.getElementById("historialPrueba");

  const btnConsultar = document.getElementById("btnConsultarHistorial");

  const mensajeHistorial = document.getElementById("mensajeHistorial");

  const tablaHistorial = document.getElementById("tablaHistorialMediciones");

  const resumenHistorial = document.getElementById("resumenHistorial");

  const tablaConjuntosControl = document.getElementById(
    "tablaConjuntosControl",
  );

  const graficaHistorialLevey = document.getElementById(
    "graficaHistorialLevey",
  );

  const mensajeHistorialLevey = document.getElementById(
    "mensajeHistorialLevey",
  );

  let medicionesConsultadas = [];
  let urlGraficaHistorial = null;
  let solicitudGraficaActual = 0;

  function limpiarGraficaHistorial() {
    solicitudGraficaActual++;

    graficaHistorialLevey.hidden = true;
    graficaHistorialLevey.removeAttribute("src");

    if (urlGraficaHistorial) {
      URL.revokeObjectURL(urlGraficaHistorial);
      urlGraficaHistorial = null;
    }

    mensajeHistorialLevey.textContent =
      "Selecciona un conjunto para visualizar su gráfica.";
  }

  // consultar la grafica historica desde el servidor

  async function mostrarGraficaHistorial(conjunto, mediciones) {
    limpiarGraficaHistorial();

    const solicitud = solicitudGraficaActual;

    mensajeHistorialLevey.textContent =
      "Consultando gráfica de Levey-Jennings...";

    try {
      // comprobar que existan mediciones

      if (!Array.isArray(mediciones) || mediciones.length === 0) {
        throw new Error("No existen mediciones para generar la gráfica.");
      }

      // recuperar la identificacion del conjunto

      const identificacion = {
        prueba: conjunto.prueba,
        nivelControl: conjunto.nivel,
        lote: conjunto.lote,
        equipo: conjunto.equipo,
      };

      // validar los datos del conjunto

      if (
        Object.values(identificacion).some(
          (valor) => typeof valor !== "string" || valor.trim() === "",
        ) ||
        conjunto.prueba === "Sin prueba" ||
        conjunto.nivel === "Sin nivel" ||
        conjunto.lote === "Sin lote" ||
        conjunto.equipo === "Sin equipo"
      ) {
        throw new Error("El conjunto no tiene todos los datos necesarios.");
      }

      // evitar mezclar mediciones de conjuntos diferentes

      const medicionesIncompatibles = mediciones.some((medicion) =>
        Object.entries(identificacion).some(
          ([campo, valor]) => medicion[campo] !== valor,
        ),
      );

      if (medicionesIncompatibles) {
        throw new Error(
          "Existen mediciones de diferentes conjuntos de control.",
        );
      }

      // preparar los filtros de consulta

      const filtros = new URLSearchParams(identificacion);

      // solicitar la grafica directamente al servidor

      const respuesta = await fetch(
        "/api/control/grafica?" + filtros.toString(),
        {
          method: "GET",
          cache: "no-store",
        },
      );

      // comprobar la respuesta del servidor

      if (!respuesta.ok) {
        const error = await respuesta.json();

        throw new Error(error.mensaje || "No fue posible generar la gráfica.");
      }

      // comprobar que la respuesta sea una imagen png

      const tipoContenido = respuesta.headers.get("Content-Type") || "";

      if (!tipoContenido.toLowerCase().startsWith("image/png")) {
        throw new Error("El servidor no devolvió una imagen válida.");
      }

      // recuperar la imagen

      const imagen = await respuesta.blob();

      // evitar mostrar una grafica de una seleccion anterior

      if (solicitud !== solicitudGraficaActual) {
        return;
      }

      // mostrar la grafica

      urlGraficaHistorial = URL.createObjectURL(imagen);

      graficaHistorialLevey.src = urlGraficaHistorial;

      graficaHistorialLevey.hidden = false;

      mensajeHistorialLevey.textContent =
        "Gráfica histórica recuperada correctamente.";
    } catch (error) {
      // ignorar respuestas de solicitudes anteriores

      if (solicitud !== solicitudGraficaActual) {
        return;
      }

      console.error("Error al consultar gráfica histórica:", error);

      mensajeHistorialLevey.textContent = error.message;

      graficaHistorialLevey.hidden = true;
    }
  }

  function mostrarMedicionesHistorial(mediciones) {
    tablaHistorial.innerHTML = "";

    if (mediciones.length === 0) {
      tablaHistorial.innerHTML =
        '<tr><td colspan="8">No hay mediciones para este conjunto.</td></tr>';
      return;
    }

    for (const medicion of mediciones) {
      const fila = document.createElement("tr");

      const fecha = medicion.fecha
        ? new Date(medicion.fecha).toLocaleDateString("es-MX", {
            timeZone: "UTC",
          })
        : "Sin fecha";

      const columnas = [
        fecha,
        medicion.prueba || "",
        medicion.nivelControl || "Sin nivel",
        medicion.lote || "Sin lote",
        medicion.equipo || "Sin equipo",
        medicion.valor ?? "",
        "Pendiente de integración",
        medicion.estado || "Sin estado",
      ];

      for (const valor of columnas) {
        const celda = document.createElement("td");
        celda.textContent = String(valor);
        fila.appendChild(celda);
      }

      tablaHistorial.appendChild(fila);
    }
  }

  function mostrarConjuntosControl(mediciones) {
    tablaConjuntosControl.innerHTML = "";

    const conjuntos = new Map();

    for (const medicion of mediciones) {
      const prueba = medicion.prueba || "Sin prueba";
      const nivel = medicion.nivelControl || "Sin nivel";
      const lote = medicion.lote || "Sin lote";
      const equipo = medicion.equipo || "Sin equipo";

      // clave compuesta para identificar el conjunto de control

      const clave = JSON.stringify([prueba, nivel, lote, equipo]);

      if (!conjuntos.has(clave)) {
        conjuntos.set(clave, {
          prueba,
          nivel,
          lote,
          equipo,
          total: 0,
        });
      }

      conjuntos.get(clave).total++;
    }

    if (conjuntos.size === 0) {
      const fila = document.createElement("tr");
      const celda = document.createElement("td");

      celda.colSpan = 4;
      celda.textContent = "No se encontraron conjuntos.";

      fila.appendChild(celda);
      tablaConjuntosControl.appendChild(fila);

      return;
    }

    const conjuntosOrdenados = [...conjuntos.values()].sort(
      (a, b) =>
        a.nivel.localeCompare(b.nivel, "es") ||
        a.lote.localeCompare(b.lote, "es") ||
        a.equipo.localeCompare(b.equipo, "es"),
    );

    for (const conjunto of conjuntosOrdenados) {
      const fila = document.createElement("tr");

      fila.style.cursor = "pointer";
      fila.title = "Seleccionar este conjunto de control";

      fila.addEventListener("click", () => {
        // recuperar exclusivamente las mediciones del conjunto seleccionado

        const medicionesFiltradas = medicionesConsultadas.filter(
          (medicion) =>
            (medicion.prueba || "Sin prueba") === conjunto.prueba &&
            (medicion.nivelControl || "Sin nivel") === conjunto.nivel &&
            (medicion.lote || "Sin lote") === conjunto.lote &&
            (medicion.equipo || "Sin equipo") === conjunto.equipo,
        );

        mostrarMedicionesHistorial(medicionesFiltradas);

        mostrarGraficaHistorial(conjunto, medicionesFiltradas);

        // Resaltar la fila seleccionada.
        const filas = tablaConjuntosControl.querySelectorAll("tr");

        filas.forEach((f) => {
          f.style.backgroundColor = "";
        });

        fila.style.backgroundColor = "#dbeafe";

        resumenHistorial.textContent =
          "Conjunto seleccionado: " +
          conjunto.nivel +
          " | Lote: " +
          conjunto.lote +
          " | Equipo: " +
          conjunto.equipo +
          " | Mediciones: " +
          medicionesFiltradas.length;
      });

      const columnas = [
        conjunto.nivel,
        conjunto.lote,
        conjunto.equipo,
        conjunto.total,
      ];

      for (const valor of columnas) {
        const celda = document.createElement("td");
        celda.textContent = String(valor);
        fila.appendChild(celda);
      }

      tablaConjuntosControl.appendChild(fila);
    }
  }

  btnConsultar.addEventListener("click", async () => {
    const prueba = inputPrueba.value.trim();

    if (!prueba) {
      mensajeHistorial.textContent =
        "Debes introducir el nombre de un analito.";
      return;
    }

    btnConsultar.disabled = true;

    mensajeHistorial.textContent = "Consultando historial de " + prueba + "...";

    tablaHistorial.innerHTML = "";

    tablaConjuntosControl.innerHTML = "";

    medicionesConsultadas = [];

    limpiarGraficaHistorial();

    resumenHistorial.textContent = "Consultando mediciones...";

    try {
      const url = "/api/control/historial?prueba=" + encodeURIComponent(prueba);

      const respuesta = await fetch(url);

      const resultado = await respuesta.json();

      if (!respuesta.ok) {
        throw new Error(
          resultado.mensaje || "No se pudo consultar el historial.",
        );
      }

      // Evitar mostrar resultados de otros analitos.
      const mediciones = (
        Array.isArray(resultado.mediciones) ? resultado.mediciones : []
      ).filter(
        (medicion) =>
          typeof medicion.prueba === "string" &&
          medicion.prueba.trim().toLocaleLowerCase("es") ===
            prueba.toLocaleLowerCase("es"),
      );

      if (mediciones.length === 0) {
        mensajeHistorial.textContent =
          "No se encontraron mediciones para " + prueba + ".";

        resumenHistorial.textContent = "Sin mediciones registradas.";

        tablaHistorial.innerHTML =
          '<tr><td colspan="8">Sin resultados.</td></tr>';

        return;
      }

      // Ordenar de la fecha más reciente a la más antigua.
      mediciones.sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

      mensajeHistorial.textContent = "Historial recuperado correctamente.";

      resumenHistorial.textContent =
        "Analito: " +
        prueba +
        " | Mediciones encontradas: " +
        mediciones.length;

      // Guardar las mediciones recuperadas.
      medicionesConsultadas = mediciones;

      // Mostrar los conjuntos encontrados.
      mostrarConjuntosControl(mediciones);

      // Mostrar inicialmente todas las mediciones del analito.
      mostrarMedicionesHistorial(mediciones);

      console.log("HISTORIAL RECUPERADO:", mediciones);
    } catch (error) {
      console.error("ERROR AL CONSULTAR HISTORIAL:", error);

      mensajeHistorial.textContent = error.message;

      resumenHistorial.textContent = "No fue posible recuperar las mediciones.";

      tablaHistorial.innerHTML =
        '<tr><td colspan="8">Error al consultar.</td></tr>';
    } finally {
      btnConsultar.disabled = false;
    }
  });
});
