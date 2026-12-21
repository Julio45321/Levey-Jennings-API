const { calcularLimiteControlDecimal } = require("./precisionEstadistica");
const { ChartJSNodeCanvas } = require("chartjs-node-canvas");

const ancho = 1200;
const alto = 650;

// compartir colores y leyenda de materiales entre ambas graficas
const coloresMaterial = Object.freeze({control:"#16a34a",calibrador:"#eab308",reactivo:"#dc2626"});
const leyendaMateriales = Object.freeze([
  "Eventos: control verde | calibrador amarillo | reactivo rojo",
  "Línea continua: lote | discontinua: vial"
]);

const chartJSNodeCanvas = new ChartJSNodeCanvas({
  width: ancho,
  height: alto,
  backgroundColour: "white"
});

// dibujar usos de calibrador como eventos independientes y guardar su zona tactil
function pluginUsosCalibrador(datos) {
  return {id:'usosCalibradorCCI',afterDatasetsDraw(chart){
    const {ctx,chartArea:a,scales}=chart;
    const usos=datos.usosCalibrador || [], resultados=datos.resultados || [];
    if(!a || !usos.length || !resultados.length)return;
    const grupos=new Map();
    for(const e of usos){
      if(!Number.isInteger(e.antesDe)||e.antesDe<0||e.antesDe>=resultados.length)continue;
      if(!grupos.has(e.antesDe))grupos.set(e.antesDe,[]);
      grupos.get(e.antesDe).push(e);
    }
    const marcas=[];
    const unica=resultados.length===1;
    ctx.save();
    ctx.strokeStyle='#000000';ctx.lineWidth=2;ctx.setLineDash([]);
    for(const [i,grupo] of grupos){
      const j=unica?1:i;
      const der=scales.x.getPixelForValue(j);
      const izq=j>0?scales.x.getPixelForValue(j-1):a.left;
      grupo.forEach((e,k)=>{
        // la primera fecha se representa junto al borde; las restantes antes de su primera medicion
        const fraccion=0.60+0.30*(k+1)/(grupo.length+1);
        const x=Math.max(a.left+2,Math.min(a.right-2,der>izq?izq+(der-izq)*fraccion:a.left+3+k*4));
        ctx.beginPath();ctx.moveTo(x,a.top);ctx.lineTo(x,a.bottom);ctx.stroke();
        marcas.push({...e,x:x/chart.width,arriba:a.top/chart.height,abajo:a.bottom/chart.height});
      });
    }
    ctx.restore();
    if(Array.isArray(datos.marcasCalibrador))datos.marcasCalibrador.splice(0,datos.marcasCalibrador.length,...marcas);
  }};
}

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
    notaPreliminar = "",
    referencia = null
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

  // expresar el eje definitivo en unidades de desviacion estandar
  const ejeDE = etapa === "seguimiento";
  const aDE = valor => (valor - media) / desviacionEstandar;
  const minimoDE = ejeDE ? Math.min(-3, ...valores.map(aDE)) : null;
  const maximoDE = ejeDE ? Math.max(3, ...valores.map(aDE)) : null;
  const margenDE = ejeDE ? Math.max(0.5, (maximoDE - minimoDE) * 0.05) : null;
  if (ejeDE && ![minimoDE, maximoDE, margenDE].every(Number.isFinite)) throw new Error("Rango DE invalido.");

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
      data: linea(ejeDE ? (etiqueta === "Media" ? 0 : parseInt(etiqueta, 10)) : valor),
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
    etapa === "preliminar" ? (referencia === "diana" ? "Levey-Jennings inicial - DIANA" : "Gráfica preliminar - no validada") : etapa === "seguimiento" ? "Levey-Jennings definitiva" : "Gráfica Levey-Jennings",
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

  // dibujar eventos separados dentro de cada frontera entre corridas
  const eventos=etapa === "seguimiento" ? (datos.eventos||[]) : [];
  const marcas={id:'eventosMaterialLeveyJennings',afterDatasetsDraw(chart){
    const {ctx,chartArea:a,scales}=chart;
    if(!a)return;
    const grupos=new Map();
    for(const e of eventos){
      if(!Number.isInteger(e.despuesDe)||e.despuesDe<0||e.despuesDe>=resultados.length||!coloresMaterial[e.material]||!['vial','lote'].includes(e.tipo))continue;
      if(!grupos.has(e.despuesDe))grupos.set(e.despuesDe,[]);
      grupos.get(e.despuesDe).push(e);
    }
    ctx.save();
    for(const [i,grupo] of grupos){
      const j=medicionUnica?1:i;
      const izq=scales.x.getPixelForValue(j),der=j+1<etiquetasGrafica.length?scales.x.getPixelForValue(j+1):a.right;
      grupo.forEach((e,k)=>{
        const x=der>izq?izq+(der-izq)*(k+1)/(grupo.length+1):a.right-3-4*(grupo.length-1-k);
        ctx.strokeStyle=coloresMaterial[e.material];ctx.lineWidth=2;
        ctx.setLineDash(e.tipo==='vial'?[6,4]:[]);
        ctx.beginPath();ctx.moveTo(x,a.top);ctx.lineTo(x,a.bottom);ctx.stroke();
      });
    }
    ctx.restore();
  }};

  const configuracion = {

    type: "line",
    plugins: [marcas,pluginUsosCalibrador(datos)],

    data: {

    labels: etiquetasGrafica,

      datasets: [

        {
         label: etapa === "seguimiento"
  ? "Resultados de control (color segun corrida)"
  : "Resultados de control",
        data: ejeDE ? valoresGrafica.map(v => v === null ? null : aDE(v)) : valoresGrafica,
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
      "El color representa la corrida, no la aceptacion individual del nivel.",
      ...leyendaMateriales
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
            text: ejeDE ? "Desviaciones estandar" : "Valor del control",
            font: {
              size: 16,
              weight: "bold"
            }
          },

          min: ejeDE ? minimoDE - margenDE : minimoVisible,

          max: ejeDE ? maximoDE + margenDE : maximoVisible,

          ...(ejeDE ? {
            afterBuildTicks: escala => {
              const valoresTicks = new Set([-3, -2, -1, 0, 1, 2, 3]);
              const paso = Math.max(1, Math.ceil((escala.max - escala.min) / 12));
              for (let i = 1; i <= 16; i++) {
                const v = 3 + i * paso;
                if (v <= escala.max) valoresTicks.add(v);
                if (-v >= escala.min) valoresTicks.add(-v);
              }
              if (maximoDE > 3) valoresTicks.add(Math.ceil(maximoDE * 100) / 100 <= escala.max ? Math.ceil(maximoDE * 100) / 100 : maximoDE);
              if (minimoDE < -3) valoresTicks.add(Math.floor(minimoDE * 100) / 100 >= escala.min ? Math.floor(minimoDE * 100) / 100 : minimoDE);
              escala.ticks = [...valoresTicks].sort((a,b)=>a-b).map(value=>({value}));
            },
            ticks: {autoSkip:false, callback: v => v === 0 ? "Media" : `${v > 0 ? "+" : ""}${Number(v.toPrecision(8))} DE`}
          } : {})

        }

      }

    }

  };

  // generar la imagen png

  return await chartJSNodeCanvas.renderToBuffer(
    configuracion
  );

}

// representar el intervalo del fabricante y no los limites westgard
async function generarGraficaDiana(datos) {
  if(datos.historica) return generarDianaHistorica(datos);
  const {minimo,media,maximo,resultados,medicionesDestacadas=[]}=datos;
  if (![minimo,media,maximo].every(Number.isFinite) || minimo>=maximo || media<minimo || media>maximo || !Array.isArray(resultados) || !resultados.length || resultados.some(r=>!Number.isFinite(r.valor)||!r.fecha||!Number.isFinite(new Date(r.fecha).getTime()))) throw new Error('Datos DIANA invalidos.');
  const fechas=resultados.map(r=>new Date(r.fecha).toLocaleDateString('es-MX',{timeZone:'UTC'}));
  const unica=resultados.length===1;
  const labels=unica?['',fechas[0],'']:fechas;
  const valores=resultados.map(r=>r.valor);
  const colores=resultados.map(r=>r.valor>=minimo&&r.valor<=maximo?'#16a34a':'#dc2626');
  const inferior=Math.min(minimo,...valores), superior=Math.max(maximo,...valores);
  const margen=(superior-inferior)*0.12;
  if(!Number.isFinite(inferior-margen)||!Number.isFinite(superior+margen)) throw new Error('Rango DIANA invalido.');
  const banda={id:'bandaDiana',beforeDraw(chart){
    const {ctx,chartArea,scales}=chart;
    if(!chartArea)return;
    ctx.save();
    ctx.fillStyle='rgba(220,38,38,0.07)';ctx.fillRect(chartArea.left,chartArea.top,chartArea.width,chartArea.height);
    ctx.fillStyle='#e1f3e5';ctx.fillRect(chartArea.left,scales.y.getPixelForValue(maximo),chartArea.width,scales.y.getPixelForValue(minimo)-scales.y.getPixelForValue(maximo));
    ctx.restore();
  }};
  const linea=(label,v,color)=>({label:`${label} (${v})`,data:labels.map(()=>v),borderColor:color,borderWidth:1.5,pointRadius:0,borderDash:[5,3],order:2});
  return chartJSNodeCanvas.renderToBuffer({type:'line',plugins:[banda,pluginUsosCalibrador(datos)],data:{labels,datasets:[
    {label:'Resultados DIANA',data:unica?[null,valores[0],null]:valores,borderColor:'#64748b',pointBackgroundColor:unica?colores[0]:colores,pointBorderColor:unica?colores[0]:colores,pointRadius:unica?[0,8,0]:resultados.map(r=>medicionesDestacadas.includes(String(r.medicionId))?9:5),tension:0,showLine:true,order:1},
    linea('Maximo',maximo,'#16a34a'),linea('Media',media,'#15803d'),linea('Minimo',minimo,'#16a34a')
  ]},options:{responsive:false,animation:false,plugins:{title:{display:true,text:`DIANA - ${datos.prueba||'Control'} - ${datos.nivelControl||''}`,font:{size:20}},subtitle:{display:true,text:[`Lote: ${datos.lote||''} | Equipo: ${datos.equipo||''}`,'Verde: dentro del intervalo | Rojo: fuera del intervalo | No equivale a Westgard'],padding:{bottom:15}},legend:{position:'bottom'}},scales:{x:{title:{display:true,text:'Fecha de procesamiento'},ticks:{maxTicksLimit:30}},y:{min:inferior-margen,max:superior+margen,title:{display:true,text:datos.unidadMedida||'Valor del control'}}}}});
}

// representar cada intervalo original sobre su tramo cronologico
async function generarDianaHistorica(datos){
  const {resultados,medicionesDestacadas=[]}=datos;
  if(!Array.isArray(resultados)||!resultados.length||resultados.some(r=>![r.valor,r.minimo,r.media,r.maximo].every(Number.isFinite)||r.minimo>=r.maximo||r.media<r.minimo||r.media>r.maximo||!r.fecha||!Number.isFinite(new Date(r.fecha).getTime()))) throw new Error('Datos DIANA historicos invalidos.');
  const unica=resultados.length===1;
  const fechas=resultados.map(r=>new Date(r.fecha).toLocaleDateString('es-MX',{timeZone:'UTC'}));
  const labels=unica?['',fechas[0],'']:[...fechas,''];
  const serie=k=>unica?Array(3).fill(resultados[0][k]):[...resultados.map(r=>r[k]),k==='valor'?null:resultados.at(-1)[k]];
  const inferior=resultados.reduce((a,r)=>Math.min(a,r.minimo,r.valor),Infinity);
  const superior=resultados.reduce((a,r)=>Math.max(a,r.maximo,r.valor),-Infinity);
  const margen=(superior-inferior)*0.12;
  if(!Number.isFinite(inferior-margen)||!Number.isFinite(superior+margen)) throw new Error('Rango DIANA invalido.');
  const colores=resultados.map(r=>r.valor>=r.minimo&&r.valor<=r.maximo?'#16a34a':'#dc2626');
  const banda={id:'bandaDianaHistorica',beforeDraw(chart){
    const {ctx,chartArea:a,scales}=chart;
    if(!a)return;
    ctx.save();
    ctx.fillStyle='rgba(220,38,38,0.07)';ctx.fillRect(a.left,a.top,a.width,a.height);
    ctx.fillStyle='#e1f3e5';
    resultados.forEach((r,i)=>{
      const x=j=>scales.x.getPixelForValue(j);
      const izq=i===0?a.left:(x(i-1)+x(i))/2;
      const der=i===resultados.length-1?a.right:(x(i)+x(i+1))/2;
      const arriba=scales.y.getPixelForValue(r.maximo);
      ctx.fillRect(izq,arriba,der-izq,scales.y.getPixelForValue(r.minimo)-arriba);
    });
    ctx.restore();
  }};
  // dibujar eventos separados dentro de cada frontera entre corridas
  const eventos=datos.eventos||[];
  const marcas={id:'eventosMaterialDiana',afterDatasetsDraw(chart){
    const {ctx,chartArea:a,scales}=chart;
    if(!a)return;
    const grupos=new Map();
    for(const e of eventos){
      if(!Number.isInteger(e.despuesDe)||e.despuesDe<0||e.despuesDe>=resultados.length||!coloresMaterial[e.material]||!['vial','lote'].includes(e.tipo))continue;
      if(!grupos.has(e.despuesDe))grupos.set(e.despuesDe,[]);
      grupos.get(e.despuesDe).push(e);
    }
    ctx.save();
    for(const [i,grupo] of grupos){
      const j=unica?1:i;
      const izq=scales.x.getPixelForValue(j),der=scales.x.getPixelForValue(j+1);
      grupo.forEach((e,k)=>{
        const x=izq+(der-izq)*(k+1)/(grupo.length+1);
        ctx.strokeStyle=coloresMaterial[e.material];ctx.lineWidth=2;
        ctx.setLineDash(e.tipo==='vial'?[6,4]:[]);
        ctx.beginPath();ctx.moveTo(x,a.top);ctx.lineTo(x,a.bottom);ctx.stroke();
      });
    }
    ctx.restore();
  }};
  const linea=(label,k,color)=>({label,data:serie(k),borderColor:color,borderWidth:1.5,pointRadius:0,borderDash:[5,3],stepped:'middle',order:2});
  return chartJSNodeCanvas.renderToBuffer({type:'line',plugins:[banda,marcas,pluginUsosCalibrador(datos)],data:{labels,datasets:[
    {label:'Resultados DIANA',data:unica?[null,resultados[0].valor,null]:serie('valor'),borderColor:'#64748b',pointBackgroundColor:unica?colores[0]:colores,pointBorderColor:unica?colores[0]:colores,pointRadius:unica?[0,8,0]:resultados.map(r=>medicionesDestacadas.includes(String(r.medicionId))?9:5),tension:0,showLine:true,order:1},
    linea('Maximo','maximo','#16a34a'),linea('Media','media','#15803d'),linea('Minimo','minimo','#16a34a')
  ]},options:{responsive:false,animation:false,plugins:{title:{display:true,text:`DIANA - ${datos.prueba||'Control'} - ${datos.nivelControl||''}`,font:{size:20}},subtitle:{display:true,text:[`Historial DIANA | Equipo: ${datos.equipo||''}`,'Verde: dentro del intervalo | Rojo: fuera del intervalo | No equivale a Westgard',...leyendaMateriales],padding:{bottom:15}},legend:{position:'bottom'}},scales:{x:{title:{display:true,text:'Fecha de procesamiento'},ticks:{maxTicksLimit:30}},y:{min:inferior-margen,max:superior+margen,title:{display:true,text:datos.unidadMedida||'Valor del control'}}}}});
}

module.exports = {
  generarGraficaLeveyJennings, generarGraficaDiana
};