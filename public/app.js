// seleccionar la autenticacion indicada por el servidor
function fetchRegistroQC(ruta, opciones = {}) {
  const modo = document.querySelector('meta[name="qc-auth-mode"]')?.content;
  if (modo === "firebase") return window.ControlCalidadAuth.fetchAutenticado(ruta, opciones);
  if (modo === "basic") return fetch(ruta, opciones);
  return Promise.reject(new Error("Modalidad de acceso no disponible."));
}

const graficasRegistroQC = new WeakMap();
function limpiarGraficaRegistroQC(imagen) {
  const anterior = graficasRegistroQC.get(imagen);
  if (anterior?.url) URL.revokeObjectURL(anterior.url);
  graficasRegistroQC.delete(imagen);
}

// presentar las alertas guardadas sin recalcular las reglas
function presentarWestgardK91(contenedor, e) {
  const crear = (tag, texto, padre) => { const n = document.createElement(tag); n.textContent = texto; padre.append(n); return n; };
  const alertas = Array.isArray(e.alertas) ? e.alertas : [];
  const reglas = Array.isArray(e.reglasConfiguradas) ? e.reglasConfiguradas : [];
  const colores = { rechazo: '#b42318', advertencia: '#a15c00', correcta: '#237a3b', pendiente: '#526477' };
  const grid = crear('div', '', contenedor);
  grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:24px;align-items:start';
  const izquierda = crear('div', '', grid), derecha = crear('div', '', grid);
  izquierda.style.minWidth = derecha.style.minWidth = '0';
  crear('h4', 'Evaluación de reglas', izquierda);
  const tabla = crear('table', '', izquierda); tabla.style.width = '100%';
  const cab = tabla.createTHead().insertRow(); ['Regla','Resultado'].forEach(v => crear('th',v,cab));
  const cuerpo = tabla.createTBody();
  for (const regla of reglas) {
    const a = alertas.filter(x => x.regla === regla);
    const pendiente = (e.reglasPendientes || []).includes(regla) || (e.reglasNoEvaluadas || []).includes(regla);
    const tipo = a.some(x => x.tipo === 'rechazo') ? 'rechazo' : a.some(x => x.tipo === 'advertencia') ? 'advertencia' : pendiente ? 'pendiente' : (e.reglasEvaluadas || []).includes(regla) && Array.isArray(e.alertas) ? 'correcta' : 'desconocida';
    const tr = cuerpo.insertRow(); crear('td',regla,tr);
    const celda = crear('td',({rechazo:'Rechazo',advertencia:'Advertencia',pendiente:'Evaluación pendiente',correcta:'Sin infracción detectada',desconocida:'No evaluada'}[tipo]) + (a.length && pendiente ? ' · evaluación parcial' : ''),tr);
    celda.style.color = colores[tipo] || colores.pendiente; celda.style.fontWeight = '600';
  }
  crear('h4','Interpretación de resultados',derecha);
  const catalogo = {
    '1-2s':['No concluyente','Un resultado alcanza o supera 2 DE; es una señal de advertencia.'],
    '1-3s':['Principalmente aleatorio; también puede ser sistemático','Un resultado alcanza o supera 3 DE.'],
    '2-2s':['Sistemático','Dos resultados alcanzan o superan 2 DE del mismo lado de la media.'],
    'R-4s':['Aleatorio','Resultados de una corrida presentan una separación compatible con la regla R-4s.'],
    '4-1s':['Sistemático','Cuatro resultados consecutivos alcanzan o superan 1 DE del mismo lado de la media.'],
    '10x':['Sistemático','Diez resultados consecutivos se encuentran del mismo lado de la media.'],
    '2de3-2s':['Sistemático','Dos de tres resultados alcanzan o superan 2 DE del mismo lado de la media.'],
    '3-1s':['Sistemático','Tres resultados consecutivos alcanzan o superan 1 DE del mismo lado de la media.'],
    '12x':['Sistemático','Doce resultados consecutivos se encuentran del mismo lado de la media.']
  };
  const hayRechazo = alertas.some(a => a.tipo === 'rechazo');
  for (const a of [...alertas].sort((a,b) => Number(b.tipo === 'rechazo') - Number(a.tipo === 'rechazo'))) {
    const ficha = crear('div','',derecha);
    ficha.style.cssText = 'border:1px solid #d7e2ee;border-radius:8px;padding:14px;margin-bottom:12px;background:#f6f8fb;overflow-wrap:anywhere';
    const titulo = crear('h4',a.regla + ' se presenta',ficha); titulo.style.color = colores[a.tipo] || colores.pendiente;
    const datos = catalogo[a.regla];
    crear('p',a.mensaje || datos?.[1] || 'Alerta registrada por la API.',ficha);
    if(a.origen) crear('p','Alcance: '+a.origen,ficha);
    const linea = (etiqueta, valor) => { const p = crear('p','',ficha); crear('strong',etiqueta+': ',p); p.append(document.createTextNode(valor)); };
    linea('Error asociado',datos?.[0] || a.tipoError || 'No especificado');
    linea('Interpretación',a.tipo === 'rechazo' ? 'La regla indica una corrida fuera de control; investigar la causa.' : a.tipo === 'advertencia' ? 'Señal de advertencia; por sí sola no establece la causa del error.' : 'Consultar la evaluación almacenada.');
    linea('Acción',a.tipo === 'rechazo' ? 'Rechazar la corrida conforme al procedimiento del laboratorio e investigar antes de liberar resultados.' : a.tipo === 'advertencia' ? (hayRechazo ? 'Mantener el rechazo de la corrida y revisar las reglas detectadas.' : 'Revisar las demás reglas aplicables y seguir el procedimiento del laboratorio.') : 'Consultar al responsable de control de calidad.');
  }
  if (!alertas.length) crear('p',!Array.isArray(e.alertas) ? 'Alertas no disponibles.' : e.evaluacionCompleta === true ? 'No se registraron infracciones en la evaluación.' : 'No se registraron infracciones en las reglas evaluadas; quedan evaluaciones pendientes.',derecha);
  crear('p','El tipo de error asociado orienta la investigación; no confirma su causa.',derecha).style.color = colores.pendiente;
}

const tablaMediciones = document.getElementById("tablaMediciones");
const seccionResultados = document.getElementById("seccionResultados");
const nombrePruebaResultado = document.getElementById("nombrePruebaResultado");
const tablaResultados = document.getElementById("tablaResultados");
const interpretacionGrubbs = document.getElementById("interpretacionGrubbs");
const informacionAtipicos = document.getElementById("informacionAtipicos");
const estadoAnalisis = document.getElementById("estadoAnalisis");

// elementos para revisar posibles valores atípicos
const formularioRevision = document.getElementById("formularioRevision");

const valorSospechosoRevision = document.getElementById(
  "valorSospechosoRevision",
);

const fechaSospechosaRevision = document.getElementById(
  "fechaSospechosaRevision",
);

const observacionesRevision = document.getElementById("observacionesRevision");

const motivoExclusion = document.getElementById("motivoExclusion");

const autorizadoPor = document.getElementById("autorizadoPor");

const mensajeRevision = document.getElementById("mensajeRevision");

// guardaremos los identificadores del análisis actual
let analisisActualId = null;
let medicionSospechosaId = null;

//análisis seleccionado para registro diario

let analisisDiarioSeleccionado = null;

// botones para conservar o excluir la medición sospechosa

const btnConservar = document.getElementById("btnConservar");
const btnExcluir = document.getElementById("btnExcluir");

// elementos para reemplazo de medición
const formularioReemplazo = document.getElementById("formularioReemplazo");
const resumenReemplazo = document.getElementById("resumenReemplazo");
const fechaReemplazo = document.getElementById("fechaReemplazo");
const valorReemplazo = document.getElementById("valorReemplazo");
const btnGuardarReemplazo = document.getElementById("btnGuardarReemplazo");
const mensajeReemplazo = document.getElementById("mensajeReemplazo");

const seccionReevaluacion = document.getElementById("seccionReevaluacion");

const buscarNombrePrueba = document.getElementById("buscarNombrePrueba");

const btnBuscarAnalisis = document.getElementById("btnBuscarAnalisis");

const mensajeBusqueda = document.getElementById("mensajeBusqueda");

const listaAnalisis = document.getElementById("listaAnalisis");

const resultadosBusqueda = document.getElementById("resultadosBusqueda");

const mensajeRecuperacion = document.getElementById("mensajeRecuperacion");

const btnReevaluarGrubbs = document.getElementById("btnReevaluarGrubbs");
const mensajeReevaluacion = document.getElementById("mensajeReevaluacion");
const resultadosReevaluacion = document.getElementById(
  "resultadosReevaluacion",
);
const tablaReevaluacion = document.getElementById("tablaReevaluacion");
const interpretacionReevaluacion = document.getElementById(
  "interpretacionReevaluacion",
);

const seccionGraficaLevey = document.getElementById("seccionGraficaLevey");

const imagenGraficaLevey = document.getElementById("imagenGraficaLevey");

const mensajeGraficaLevey = document.getElementById("mensajeGraficaLevey");

const btnAnalizar = document.getElementById("btnAnalizar");
const campoPrueba = document.getElementById("prueba");
const mensaje = document.getElementById("mensaje");

// presentar los cálculos almacenados sin recalcular la decisión estadística
function formatoGrubbs(v) {
  return typeof v === "number" && Number.isFinite(v) ? String(v) : v == null || v === "" ? "No disponible" : String(v);
}
function fechaGrubbs(v) {
  if (!v) return "No disponible";
  const d = new Date(v);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString("es-MX", {timeZone:"UTC"}) : "No disponible";
}
function conclusionGrubbs(g, analisis = {}) {
  if (g.esAtipico === true && analisis.estado === "completo") return "Resultado atípico detectado, investigado y conservado en el conjunto final.";
  if (g.error) return String(g.error);
  if (g.requiereRevisionEmpate === true) return "Empate significativo: requiere investigación.";
  if (g.esAtipico === true) return "Resultado atípico detectado: requiere investigación.";
  if (g.esAtipico === false && g.requiereRevisionEmpate === false) return "No se detectaron valores atípicos en este conjunto.";
  if (g.esAtipico === false && g.hayEmpate === false) return "No se detectaron valores atípicos en este conjunto.";
  return "Consultar resultado almacenado: " + formatoGrubbs(g.resultado);
}
function renderizarTablaGrubbs(tabla, g, analisis = {}) {
  const u = analisis.unidad || "Unidad de la prueba";
  const numero = (v, decimales) => typeof v === "number" && Number.isFinite(v) ? v.toFixed(decimales) : v;
  const alfa = g.nivelSignificancia ?? 0.05;
  const filas = [
    ["Número de resultados (N)", "N/A", g.numeroMediciones, "S/U"],
    ["X̄", "Media", numero(g.media, 4), u],
    ["DE", "Desviación estándar", numero(g.desviacionEstandar, 4), u],
    ["X mínimo", "Resultado más bajo", numero(g.valorMinimo, 4), u],
    ["X máximo", "Resultado más alto", numero(g.valorMaximo, 4), u],
    ["D inferior", "X̄ − X mínimo", numero(g.distanciaInferior, 4), u],
    ["D superior", "X máximo − X̄", numero(g.distanciaSuperior, 4), u],
    ["D máximo", "Mayor distancia", numero(g.distanciaMaxima, 4), u],
    ["G calculado", "G = D máximo / DE", numero(g.estadisticoG, 4), "S/U"],
    [`G crítico bilateral (α = ${alfa}; n = ${formatoGrubbs(g.numeroMediciones)})`, "N/A", numero(g.valorCritico, 4), "S/U"]
  ];
  tabla.replaceChildren();
  for (const fila of filas) {
    const tr = document.createElement("tr");
    for (const v of fila) { const td = document.createElement("td"); td.textContent = formatoGrubbs(v); tr.append(td); }
    tabla.append(tr);
  }
}

function mostrarResultados(analisis) {
  mostrarWestgardInicialK8(analisis);
  const grubbs = analisis.analisisGrubbs;

  // si todavía no se completaron las 20 mediciones,
  // grubbs aún no tiene resultados para mostrar.
  if (!grubbs) {
    seccionResultados.hidden = false;

    nombrePruebaResultado.textContent = `Prueba: ${analisis.prueba}`;

    tablaResultados.innerHTML = "";

    interpretacionGrubbs.textContent =
      "La prueba de Grubbs se ejecutará automáticamente " +
      "cuando se registren las 20 mediciones iniciales.";

    interpretacionGrubbs.style.color = "#b45309";

    informacionAtipicos.textContent =
      "Análisis en recopilación. Todavía no existen " +
      "resultados estadísticos de Grubbs.";

    informacionAtipicos.style.color = "#b45309";

    estadoAnalisis.textContent = `Estado del análisis: ${analisis.estado}`;

    mostrarGraficaLevey(analisis);

    return;
  }

  // mostrar la sección de resultados
  seccionResultados.hidden = false;

  // nombre de la prueba
  nombrePruebaResultado.textContent = `Prueba: ${analisis.prueba}`;

  // limpiar resultados anteriores
  tablaResultados.innerHTML = "";

  renderizarTablaGrubbs(tablaResultados, grubbs, analisis);
  interpretacionGrubbs.textContent = conclusionGrubbs(grubbs, analisis);
  interpretacionGrubbs.style.color = grubbs.error || grubbs.esAtipico || grubbs.requiereRevisionEmpate ? "#b45309" : "#174b70";
  informacionAtipicos.textContent = grubbs.esAtipico
    ? `Resultado atípico detectado: ${fechaGrubbs(grubbs.fechaValorSospechoso)} | ${formatoGrubbs(grubbs.valorSospechoso)} | ${analisis.nivelControl || "Nivel no indicado"}. ${analisis.estado === "completo" ? "Investigado y conservado." : "Requiere investigación."}`
    : "";
  informacionAtipicos.style.color = grubbs.esAtipico ? "#b42318" : "#174b70";

  // estado del análisis
  estadoAnalisis.textContent = `Estado del análisis: ${analisis.estado}`;

  mostrarGraficaLevey(analisis);
}

// función para revisar la medición sospechosa

async function revisarMedicion(decision) {
  if (!medicionSospechosaId) {
    mensajeRevision.textContent =
      "No se encontró la medición que debe revisarse.";
    mensajeRevision.style.color = "red";
    return;
  }

  const observaciones = observacionesRevision.value.trim();
  const motivo = motivoExclusion.value.trim();
  const responsable = autorizadoPor.value.trim();

  if (!observaciones) {
    mensajeRevision.textContent =
      "Debes escribir las observaciones de la investigación.";
    mensajeRevision.style.color = "red";
    return;
  }

  if (decision === "excluir" && (!motivo || !responsable)) {
    mensajeRevision.textContent =
      "Para excluir debes indicar el motivo técnico y el responsable.";
    mensajeRevision.style.color = "red";
    return;
  }

  const confirmado = window.confirm(
    decision === "excluir"
      ? "¿Confirmas que deseas excluir esta medición?"
      : "¿Confirmas que deseas conservar esta medición?",
  );

  if (!confirmado) return;

  btnConservar.disabled = true;
  btnExcluir.disabled = true;

  mensajeRevision.style.color = "#123b5d";
  mensajeRevision.textContent = "Guardando revisión...";

  try {
    // guardar la decisión en mongodb
    const respuesta = await fetchRegistroQC(
      `/api/control/revisar-medicion/${medicionSospechosaId}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          decision,
          observaciones,
          motivo: decision === "excluir" ? motivo : undefined,
          autorizadoPor: decision === "excluir" ? responsable : undefined,
        }),
      },
    );

    const resultado = await respuesta.json();

    if (!respuesta.ok) {
      throw new Error(resultado.mensaje || "No se pudo guardar la revisión.");
    }

    // la revisión ya quedó guardada
    medicionSospechosaId = null;

    mensajeRevision.style.color = "green";
    mensajeRevision.textContent = resultado.mensaje;
    void actualizarProgresoL954();

    // ocultar el formulario de revisión
    formularioRevision.hidden = true;

    // recuperar el análisis actualizado
    if (!analisisActualId) {
      throw new Error("La revisión se guardó, pero falta el ID del análisis.");
    }

    const respuestaActualizada = await fetchRegistroQC(
      `/api/control/analisis-guardado/${analisisActualId}`,
    );

    const datosActualizados = await respuestaActualizada.json();

    if (!respuestaActualizada.ok) {
      throw new Error(
        datosActualizados.mensaje ||
          "La revisión se guardó, pero no se pudo actualizar el análisis.",
      );
    }

    const analisisActualizado = datosActualizados.analisis;

    const resumen = datosActualizados.resumen;

    // caso 1: ya tenemos 20 mediciones válidas
    if (analisisActualizado.estado === "completo") {
      // actualizar la tabla con resultados definitivos
      mostrarResultados(analisisActualizado);

      estadoAnalisis.textContent =
        "ANÁLISIS COMPLETO. " +
        `Mediciones válidas: ${resumen.totalValidas}. ` +
        `Excluidas: ${resumen.totalExcluidas}. ` +
        `Pendientes: ${resumen.totalPendientes}. ` +
        "Los resultados estadísticos son definitivos.";

      estadoAnalisis.style.color = "green";

      formularioRevision.hidden = true;
      formularioReemplazo.hidden = true;
      seccionReevaluacion.hidden = true;
      resultadosReevaluacion.hidden = true;

      mensajeRevision.textContent = "";

      console.log("Análisis completo:", analisisActualizado);

      return;
    }

    // caso 2: se excluyó una medición
    if (analisisActualizado.estado === "requiere_reemplazo") {
      formularioReemplazo.hidden = false;
      seccionReevaluacion.hidden = true;

      btnGuardarReemplazo.disabled = false;

      resumenReemplazo.textContent =
        `Actualmente hay ${resumen.totalValidas} ` +
        `mediciones válidas de ` +
        `${resumen.medicionesRequeridas} requeridas. ` +
        "Registra una medición de reemplazo.";

      mensajeReemplazo.textContent = "";

      estadoAnalisis.textContent =
        "La medición fue excluida y documentada. " +
        "Se requiere registrar un reemplazo para " +
        "completar las 20 mediciones válidas.";

      estadoAnalisis.style.color = "#b45309";

      return;
    }

    // caso 3: el análisis sigue pendiente
    estadoAnalisis.textContent =
      `Estado del análisis: ${analisisActualizado.estado}. ` +
      `Válidas: ${resumen.totalValidas}. ` +
      `Pendientes: ${resumen.totalPendientes}.`;

    estadoAnalisis.style.color = "#b45309";

    console.log("Análisis pendiente:", analisisActualizado);
  } catch (error) {
    mensajeRevision.style.color = "red";
    mensajeRevision.textContent = error.message;

    console.error("Error al revisar:", error);
  } finally {
    btnConservar.disabled = false;
    btnExcluir.disabled = false;
  }
}

// conectar los botones
btnConservar.addEventListener("click", () => {
  revisarMedicion("conservar");
});

btnExcluir.addEventListener("click", () => {
  revisarMedicion("excluir");
});

btnGuardarReemplazo.addEventListener("click", async () => {
  if (btnGuardarReemplazo.disabled) return;

  // verificar que tenemos un análisis seleccionado
  if (!analisisActualId) {
    mensajeReemplazo.textContent =
      "No se encontró el análisis al que pertenece el reemplazo.";
    mensajeReemplazo.style.color = "red";
    return;
  }

  // obtener los datos del formulario
  const fecha = fechaReemplazo.value;
  const valorTexto = valorReemplazo.value.trim();

  // validar los campos
  if (!fecha || valorTexto === "") {
    mensajeReemplazo.textContent =
      "Debes introducir la fecha y el valor de la medición.";
    mensajeReemplazo.style.color = "red";
    return;
  }

  const valor = Number(valorTexto);

  if (!Number.isFinite(valor)) {
    mensajeReemplazo.textContent = "El valor de la medición debe ser numérico.";
    mensajeReemplazo.style.color = "red";
    return;
  }

  // evitar envíos duplicados mientras se guarda
  btnGuardarReemplazo.disabled = true;

  mensajeReemplazo.style.color = "#123b5d";
  mensajeReemplazo.textContent = "Registrando medición de reemplazo...";

  try {
    const idOperacion = String(analisisActualId);
    const datosOperacion = JSON.stringify({ fecha, valor });
    const claveLocal = `qc-reemplazo-${idOperacion}`;
    let pendiente = JSON.parse(sessionStorage.getItem(claveLocal) || "null");

    // conservar la clave mientras no se confirme el resultado del envío
    if (pendiente && pendiente.datos !== datosOperacion) {
      throw new Error("Existe un envío sin confirmar. Reintenta con la fecha y el valor originales antes de cambiarlos.");
    }
    if (!pendiente) {
      pendiente = { datos: datosOperacion, clave: crypto.randomUUID() };
      sessionStorage.setItem(claveLocal, JSON.stringify(pendiente));
    }

    const respuesta = await fetchRegistroQC(
      `/api/control/agregar-reemplazo/${idOperacion}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": pendiente.clave,
        },
        body: JSON.stringify({
          fecha,
          valor,
        }),
      },
    );

    const resultado = await respuesta.json();

    if (!respuesta.ok) {
      // permitir corregir datos rechazados de forma explícita por el servidor
      if (respuesta.status === 400 || respuesta.status === 422) {
        sessionStorage.removeItem(claveLocal);
      }
      throw new Error(
        resultado.mensaje || "No se pudo registrar la medición de reemplazo.",
      );
    }

    // una respuesta repetida no contiene el resumen de una nueva inserción
    if (resultado.codigo === "SOLICITUD_REPETIDA") {
      await recuperarAnalisis(idOperacion);
      sessionStorage.removeItem(claveLocal);
      return;
    }

    mensajeReemplazo.style.color = "green";
    mensajeReemplazo.textContent = resultado.mensaje;
    void actualizarProgresoL954();

    // mostrar el resumen devuelto por la api
    const resumen = resultado.resumen;

    resumenReemplazo.textContent =
      `Mediciones registradas: ${resumen.totalRegistradas}. ` +
      `Válidas: ${resumen.totalValidas}. ` +
      `Excluidas: ${resumen.totalExcluidas}. ` +
      `Pendientes: ${resumen.totalPendientes}.`;

    // actualizar el estado según la respuesta real de la api
    const estadoActual = resultado.resumen.estado;

    estadoAnalisis.textContent =
      `Estado del análisis: ${estadoActual}. ` +
      `Válidas: ${resumen.totalValidas}. ` +
      `Excluidas: ${resumen.totalExcluidas}. ` +
      `Pendientes: ${resumen.totalPendientes}.`;

    if (estadoActual === "completo") {
      estadoAnalisis.style.color = "green";

      formularioReemplazo.hidden = true;
      formularioRevision.hidden = true;
      seccionReevaluacion.hidden = true;

      mensajeReemplazo.textContent =
        "Las 20 mediciones válidas están completas. " +
        "La reevaluación de Grubbs no detectó nuevos valores atípicos.";
    } else {
      estadoAnalisis.style.color = "#b45309";
    }

    // ocultar el formulario para evitar duplicados
    formularioReemplazo.hidden = true;

    // recuperar el estado actualizado desde mongodb
    const respuestaActualizada = await fetchRegistroQC(
      `/api/control/analisis-guardado/${analisisActualId}`,
    );

    const datosActualizados = await respuestaActualizada.json();

    if (!respuestaActualizada.ok) {
      throw new Error(
        datosActualizados.mensaje ||
          "El reemplazo se guardó, pero no se pudo recuperar el análisis.",
      );
    }

    // identificar la medición pendiente de revisión
    const pendientes = datosActualizados.mediciones.filter(
      (medicion) => medicion.estado === "pendiente_revision",
    );

    if (pendientes.length === 1) {
      const medicionPendiente = pendientes[0];

      medicionSospechosaId = medicionPendiente._id;

      valorSospechosoRevision.textContent = medicionPendiente.valor;

      fechaSospechosaRevision.textContent = new Date(
        medicionPendiente.fecha,
      ).toLocaleDateString("es-MX", {
        timeZone: "UTC",
      });

      observacionesRevision.value = "";
      motivoExclusion.value = "";
      autorizadoPor.value = "";

      mensajeRevision.textContent = "";

      btnConservar.hidden = false;
      btnExcluir.hidden = false;

      btnConservar.disabled = false;
      btnExcluir.disabled = false;

      // primero se debe reevaluar grubbs
      formularioRevision.hidden = true;
    }

    // determinar el siguiente paso según mongodb
    const analisisActualizado = datosActualizados.analisis;
    const resumenActualizado = datosActualizados.resumen;

    if (analisisActualizado.estado === "completo") {
      // ya existen 20 mediciones válidas
      mostrarResultados(analisisActualizado);

      formularioReemplazo.hidden = true;
      formularioRevision.hidden = true;
      seccionReevaluacion.hidden = true;
      resultadosReevaluacion.hidden = true;

      medicionSospechosaId = null;

      estadoAnalisis.textContent =
        "ANÁLISIS COMPLETO. " +
        `Válidas: ${resumenActualizado.totalValidas}. ` +
        `Excluidas: ${resumenActualizado.totalExcluidas}. ` +
        "No existen mediciones pendientes.";

      estadoAnalisis.style.color = "green";

      mensajeReemplazo.style.color = "green";
      mensajeReemplazo.textContent =
        "Reemplazo aceptado. La prueba de Grubbs " +
        "se reevaluó automáticamente.";
    } else if (analisisActualizado.estado === "pendiente_revision") {
      // grubbs detectó un nuevo posible valor atípico
      seccionReevaluacion.hidden = true;
      resultadosReevaluacion.hidden = true;

      formularioReemplazo.hidden = true;

      if (pendientes.length === 1) {
        const pendiente = pendientes[0];

        medicionSospechosaId = pendiente._id;

        valorSospechosoRevision.textContent = pendiente.valor;

        fechaSospechosaRevision.textContent = new Date(
          pendiente.fecha,
        ).toLocaleDateString("es-MX", { timeZone: "UTC" });

        observacionesRevision.value = "";
        motivoExclusion.value = "";
        autorizadoPor.value = "";

        formularioRevision.hidden = false;

        mensajeRevision.textContent =
          "Grubbs detectó un posible valor atípico. " +
          "Investiga y documenta la decisión.";

        mensajeRevision.style.color = "#b45309";
      }
    } else if (analisisActualizado.estado === "requiere_reemplazo") {
      // todavía faltan mediciones válidas
      formularioReemplazo.hidden = false;
      formularioRevision.hidden = true;
      seccionReevaluacion.hidden = true;

      resumenReemplazo.textContent =
        `Válidas: ${resumenActualizado.totalValidas} ` +
        `de ${resumenActualizado.medicionesRequeridas}. ` +
        "Registra otra medición de reemplazo.";
    }

    // sincronizar toda la interfaz con el estado real de mongodb
    await recuperarAnalisis(idOperacion);
    sessionStorage.removeItem(claveLocal);

    console.log("Reemplazo registrado:", resultado);
    console.log("Análisis actualizado:", datosActualizados);
  } catch (error) {
    mensajeReemplazo.style.color = "red";
    mensajeReemplazo.textContent = error.message;

    console.error("Error al registrar reemplazo:", error);

  } finally {
    btnGuardarReemplazo.disabled = false;
  }
});

// función para reevaluar grubbs después de un reemplazo

btnReevaluarGrubbs.addEventListener("click", async () => {
  if (!analisisActualId) {
    mensajeReevaluacion.textContent = "No se encontró el análisis.";
    return;
  }

  btnReevaluarGrubbs.disabled = true;

  mensajeReevaluacion.style.color = "#123b5d";
  mensajeReevaluacion.textContent =
    "Calculando nuevamente la prueba de Grubbs...";

  resultadosReevaluacion.hidden = true;

  try {
    const respuesta = await fetchRegistroQC(
      `/api/control/reevaluar-grubbs/${analisisActualId}`,
    );

    const resultado = await respuesta.json();

    if (!respuesta.ok) {
      throw new Error(resultado.mensaje || "No se pudo reevaluar Grubbs.");
    }

    // la respuesta puede contener el análisis dentro
    // de una propiedad o directamente en el objeto.
    const grubbs =
      resultado.analisisGrubbs || resultado.resultadoGrubbs || resultado.grubbs;

    if (!grubbs) {
      console.log("Respuesta de reevaluación:", resultado);

      throw new Error(
        "La API respondió, pero no se encontró " +
          "el objeto con los cálculos de Grubbs.",
      );
    }

    const formato = formatoGrubbs;
    renderizarTablaGrubbs(tablaReevaluacion, grubbs);

    if (grubbs.error) {
      interpretacionReevaluacion.textContent = grubbs.error;
      interpretacionReevaluacion.style.color = "red";
    } else if (grubbs.hayEmpate) {
      interpretacionReevaluacion.textContent =
        "Se detectó un empate entre los valores extremos. " +
        "Se requiere revisión antes de continuar.";
      interpretacionReevaluacion.style.color = "#b45309";
    } else if (grubbs.esAtipico) {
      interpretacionReevaluacion.textContent =
        `Posible valor atípico detectado: ` +
        `${grubbs.valorSospechoso}. ` +
        `Se requiere investigación.`;
      interpretacionReevaluacion.style.color = "#b45309";
    } else {
      interpretacionReevaluacion.textContent =
        "No se detectaron valores atípicos " + "con la prueba de Grubbs.";

      interpretacionReevaluacion.style.color = "green";

      // mostrar el formulario si existe una medición
      // de reemplazo pendiente de revisión.
      if (medicionSospechosaId) {
        formularioRevision.hidden = false;

        btnConservar.hidden = false;
        btnExcluir.hidden = false;

        btnConservar.disabled = false;
        btnExcluir.disabled = false;

        mensajeRevision.textContent =
          "La reevaluación de Grubbs no detectó " +
          "valores atípicos. Revisa la medición " +
          "de reemplazo antes de conservarla.";

        mensajeRevision.style.color = "#123b5d";
      }
    }

    resultadosReevaluacion.hidden = false;

    mensajeReevaluacion.style.color = "green";
    mensajeReevaluacion.textContent =
      "Reevaluación de Grubbs realizada correctamente.";

    console.log("Resultado de reevaluación:", resultado);
  } catch (error) {
    mensajeReevaluacion.style.color = "red";
    mensajeReevaluacion.textContent = error.message;

    console.error("Error en reevaluación:", error);
  } finally {
    btnReevaluarGrubbs.disabled = false;
  }
});

// funcion para recuperar un análisis guardado en mongodb

async function recuperarAnalisis(id) {
  mensajeRecuperacion.textContent = "Recuperando análisis desde MongoDB...";

  mensajeRecuperacion.style.color = "#123b5d";

  try {
    const respuesta = await fetchRegistroQC(`/api/control/analisis-guardado/${id}`);

    const resultado = await respuesta.json();

    if (!respuesta.ok) {
      throw new Error(resultado.mensaje || "No se pudo recuperar el análisis.");
    }

    const analisis = resultado.analisis;
    const resumen = resultado.resumen;
    const mediciones = resultado.mediciones;

    // actualizar el resumen visual
    mostrarResumenAnalisis(analisis, resumen);

    // conservar el id para las operaciones posteriores
    analisisActualId = analisis._id;

    // mostrar el id si ya agregamos esa función
    if (typeof mostrarIdAnalisis === "function") {
      mostrarIdAnalisis(analisisActualId);
    }

    mostrarResultados(analisis);

    // distinguir resultados históricos de definitivos
    if (analisis.estado !== "completo") {
      informacionAtipicos.textContent =
        "RESULTADO HISTÓRICO: Estos cálculos " +
        "corresponden al análisis inicial. " +
        "Las estadísticas definitivas se obtendrán " +
        "cuando existan 20 mediciones válidas. " + conclusionGrubbs(analisis.analisisGrubbs || {});

      informacionAtipicos.style.color = "#b45309";

      interpretacionGrubbs.textContent =
        "Resultado del análisis inicial de Grubbs.";

      interpretacionGrubbs.style.color = "#b45309";
    }

    // reiniciar formularios de otro análisis
    formularioRevision.hidden = true;
    formularioReemplazo.hidden = true;
    seccionReevaluacion.hidden = true;
    resultadosReevaluacion.hidden = true;

    medicionSospechosaId = null;

    btnConservar.hidden = false;
    btnExcluir.hidden = false;
    btnConservar.disabled = false;
    btnExcluir.disabled = false;

    mensajeRevision.textContent = "";
    mensajeReevaluacion.textContent = "";
    mensajeReemplazo.textContent = "";

    const pendientes = mediciones.filter(
      (medicion) => medicion.estado === "pendiente_revision",
    );

    // preparar la revisión de una medición pendiente
    if (pendientes.length === 1) {
      const pendiente = pendientes[0];

      medicionSospechosaId = pendiente._id;

      valorSospechosoRevision.textContent = pendiente.valor;

      fechaSospechosaRevision.textContent = new Date(
        pendiente.fecha,
      ).toLocaleDateString("es-MX", {
        timeZone: "UTC",
      });

      observacionesRevision.value = "";
      motivoExclusion.value = "";
      autorizadoPor.value = "";
    }

    // mostrar estado recuperado
    estadoAnalisis.textContent =
      `Estado: ${analisis.estado}. ` +
      `Válidas: ${resumen.totalValidas}. ` +
      `Excluidas: ${resumen.totalExcluidas}. ` +
      `Pendientes: ${resumen.totalPendientes}.`;

    // caso 1: análisis completado
    if (analisis.estado === "completo") {
      estadoAnalisis.style.color = "green";

      // caso 2: reemplazo registrado, falta reevaluar

      // caso 2: existe un reemplazo pendiente
    } else if (
      pendientes.length === 1 &&
      resumen.totalExcluidas > 0 &&
      resumen.totalValidas + resumen.totalPendientes ===
        resumen.medicionesRequeridas
    ) {
      seccionReevaluacion.hidden = false;
      btnReevaluarGrubbs.disabled = false;

      mensajeReevaluacion.textContent =
        "Hay una medición pendiente. " + "Reevalúa Grubbs antes de revisarla.";

      // caso 3: falta registrar un reemplazo
    } else if (
      resumen.totalValidas < resumen.medicionesRequeridas &&
      resumen.totalPendientes === 0 &&
      resumen.totalExcluidas > 0
    ) {
      formularioReemplazo.hidden = false;
      btnGuardarReemplazo.disabled = false;

      resumenReemplazo.textContent =
        `Hay ${resumen.totalValidas} mediciones válidas ` +
        `de ${resumen.medicionesRequeridas} requeridas.`;

      // caso 4: sospechoso inicial pendiente de investigación
    } else if (pendientes.length === 1) {
      formularioRevision.hidden = false;
    }

    mensajeRecuperacion.style.color = "green";
    mensajeRecuperacion.textContent = `Análisis "${analisis.prueba}" recuperado correctamente.`;

    seccionResultados.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  } catch (error) {
    mensajeRecuperacion.style.color = "red";
    mensajeRecuperacion.textContent = error.message;

    console.error("Error al recuperar análisis:", error);
  }
}

// buscar análisis por nombre
btnBuscarAnalisis.addEventListener("click", async () => {
  const nombre = buscarNombrePrueba.value.trim();

  if (nombre.length < 2) {
    mensajeBusqueda.textContent = "Escribe al menos 2 caracteres.";

    mensajeBusqueda.style.color = "red";
    return;
  }

  btnBuscarAnalisis.disabled = true;

  mensajeBusqueda.textContent = "Buscando análisis...";
  mensajeBusqueda.style.color = "#123b5d";

  listaAnalisis.hidden = true;
  resultadosBusqueda.innerHTML = "";

  try {
    const respuesta = await fetchRegistroQC(
      `/api/control/buscar-analisis?prueba=${encodeURIComponent(nombre)}`,
    );

    const resultado = await respuesta.json();

    if (!respuesta.ok) {
      throw new Error(resultado.mensaje || "No se pudo realizar la búsqueda.");
    }

    const analisisEncontrados = resultado.analisis;

    if (analisisEncontrados.length === 0) {
      mensajeBusqueda.textContent =
        "No se encontraron análisis con ese nombre.";

      mensajeBusqueda.style.color = "#b45309";
      return;
    }

    mensajeBusqueda.textContent = `Se encontraron ${analisisEncontrados.length} análisis.`;

    mensajeBusqueda.style.color = "green";

    listaAnalisis.hidden = false;

    analisisEncontrados.forEach((analisis) => {
      const contenedor = document.createElement("div");
      contenedor.className = "tarjeta-analisis";

      contenedor.dataset.analisisId = String(analisis._id);

      // nombre de la prueba
      const nombrePrueba = document.createElement("h3");
      nombrePrueba.textContent = analisis.prueba;

      // fecha de creación
      const fecha = analisis.createdAt
        ? new Date(analisis.createdAt).toLocaleDateString("es-MX")
        : "Fecha no disponible";

      const estado = analisis.estado || "Sin estado";

      const total = analisis.medicionesRequeridas || 20;
      const validas = analisis.totalMedicionesValidas ?? 0;

      const porcentaje = Math.min(100, Math.max(0, (validas / total) * 100));

      // información general
      const detalles = document.createElement("p");
      detalles.className = "tarjeta-detalles";
      detalles.textContent = `Fecha: ${fecha} | Estado: ${estado}`;

      // progreso
      const progresoTexto = document.createElement("div");
      progresoTexto.className = "tarjeta-progreso-texto";

      const etiqueta = document.createElement("span");
      etiqueta.textContent = "Progreso de mediciones";

      const cantidad = document.createElement("strong");
      cantidad.textContent = `${validas}/${total}`;

      progresoTexto.appendChild(etiqueta);
      progresoTexto.appendChild(cantidad);

      // barra de progreso
      const barra = document.createElement("div");
      barra.className = "barra-progreso";

      const relleno = document.createElement("div");
      relleno.className = "barra-progreso-relleno";
      relleno.style.width = `${porcentaje}%`;

      if (analisis.estado === "completo") {
        relleno.classList.add("completo");
      }

      barra.appendChild(relleno);

      // texto de mediciones faltantes
      const faltantes = document.createElement("p");
      faltantes.className = "tarjeta-faltantes";

      faltantes.textContent =
        analisis.estado === "completo"
          ? "Análisis completo"
          : `${Math.max(0, total - validas)} mediciones faltantes`;

      // contenedor de botones
      const acciones = document.createElement("div");
      acciones.className = "tarjeta-acciones";

      // botón seleccionar análisis
      const botonSeleccionar = document.createElement("button");
      botonSeleccionar.type = "button";
      botonSeleccionar.className = "btn-seleccionar";
      botonSeleccionar.textContent = "Seleccionar análisis";

      botonSeleccionar.addEventListener("click", () => {
        recuperarAnalisis(analisis._id);
      });

      acciones.appendChild(botonSeleccionar);

      // botón continuar llenado
      if (analisis.estado === "en_recopilacion") {
        const btnContinuar = document.createElement("button");

        btnContinuar.type = "button";
        btnContinuar.className = "btn-continuar-llenado";
        btnContinuar.textContent = "Continuar llenado";

        btnContinuar.addEventListener("click", async () => {
          btnContinuar.disabled = true;

          try {
            const respuesta = await fetchRegistroQC(
              `/api/control/analisis-guardado/${analisis._id}`,
            );

            const resultado = await respuesta.json();

            if (!respuesta.ok) {
              throw new Error(
                resultado.mensaje || "No se pudo recuperar el análisis.",
              );
            }

            const analisisGuardado = resultado.analisis;
            const resumen = resultado.resumen;

            // guardar la identificación completa del análisis
            analisisDiarioSeleccionado = {
              _id: analisisGuardado._id,
              prueba: analisisGuardado.prueba,
              nivelControl: analisisGuardado.nivelControl,
              lote: analisisGuardado.lote,
              equipo: analisisGuardado.equipo,
            };

            console.log(
              "Análisis diario seleccionado:",
              analisisDiarioSeleccionado,
            );

            mostrarProgresoDiario(analisisGuardado, resumen);

            analisisActualId = analisisGuardado._id;
            campoPrueba.value = analisisGuardado.prueba;

            cambiarPestanaMediciones("diario");

            const guardadas =
              resumen.totalRegistradas ?? analisisGuardado.totalMediciones ?? 0;

            contadorMedicionesDiarias.textContent = `Mediciones guardadas: ${guardadas} de ${total}`;

            mensajeMedicionesDiarias.style.color = "green";
            mensajeMedicionesDiarias.textContent =
              `Continuando el registro de ${analisisGuardado.prueba}. ` +
              `Faltan ${Math.max(0, total - guardadas)} mediciones.`;

            panelDiario.scrollIntoView({
              behavior: "smooth",
              block: "start",
            });
          } catch (error) {
            mensajeMedicionesDiarias.style.color = "red";
            mensajeMedicionesDiarias.textContent = error.message;
          } finally {
            btnContinuar.disabled = false;
          }
        });

        acciones.appendChild(btnContinuar);
      }

      // construir tarjeta
      contenedor.appendChild(nombrePrueba);
      contenedor.appendChild(detalles);
      contenedor.appendChild(progresoTexto);
      contenedor.appendChild(barra);
      contenedor.appendChild(faltantes);
      contenedor.appendChild(acciones);

      resultadosBusqueda.appendChild(contenedor);
    });
  } catch (error) {
    mensajeBusqueda.style.color = "red";
    mensajeBusqueda.textContent = error.message;

    console.error("Error en búsqueda:", error);
  } finally {
    btnBuscarAnalisis.disabled = false;
  }
});

// ==========================================
// mostrar resumen del análisis
// ==========================================

function mostrarResumenAnalisis(analisis, resumen) {
  const contenedor = document.getElementById("resumenAnalisis");

  const nombrePrueba = document.getElementById("resumenNombrePrueba");
  const estado = document.getElementById("resumenEstado");
  const detalles = document.getElementById("resumenDetalles");

  const validas = document.getElementById("resumenValidas");
  const excluidas = document.getElementById("resumenExcluidas");
  const pendientes = document.getElementById("resumenPendientes");

  // nombre de la prueba
  nombrePrueba.textContent = analisis.prueba || "Prueba sin nombre";

  // estado del análisis
  const estados = {
    completo: "Completo",
    pendiente_revision: "Pendiente de revisión",
    requiere_reemplazo: "Requiere reemplazo",
  };

  estado.textContent =
    estados[analisis.estado] || analisis.estado || "Sin estado";

  // cambiar el color según el estado
  if (analisis.estado === "completo") {
    estado.style.background = "#e5f4e9";
    estado.style.color = "#237a3b";
  } else {
    estado.style.background = "#fff3df";
    estado.style.color = "#a66312";
  }

  // información de la prueba
  detalles.textContent =
    `Nivel: ${analisis.nivelControl || "No especificado"} | ` +
    `Lote: ${analisis.lote || "No especificado"} | ` +
    `Equipo: ${analisis.equipo || "No especificado"}`;

  // contadores recuperados desde mongodb
  validas.textContent = resumen.totalValidas ?? 0;
  excluidas.textContent = resumen.totalExcluidas ?? 0;
  pendientes.textContent = resumen.totalPendientes ?? 0;

  // mostrar el resumen
  contenedor.hidden = false;
}

async function cargarGraficaK7(contenedor, imagen, mensaje, url, titulo) {
  limpiarGraficaRegistroQC(imagen);
  const carga = {};
  graficasRegistroQC.set(imagen, carga);
  contenedor.hidden = false;
  imagen.hidden = true;
  mensaje.textContent = "Cargando " + titulo + "...";
  mensaje.style.color = "#174b70";
  imagen.onload = () => { imagen.hidden = false; mensaje.textContent = titulo; habilitarAmpliacionL954(imagen); };
  imagen.onerror = () => { imagen.hidden = true; mensaje.textContent = "No hay gráfica disponible o no se pudo cargar. Verifica los datos y vuelve a consultar."; mensaje.style.color = "#b45309"; };
  try {
    const respuesta = await fetchRegistroQC(url, {cache: "no-store"});
    if (!respuesta.ok || !respuesta.headers.get("content-type")?.startsWith("image/png")) throw new Error("Grafica no disponible.");
    const blob = await respuesta.blob();
    if (graficasRegistroQC.get(imagen) !== carga || !imagen.isConnected) return;
    carga.url = URL.createObjectURL(blob);
    imagen.src = carga.url;
  } catch {
    if (graficasRegistroQC.get(imagen) === carga) imagen.onerror();
  }
}

function mostrarGraficaLevey(analisis) {
  seccionGraficaLevey.hidden = false;
  imagenGraficaLevey.hidden = true;
  imagenGraficaLevey.onload = null;
  imagenGraficaLevey.onerror = null;
  limpiarGraficaRegistroQC(imagenGraficaLevey);
  imagenGraficaLevey.removeAttribute("src");
  mensajeGraficaLevey.style.color = "#174b70";
  if (!analisis?._id || analisis.estado !== "completo") {
    mensajeGraficaLevey.textContent = "La gráfica inicial estará disponible al completar Grubbs.";
    return;
  }
  const titulo = analisis.parametrosUtilizados?.parametroId ? "Gráfica inicial con parámetros vinculados" : "Gráfica preliminar: parámetros aún no aprobados";
  cargarGraficaK7(seccionGraficaLevey, imagenGraficaLevey, mensajeGraficaLevey, `/api/control/analisis/${encodeURIComponent(analisis._id)}/grafica`, titulo);
}

function agregarGraficaSeguimientoK7(tarjeta, corrida, nivel) {
  const medicion = (corrida.mediciones || []).find(m => m.nivelControl === nivel && m.tipoMedicion === "seguimiento");
  const version = medicion?.parametrosUtilizados?.version;
  if (!Number.isSafeInteger(version) || version < 1) return;
  const boton = document.createElement("button");
  boton.type = "button";
  boton.textContent = "Ver gráfica Levey-Jennings";
  const contenedor = document.createElement("div");
  contenedor.hidden = true;
  const mensaje = document.createElement("p");
  mensaje.setAttribute("aria-live", "polite");
  const imagen = document.createElement("img");
  imagen.alt = `Gráfica de seguimiento de ${nivel}`;
  imagen.style.width = "100%";
  contenedor.append(mensaje, imagen);
  boton.onclick = () => {
    if (!contenedor.hidden) { contenedor.hidden = true; boton.textContent = "Ver gráfica Levey-Jennings"; return; }
    const q = new URLSearchParams({prueba:corrida.prueba, lote:corrida.lote, equipo:corrida.equipo, nivelControl:nivel, version:String(version), fechaHasta:String(corrida.fechaCorrida).slice(0,10)});
    cargarGraficaK7(contenedor, imagen, mensaje, `/api/control/grafica?${q}`, `Seguimiento — versión ${version}. Estado de la corrida: ${corrida.estado}. Azul no implica aceptación completa.`);
    boton.textContent = "Ocultar gráfica";
  };
  tarjeta.append(boton, contenedor);
}

// =========================================
// pestañas de resultados
// =========================================

const tabGrubbs = document.getElementById("tabGrubbs");
const tabLevey = document.getElementById("tabLevey");
const tabWestgard = document.getElementById("tabWestgard");

const panelGrubbs = document.getElementById("panelGrubbs");
const panelLevey = document.getElementById("panelLevey");
const panelWestgard = document.getElementById("panelWestgard");

// mostrar exclusivamente los resultados de westgard devueltos por la api
function elementoK8(tipo, texto, padre) {
  const e = document.createElement(tipo);
  e.textContent = texto;
  padre.append(e);
  return e;
}
function mostrarWestgardInicialK8(analisis) {
  panelWestgard.replaceChildren();
  elementoK8("h3", "Reglas de Westgard", panelWestgard);
  elementoK8("p", analisis.estado !== "completo"
    ? "Completa la etapa inicial de Grubbs antes del seguimiento."
    : analisis.parametrosUtilizados?.parametroId
      ? "Este es un análisis inicial. Consulta una corrida de seguimiento para ver su evaluación Westgard."
      : "Parámetros de control aún no aprobados. Westgard estará disponible en las corridas de seguimiento.", panelWestgard);
}
function mostrarWestgardCorridaK8(contenedor, corrida) {
  contenedor.replaceChildren();
  elementoK8("h3", "Reglas de Westgard — corrida completa", contenedor);
  const e = corrida.evaluacionWestgard;
  if (!e) { elementoK8("p", "No hay evaluación Westgard disponible para esta corrida.", contenedor); return; }
  const estados = {aceptada:"Corrida aceptada", rechazada:"Corrida rechazada", advertencia:"Advertencia", evaluacion_parcial:"Evaluación parcial"};
  const colores = {aceptada:"#237a3b", rechazada:"#b42318", advertencia:"#b45309", evaluacion_parcial:"#b45309"};
  const titulo = elementoK8("h4", estados[corrida.estado] || "Estado no disponible", contenedor);
  titulo.style.color = colores[corrida.estado] || "#174b70";
  if (e.evaluacionCompleta !== true) elementoK8("p", "Evaluación incompleta: existen reglas o alcances pendientes.", contenedor);
  presentarWestgardK91(contenedor, e);
  if (e.mensaje) elementoK8("p", e.mensaje, contenedor);
}

function cambiarPestana(nombre) {
  // ocultar todos los paneles
  panelGrubbs.hidden = true;
  panelLevey.hidden = true;
  panelWestgard.hidden = true;

  // quitar selección de todas las pestañas
  [tabGrubbs, tabLevey, tabWestgard].forEach((tab) => {
    tab.classList.remove("activa");
    tab.setAttribute("aria-selected", "false");
  });

  // activar la pestaña seleccionada
  let pestañaActiva;

  if (nombre === "grubbs") {
    panelGrubbs.hidden = false;
    pestañaActiva = tabGrubbs;
  }

  if (nombre === "levey") {
    panelLevey.hidden = false;
    pestañaActiva = tabLevey;
  }

  if (nombre === "westgard") {
    panelWestgard.hidden = false;
    pestañaActiva = tabWestgard;
  }

  if (pestañaActiva) {
    pestañaActiva.classList.add("activa");
    pestañaActiva.setAttribute("aria-selected", "true");
  }
}

// eventos de las pestañas
tabGrubbs.addEventListener("click", () => cambiarPestana("grubbs"));

tabLevey.addEventListener("click", () => cambiarPestana("levey"));

tabWestgard.addEventListener("click", () => cambiarPestana("westgard"));

// ==========================================
// pestañas de mediciones de control
// ==========================================

const tabDiario = document.getElementById("tabDiario");
const tabRegistroCompleto = document.getElementById("tabRegistroCompleto");

const panelDiario = document.getElementById("panelDiario");
const panelRegistroCompleto = document.getElementById("panelRegistroCompleto");

function cambiarPestanaMediciones(tipo) {
  // ocultar ambos paneles
  panelDiario.hidden = true;
  panelRegistroCompleto.hidden = true;

  // quitar selección anterior
  tabDiario.classList.remove("activa");
  tabRegistroCompleto.classList.remove("activa");

  tabDiario.setAttribute("aria-selected", "false");
  tabRegistroCompleto.setAttribute("aria-selected", "false");

  // mostrar el panel seleccionado
  if (tipo === "diario") {
    panelDiario.hidden = false;

    tabDiario.classList.add("activa");
    tabDiario.setAttribute("aria-selected", "true");
  } else if (tipo === "completo") {
    panelRegistroCompleto.hidden = false;

    tabRegistroCompleto.classList.add("activa");
    tabRegistroCompleto.setAttribute("aria-selected", "true");
  }
}

// eventos de los botones
tabDiario.addEventListener("click", () => {
  cambiarPestanaMediciones("diario");
});

tabRegistroCompleto.addEventListener("click", () => {
  cambiarPestanaMediciones("completo");
});

// mostrar registro completo al iniciar
cambiarPestanaMediciones("completo");

// ==========================================
// registro diario de mediciones
// ==========================================

const contenedorMedicionesDiarias = document.getElementById(
  "contenedorMedicionesDiarias",
);

const contadorMedicionesDiarias = document.getElementById(
  "contadorMedicionesDiarias",
);

const btnAgregarMedicion = document.getElementById("btnAgregarMedicion");

const MAX_MEDICIONES_DIARIAS = 20;

let siguienteIdMedicionDiaria = 1;

// actualizar contador
function actualizarContadorMedicionesDiarias() {
  const total = contenedorMedicionesDiarias.children.length;

  contadorMedicionesDiarias.textContent = `Mediciones capturadas: ${total} de ${MAX_MEDICIONES_DIARIAS}`;

  btnAgregarMedicion.disabled = total >= MAX_MEDICIONES_DIARIAS;
}

// agregar una fila con fecha y valor
function agregarMedicionDiaria() {
  const total = contenedorMedicionesDiarias.children.length;

  if (total >= MAX_MEDICIONES_DIARIAS) {
    return;
  }

  const id = siguienteIdMedicionDiaria++;

  const fila = document.createElement("div");
  fila.className = "medicion-diaria";
  fila.dataset.id = id;

  fila.innerHTML = `
        <div class="campo">
            <label for="fechaDiaria${id}">
                Fecha
            </label>

            <input
                type="date"
                id="fechaDiaria${id}"
                class="fecha-medicion-diaria"
                required
            >
        </div>

        <div class="campo">
            <label for="valorDiario${id}">
                Valor
            </label>

            <input
                type="number"
                id="valorDiario${id}"
                class="valor-medicion-diaria"
                step="any"
                placeholder="Ej. 101"
                required
            >
        </div>

        <button
            type="button"
            class="boton-eliminar-medicion"
            aria-label="Eliminar medición"
        >
            Eliminar
        </button>
    `;

  const btnEliminar = fila.querySelector(".boton-eliminar-medicion");

  btnEliminar.addEventListener("click", () => {
    fila.remove();

    actualizarContadorMedicionesDiarias();
  });

  contenedorMedicionesDiarias.appendChild(fila);

  actualizarContadorMedicionesDiarias();
}

// evento del botón circular +
btnAgregarMedicion.addEventListener("click", () => {
  agregarMedicionDiaria();
});

const btnGuardarMedicionesDiarias = document.getElementById(
  "btnGuardarMedicionesDiarias",
);

const mensajeMedicionesDiarias = document.getElementById(
  "mensajeMedicionesDiarias",
);

btnGuardarMedicionesDiarias.addEventListener("click", async () => {
  console.log("PRUEBA: Se presionó Guardar mediciones");

  console.log("Estado del botón:", {
    deshabilitado: btnGuardarMedicionesDiarias.disabled,
    analisisActualId,
    analisisDiarioSeleccionado,
  });

  const prueba = campoPrueba.value.trim();

  // evitar guardar en un análisis diferente al seleccionado
  if (
    analisisDiarioSeleccionado &&
    prueba !== analisisDiarioSeleccionado.prueba
  ) {
    mensajeMedicionesDiarias.style.color = "red";
    mensajeMedicionesDiarias.textContent =
      "Cambiaste el nombre de la prueba seleccionada. " +
      "Para registrar otro analito, primero debes iniciar " +
      "un registro nuevo.";

    return;
  }

  if (!prueba) {
    mensajeMedicionesDiarias.textContent =
      "Debes introducir el nombre de la prueba.";
    mensajeMedicionesDiarias.style.color = "red";
    return;
  }

  const filas = document.querySelectorAll(".medicion-diaria");

  if (filas.length === 0) {
    mensajeMedicionesDiarias.textContent =
      "Debes agregar al menos una medición.";
    mensajeMedicionesDiarias.style.color = "red";
    return;
  }

  const mediciones = [];

  for (const fila of filas) {
    const fecha = fila.querySelector(".fecha-medicion-diaria").value;

    const valorTexto = fila
      .querySelector(".valor-medicion-diaria")
      .value.trim();

    if (!fecha || valorTexto === "") {
      mensajeMedicionesDiarias.textContent =
        "Completa todas las fechas y valores.";
      mensajeMedicionesDiarias.style.color = "red";
      return;
    }

    const valor = Number(valorTexto);

    if (!Number.isFinite(valor)) {
      mensajeMedicionesDiarias.textContent =
        "Se encontró un valor numérico inválido.";
      mensajeMedicionesDiarias.style.color = "red";
      return;
    }

    mediciones.push({ fecha, valor });
  }

  if (mediciones.length > 20) {
    mensajeMedicionesDiarias.style.color = "red";
    mensajeMedicionesDiarias.textContent =
      "No puedes capturar más de 20 mediciones iniciales.";
    return;
  }

  // comprobar que no existan fechas repetidas
  // entre las filas del formulario.
  const fechas = mediciones.map((medicion) => medicion.fecha);

  const fechasUnicas = new Set(fechas);

  if (fechasUnicas.size !== fechas.length) {
    mensajeMedicionesDiarias.style.color = "red";
    mensajeMedicionesDiarias.textContent =
      "Existen fechas duplicadas en el formulario. " +
      "Cada medición inicial debe tener una fecha diferente.";
    return;
  }

  btnGuardarMedicionesDiarias.disabled = true;
  mensajeMedicionesDiarias.style.color = "#123b5d";
  mensajeMedicionesDiarias.textContent = "Guardando medición en MongoDB...";

  let guardadasEnEsteIntento = 0;
  let ultimoResultado = null;
  let errorGuardado = null;

  // conservar la relación entre cada fila y su medición.
  const pendientes = mediciones.map((medicion, indice) => ({
    ...medicion,
    fila: filas[indice],
  }));

  try {
    for (const medicion of pendientes) {
      mensajeMedicionesDiarias.style.color = "#123b5d";
      mensajeMedicionesDiarias.textContent =
        `Guardando medición ${guardadasEnEsteIntento + 1} ` +
        `de ${pendientes.length}...`;

      const identificacion = analisisDiarioSeleccionado || {
        prueba,
        nivelControl: "Nivel 1",
        lote: "LOTE-WEB-DIARIO-001",
        equipo: "Analizador 01",
      };

      let respuesta;
      let resultado;

      try {
        respuesta = await fetchRegistroQC("/api/control/registrar-diario", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            prueba: identificacion.prueba,
            nivelControl: identificacion.nivelControl,
            lote: identificacion.lote,
            equipo: identificacion.equipo,
            fecha: medicion.fecha,
            valor: medicion.valor,
          }),
        });

        resultado = await respuesta.json();
      } catch (error) {
        errorGuardado =
          "No se pudo confirmar el resultado de la petición. " +
          "Consulta las mediciones guardadas antes de reintentar.";
        break;
      }

      if (!respuesta.ok) {
        console.error("ERROR AL GUARDAR MEDICIÓN:", {
          codigoHTTP: respuesta.status,
          prueba: identificacion.prueba,
          fecha: medicion.fecha,
          valor: medicion.valor,
          mensaje: resultado.mensaje,
          respuestaCompleta: resultado,
        });

        errorGuardado = resultado.mensaje || "No se pudo guardar la medición.";

        break;
      }

      // la api confirmó el registro.
      guardadasEnEsteIntento++;
      ultimoResultado = resultado;

      analisisActualId = resultado.analisisId;

      analisisDiarioSeleccionado = {
        _id: resultado.analisisId,
        prueba: identificacion.prueba,
        nivelControl: identificacion.nivelControl,
        lote: identificacion.lote,
        equipo: identificacion.equipo,
        estado: resultado.estado,
        medicionesRequeridas: resultado.resumen.medicionesRequeridas,
      };

      // actualizar la tarjeta con los datos confirmados.
      mostrarProgresoDiario(analisisDiarioSeleccionado, resultado.resumen);

      contadorMedicionesDiarias.textContent =
        `Mediciones guardadas: ` +
        `${resultado.resumen.totalRegistradas} de ` +
        `${resultado.resumen.medicionesRequeridas}`;

      // eliminar solamente la fila confirmada.
      medicion.fila.remove();

      // actualizar la tarjeta visible del buscador por id.
      document.querySelectorAll(".tarjeta-analisis").forEach((tarjeta) => {
        if (tarjeta.dataset.analisisId !== String(resultado.analisisId)) {
          return;
        }

        const cantidad = tarjeta.querySelector(
          ".tarjeta-progreso-texto strong",
        );

        const barra = tarjeta.querySelector(".barra-progreso-relleno");

        const faltantes = tarjeta.querySelector(".tarjeta-faltantes");

        const registradas = resultado.resumen.totalRegistradas;

        const requeridas = resultado.resumen.medicionesRequeridas;

        if (cantidad) {
          cantidad.textContent = `${registradas}/${requeridas}`;
        }

        if (barra) {
          barra.style.width = `${Math.min(100, (registradas / requeridas) * 100)}%`;
        }

        if (faltantes) {
          faltantes.textContent = `${resultado.resumen.faltantes} mediciones faltantes`;
        }
      });

      // si grubbs se ejecutó, no enviar más mediciones.
      if (resultado.resultadoGrubbs) {
        break;
      }
    }

    // limpiar la consulta anterior.
    panelConsultaMediciones.hidden = true;
    tablaConsultaMediciones.innerHTML = "";
    btnConsultarMediciones.textContent = "Consultar mediciones";

    if (ultimoResultado?.resultadoGrubbs) {
      const respuestaAnalisis = await fetchRegistroQC(
        `/api/control/analisis-guardado/` + ultimoResultado.analisisId,
      );

      if (!respuestaAnalisis.ok) {
        throw new Error(
          "Las mediciones se guardaron, pero no se pudo " +
            "recuperar el resultado de Grubbs.",
        );
      }

      const datosAnalisis = await respuestaAnalisis.json();

      await recuperarAnalisis(ultimoResultado.analisisId);

      seccionResultados.hidden = false;
      tabGrubbs.click();

      seccionResultados.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    } else if (guardadasEnEsteIntento > 0) {
      // si no quedan filas, preparar una nueva captura.
      if (
        contenedorMedicionesDiarias.querySelectorAll(".medicion-diaria")
          .length === 0
      ) {
        agregarMedicionDiaria();
      }
    }

    if (errorGuardado) {
      mensajeMedicionesDiarias.style.color = "red";
      mensajeMedicionesDiarias.textContent =
        `${guardadasEnEsteIntento} mediciones confirmadas. ` +
        errorGuardado +
        " Las filas no confirmadas permanecen en el formulario.";
    } else if (ultimoResultado?.resultadoGrubbs) {
      mensajeMedicionesDiarias.style.color = "#b45309";
      mensajeMedicionesDiarias.textContent =
        "Se completaron las 20 mediciones. " +
        "Consulta el resultado de Grubbs.";
    } else {
      mensajeMedicionesDiarias.style.color = "green";
      mensajeMedicionesDiarias.textContent =
        `${guardadasEnEsteIntento} mediciones guardadas ` + "correctamente.";
    }
  } catch (error) {
    console.error("Error en registro múltiple:", error);

    mensajeMedicionesDiarias.style.color = "red";
    mensajeMedicionesDiarias.textContent = error.message;
  } finally {
    // respetar los bloqueos establecidos por el estado.
    const estado = ultimoResultado?.estado;

    const bloqueado =
      [
        "pendiente_revision",
        "requiere_reemplazo",
        "requiere_revision_empate",
        "completo",
      ].includes(estado) ||
      (ultimoResultado?.resumen?.totalRegistradas ?? 0) >= 20;

    btnGuardarMedicionesDiarias.disabled = bloqueado;

    const btnAgregar = document.getElementById("btnAgregarMedicion");

    if (btnAgregar) {
      btnAgregar.disabled = bloqueado;
    }
  }
});

// ==========================================
// tarjeta de progreso del registro diario
// ==========================================

function mostrarProgresoDiario(analisis, resumen) {
  // asociar la tarjeta al análisis seleccionado
  const idSeleccionado = String(analisis._id);

  // si cambiamos de análisis, ocultar las mediciones anteriores
  if (panelConsultaMediciones.dataset.analisisId !== idSeleccionado) {
    panelConsultaMediciones.hidden = true;
    tablaConsultaMediciones.innerHTML = "";

    btnConsultarMediciones.textContent = "Consultar mediciones";

    panelConsultaMediciones.dataset.analisisId = idSeleccionado;
  }

  const tarjeta = document.getElementById("tarjetaProgresoDiario");

  const nombre = document.getElementById("nombreAnalitoDiario");

  const estado = document.getElementById("estadoAnalitoDiario");

  const cantidad = document.getElementById("cantidadProgresoDiario");

  const barra = document.getElementById("barraProgresoDiario");

  const faltantes = document.getElementById("faltantesProgresoDiario");

  const total = analisis.medicionesRequeridas || 20;

  const registradas = resumen.totalRegistradas ?? analisis.totalMediciones ?? 0;

  const porcentaje = Math.min(100, Math.max(0, (registradas / total) * 100));

  nombre.textContent = analisis.prueba;

  estado.textContent = `Estado: ${analisis.estado}`;

  cantidad.textContent = `${registradas}/${total}`;

  barra.style.width = `${porcentaje}%`;

  barra.classList.toggle("completo", analisis.estado === "completo");

  faltantes.textContent = `${Math.max(0, total - registradas)} mediciones faltantes`;

  // controlar el registro según el estado del análisis
  const estadosBloqueados = [
    "pendiente_revision",
    "requiere_reemplazo",
    "requiere_revision_empate",
    "completo",
  ];

  const estadoActual = analisis.estado;

  const bloquearRegistro =
    estadosBloqueados.includes(estadoActual) || registradas >= total;

  btnGuardarMedicionesDiarias.disabled = bloquearRegistro;

  const btnAgregar = document.getElementById("btnAgregarMedicion");

  if (btnAgregar) {
    btnAgregar.disabled = bloquearRegistro;
  }

  if (bloquearRegistro) {
    const mensajes = {
      pendiente_revision:
        "Se detectó un posible valor atípico. Debes revisarlo antes de continuar.",

      requiere_reemplazo: "El análisis requiere una medición de reemplazo.",

      requiere_revision_empate:
        "Se detectó un empate estadístico que requiere revisión.",

      completo:
        "El análisis está completo. No se permiten más mediciones iniciales.",
    };

    mensajeMedicionesDiarias.style.color = "#b45309";

    mensajeMedicionesDiarias.textContent =
      mensajes[estadoActual] || "Se alcanzaron las 20 mediciones iniciales.";
  } else {
    mensajeMedicionesDiarias.textContent = "";
  }

  tarjeta.hidden = false;
}

// ==========================================
// consultar mediciones guardadas
// ==========================================

const btnConsultarMediciones = document.getElementById(
  "btnConsultarMediciones",
);

const panelConsultaMediciones = document.getElementById(
  "panelConsultaMediciones",
);

const tablaConsultaMediciones = document.getElementById(
  "tablaConsultaMediciones",
);

btnConsultarMediciones.addEventListener("click", async () => {
  // si la tabla está visible, ocultarla
  if (!panelConsultaMediciones.hidden) {
    panelConsultaMediciones.hidden = true;
    btnConsultarMediciones.textContent = "Consultar mediciones";
    return;
  }

  if (!analisisActualId) {
    mensajeMedicionesDiarias.style.color = "red";
    mensajeMedicionesDiarias.textContent = "Primero selecciona un análisis.";
    return;
  }

  btnConsultarMediciones.disabled = true;
  btnConsultarMediciones.textContent = "Consultando...";

  try {
    const respuesta = await fetchRegistroQC(
      `/api/control/analisis-guardado/${analisisActualId}`,
    );

    const resultado = await respuesta.json();

    if (!respuesta.ok) {
      throw new Error(
        resultado.mensaje || "No se pudieron consultar las mediciones.",
      );
    }

    // obtener las mediciones registradas
    const mediciones = resultado.mediciones || [];

    // ordenar cronológicamente
    mediciones.sort((a, b) => new Date(a.fecha) - new Date(b.fecha));

    tablaConsultaMediciones.innerHTML = "";

    mediciones.forEach((medicion, indice) => {
      const fila = document.createElement("tr");

      const numero = document.createElement("td");
      numero.textContent = indice + 1;

      const fecha = document.createElement("td");
      fecha.textContent = new Date(medicion.fecha).toLocaleDateString("es-MX", {
        timeZone: "UTC",
      });

      const valor = document.createElement("td");
      valor.textContent = medicion.valor;

      fila.appendChild(numero);
      fila.appendChild(fecha);
      fila.appendChild(valor);

      tablaConsultaMediciones.appendChild(fila);
    });

    panelConsultaMediciones.hidden = false;
    btnConsultarMediciones.textContent = "Ocultar mediciones";
  } catch (error) {
    mensajeMedicionesDiarias.style.color = "red";
    mensajeMedicionesDiarias.textContent = error.message;

    btnConsultarMediciones.textContent = "Consultar mediciones";
  } finally {
    btnConsultarMediciones.disabled = false;
  }
});

// ==========================================
// iniciar nuevo registro diario
// ==========================================

const btnNuevoRegistroDiario = document.getElementById(
  "btnNuevoRegistroDiario",
);

btnNuevoRegistroDiario.addEventListener("click", () => {
  // limpiar la selección del análisis anterior
  analisisDiarioSeleccionado = null;
  analisisActualId = null;

  // limpiar el nombre de la prueba
  campoPrueba.value = "";

  // limpiar las mediciones capturadas
  contenedorMedicionesDiarias.innerHTML = "";

  // crear una fila nueva
  agregarMedicionDiaria();

  // ocultar la tarjeta del análisis anterior
  document.getElementById("tarjetaProgresoDiario").hidden = true;

  // ocultar y limpiar la consulta anterior
  panelConsultaMediciones.hidden = true;
  panelConsultaMediciones.dataset.analisisId = "";
  tablaConsultaMediciones.innerHTML = "";

  btnConsultarMediciones.textContent = "Consultar mediciones";

  // reiniciar mensajes y contador
  mensajeMedicionesDiarias.textContent = "";

  actualizarContadorMedicionesDiarias();

  // preparar el formulario
  campoPrueba.focus();

  console.log("Nuevo registro diario preparado. Sin análisis seleccionado.");
});

// =====================================
// modal de niveles de control
// =====================================

document.addEventListener("DOMContentLoaded", () => {
  const el = id => document.getElementById(id);
  const modal = el("modalNiveles");
  const guardar = el("btnGuardarCorrida");
  const mensaje = el("mensajeGuardarCorrida");
  const resultados = el("contenedorResultadosPorNivel");
  const progreso = el("contenedorProgresoGrubbs");
  let niveles = [], ocupado = false, guardado = false;
  // organizar los campos existentes sin cambiar sus identificadores
  const campoPruebaK3 = el("prueba").closest(".campo");
  const campoNivelesK3 = el("btnConfigurarNiveles").closest(".campo");
  const resumenK3 = el("resumenNiveles");
  const filaPrincipalK3 = document.createElement("div");
  filaPrincipalK3.className = "k3-fila-principal";
  campoPruebaK3.before(filaPrincipalK3);
  filaPrincipalK3.append(campoPruebaK3, campoNivelesK3);
  filaPrincipalK3.after(resumenK3);
  const campoLoteK3 = el("loteControl").closest(".campo");
  const filaDatosK3 = document.createElement("div");
  filaDatosK3.className = "k3-fila-datos";
  campoLoteK3.before(filaDatosK3);
  filaDatosK3.append(campoLoteK3, el("equipoControl").closest(".campo"), el("fechaCorrida").closest(".campo"));
  const estiloK3 = document.createElement("style");
  estiloK3.textContent = `
    .k3-fila-principal, .k3-fila-datos { display:grid; gap:16px; align-items:end; }
    .k3-fila-principal { grid-template-columns:minmax(0,2fr) minmax(0,1fr); }
    .k3-fila-datos { grid-template-columns:repeat(3,minmax(0,1fr)); }
    .k3-fila-principal .campo, .k3-fila-datos .campo { min-width:0; margin-bottom:12px; }
    .k3-fila-principal input, .k3-fila-datos input, #btnConfigurarNiveles { min-height:44px; width:100%; }
    #resumenNiveles { margin:0 0 12px; color:#526b80; font-size:13px; overflow-wrap:anywhere; }
    #contenedorProgresoGrubbs { display:grid; grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); gap:12px; }
    #contenedorProgresoGrubbs .subtarjeta { margin:0; padding:16px; min-width:0; }
    #contenedorProgresoGrubbs h4 { margin:0 0 8px; }
    #contenedorProgresoGrubbs p { margin:6px 0; overflow-wrap:anywhere; }
    #contenedorProgresoGrubbs progress { display:block; width:100%; height:14px; margin:12px 0; accent-color:#1976b9; }
    #contenedorProgresoGrubbs button { width:100%; margin-top:8px; }
    .k3-cantidad { font-size:26px; font-weight:700; color:#174b70; }
    #contenedorResultadosPorNivel .bloque-nivel-control { padding:14px; }
    #contenedorResultadosPorNivel .campo { margin-bottom:8px; }
    .btn-medicion-dinamica { width:100%; margin-top:8px; padding:9px; border:1px solid #b9cfe0; border-radius:6px; background:#f1f6fa; color:#174b70; cursor:pointer; }
    .btn-medicion-dinamica:disabled { opacity:.5; cursor:default; }
    @media(max-width:650px) { .k3-fila-principal,.k3-fila-datos { grid-template-columns:1fr; gap:4px; } }
  `;
  document.head.append(estiloK3);

  const fecha = el("fechaCorrida");
  const hoy = new Intl.DateTimeFormat("en-CA", {timeZone:"America/Mexico_City",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  fecha.value = ["year","month","day"].map(k => hoy.find(p => p.type === k).value).join("-");
  fecha.readOnly = true;
  el("medicionesPorNivel").closest(".campo").hidden = true;
  el("btnAgregarNivel").hidden = true;
  el("contenedorNiveles").innerHTML = "";
  for (let i=1;i<=3;i++) {
    const bloque = document.createElement("div");
    bloque.className = "campo";
    bloque.innerHTML = `<label for="tipoNivel${i}">Nivel ${i}</label><select id="tipoNivel${i}">${i>1?'<option value="">No utilizar</option>':''}<option value="bajo">Bajo</option><option value="normal">Normal</option><option value="alto">Alto</option></select><label for="cantidadNivel${i}">Mediciones</label><select id="cantidadNivel${i}"><option value="1">1</option><option value="2">2</option></select>`;
    el("contenedorNiveles").append(bloque);
    el(`tipoNivel${i}`).value = i===1?"normal":"";
  }
  guardar.disabled = true;
  el("btnConfigurarNiveles").onclick = () => { if (!ocupado) modal.hidden=false; };
  el("btnCancelarNiveles").onclick = () => { modal.hidden=true; };
  // actualizar los campos diarios sin perder las mediciones existentes
  function renderizarDiario(conservar = true) {
    const valores = new Map(conservar ? [...resultados.querySelectorAll("input")].map(c => [c.id, c.value]) : []);
    resultados.replaceChildren();
    for (const nivel of niveles) {
      const bloque = document.createElement("div");
      bloque.className="bloque-nivel-control";
      const titulo=document.createElement("h4"); titulo.textContent=`${nivel.nombre} — ${nivel.tipo}`; bloque.append(titulo);
      for(let j=1;j<=nivel.cantidad;j++) {
        const campo=document.createElement("div"); campo.className="campo";
        const id=`resultado-${nivel.nombre.replace(" ","-")}-${j}`;
        campo.innerHTML=`<label for="${id}">Medición ${j}</label><input id="${id}" type="number" step="any" required class="resultado-control">`;
        campo.querySelector("input").value = valores.get(id) || "";
        bloque.append(campo);
      }
      const boton = document.createElement("button");
      boton.type = "button";
      boton.className = "btn-medicion-dinamica";
      boton.textContent = nivel.cantidad === 1 ? "+ Agregar medición" : "− Quitar medición";
      boton.disabled = ocupado || guardado;
      boton.onclick = () => {
        if (ocupado || guardado) return;
        if (nivel.cantidad === 2) {
          const segundo = el(`resultado-${nivel.nombre.replace(" ", "-")}-2`);
          if (segundo.value.trim() && !confirm("¿Quitar la segunda medición y descartar su valor?")) return;
          segundo.value = "";
        }
        nivel.cantidad = nivel.cantidad === 1 ? 2 : 1;
        el(`cantidadNivel${niveles.indexOf(nivel)+1}`).value = String(nivel.cantidad);
        renderizarDiario();
      };
      bloque.append(boton);
      resultados.append(bloque);
    }
    resultados.style.gridTemplateColumns="repeat(auto-fit,minmax(180px,1fr))";
    el("resumenNiveles").textContent=niveles.map(n=>`${n.nombre}: ${n.tipo} (${n.cantidad})`).join(" | ");
    const distribucion=niveles.map(n=>n.cantidad);
    el("resumenEstrategiaWestgard").textContent=`Distribución ${distribucion.join("+")} — N = ${distribucion.reduce((a,b)=>a+b,0)}`+(new Set(distribucion).size>1?". Seguimiento Westgard no uniforme aún no habilitado.":"");
  }
  el("btnGuardarNiveles").onclick = () => {
    if (ocupado) return;
    if (el("tipoNivel3").value && !el("tipoNivel2").value) return alert("Habilita primero el nivel 2.");
    niveles = [1,2,3].filter(i=>el(`tipoNivel${i}`).value).map(i=>({nombre:`Nivel ${i}`,tipo:el(`tipoNivel${i}`).value,cantidad:Number(el(`cantidadNivel${i}`).value)}));
    actualizarCapturaCompletaL3(niveles);
    renderizarDiario(false);
    modal.hidden=true; el("seccionResultadosPorNivel").hidden=false;
    el("seccionProgresoGrubbs").hidden=true; mensaje.textContent=""; guardado=false; guardar.disabled=false; void actualizarProgresoL954();
  };
  for(const id of ["prueba","loteControl","equipoControl"]) el(id).addEventListener("input",()=>{
    if(ocupado) return;
    el("seccionProgresoGrubbs").hidden=true;
    if(guardado){ resultados.querySelectorAll("input").forEach(c=>c.value=""); guardado=false; guardar.disabled=false; renderizarDiario(); }
  });
  guardar.onclick=async()=>{
    if(ocupado||guardado||!niveles.length)return;
    const prueba=el("prueba").value.trim(), lote=el("loteControl").value.trim(), equipo=el("equipoControl").value.trim(), fechaCorrida=fecha.value;
    mensaje.style.color="red";
    if(!prueba||!lote||!equipo||!fechaCorrida){mensaje.textContent="Completa prueba, lote, equipo y fecha.";return;}
    const mediciones=[];
    for(const nivel of niveles) for(let j=1;j<=nivel.cantidad;j++){
      const campo=el(`resultado-${nivel.nombre.replace(" ","-")}-${j}`);
      if(!campo.value.trim()||!Number.isFinite(Number(campo.value))){mensaje.textContent=`Completa ${nivel.nombre}, medición ${j}.`;campo.focus();return;}
      mediciones.push({nivelControl:nivel.nombre,tipoNivel:nivel.tipo,numeroMedicion:j,fecha:fechaCorrida,valor:Number(campo.value)});
    }
    const cantidades=new Set(niveles.map(n=>n.cantidad));
    const datos={prueba,lote,equipo,fechaCorrida,numeroNiveles:niveles.length,medicionesPorNivel:cantidades.size===1?niveles[0].cantidad:null,N:mediciones.length,mediciones};
    ocupado=true; guardar.disabled=true;
    const controles=[el("prueba"),el("loteControl"),el("equipoControl"),el("btnConfigurarNiveles"),...resultados.querySelectorAll("input, button")];
    controles.forEach(c=>c.disabled=true);
    mensaje.textContent="Guardando corrida..."; mensaje.style.color="#123b5d";
    try{
      const enviar = cuerpo => fetchRegistroQC("/api/control/registrar-corrida", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(cuerpo)});
      let r = await enviar(datos);
      let d = await r.json();
      // solicitar confirmacion solo cuando el servidor identifica un inicio de seguimiento
      if (r.status === 409 && d.codigo === "CONFIRMAR_INICIO_SEGUIMIENTO") {
        const candidatos = d.candidatos;
        if (!Array.isArray(candidatos) || !candidatos.length || !candidatos.every(c => c && typeof c.analisisId === "string" && niveles.some(n => n.nombre === c.nivelControl) && c.totalMedicionesValidas === 20 && Number.isFinite(c.media) && Number.isFinite(c.desviacionEstandar) && c.desviacionEstandar > 0)) {
          throw new Error("No se recibieron parametros validos para confirmar el seguimiento.");
        }
        const detalle = candidatos.map(c => `${c.nivelControl}: 20/20 mediciones validas | Media: ${c.media} | DE: ${c.desviacionEstandar}`).join("\n");
        const confirmado = window.confirm(`¿Quieres darle seguimiento a ${prueba}?\nLote: ${lote} | Equipo: ${equipo}\n\n${detalle}\n\nAl aceptar autorizas la validación y activación de estos parámetros y el registro de la corrida actual.`);
        if (!confirmado) {
          mensaje.style.color = "#123b5d";
          mensaje.textContent = "Seguimiento cancelado. Los datos capturados se conservan sin guardar.";
          return;
        }
        // reenviar una sola vez los mismos datos con los candidatos confirmados
        r = await enviar({...datos, confirmacionSeguimiento: candidatos});
        d = await r.json();
      }
      if(!r.ok)throw new Error(d.mensaje||"No se pudo guardar la corrida.");
      guardado=true; mensaje.style.color="green"; mensaje.textContent=`Corrida guardada correctamente. ID: ${d.corridaId}`;
      const estado = elementoK8("span", `Evaluación: ${d.estado}.`, mensaje);
      estado.style.display="block";
      estado.style.color=d.estado==="rechazada"?"#b42318":d.estado==="aceptada"?"#237a3b":"#a15c00";
      void actualizarProgresoL954();
      progreso.replaceChildren(); el("seccionProgresoGrubbs").hidden=true;
      const enlace = elementoK8("a", "Consultar corrida en Historial", mensaje);
      enlace.href = enlaceHistorialL98({prueba,lote,equipo,corridaId:d.corridaId});
    }catch(e){mensaje.style.color="red";mensaje.textContent=e.message+". Si hubo un fallo de conexión, verifica si se guardó antes de reintentar.";}
    finally{ocupado=false;controles.forEach(c=>c.disabled=false);guardar.disabled=guardado; resultados.querySelectorAll(".btn-medicion-dinamica").forEach(c=>c.disabled=guardado);}
  };
});

// mostrar una fila al iniciar
agregarMedicionDiaria();

// habilitar solamente el registro de corridas actualizado

document.getElementById("tabDiario").click();

document.getElementById("tabRegistroCompleto").hidden = false;

document.getElementById(
  "panelRegistroCompleto"
).hidden = true;

document.getElementById(
  "registroDiarioAnterior"
).hidden = true;

document.getElementById(
  "btnNuevoRegistroDiario"
).hidden = true;

document.getElementById(
  "tarjetaProgresoDiario"
).hidden = true;

document.getElementById(
  "btnGuardarMedicionesDiarias"
).disabled = true;

document.getElementById(
  "btnAnalizar"
).disabled = true;

// preparar la captura completa por nivel
const borradoresL3 = new Map();
let guardandoL9 = false;
let registroConfirmadoL9 = false;
let registroInciertoL9 = false;
function actualizarCapturaCompletaL3(niveles) {
  const selector = document.getElementById("nivelCompletoL3");
  const anterior = selector.value;
  selector.replaceChildren();
  for (const n of niveles) {
    const clave = `${n.nombre}|${n.tipo}`;
    if (!borradoresL3.has(clave)) borradoresL3.set(clave, Array.from({length:20},()=>({fecha:"",valor:""})));
    selector.add(new Option(`${n.nombre} — ${n.tipo}`,clave));
  }
  for (const clave of borradoresL3.keys()) if (![...selector.options].some(o=>o.value===clave)) borradoresL3.delete(clave);
  if ([...selector.options].some(o=>o.value===anterior)) selector.value=anterior;
  renderizarCapturaCompletaL3();
}
function progresoCompletoL3() {
  btnAnalizar.disabled = guardandoL9 || registroConfirmadoL9 || registroInciertoL9 || !capturaValidaL9();
  document.getElementById("progresoCompletoL3").textContent = [...borradoresL3].map(([k,filas])=>`${k.replace("|"," — ")}: ${filas.filter(f=>f.fecha && f.valor.trim()!=="" && Number.isFinite(Number(f.valor))).length}/20`).join(" | ") || "Configura los niveles de control.";
}
function renderizarCapturaCompletaL3() {
  tablaMediciones.replaceChildren();
  const filas=borradoresL3.get(document.getElementById("nivelCompletoL3").value)||[];
  filas.forEach((dato,i)=>{
    const tr=tablaMediciones.insertRow(); tr.insertCell().textContent=i+1;
    for(const campo of ["fecha","valor"]) {
      const input=document.createElement("input"); input.type=campo==="fecha"?"date":"number";
      if(campo==="valor") input.step="any";
      else input.max=document.getElementById("fechaCorrida").value;
      input.value=dato[campo]; input.required=true;
      input.setAttribute("aria-label",`${campo} de medición ${i+1}`);
      input.addEventListener("input",()=>{dato[campo]=input.value;progresoCompletoL3();});
      tr.insertCell().append(input);
    }
  });
  progresoCompletoL3();
}
document.getElementById("nivelCompletoL3").addEventListener("change",renderizarCapturaCompletaL3);

// validar la captura antes de enviar una sola solicitud
function capturaValidaL9() {
  return borradoresL3.size > 0 && [...borradoresL3.values()].every(filas => filas.length === 20 && filas.every(f => f.fecha && f.valor.trim() !== "" && Number.isFinite(Number(f.valor))));
}
btnAnalizar.addEventListener("click", async () => {
  if (guardandoL9 || registroConfirmadoL9 || registroInciertoL9 || !capturaValidaL9()) return;
  const prueba = campoPrueba.value.trim();
  const lote = document.getElementById("loteControl").value.trim();
  const equipo = document.getElementById("equipoControl").value.trim();
  if (!prueba || !lote || !equipo) { mensaje.textContent = "Introduce la prueba, lote y equipo."; return; }
  const niveles = [...borradoresL3].map(([clave, filas]) => {
    const [nombre,tipo] = clave.split("|");
    return {nombre,tipo,mediciones:filas.map(f=>({fecha:f.fecha,valor:Number(f.valor)}))};
  });
  if (!window.confirm(`¿Guardar ${20*niveles.length} mediciones de ${prueba}?`)) return;
  guardandoL9 = true;
  const controles = [...document.querySelectorAll("main input, main select, main button")].filter(e=>!e.disabled);
  controles.forEach(e=>e.disabled=true);
  mensaje.textContent = "Guardando y analizando las mediciones...";
  try {
    const r = await fetchRegistroQC("/api/control/registrar-completo", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({prueba,lote,equipo,niveles})});
    if (r.status === 201) registroConfirmadoL9 = true;
    const datos = await r.json();
    if (!r.ok) {
      if (r.status >= 500 || r.status === 409) registroInciertoL9 = true;
      mensaje.textContent = [datos.mensaje,datos.accion].filter(Boolean).join(" ") || "No se pudo guardar.";
      if (registroInciertoL9) mensaje.textContent += " Consulta el historial antes de volver a registrar.";
      return;
    }
    registroConfirmadoL9 = true;
    mensaje.replaceChildren();
    elementoK8("p", `Registro guardado: ${datos.totalMedicionesGuardadas} mediciones en ${datos.totalCorridas} corridas.`, mensaje);
    for (const nivel of niveles) {
      const ultimo = datos.corridas.at(-1);
      const progreso = ultimo.progresoGrubbsPorNivel?.find(p=>p.nivelControl===nivel.nombre);
      elementoK8("p", `${nivel.nombre}: ${progreso ? (progreso.analisisAutomatico?.estado || `${progreso.medicionesAcumuladas}/20 mediciones iniciales`) : "Seguimiento — consulta las evaluaciones por corrida"}`, mensaje);
    }
    // los resultados guardados se consultan en historial
    void actualizarProgresoL954();
    const enlace = elementoK8("a", "Consultar resultados en Historial", mensaje);
    enlace.href = enlaceHistorialL98({prueba,lote,equipo});
    elementoK8("p", "Para iniciar otro registro, recarga la página después de consultar los resultados.", mensaje);
  } catch (error) {
    registroInciertoL9 = true;
    mensaje.textContent = registroConfirmadoL9 ? "Registro confirmado, pero no se pudo presentar el resumen. Consulta Historial." : "No se pudo confirmar el registro. Consulta Historial antes de repetirlo.";
    console.error(error);
  } finally {
    guardandoL9 = false;
    controles.forEach(e=>e.disabled=false);
    progresoCompletoL3();
  }
});

// presentar resultados guardados sin modificar el conjunto de control
let contextoL92 = null;
let consultaL92 = 0;
const selectorL92 = document.getElementById("selectorL92");
const detalleL92 = document.getElementById("detalleL92");
const estadoL92 = document.getElementById("estadoL92");
function iniciarResultadosL92(identidad, niveles, corridas) {
  contextoL92 = {identidad, niveles, corridas};
  selectorL92.replaceChildren();
  for (const nivel of niveles) {
    const opcion = elementoK8("option", `${nivel.nombre} — ${nivel.tipo}`, selectorL92);
    opcion.value = nivel.nombre;
  }
  document.getElementById("identidadL92").textContent = `${identidad.prueba} | ${identidad.lote} | ${identidad.equipo}`;
  document.getElementById("resultadosCompletoL92").hidden = false;
  void consultarNivelL92();
}
selectorL92.addEventListener("change", consultarNivelL92);
async function consultarNivelL92() {
  const turno = ++consultaL92;
  detalleL92.replaceChildren();
  estadoL92.textContent = "Consultando resultados guardados...";
  const contexto = contextoL92;
  if (!contexto) return;
  const nivelControl = selectorL92.value;
  const ultimo = contexto.corridas.at(-1);
  try {
    const progreso = ultimo.progresoGrubbsPorNivel?.find(p => p.nivelControl === nivelControl);
    const consulta = await leerL954(`/api/control/mediciones-por-nivel?${new URLSearchParams({...contexto.identidad,nivelControl})}`);
    if (turno !== consultaL92) return;
    const id = (consulta.analisisActivo || consulta.ultimoAnalisisCompleto)?.id || progreso?.analisisAutomatico?.analisisId;
    await presentarSeguimientoL976(contexto, nivelControl, turno);
    if (turno !== consultaL92) return;
    if (!id) {
      estadoL92.textContent = "Análisis inicial no disponible para este nivel.";
      return;
    }
    const respuesta = await fetchRegistroQC(`/api/control/analisis-guardado/${encodeURIComponent(id)}`, {cache: "no-store"});
    const datos = await respuesta.json();
    if (turno !== consultaL92) return;
    if (!respuesta.ok) throw new Error(datos.mensaje || "No se pudo recuperar el análisis.");
    const analisis = datos.analisis;
    if (!analisis || String(analisis._id) !== String(id) || analisis.nivelControl !== nivelControl || Object.entries(contexto.identidad).some(([k,v])=>analisis[k]!==v)) throw new Error("La identidad del análisis no coincide con el nivel seleccionado.");
    estadoL92.textContent = `${nivelControl} | Estado: ${analisis.estado} | Válidas: ${analisis.estado === "requiere_revision_empate" ? 0 : datos.resumen.totalValidas}/20`;
    elementoK8("h3", "Prueba de Grubbs", detalleL92);
    if (analisis.analisisGrubbs) {
      const tabla = document.createElement("table");
      tabla.className = "tabla-resultados";
      const cabecera = tabla.createTHead().insertRow();
      for (const texto of ["Parámetro", "Cálculo", "Resultado", "Unidades"]) elementoK8("th", texto, cabecera);
      const cuerpo = tabla.createTBody();
      detalleL92.append(tabla);
      renderizarTablaGrubbs(cuerpo, analisis.analisisGrubbs, analisis);
      elementoK8("p", conclusionGrubbs(analisis.analisisGrubbs, analisis), detalleL92);
    }
    elementoK8("h3", "Gráfica de Levey-Jennings", detalleL92);
    if (analisis.estado === "completo") {
      const aviso = elementoK8("p", "Cargando gráfica...", detalleL92);
      const imagen = document.createElement("img");
      imagen.alt = `Gráfica de ${nivelControl}`;
      imagen.style.maxWidth = "100%";
      detalleL92.append(imagen);
      cargarGraficaK7(detalleL92, imagen, aviso, `/api/control/analisis/${encodeURIComponent(id)}/grafica`, analisis.parametrosUtilizados?.parametroId ? "Gráfica inicial versionada" : "Gráfica preliminar: parámetros aún no aprobados");
    } else {
      elementoK8("p", "La gráfica estará disponible al completar Grubbs. Utiliza la consulta de análisis existente para revisar o reemplazar mediciones.", detalleL92);
    }

  } catch (error) {
    if (turno !== consultaL92) return;
    detalleL92.replaceChildren();
    estadoL92.textContent = error.message;
  }
}

// recuperar un conjunto existente sin registrar nuevas mediciones
 document.getElementById("consultarGuardadoL92").addEventListener("click", async (evento) => {
  const boton = evento.currentTarget;
  const identidad = {prueba:campoPrueba.value.trim(), lote:document.getElementById("loteControl").value.trim(), equipo:document.getElementById("equipoControl").value.trim()};
  if (Object.values(identidad).some(v=>!v) || !borradoresL3.size) { mensaje.textContent = "Introduce prueba, lote, equipo y configura los niveles."; return; }
  boton.disabled = true;
  ++consultaL92;
  document.getElementById("resultadosCompletoL92").hidden = true;
  detalleL92.replaceChildren();
  try {
    const niveles = [...borradoresL3.keys()].map(clave=>{const [nombre,tipo]=clave.split("|");return {nombre,tipo};});
    const progresoGrubbsPorNivel = [];
    for (const nivel of niveles) {
      const r = await fetchRegistroQC(`/api/control/mediciones-por-nivel?${new URLSearchParams({...identidad,nivelControl:nivel.nombre})}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.mensaje || "No se pudo consultar el nivel.");
      const analisis = d.analisisActivo || d.ultimoAnalisisCompleto;
      progresoGrubbsPorNivel.push({nivelControl:nivel.nombre,analisisAutomatico:analisis ? {analisisId:analisis.id} : null});
    }
    iniciarResultadosL92(identidad,niveles,[{progresoGrubbsPorNivel}]);
  } catch(error) { mensaje.textContent = error.message; }
  finally { boton.disabled = false; }
});
// consultar el progreso inicial guardado, sin incluir mediciones de seguimiento
let turnoL954 = 0;
let esperaL954;
const panelL954 = document.getElementById("progresoL954");
const tarjetasL954 = document.getElementById("tarjetasL954");
function identidadActualL954() {
  return {prueba:campoPrueba.value.trim(),lote:document.getElementById("loteControl").value.trim(),equipo:document.getElementById("equipoControl").value.trim()};
}
async function leerL954(url) {
  const r=await fetchRegistroQC(url,{cache:"no-store"});
  const d=await r.json();
  if(!r.ok) throw new Error(d.mensaje || "No se pudo consultar el progreso.");
  return d;
}
async function actualizarProgresoL954() {
  const turno=++turnoL954;
  const identidad=identidadActualL954();
  const niveles=[...borradoresL3.keys()].map(k=>k.split("|"));
  tarjetasL954.replaceChildren();
  panelL954.hidden=!niveles.length || Object.values(identidad).some(v=>!v);
  if(panelL954.hidden)return;
  document.getElementById("identidadL954").textContent=Object.values(identidad).join(" | ");
  await Promise.all(niveles.map(async ([nivel,tipo])=>{
    const tarjeta=elementoK8("article","",tarjetasL954); tarjeta.className="qc-progreso";
    elementoK8("h4",`${nivel} — ${tipo}`,tarjeta);
    const cuerpo=elementoK8("div","Consultando…",tarjeta);
    try {
      const d=await leerL954(`/api/control/mediciones-por-nivel?${new URLSearchParams({...identidad,nivelControl:nivel})}`);
      const a=d.analisisActivo||d.ultimoAnalisisCompleto;
      let filas=d.mediciones, estado="en_recopilacion";
      if(a?.id){
        const detalle=await leerL954(`/api/control/analisis-guardado/${encodeURIComponent(a.id)}`);
        if(detalle.analisis.nivelControl!==nivel || Object.entries(identidad).some(([k,v])=>detalle.analisis[k]!==v))throw new Error("Identidad del análisis incorrecta.");
        filas=detalle.mediciones; estado=detalle.analisis.estado;
      }
      if(turno!==turnoL954)return;
      if(!Array.isArray(filas))throw new Error("Mediciones no disponibles.");
      if(filas.some(m=>m.tipoMedicion!=="inicial" || m.nivelControl!==nivel || Object.entries(identidad).some(([k,v])=>m[k]!==v)))throw new Error("Mediciones incompatibles con el conjunto inicial.");
      const validas=estado==="requiere_revision_empate"?0:filas.filter(m=>m.estado==="valida").length;
      const pendientes=filas.filter(m=>m.estado==="pendiente_revision").length;
      const excluidas=filas.filter(m=>m.estado==="excluida").length;
      cuerpo.replaceChildren();
      const completo=estado==="completo"&&validas===20&&pendientes===0;
      const revision=pendientes>0||["requiere_reemplazo","requiere_revision_empate","pendiente_revision"].includes(estado);
      elementoK8("strong",`${validas}/20 · ${Math.min(100,validas*5)}%`,cuerpo).className="k3-cantidad";
      const barra=elementoK8("progress","",cuerpo); barra.max=20; barra.value=validas; barra.style.accentColor=completo?"#237a3b":revision?"#b45309":"#1976b9"; barra.setAttribute("aria-label",`Mediciones válidas de ${nivel}`);
      elementoK8("p",completo?"Análisis inicial completo":revision?({pendiente_revision:"Pendiente de revisión",requiere_reemplazo:"Requiere reemplazo",requiere_revision_empate:"Empate significativo"}[estado]||"Revisión necesaria"):"En recopilación",cuerpo);
      if(estado==="requiere_revision_empate") elementoK8("p","20 candidatas pendientes de investigación del empate; no son válidas confirmadas.",cuerpo);
      elementoK8("p",`Registradas: ${filas.length} | Válidas: ${validas} | Faltantes válidas: ${Math.max(0,20-validas)} | Pendientes: ${pendientes} | Excluidas: ${excluidas}`,cuerpo);
      const enlace=elementoK8("a","Ver mediciones en Historial",cuerpo);
      enlace.href=enlaceHistorialL98({...identidad,nivelControl:nivel});
      if(a?.id){
        const b=elementoK8("button",({pendiente_revision:"Revisar valor atípico",requiere_reemplazo:"Registrar reemplazo",requiere_revision_empate:"Revisar empate"}[estado]||"Consultar análisis"),cuerpo);
        b.type="button";
        b.onclick=()=>{if(turno!==turnoL954)return; if(["pendiente_revision","requiere_reemplazo","requiere_revision_empate"].includes(estado)) void abrirGestionL96(a.id,{...identidad,nivelControl:nivel}); else window.location.href=enlaceHistorialL98({...identidad,nivelControl:nivel});};
      }
    }catch(e){if(turno===turnoL954)cuerpo.textContent="No se pudo consultar: "+e.message;}
  }));
}
document.getElementById("actualizarL954").onclick=actualizarProgresoL954;
for(const id of ["prueba","loteControl","equipoControl"])document.getElementById(id).addEventListener("input",()=>{++turnoL954;panelL954.hidden=true;clearTimeout(esperaL954);esperaL954=setTimeout(actualizarProgresoL954,450);});
// ampliar exclusivamente la gráfica cargada
function habilitarAmpliacionL954(imagen){
  if(imagen.dataset.ampliacionL954)return;
  imagen.dataset.ampliacionL954="1";
  const b=document.createElement("button");b.type="button";b.textContent="Ampliar gráfica";b.className="qc-ampliar";imagen.after(b);
  b.onclick=()=>{if(imagen.hidden||!imagen.complete||!imagen.naturalWidth)return;const dialogo=document.getElementById("graficaL954");dialogo.querySelector("img").src=imagen.src;dialogo.showModal();};
}
document.getElementById("cerrarGraficaL954").onclick=()=>document.getElementById("graficaL954").close();

// gestionar cada analisis con una identidad fija, sin usar la seleccion global
async function abrirGestionL96(id, identidad) {
  if(document.getElementById("gestionL96")) return;
  const dialogo=document.createElement("dialog"); dialogo.id="gestionL96"; dialogo.className="qc-gestion";
  document.body.append(dialogo);
  const titulo=elementoK8("h3",`Grubbs — ${identidad.nivelControl}`,dialogo);
  elementoK8("p",[identidad.prueba,identidad.lote,identidad.equipo].join(" | "),dialogo);
  const cuerpo=elementoK8("div","Consultando análisis…",dialogo);
  const aviso=elementoK8("p","",dialogo); aviso.setAttribute("role","status");
  const cerrar=elementoK8("button","Cerrar",dialogo); cerrar.type="button";
  let ocupado=false;
  cerrar.onclick=()=>{if(!ocupado)dialogo.close();};
  dialogo.addEventListener("cancel",e=>{if(ocupado)e.preventDefault();});
  dialogo.addEventListener("close",()=>dialogo.remove(),{once:true});
  dialogo.showModal();
  const ruta=encodeURIComponent(id);
  const verificar=a=>{if(String(a._id)!==String(id)||Object.entries(identidad).some(([k,v])=>a[k]!==v))throw new Error("Identidad del análisis incorrecta.");};
  const campo=(texto,tipo="text")=>{const l=elementoK8("label",texto,cuerpo);const e=document.createElement(tipo==="textarea"?"textarea":"input");if(tipo!=="textarea")e.type=tipo;l.append(e);return e;};
  const boton=(texto,fn)=>{const b=elementoK8("button",texto,cuerpo);b.type="button";b.onclick=fn;return b;};
  async function escribir(url,method,datos,claveLocal=null){
    if(ocupado)return;
    if(!window.confirm("¿Confirmas la operación para "+identidad.nivelControl+"?"))return;
    ocupado=true;cerrar.disabled=true;
    const controles=[...cuerpo.querySelectorAll("button,input,textarea,select")];controles.forEach(e=>e.disabled=true);
    aviso.textContent="Guardando…";
    try{
      const headers={"Content-Type":"application/json"};
      if(claveLocal){const payload=JSON.stringify(datos);let p=JSON.parse(sessionStorage.getItem(claveLocal)||"null");if(p&&p.payload!==payload)throw new Error("Existe un reemplazo sin confirmar. Usa los mismos datos.");if(!p){p={payload,clave:crypto.randomUUID()};sessionStorage.setItem(claveLocal,JSON.stringify(p));}headers["Idempotency-Key"]=p.clave;}
      const r=await fetchRegistroQC(url,{method,headers,body:JSON.stringify(datos)});const d=await r.json();
      if(!r.ok){if(claveLocal&&[400,422].includes(r.status))sessionStorage.removeItem(claveLocal);throw new Error(d.mensaje||"No se confirmó la operación.");}
      if(claveLocal)sessionStorage.removeItem(claveLocal);
      aviso.textContent=d.mensaje||"Operación guardada.";
    }catch(e){aviso.textContent=e.message+" Consulta el estado antes de repetir.";}
    finally{
      await cargar();
      await actualizarProgresoL954();
      // actualizar tambien el panel del registro completo si corresponde al mismo conjunto
      if(contextoL92 && !document.getElementById("resultadosCompletoL92").hidden &&
        Object.entries(contextoL92.identidad).every(([k,v])=>identidad[k]===v)){
        await consultarNivelL92();
      }
      ocupado=false;cerrar.disabled=false;
    }
  }
  async function cargar(){
    cuerpo.textContent="Consultando análisis…";
    try{
      const d=await leerL954(`/api/control/analisis-guardado/${ruta}`);const a=d.analisis;verificar(a);
      if(!Array.isArray(d.mediciones)||d.mediciones.some(m=>String(m.analisisId)!==String(id)||m.tipoMedicion!=="inicial"||Object.entries(identidad).some(([k,v])=>m[k]!==v)))throw new Error("Mediciones incompatibles con el análisis.");
      cuerpo.replaceChildren();elementoK8("p",`Estado: ${estadoL976(a.estado)} | ${a.estado === "requiere_revision_empate" ? `Candidatas: ${d.resumen.totalValidas} | Válidas confirmadas: 0` : `Válidas: ${d.resumen.totalValidas}`} | Excluidas: ${d.resumen.totalExcluidas} | Pendientes: ${d.resumen.totalPendientes}`,cuerpo);
      if(a.estado==="completo"){elementoK8("p","Análisis completo. Cierra esta ventana y consulta los resultados actualizados.",cuerpo);return;}
      if(a.estado==="requiere_reemplazo"){
        const fecha=campo("Fecha del reemplazo","date"),valor=campo("Valor","number");valor.step="any";
        const clave=`qc-reemplazo-l96-${id}`;const previo=JSON.parse(sessionStorage.getItem(clave)||"null");if(previo){const p=JSON.parse(previo.payload);fecha.value=p.fecha;valor.value=p.valor;}
        boton("Guardar reemplazo",()=>{if(!fecha.value||!valor.value.trim()||!Number.isFinite(Number(valor.value))){aviso.textContent="Introduce fecha y valor válidos.";return;}void escribir(`/api/control/agregar-reemplazo/${ruta}`,"POST",{fecha:fecha.value,valor:Number(valor.value)},clave);});return;
      }
      let empate=null, sospechosa=null, selector=null;
      if(a.estado==="requiere_revision_empate"){
        empate=await leerL954(`/api/control/evidencia-empate/${ruta}`);
        if(String(empate.analisisId)!==String(id)||Object.entries(identidad).some(([k,v])=>empate[k]!==v)||!empate.firmaConjunto||!Array.isArray(empate.medicionesExtremas))throw new Error("Evidencia de empate incompatible.");
        elementoK8("p","Empate significativo: investiga los extremos. Conservar no resuelve el empate.",cuerpo);
        selector=elementoK8("select","",cuerpo);selector.add(new Option("Selecciona la medición a excluir",""));
        for(const m of empate.medicionesExtremas){if(!d.mediciones.some(x=>String(x._id)===String(m.id)))throw new Error("Extremo ajeno al análisis.");selector.add(new Option(`${fechaGrubbs(m.fecha)} | ${m.valor} | ${m.extremo}`,m.id));}
      }else if(a.estado==="pendiente_revision"){
        const pendientes=d.mediciones.filter(m=>m.estado==="pendiente_revision");if(pendientes.length!==1)throw new Error("No existe una única medición pendiente.");sospechosa=pendientes[0];
        elementoK8("p",`Medición sospechosa: ${fechaGrubbs(sospechosa.fecha)} | Valor: ${sospechosa.valor}`,cuerpo);
      }else{elementoK8("p","No hay operaciones de revisión disponibles.",cuerpo);return;}
      const obs=campo("Observaciones de investigación","textarea"),motivo=campo("Motivo técnico","textarea"),responsable=campo("Responsable de autorización");
      for(const decision of ["conservar","excluir"])boton(decision==="conservar"?"Conservar":"Excluir",()=>{
        if(!obs.value.trim()||((empate||decision==="excluir")&&(!motivo.value.trim()||!responsable.value.trim()))||(empate&&decision==="excluir"&&!selector.value)){aviso.textContent="Completa la investigación y los campos obligatorios.";return;}
        const datos={decision,observaciones:obs.value.trim(),motivo:motivo.value.trim(),autorizadoPor:responsable.value.trim()};
        if(empate){datos.firmaConjunto=empate.firmaConjunto;if(decision==="excluir")datos.medicionId=selector.value;void escribir(`/api/control/resolver-empate/${ruta}`,"PATCH",datos);}
        else void escribir(`/api/control/revisar-medicion/${encodeURIComponent(sospechosa._id)}`,"PATCH",datos);
      });
    }catch(e){cuerpo.textContent=e.message;}
  }
  await cargar();
}
// presentar las corridas persistidas sin recalcular westgard
function estadoL976(v) {
  return ({aceptada:"Aceptada",rechazada:"Rechazada",advertencia:"Advertencia",evaluacion_parcial:"Evaluación parcial",completo:"Completo",pendiente_revision:"Pendiente de revisión",requiere_reemplazo:"Requiere reemplazo",requiere_revision_empate:"Empate significativo"})[v] || v || "No disponible";
}
async function presentarSeguimientoL976(contexto, nivel, turno) {
  const panel = elementoK8("section", "", detalleL92);
  elementoK8("h3", "Seguimiento — Westgard y Levey-Jennings", panel);
  try {
    const h = await leerL954(`/api/control/historial?${new URLSearchParams(contexto.identidad)}`);
    if (turno !== consultaL92) return;
    const ms = h.mediciones.filter(m => m.tipoMedicion === "seguimiento" && Object.entries(contexto.identidad).every(([k,v]) => m[k] === v));
    const ids = [...new Set(ms.map(m => m.corridaId).filter(Boolean))];
    if (!ids.length) { elementoK8("p", "No hay corridas de seguimiento guardadas.", panel); return; }
    const corridas = [];
    for (let i=0;i<ids.length;i+=5) {
      const grupo = await Promise.all(ids.slice(i,i+5).map(id => leerL954(`/api/control/corridas/${encodeURIComponent(id)}`)));
      if (turno !== consultaL92) return;
      corridas.push(...grupo);
    }
    if (corridas.some(c => !ids.includes(c.corridaId) || Object.entries(contexto.identidad).some(([k,v]) => c[k] !== v) || !c.evaluacionWestgard)) throw Error("Corrida incompatible o sin evaluación almacenada.");
    corridas.sort((a,b)=>String(a.fechaCorrida).localeCompare(String(b.fechaCorrida)));
    elementoK8("p", `${corridas.length} corridas | ${["aceptada","evaluacion_parcial","advertencia","rechazada"].map(e=>`${estadoL976(e)}: ${corridas.filter(c=>c.estado===e).length}`).join(" | ")}`,panel);
    const etiqueta = elementoK8("label","Fecha de corrida (Westgard de todos los niveles)",panel);
    const selector = elementoK8("select","",etiqueta);
    corridas.forEach((c,i)=>selector.add(new Option(`${fechaGrubbs(c.fechaCorrida)} — ${estadoL976(c.estado)}`,String(i))));
    selector.value=String(corridas.length-1);
    const west = elementoK8("div","",panel);
    const mostrar = ()=>{
      west.replaceChildren();
      const c=corridas[Number(selector.value)];
      elementoK8("h4",estadoL976(c.estado),west);
      if(c.evaluacionWestgard.evaluacionCompleta!==true) elementoK8("p","Evaluación incompleta: existen alcances pendientes.",west);
      presentarWestgardK91(west,c.evaluacionWestgard);
    };
    selector.onchange=mostrar; mostrar();
    elementoK8("h4",`Gráficas completas de seguimiento — ${nivel}`,panel);
    const versiones=[...new Set(ms.filter(m=>m.nivelControl===nivel).map(m=>m.parametrosUtilizados?.version).filter(v=>Number.isSafeInteger(v)&&v>0))].sort((a,b)=>a-b);
    if(!versiones.length) elementoK8("p","No hay gráfica de seguimiento para este nivel.",panel);
    for(const version of versiones){
      const caja=elementoK8("div","",panel), aviso=elementoK8("p","",caja), imagen=elementoK8("img","",caja);
      imagen.alt=`Seguimiento ${nivel}, versión ${version}`; imagen.style.width="100%";
      cargarGraficaK7(caja,imagen,aviso,`/api/control/grafica?${new URLSearchParams({...contexto.identidad,nivelControl:nivel,version:String(version)})}`,`Historial completo de seguimiento — versión ${version}. Independiente de la fecha seleccionada en Westgard.`);
    }
  } catch(e) { if(turno===consultaL92) elementoK8("p","No se pudo recuperar el seguimiento: "+e.message,panel); }
}

function enlaceHistorialL98(identidad) { return "historial.html?" + new URLSearchParams(identidad); }