// seleccionar la autenticacion indicada por el servidor
function fetchHistorialQC(ruta, opciones = {}) {
  const modo = document.querySelector('meta[name="qc-auth-mode"]')?.content;
  if (modo === "firebase") return window.ControlCalidadAuth.fetchAutenticado(ruta, opciones);
  if (modo === "basic") return fetch(ruta, opciones);
  return Promise.reject(new Error("Modalidad de acceso no disponible."));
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

document.addEventListener('DOMContentLoaded', () => {
  const $ = id => document.getElementById(id);
  const tabla = $('tablaHistorialMediciones'), conjuntos = $('tablaConjuntosControl');
  const west = $('resultadosHistorialWestgard'), grub = $('tablaHistorialGrubbs');
  const img = $('graficaHistorialLevey');
  let revision = 0, urlImagen, revGrafica = 0, revCorrida = 0, revGrubbs = 0;
  const texto = (id, valor) => { $(id).textContent = valor; };
  const fecha = v => v && Number.isFinite(new Date(v).getTime()) ? new Date(v).toLocaleDateString('es-MX',{timeZone:'UTC'}) : '—';
  const numero = v => Number.isFinite(v) ? v.toFixed(4) : '—';
  const estado = v => ({aceptada:'Aceptada',rechazada:'Rechazada',advertencia:'Advertencia',evaluacion_parcial:'Evaluación parcial',completo:'Completo',pendiente_revision:'Pendiente de revisión',requiere_reemplazo:'Requiere reemplazo',requiere_revision_empate:'Revisión de empate',valida:'Válida',excluida:'Excluida',registrada:'Registrada'}[v] || v || 'No disponible');
  function elemento(tag, valor, padre) { const e = document.createElement(tag); e.textContent = valor; padre.append(e); return e; }
  function fila(padre, valores) { const tr = elemento('tr','',padre); valores.forEach(v => elemento('td',String(v ?? '—'),tr)); return tr; }
  function boton(padre, nombre, accion) { const b = elemento('button',nombre,padre); b.type='button'; b.onclick=accion; return b; }
  async function json(url) { const r=await fetchHistorialQC(url,{cache:'no-store'}); const d=await r.json(); if(!r.ok) throw Error(d.mensaje || `Error ${r.status}`); return d; }
  function limpiar() {
    revision++; west.replaceChildren(); grub.replaceChildren(); $('detalleHistorialGrubbs').replaceChildren(); limpiarTrazabilidad();
    img.hidden=true; img.removeAttribute('src'); if(urlImagen) URL.revokeObjectURL(urlImagen); urlImagen=null;
    for(const id of ['mensajeHistorialLevey','mensajeHistorialWestgard','mensajeHistorialGrubbs']) texto(id,'Selecciona una consulta del conjunto.');
    texto('progresoHistorialGrubbs','Grubbs: selecciona un análisis.'); texto('estadoHistorialWestgard','Westgard: selecciona una corrida.');
    return revision;
  }
  async function grafica(url, token) {
    const solicitud = ++revGrafica;
    const r=await fetchHistorialQC(url,{cache:'no-store'});
    if(!r.ok) { const d=await r.json(); throw Error(d.mensaje || 'No se pudo recuperar la gráfica.'); }
    if(!(r.headers.get('content-type')||'').startsWith('image/png')) throw Error('Imagen no válida.');
    const blob=await r.blob(); if(token!==revision || solicitud!==revGrafica)return;
    if(urlImagen) URL.revokeObjectURL(urlImagen);
    urlImagen=URL.createObjectURL(blob); img.src=urlImagen; img.hidden=false;
    texto('mensajeHistorialLevey','Gráfica recuperada del servidor.');
  }
  function mediciones(ms, corrida) {
    tabla.replaceChildren();
    for(const m of ms) fila(tabla,[fecha(m.fecha),m.prueba,m.nivelControl,m.lote,m.equipo,m.valor,m.tipoMedicion,m.tipoMedicion==='seguimiento' ? (corrida ? estado(corrida.estado) : 'Consultar corrida') : 'No aplica',estado(m.estado)]);
  }

  // grafica por corrida


  // generar las graficas individuales de la corrida seleccionada
  function mostrarMinigraficasCorrida(corrida, padre) {

    const seccion = elemento('section', '', padre);
    seccion.className = 'qc-minigraficas-seccion';

    elemento(
      'h3',
      'Gráficas individuales de Levey-Jennings',
      seccion
    );

    elemento(
      'p',
      `Corrida del ${fecha(corrida.fechaCorrida)}`,
      seccion
    );

    const contenedor = elemento('div', '', seccion);
    contenedor.className = 'qc-minigraficas-contenedor';

    const grupos = new Map();

    // agrupar exclusivamente las mediciones de la corrida seleccionada
    for (const m of corrida.mediciones || []) {

      if (!grupos.has(m.nivelControl)) {
        grupos.set(m.nivelControl, []);
      }

      grupos.get(m.nivelControl).push(m);
    }

    if (!grupos.size) {
      elemento(
        'p',
        'No hay mediciones disponibles para esta corrida.',
        contenedor
      );
      return;
    }

    // formatear los valores sin modificar los datos originales
    const formato = valor =>
      Number.isFinite(valor)
        ? valor.toLocaleString('es-MX', {
            maximumFractionDigits: 4
          })
        : '—';

    // crear elementos svg de forma segura
    function svgElemento(tag, atributos, padre, contenido) {

      const nodo = document.createElementNS(
        'http://www.w3.org/2000/svg',
        tag
      );

      for (const [clave, valor] of Object.entries(atributos)) {
        nodo.setAttribute(clave, String(valor));
      }

      if (contenido !== undefined) {
        nodo.textContent = contenido;
      }

      padre.append(nodo);

      return nodo;
    }

    // generar una tarjeta por nivel de control
    for (const [nivel, mediciones] of grupos) {

      const tarjeta = elemento('article', '', contenedor);
      tarjeta.className = 'qc-minigrafica-tarjeta';

      elemento('h4', nivel || 'Nivel no disponible', tarjeta);

      const seguimiento = mediciones.filter(
        m => m.tipoMedicion === 'seguimiento'
      );

      if (!seguimiento.length) {

        elemento(
          'p',
          'Etapa inicial: sin evaluación de seguimiento.',
          tarjeta
        );

        continue;
      }

      const parametros = seguimiento[0].parametrosUtilizados;

      // validar los parametros historicos
      if (
        !parametros ||
        !Number.isFinite(parametros.media) ||
        !Number.isFinite(parametros.desviacionEstandar) ||
        parametros.desviacionEstandar <= 0 ||
        !Number.isSafeInteger(parametros.version) ||
        parametros.version < 1 ||
        !parametros.parametroId
      ) {

        elemento(
          'p',
          'Parámetros históricos no disponibles.',
          tarjeta
        );

        continue;
      }

      const media = parametros.media;
      const de = parametros.desviacionEstandar;

      // verificar que los puntos compartan los mismos parametros
      const compatibles = seguimiento.every(m => {

        const p = m.parametrosUtilizados;

        return (
          p &&
          String(p.parametroId) ===
            String(parametros.parametroId) &&
          p.version === parametros.version &&
          p.media === media &&
          p.desviacionEstandar === de &&
          Number.isFinite(m.valor) &&
          Number.isFinite(m.zScore) &&
          m.estado === 'valida'
        );
      });

      if (!compatibles) {

        elemento(
          'p',
          'No se puede representar el nivel: existen mediciones o parámetros incompatibles.',
          tarjeta
        );

        continue;
      }

      elemento(
        'p',
        `Versión de parámetros: ${parametros.version}`,
        tarjeta
      ).className = 'qc-minigrafica-version';

      // mostrar los resultados individuales
      for (const m of seguimiento) {

        const resumen = elemento('div', '', tarjeta);
        resumen.className = 'qc-minigrafica-resumen';

        const datos = [
          ['Medición', formato(m.valor)],
          ['Media', formato(media)],
          ['Z-score', m.zScore.toFixed(4)]
        ];

        for (const [etiqueta, valor] of datos) {

          const bloque = elemento('div', '', resumen);

          elemento('small', etiqueta, bloque);
          elemento('strong', valor, bloque);
        }

        const absoluto = Math.abs(m.zScore);

        const descripcion =
          absoluto > 3
            ? 'Fuera de ±3 DE'
            : absoluto > 2
              ? 'Entre ±2 y ±3 DE'
              : 'Dentro de ±2 DE';

        const indicador = elemento(
          'p',
          descripcion,
          tarjeta
        );

        indicador.className =
          'qc-minigrafica-indicador';

        indicador.style.color =
          absoluto > 3
            ? '#b42318'
            : absoluto > 2
              ? '#b45309'
              : '#237a3b';
      }

      // ampliar la escala cuando existan puntos fuera de tres de
      const amplitud = Math.max(
        3.4,
        ...seguimiento.map(m => Math.abs(m.zScore) + 0.5)
      );

      const izquierda = 62;
      const derecha = 320;
      const superior = 20;
      const inferior = 200;
      const centro = (superior + inferior) / 2;

      const posicionY = z =>
        centro - z * ((inferior - superior) / 2) / amplitud;

      const svg = svgElemento(
        'svg',
        {
          viewBox: '0 0 420 240',
          width: '100%',
          role: 'img',
          'aria-label':
            `Gráfica individual de Levey-Jennings de ${nivel}`
        },
        tarjeta
      );

      // dibujar la media y los limites de control
      for (let z = 3; z >= -3; z--) {

        const y = posicionY(z);

        const color =
          z === 0
            ? '#334155'
            : Math.abs(z) === 3
              ? '#dc2626'
              : Math.abs(z) === 2
                ? '#ea580c'
                : '#16a34a';

        svgElemento(
          'line',
          {
            x1: izquierda,
            x2: derecha,
            y1: y,
            y2: y,
            stroke: color,
            'stroke-width': z === 0 ? 2 : 1.3,
            'stroke-dasharray': z === 0 ? 'none' : '5 4'
          },
          svg
        );

        svgElemento(
          'text',
          {
            x: izquierda - 8,
            y: y + 4,
            'text-anchor': 'end',
            'font-size': 12,
            fill: '#334155'
          },
          svg,
          z === 0
            ? 'Media'
            : `${z > 0 ? '+' : ''}${z} DE`
        );

        svgElemento(
          'text',
          {
            x: derecha + 10,
            y: y + 4,
            'font-size': 12,
            fill: '#334155'
          },
          svg,
          formato(media + z * de)
        );
      }

      // dibujar el eje vertical
      svgElemento(
        'line',
        {
          x1: izquierda,
          x2: izquierda,
          y1: superior,
          y2: inferior,
          stroke: '#94a3b8',
          'stroke-width': 1
        },
        svg
      );

      // representar solamente los puntos de la corrida consultada
      seguimiento.forEach((m, indice) => {

        const x =
          izquierda +
          ((indice + 1) / (seguimiento.length + 1)) *
          (derecha - izquierda);

        const y = posicionY(m.zScore);

        const punto = svgElemento(
          'circle',
          {
            cx: x,
            cy: y,
            r: 6,
            fill: '#2563eb',
            stroke: '#ffffff',
            'stroke-width': 2
          },
          svg
        );

        svgElemento(
          'title',
          {},
          punto,
          `Medición ${m.numeroMedicion ?? indice + 1}: ${formato(m.valor)} | Z: ${m.zScore.toFixed(4)}`
        );

        svgElemento(
          'text',
          {
            x: x + 10,
            y: y - 9,
            'font-size': 13,
            'font-weight': 'bold',
            fill: '#2563eb'
          },
          svg,
          formato(m.valor)
        );

        svgElemento(
          'text',
          {
            x,
            y: 218,
            'text-anchor': 'middle',
            'font-size': 11,
            fill: '#334155'
          },
          svg,
          seguimiento.length === 1
            ? 'Medición de la corrida'
            : `Medición ${m.numeroMedicion ?? indice + 1}`
        );
      });

      elemento(
        'p',
        'La posición del punto no implica por sí sola la aceptación de la corrida. Consulta Westgard.',
        tarjeta
      ).className = 'qc-minigrafica-nota';
    }
  }




  function mostrarWest(c) {
    const e=c.evaluacionWestgard; texto('estadoHistorialWestgard','Westgard: '+(e?estado(c.estado):'No aplica'));
    texto('mensajeHistorialWestgard',e ? 'Evaluación almacenada de la corrida completa; no recalculada.' : 'Esta corrida no tiene evaluación Westgard.');
    if(!e)return;
    const titulo = elemento('h3',estado(c.estado),west);
    titulo.style.color = ({rechazada:'#b42318',advertencia:'#a15c00',aceptada:'#237a3b',evaluacion_parcial:'#526477'})[c.estado] || '#526477';
    if(e.evaluacionCompleta!==true) elemento('p','Evaluación incompleta: existen reglas o alcances pendientes.',west);
    presentarWestgardK91(west,e);
  }
  async function consultarCorrida(id) {
    const token = revision;
    const solicitud = ++revCorrida;
    // limpiar los resultados de la corrida anterior
    west.replaceChildren();
    try {

      // recuperar la corrida seleccionada
      const c = await json(
        '/api/control/corridas/' + encodeURIComponent(id)
      );

      // evitar mostrar resultados de una consulta anterior
      if (
        token !== revision ||
        solicitud !== revCorrida
      ) return;

      // conservar la evaluacion original de westgard
      mostrarWest(c);

      // conservar la informacion general de la corrida
      elemento(
        'p',
        `${fecha(c.fechaCorrida)} | ${c.tipoCorrida} | N = ${c.N}`,
        west
      );

      // conservar la tabla original de mediciones
      const t = elemento('table', '', west);

      fila(t, [
        'Nivel',
        'Valor',
        'Etapa',
        'Estado Grubbs',
        'Z'
      ]);

      for (const m of c.mediciones || []) {

        fila(t, [
          m.nivelControl,
          m.valor,
          m.tipoMedicion,
          estado(m.estado),
          numero(m.zScore)
        ]);
      }

      // agregar las graficas individuales como complemento
      try {

        mostrarMinigraficasCorrida(c, west);

      } catch (errorGrafica) {

        console.error(
          'Error al mostrar las minigraficas:',
          errorGrafica
        );

        elemento(
          'p',
          'No se pudieron mostrar las gráficas individuales.',
          west
        );
      }

    } catch (e) {

      if (
        token === revision &&
        solicitud === revCorrida
      ) {

        texto(
          'mensajeHistorialWestgard',
          e.message
        );
      }
    }
  }

  // presentar antecedentes del análisis sin modificar los registros
  function limpiarTrazabilidad() {
    const panel = $('trazabilidadHistorialGrubbs');
    panel.replaceChildren(); panel.hidden = true;
  }
  function mostrarTrazabilidad(d) {
    const panel = $('trazabilidadHistorialGrubbs');
    limpiarTrazabilidad(); panel.hidden = false;
    elemento('h3', 'Historial de investigación de valores atípicos', panel);
    const r = d.resumen || {};
    const identidad = d.analisis || {};
    elemento('p', [identidad.prueba, identidad.nivelControl].filter(Boolean).join(' — '), panel);
    const contadores = elemento('div','',panel);
    contadores.className = 'traza-contadores';
    for (const [nombre,valor,color] of [['Registradas',r.totalRegistradas,'#123b5d'],['Válidas',r.totalValidas,'#15803d'],['Excluidas',r.totalExcluidas,'#b42318'],['Pendientes',r.totalPendientes,'#64748b']]) {
      const tarjeta = elemento('div','',contadores);
      elemento('span',nombre,tarjeta);
      const cifra = elemento('strong',valor ?? '—',tarjeta); cifra.style.color = color;
    }
    if (!Array.isArray(d.mediciones)) { elemento('p','Antecedentes no disponibles.',panel); return; }
    const ms = d.mediciones;
    const revisadas = ms.filter(m => m.estado === 'excluida' || m.estado === 'pendiente_revision' || m.decisionRevision || m.investigacion?.fechaRevision);
    const reemplazos = ms.filter(m => m.reemplazaMedicionId);
    const mostrados = new Set();
    if (!revisadas.length && !reemplazos.length) elemento('p','No hay investigaciones documentadas en las mediciones recuperadas.',panel);
    const campo = (nombre, valor, padre) => {
      const linea = elemento('p','',padre);
      elemento('strong',nombre + ': ',linea);
      linea.append(document.createTextNode(String(valor ?? 'No registrado')));
    };
    const tarjetaMedicion = (m,titulo,clase) => {
      const bloque = elemento('div','',panel); bloque.className = 'traza-medicion ' + clase;
      const cab = elemento('div','',bloque); cab.className = 'traza-cabecera';
      elemento('h4',titulo,cab);
      const etiqueta = elemento('span',estado(m.estado),cab);
      etiqueta.className = 'traza-etiqueta ' + (m.estado === 'excluida' ? 'traza-roja' : m.estado === 'valida' ? 'traza-verde' : 'traza-ambar');
      elemento('p',fecha(m.fecha),bloque).className = 'traza-fecha';
      elemento('strong',m.valor ?? '—',bloque).className = 'traza-valor';
      elemento('hr','',bloque);
      return bloque;
    };
    const mostrarReemplazo = (m,original) => {
      mostrados.add(m);
      const bloque = tarjetaMedicion(m,'Medición de reemplazo','traza-reemplazo');
      campo('Medición original vinculada',original ? `${fecha(original.fecha)} | ${original.valor}` : 'No recuperada',bloque);
    };
    for (const m of revisadas) {
      const bloque = tarjetaMedicion(m,m.reemplazaMedicionId ? 'Investigación de medición de reemplazo' : 'Medición original','traza-original');
      campo('Decisión', m.decisionRevision === 'conservar' ? 'Conservar' : m.decisionRevision === 'excluir' ? 'Excluir' : m.decisionRevision, bloque);
      campo('Observaciones',m.investigacion?.observaciones,bloque);
      campo('Fecha de revisión',m.investigacion?.fechaRevision ? fecha(m.investigacion.fechaRevision) : null,bloque);
      if (m.estado === 'excluida') {
        campo('Motivo de exclusión',m.exclusion?.motivo,bloque);
        campo('Autorizado por (registro)',m.exclusion?.autorizadoPor,bloque);
        campo('Fecha de exclusión',m.exclusion?.fechaExclusion ? fecha(m.exclusion.fechaExclusion) : null,bloque);
        const vinculados = reemplazos.filter(x => String(x.reemplazaMedicionId) === String(m._id));
        if (!vinculados.length) elemento('p','No se recuperó un reemplazo vinculado a esta medición.',bloque);
        for (const x of vinculados) {
          elemento('div','↓',panel).className = 'traza-flecha';
          mostrarReemplazo(x,m);
        }
      }
    }
    for (const m of reemplazos.filter(x => !mostrados.has(x))) {
      mostrarReemplazo(m,ms.find(x => String(x._id) === String(m.reemplazaMedicionId)));
    }
    const pie = elemento('p',`Estado del análisis: ${estado(d.analisis?.estado)}`,panel);
    pie.className = 'traza-pie';
    if (d.analisis?.estado === 'completo') pie.style.color = '#15803d';
    elemento('p','Información exclusivamente de consulta.',panel).className = 'traza-fecha';
  }
  async function consultarGrubbs(id, mostrarGrafica=true) {
    const token=revision, solicitud=++revGrubbs;
    grub.replaceChildren(); $('detalleHistorialGrubbs').replaceChildren(); limpiarTrazabilidad();
    try {
      const d=await json('/api/control/analisis-guardado/'+encodeURIComponent(id)); if(token!==revision || solicitud!==revGrubbs)return;
      const a=d.analisis,g=a.analisisGrubbs,u=a.unidad||'Unidad de la prueba';
      texto('progresoHistorialGrubbs',`Grubbs: ${estado(a.estado)} | Válidas: ${d.resumen.totalValidas} | Excluidas: ${d.resumen.totalExcluidas} | Pendientes: ${d.resumen.totalPendientes}`);
      texto('mensajeHistorialGrubbs',a.estado==='completo'?'Resultados guardados.':'Resultados históricos; análisis no definitivo.');
      mostrarTrazabilidad(d);
      if(!g||g.error){texto('mensajeHistorialGrubbs',g?.error||'Sin cálculo disponible.');return;}
      for(const r of [['Número de resultados (N)','N/A',g.numeroMediciones,'S/U'],['X̄','Media',numero(g.media),u],['DE','Desviación estándar',numero(g.desviacionEstandar),u],['X mínimo','Resultado más bajo',numero(g.valorMinimo),u],['X máximo','Resultado más alto',numero(g.valorMaximo),u],['D inferior','X̄ − X mínimo',numero(g.distanciaInferior),u],['D superior','X máximo − X̄',numero(g.distanciaSuperior),u],['D máximo','Mayor distancia',numero(g.distanciaMaxima),u],['G calculado','D máximo / DE',numero(g.estadisticoG),'S/U'],[`G crítico bilateral (α = ${g.nivelSignificancia??0.05}; n = ${g.numeroMediciones})`,'N/A',numero(g.valorCritico),'S/U']]) fila(grub,r);
      texto('detalleHistorialGrubbs',g.requiereRevisionEmpate?'Empate significativo: requiere investigación.':g.esAtipico?`Valor atípico detectado: ${g.valorSospechoso} | ${fecha(g.fechaValorSospechoso)} | ${a.estado==='completo'?'Investigado y conservado':'Requiere investigación'}`:'No se detectaron valores atípicos en la evaluación mostrada. Consulta los antecedentes debajo.');
      if(a.estado==='completo' && mostrarGrafica) await grafica('/api/control/analisis/'+encodeURIComponent(id)+'/grafica',token);
    } catch(e){if(token===revision && solicitud===revGrubbs)texto('mensajeHistorialGrubbs',e.message);}
  }
  const acciones=elemento('div','',conjuntos.closest('section'));
  const destino = new URLSearchParams(location.search);
  function seleccionar(ms) {
    limpiar(); acciones.replaceChildren(); mediciones(ms);
    const m=ms[0]; texto('resumenHistorial',`${m.prueba} | ${m.nivelControl} | ${m.lote} | ${m.equipo} | ${ms.length} mediciones`);
    const ids=new Map(), analisis=new Set(), versiones=new Set();
    for(const x of ms){if(x.corridaId)ids.set(String(x.corridaId),fecha(x.fecha)); if(x.analisisId)analisis.add(String(x.analisisId)); if(x.tipoMedicion==='seguimiento'&&Number.isInteger(x.parametrosUtilizados?.version))versiones.add(x.parametrosUtilizados.version);}
    elemento('h3','Consultar corrida',acciones);
    const selectorCorrida=elemento('select','',acciones); selectorCorrida.setAttribute('aria-label','Corrida por fecha');
    for(const [id,f] of ids) selectorCorrida.add(new Option(`${f} · ${id.slice(-6)}`,id));
    selectorCorrida.onchange=()=>consultarCorrida(selectorCorrida.value);
    elemento('h3','Análisis de Grubbs',acciones);
    for(const id of analisis) boton(acciones,'Grubbs '+id.slice(-6),()=>consultarGrubbs(id,false));
    for(const id of analisis) boton(acciones,'Gráfica inicial '+id.slice(-6),()=>consultarGrubbs(id,true));
    elemento('h3','Gráficas de seguimiento por versión',acciones);
    async function consultarVersion(version) {
      const token=revision;
      img.hidden=true;
      texto('mensajeHistorialLevey','Consultando gráfica...');
      try { await grafica('/api/control/grafica?'+new URLSearchParams({prueba:m.prueba,nivelControl:m.nivelControl,lote:m.lote,equipo:m.equipo,version}),token); }
      catch(e){if(token===revision)texto('mensajeHistorialLevey',e.message);}
    }
    const versionesOrdenadas=[...versiones].sort((a,b)=>b-a);
    for(const version of versionesOrdenadas) boton(acciones,'Versión '+version,()=>consultarVersion(version));
    const ultima=ms.find(x=>x.tipoMedicion==='seguimiento' && x.corridaId) || ms.find(x=>x.corridaId);
    if(ultima) { selectorCorrida.value=ids.has(destino.get('corridaId'))?destino.get('corridaId'):String(ultima.corridaId); consultarCorrida(selectorCorrida.value); }
    if(versionesOrdenadas.length) consultarVersion(versionesOrdenadas[0]);
    const ultimoAnalisis=ms.find(x=>x.analisisId);
    if(ultimoAnalisis) consultarGrubbs(String(ultimoAnalisis.analisisId),!versionesOrdenadas.length);
    else texto('mensajeHistorialGrubbs','No hay análisis de Grubbs asociado al conjunto.');
    if(!versionesOrdenadas.length && !ultimoAnalisis) texto('mensajeHistorialLevey','No hay gráfica disponible para este conjunto.');
  }
  $('btnConsultarHistorial').onclick=async()=>{
    const prueba=$('historialPrueba').value.trim(); if(!prueba){texto('mensajeHistorial','Introduce el nombre del analito.');return;}
    const token=limpiar(); conjuntos.replaceChildren(); tabla.replaceChildren(); acciones.replaceChildren(); $('btnConsultarHistorial').disabled=true;
    texto('mensajeHistorial','Consultando...'); texto('resumenHistorial','Consultando mediciones...');
    try{const d=await json('/api/control/historial?'+new URLSearchParams({prueba}));if(token!==revision)return;
      const ms=d.mediciones.filter(m=>m.prueba===prueba).sort((a,b)=>new Date(b.fecha)-new Date(a.fecha)||(a.ordenAnalitico??0)-(b.ordenAnalitico??0));
      const grupos=new Map(); for(const m of ms){const k=JSON.stringify([m.prueba,m.nivelControl,m.lote,m.equipo]);if(!grupos.has(k))grupos.set(k,[]);grupos.get(k).push(m);}
      for(const g of grupos.values()){const m=g[0],tr=fila(conjuntos,[m.nivelControl,m.lote,m.equipo,g.length]);boton(tr.cells[0],'Consultar',()=>seleccionar(g));}
      mediciones(ms); texto('mensajeHistorial',ms.length?'Selecciona un conjunto.':'Sin resultados.');texto('resumenHistorial',`${prueba} | ${ms.length} mediciones`);
      const elegido=[...grupos.values()].find(g=>['lote','equipo','nivelControl'].every(k=>!destino.has(k)||g[0][k]===destino.get(k))); if(destino.get('prueba')===prueba && elegido) seleccionar(elegido);
    }catch(e){if(token===revision){texto('mensajeHistorial',e.message);texto('resumenHistorial','Consulta no disponible.');}}finally{$('btnConsultarHistorial').disabled=false;}
  };
  if(destino.get('prueba')) { $('historialPrueba').value=destino.get('prueba'); $('btnConsultarHistorial').click(); }
});