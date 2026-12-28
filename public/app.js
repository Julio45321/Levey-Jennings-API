"use strict";
(() => {
  // catalogos reales de solo lectura durante la integracion
  const el = id => document.getElementById(id);
  const modalidadCCI = document.querySelector('meta[name="cci-entorno"]')?.content;
  const realLectura = modalidadCCI === "real-lectura";
  const realCaptura = modalidadCCI === "real-captura";
  const realCCI = realLectura || realCaptura;
  function comprobarEstadoCCI(estado, requiereEscritura = false){
    if(realCCI){
      if(estado.estado!=="operativo"||estado.modoPruebas!==false||
         estado.baseDatos!=="cci_v2_laboratorio_real"||estado.entorno!==modalidadCCI||
         estado.escriturasHabilitadas!==realCaptura||estado.mongoDBConectado!==true||
         !/^\d{4}-\d{2}-\d{2}$/.test(estado.fechaLaboratorio)||
         (requiereEscritura&&!realCaptura))throw new Error("No se pudo comprobar el entorno real autorizado.");
      return;
    }
    if(estado.modoPruebas!==true||estado.baseDatos!=="cci_v2_integracion_test"||
       estado.mongoDBConectado!==true||estado.estado!=="operativo")throw new Error("Solo se admite la base de pruebas configurada.");
  }
  const selector = el("departamentoV2");
  const ubicacionPrincipal = el("ubicacionV2");
  const ubicaciones = [], departamentos = [], equipos = [], analitos = [];
  let estadoCatalogos = "pendiente";
  const nombresUbicacion = new Map();
  const nombreU = u => nombresUbicacion.get(u) || u;
  async function cargarCatalogos(preferido){
    if(estadoCatalogos === "cargando" || estadoCatalogos === "listo" && !preferido) return;
    estadoCatalogos = "cargando";
    presentar();
    try {
      if(realCCI){
        const estado = await apiCaptura("/api/sistema/estado");
        comprobarEstadoCCI(estado);
        calendarioPrueba.value=fechaRealPrueba=estado.fechaLaboratorio;
      }
      const datos = await Promise.all(["ubicaciones","departamentos","equipos","analitos"].map(async nombre=>{
        const respuesta = await window.ControlCalidadAuth.fetchAutenticado(`/api/${nombre}${nombre==="analitos"?"?incluirInactivos=true":""}`);
        if(!respuesta.ok) throw new Error(`No se pudo consultar ${nombre} (HTTP ${respuesta.status}).`);
        const cuerpo = await respuesta.json();
        if(!Array.isArray(cuerpo[nombre])) throw new Error(`Respuesta invalida: ${nombre}.`);
        return cuerpo[nombre];
      }));
      const [us,ds,es,as] = datos;
      const id = x=>String(x?._id ?? x ?? "");
      nombresUbicacion.clear();
      for(const u of us) nombresUbicacion.set(id(u),u.nombre);
      const deps = ds.filter(d=>nombresUbicacion.has(id(d.ubicacionId))).map(d=>({id:id(d),nombre:d.nombre,codigo:d.codigo,activo:d.activo,u:id(d.ubicacionId)}));
      const eq = es.map(e=>({id:id(e),nombre:e.nombre,codigo:e.codigo,activo:e.activo,serie:e.numeroSerie,modelo:e.modelo,marca:e.marca,u:deps.find(d=>d.id===id(e.departamentoId))?.u,d:id(e.departamentoId)})).filter(e=>e.u);
      const ans = as.map(a=>{const e=eq.find(e=>e.id===id(a.equipoId)&&e.d===id(a.departamentoId));return e?{id:id(a),nombre:a.nombre,activo:a.activo,codigo:a.codigo,metodo:a.metodo,unidad:a.unidadMedida,niveles:a.nivelesControl,mediciones:a.medicionesPorNivel,u:e.u,d:e.d,e:e.id}:null;}).filter(Boolean);
      ubicaciones.splice(0,ubicaciones.length,...nombresUbicacion.keys());
      departamentos.splice(0,departamentos.length,...deps);
      equipos.splice(0,equipos.length,...eq);
      analitos.splice(0,analitos.length,...ans);
      estadoCatalogos = "listo";
      ubicacionForm = ubicaciones.includes(preferido)?preferido:ubicaciones.includes(ubicacionForm)?ubicacionForm:ubicaciones[0];
      actualizarPrincipal();
      if(!el("configPanelV2").hidden) mostrarCatalogo();
      if(!el("historialPanelV2").hidden) historialV2.abrir();
    } catch(error){
      estadoCatalogos = "error";
      presentar();
      el("mensajeV2").textContent = error.message;
      const reintentar = document.createElement("button");
      reintentar.type="button";reintentar.textContent="Reintentar consulta";
      reintentar.addEventListener("click",cargarCatalogos);
      el("mensajeV2").append(" ",reintentar);
    }
  }
  const normal = v=>v.trim().normalize("NFD").replace(/\p{M}/gu,"").toUpperCase().replace(/\s+/g," ");
  const opciones = (select,items,preferido="",placeholder="Seleccionar")=>{select.replaceChildren(new Option(placeholder,""));for(const [v,t] of items)select.add(new Option(t,v));select.value=items.some(x=>x[0]===preferido)?preferido:"";};
  const opcionesU = ()=>ubicaciones.map(u=>[u,nombreU(u)]);
  const opcionesD = u=>departamentos.filter(d=>d.u===u).map(d=>[d.id,d.nombre]);
  const opcionesE = (u,d)=>equipos.filter(e=>e.u===u&&e.d===d).map(e=>[e.id,`${e.nombre} · ${e.serie}`]);
  function actualizarPrincipal(){const u=ubicacionPrincipal.value||ubicaciones[0];const d=selector.value;opciones(ubicacionPrincipal,opcionesU(),u);opciones(selector,opcionesD(u),opcionesD(u).some(x=>x[0]===d)?d:opcionesD(u)[0]?.[0]);presentar();}
  let consultaJornada = 0;
  let fechaRealPrueba = "";
  const calendarioPrueba = el("fechaPruebaV2");
  if(realCCI){
    calendarioPrueba.disabled=true;
    calendarioPrueba.readOnly=true;
    calendarioPrueba.setAttribute("aria-label","Fecha real de la jornada");
  }else calendarioPrueba.addEventListener("change",()=>{if(!confirmarSalidaTabla()){if(tablaJornadaV2)calendarioPrueba.value=String(tablaJornadaV2.j.fechaRegistro).slice(0,10);return;}presentar();el("mensajeV2").querySelector("button")?.click();});
  function cabeceraFechaPrueba(){return !realCCI && calendarioPrueba.value ? {"X-CCI-Fecha-Prueba":calendarioPrueba.value} : {};}

  // conservar la imagen original y revelar los datos solo al tocar una marca negra
  let leyendaCalActiva=null;
  function cerrarLeyendaCal(){
    if(!leyendaCalActiva)return;
    leyendaCalActiva.ocultar();leyendaCalActiva=null;
  }
  document.addEventListener("click",e=>{
    if(leyendaCalActiva && !leyendaCalActiva.caja.contains(e.target))cerrarLeyendaCal();
  });
  function imagenInteractivaCal(img,marcas){
    const caja=document.createElement("div");
    caja.className="cci-grafica-interactiva";caja.append(img);
    const eventos=(Array.isArray(marcas)?marcas:[]).filter(e=>[e.x,e.arriba,e.abajo].every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&e.abajo>e.arriba);
    if(!eventos.length)return caja;
    const tip=document.createElement("div");
    tip.className="cci-leyenda-cal";tip.hidden=true;tip.setAttribute("role","status");
    const botones=[];
    let seleccionado=-1;
    function ocultar(){
      tip.hidden=true;seleccionado=-1;
      botones.forEach(b=>b.setAttribute("aria-expanded","false"));
    }
    function mostrar(i){
      if(seleccionado===i){cerrarLeyendaCal();return;}
      cerrarLeyendaCal();
      const e=eventos[i];
      tip.replaceChildren();
      nodo("strong","Se usó calibrador",tip);
      nodo("div","Analito: "+String(e.analito||"—"),tip);
      nodo("div","Calibrador(es): "+(Array.isArray(e.calibradores)?e.calibradores.join(", "):""),tip);
      nodo("div","Fecha de la jornada: "+String(e.fecha||"").split("-").reverse().join("/"),tip);
      tip.hidden=false;
      tip.style.top=`${e.arriba*100}%`;
      tip.style.left="6px";
      tip.style.left=Math.max(6,Math.min(caja.clientWidth-tip.offsetWidth-6,e.x*caja.clientWidth+7))+"px";
      seleccionado=i;botones[i].setAttribute("aria-expanded","true");
      leyendaCalActiva={caja,ocultar};
    }
    eventos.forEach((e,i)=>{
      const boton=document.createElement("button");boton.type="button";boton.className="cci-marca-cal";
      boton.style.left=`${e.x*100}%`;boton.style.top=`${e.arriba*100}%`;boton.style.height=`${(e.abajo-e.arriba)*100}%`;
      boton.setAttribute("aria-label",`Consultar uso de calibrador del ${e.fecha}`);
      boton.setAttribute("aria-expanded","false");
      boton.addEventListener("click",ev=>{ev.stopPropagation();mostrar(i);});
      boton.addEventListener("keydown",ev=>{if(ev.key==="Escape"){cerrarLeyendaCal();ev.preventDefault();}});
      caja.append(boton);botones.push(boton);
    });
    caja.append(tip);
    caja.addEventListener("click",ev=>{
      if(tip.contains(ev.target))return;
      const r=img.getBoundingClientRect();
      if(!r.width||!r.height)return;
      const x=ev.clientX-r.left,y=(ev.clientY-r.top)/r.height;
      let elegido=-1,distancia=17;
      for(const [i,e] of eventos.entries()){
        const d=Math.abs(e.x*r.width-x);
        if(y>=e.arriba&&y<=e.abajo&&d<distancia){distancia=d;elegido=i;}
      }
      if(elegido>=0)mostrar(elegido);else cerrarLeyendaCal();
    });
    return caja;
  }
  // mostrar la corrida mas reciente con graficas reales por nivel
  let turnoGraficasV2 = 0;
  async function mostrarGraficasCapturaV2(fila, destino){
    if (!fila?.corridaId || !fila.controles?.length) return;
    const turno = turnoGraficasV2;
    const panel = document.createElement("section");
    panel.className = "graficasCapturaRealV2";
    const titulo = document.createElement("h3");
    titulo.textContent = `Gráficas de control — ${fila.nombre}`;
    panel.append(titulo);
    const grid = document.createElement("div");
    grid.className = "cci-hist-tarjetas";
    panel.append(grid);
    destino.append(panel);
    await Promise.all(fila.controles.map(async control => {
      const card = document.createElement("article");
      card.className = "cci-hist-tarjeta";
      const h = document.createElement("h4");
      h.textContent = `${control.nivelControl} · ${control.loteControl}`;
      card.append(h); grid.append(card);
      const graficas = document.createElement("div");
      graficas.className = "cci-hist-graficas-nivel";
      card.append(graficas);
      const base = `/api/control/jornadas/graficas/${encodeURIComponent(control.cicloEstadisticoId)}`;
      for (const [etapa,nombre] of [["diana","Intervalo DIANA"],["seguimiento","Levey-Jennings definitiva"]]) {
        if (turno !== turnoGraficasV2 || !panel.isConnected) return;
        const bloque = document.createElement("section");
        const encabezado = document.createElement("h4"); encabezado.textContent = nombre;
        const estado = document.createElement("p"); estado.textContent = "Consultando gráfica…";
        bloque.append(encabezado,estado); graficas.append(bloque);
        try {
          const url = `${base}?etapa=${etapa}&formato=interactivo`;
          let r = await window.ControlCalidadAuth.fetchAutenticado(`${url}&corridaId=${encodeURIComponent(fila.corridaId)}`);
          // consultar el ciclo completo cuando la corrida pertenece a otra etapa
          if (r.status === 404) r = await window.ControlCalidadAuth.fetchAutenticado(url);
          if (turno !== turnoGraficasV2 || !panel.isConnected) return;
          if (r.status === 404) { estado.textContent = etapa === "seguimiento" ? "Pendiente de completar Grubbs con las mediciones iniciales válidas del ciclo (20 o 40, según su configuración)." : "Sin mediciones disponibles para esta gráfica."; continue; }
          if (!r.ok) throw new Error(`Gráfica no disponible (HTTP ${r.status}).`);
          const tipo=r.headers.get("Content-Type")||"";
          let src, marcas=[];
          if(tipo.includes("application/json")){
            const d=await r.json();
            if(typeof d.imagen!=="string"||!d.imagen)throw new Error("Imagen inválida.");
            src="data:image/png;base64,"+d.imagen;marcas=d.marcasCalibrador||[];
          }else if(tipo.includes("image/png")){
            const blob=await r.blob();
            src=URL.createObjectURL(blob);
          }else throw new Error("Formato de gráfica inválido.");
          if (turno !== turnoGraficasV2 || !panel.isConnected) {if(src.startsWith("blob:"))URL.revokeObjectURL(src);return;}
          const img = document.createElement("img");
          img.alt = `${nombre} — ${fila.nombre} ${control.nivelControl}`;
          img.style.width = "100%"; img.style.height = "auto";
          img.addEventListener("load",()=>{if(src.startsWith("blob:"))URL.revokeObjectURL(src);},{once:true});
          img.addEventListener("error",()=>{if(src.startsWith("blob:"))URL.revokeObjectURL(src);estado.textContent="No se pudo mostrar la gráfica.";},{once:true});
          img.src = src;
          estado.textContent = etapa === "diana" ? "Historial DIANA: conserva las mediciones y los intervalos del fabricante entre ciclos." : "Mediciones iniciales válidas y seguimiento con parámetros propios establecidos.";
          bloque.append(imagenInteractivaCal(img,marcas));
        } catch(e) { if (turno === turnoGraficasV2 && panel.isConnected) estado.textContent = e.message; }
      }
    }));
  }
  // CCI CAPTURA TABULAR: estado de interfaz, independiente de corridas y estadística.
  let tablaJornadaV2 = null, guardandoTablaV2 = false;
  const claveFilaTabla = a => String(a.analitoId);
  function nivelesFilaTabla(a, recuperados = []) {
    if (!Array.isArray(a.nivelesControl) || !a.nivelesControl.length || a.nivelesControl.length > 3 ||
        ![1,2].includes(a.medicionesPorNivel)) throw new Error("Configuración del analito inválida.");
    const vistos=new Set();
    return a.nivelesControl.map(({nivelControl})=>{
      if(!["Nivel 1","Nivel 2","Nivel 3"].includes(nivelControl)||vistos.has(nivelControl))throw new Error("Nivel de control inválido.");
      vistos.add(nivelControl);
      const previo=recuperados.find(n=>n.nivelControl===nivelControl);
      const fija=previo && !previo.finalizados?.length && [1,2].includes(previo.cantidadDiaria) ? previo.cantidadDiaria : null;
      return {nivelControl,cantidad:fija??a.medicionesPorNivel};
    });
  }
  function construirMaterialesTabla(a, datos, fecha, recuperados = []) {
    const niveles=nivelesFilaTabla(a,recuperados);
    const materialesPorNivel=[],controles=[];
    const esNumero=v=>typeof v==="string"&&v.trim()!==""&&Number.isFinite(Number(v));
    for(const n of niveles){
      const b=datos.get(n.nivelControl);
      if(!b)throw new Error("Completa los materiales de "+n.nivelControl+".");
      const previo=recuperados.find(p=>p.nivelControl===n.nivelControl);
      const m={};
      for(const tipo of Object.keys(tipos)){
        m[tipo]={};
        for(const [k,,t] of camposMaterial[tipo]){
          const v=String(b.materiales?.[tipo]?.[k]??"").trim();
          if(!v||(t==="number"&&!esNumero(v))||(t==="text"&&v.length>100)||
             (t==="date"&&(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v||v<fecha)))
             throw new Error("Completa o revisa "+tipos[tipo]+" de "+n.nivelControl+".");
          m[tipo][k]=t==="number"?Number(v):v;
        }
        if(previo?.materiales?.[tipo]){
          const ant=previo.materiales[tipo],finalizado=previo.finalizados?.includes(tipo);
          if(finalizado ? m[tipo].lote===ant.lote : m[tipo].lote!==ant.lote)throw new Error(finalizado?"Sustituye el lote finalizado de "+tipo+".":"Finaliza primero el lote vigente de "+tipo+".");
          if(!finalizado&&Object.keys(m[tipo]).some(k=>m[tipo][k]!==((k==="fechaCaducidad")?String(ant[k]).slice(0,10):ant[k])))throw new Error("Los datos del lote vigente de "+tipo+" no coinciden.");
        }
      }
      m.control.nivelControl=n.nivelControl;
      if(!(m.control.minimo<=m.control.media&&m.control.media<=m.control.maximo))throw new Error("Revisa los límites DIANA de "+n.nivelControl+".");
      materialesPorNivel.push(m);
      controles.push({nivelControl:n.nivelControl,loteControl:m.control.lote,cantidadMediciones:n.cantidad});
    }
    return {materialesPorNivel,controles};
  }
  function borradoresRecuperadosTabla(a,recuperados){
    const datos=new Map();
    for(const n of nivelesFilaTabla(a,recuperados)){
      const previo=recuperados.find(p=>p.nivelControl===n.nivelControl),materiales={};
      for(const tipo of Object.keys(tipos)){
        materiales[tipo]={};
        for(const [k,,t] of camposMaterial[tipo]){
          const v=previo?.finalizados?.includes(tipo)?"":previo?.materiales?.[tipo]?.[k];
          materiales[tipo][k]=t==="date"?String(v??"").slice(0,10):String(v??"");
        }
      }
      datos.set(n.nivelControl,{materiales});
    }
    return datos;
  }
  function borradoresDesdePreparacionTabla(a,datos){
    const borradores=borradoresRecuperadosTabla(a,datos.niveles);
    const p=datos.preparacion;
    if(!p)return borradores;
    for(const [nivel,b] of borradores){
      const m=p.materialesPorNivel.find(m=>m.control.nivelControl===nivel);
      const c=p.controles.find(c=>c.nivelControl===nivel);
      if(!m||!c)continue;
      for(const tipo of Object.keys(tipos))for(const [k,,t] of camposMaterial[tipo]){
        const v=m[tipo][k];b.materiales[tipo][k]=t==="date"?String(v).slice(0,10):String(v);
      }
      // Si el lote ya terminó, no volver a habilitar valores del lote finalizado.
      const previo=datos.niveles.find(n=>n.nivelControl===nivel);
      for(const tipo of previo?.finalizados||[])if(b.materiales[tipo].lote===previo.materiales?.[tipo]?.lote)
        for(const [k] of camposMaterial[tipo])b.materiales[tipo][k]="";
    }
    return borradores;
  }
  function valoresSinGuardarTabla(){
    return !!tablaJornadaV2&&[...tablaJornadaV2.filas.values()].some(f=>f.a.estado==="pendiente"&&[...f.valores.values()].some(v=>v.trim()!==""));
  }
  function confirmarSalidaTabla(){
    return !guardandoTablaV2&&(!valoresSinGuardarTabla()||window.confirm("Hay mediciones sin guardar. ¿Descartar los valores pendientes y salir del registro?"));
  }
  function firmaPreparacionTabla(v){
    return JSON.stringify(v,(_k,x)=>x&&typeof x==="object"&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
  }
  function validarPreparacionRecuperadaTabla(a,borradores,fecha,datos){
    const nueva=construirMaterialesTabla(a,borradores,fecha,datos.niveles);
    if(datos.revisionActual!=null){
      const p=datos.preparacion;
      const canon=v=>firmaPreparacionTabla({
        controles:[...v.controles].sort((a,b)=>a.nivelControl.localeCompare(b.nivelControl)),
        materialesPorNivel:[...v.materialesPorNivel].sort((a,b)=>a.control.nivelControl.localeCompare(b.control.nivelControl))
      });
      if(!p||p.revision!==datos.revisionActual||canon(p)!==canon(nueva))
        throw new Error("Revisa y guarda los materiales en Capturar para actualizar la preparación.");
    }
    return nueva;
  }
  function construirCapturaTabla(f){
    if(f.a.estado!=="pendiente"||!f.preparacion)throw new Error(f.a.nombre+": materiales incompletos.");
    const mediciones=[];
    for(const c of f.preparacion.controles)for(let i=1;i<=c.cantidadMediciones;i++){
      const valor=f.valores.get(c.nivelControl+":"+i);
      if(typeof valor!=="string"||valor.trim()===""||!Number.isFinite(Number(valor)))throw new Error(f.a.nombre+": completa todas las mediciones de "+c.nivelControl+".");
      mediciones.push({nivelControl:c.nivelControl,numeroMedicion:i,valor:Number(valor)});
    }
    return {analitoId:claveFilaTabla(f.a),...f.preparacion,mediciones,preparacionRevision:f.revision??null};
  }
  function renderMedicionesTabla(fila){
    fila.celda.replaceChildren();
    if(!fila.preparacion){fila.celda.textContent="—";return;}
    const grupos=document.createElement("div");grupos.className="cci-mediciones-fila";
    for(const c of fila.preparacion.controles){
      const nivel=document.createElement("div");nivel.className="cci-mediciones-nivel";
      const titulo=document.createElement("strong");titulo.textContent=c.nivelControl;
      const valores=document.createElement("div");valores.className="cci-mediciones-valores";
      for(let i=1;i<=c.cantidadMediciones;i++){
        const clave=c.nivelControl+":"+i,label=document.createElement("label"),input=document.createElement("input");
        label.textContent="M"+i;input.type="number";input.step="any";input.inputMode="decimal";
        input.setAttribute("aria-label",fila.a.nombre+" "+c.nivelControl+" medición "+i+" "+(fila.a.unidadMedida||""));
        input.value=fila.valores.get(clave)??"";input.disabled=fila.a.estado==="registrado"||guardandoTablaV2||fila.j.estado!=="abierto";
        input.addEventListener("input",()=>{fila.valores.set(clave,input.value);actualizarAccionesTabla();});
        label.append(input);valores.append(label);
      }
      nivel.append(titulo,valores);grupos.append(nivel);
    }
    fila.celda.append(grupos);
  }
  function actualizarAccionesTabla(){
    const boton=el("guardarMedicionesTablaV2"),cerrar=el("cerrarJornadaV2"),t=tablaJornadaV2;
    const escriturable=t&&t.turno===consultaJornada&&t.j.estado==="abierto"&&!t.incierto&&!guardandoTablaV2&&!guardandoCapturaReal&&calendarioPrueba.value>=fechaRealPrueba;
    const pendientes=t&&[...t.filas.values()].some(f=>f.a.estado==="pendiente"&&[...f.valores.values()].some(v=>v.trim()!==""));
    boton.disabled=!escriturable||!pendientes;
    cerrar.disabled=!escriturable||pendientes||t.j.totalRegistrados<1;
  }
  async function recuperarMaterialesTabla(fila,tabla){
    if(fila.a.estado!=="pendiente"||fila.j.estado!=="abierto"||fila.boton.disabled)return;
    const turno=++fila.turnoMateriales;
    try{
      const datos=await apiCaptura(`/api/control/jornadas/${fila.j._id}/materiales/${fila.a.analitoId}`);
      if(tablaJornadaV2!==tabla||tabla.turno!==consultaJornada||turno!==fila.turnoMateriales||!Array.isArray(datos.niveles)||fila.editando)return;
      fila.recuperados=datos.niveles;fila.revision=datos.revisionActual??null;
      fila.borradores=borradoresDesdePreparacionTabla(fila.a,datos);
      try{fila.preparacion=validarPreparacionRecuperadaTabla(fila.a,fila.borradores,String(fila.j.fechaRegistro).slice(0,10),datos);}
      catch{fila.preparacion=null;}
      renderMedicionesTabla(fila);actualizarAccionesTabla();
    }catch(e){if(tablaJornadaV2===tabla&&!fila.editando&&turno===fila.turnoMateriales){fila.preparacion=null;renderMedicionesTabla(fila);}}
  }
  async function recuperarMedicionesRegistradasTabla(fila,tabla){
    if(fila.a.estado!=="registrado")return;
    try{
      const d=await apiCaptura(`/api/control/jornadas/${fila.j._id}/mediciones-tabla/${fila.a.analitoId}`);
      if(tablaJornadaV2!==tabla||String(d.corridaId)!==String(fila.a.corridaId))return;
      fila.preparacion={controles:fila.a.nivelesCapturados.map(n=>({nivelControl:n.nivelControl,cantidadMediciones:n.cantidadMediciones}))};
      fila.valores.clear();
      for(const m of d.mediciones||[])if(Number.isFinite(m.valor))
        fila.valores.set(m.nivelControl+":"+m.numeroMedicion,String(m.valor));
      renderMedicionesTabla(fila);
    }catch{ /* El historial sigue disponible desde Capturar. */ }
  }
  function ponerBloqueoTabla(t,valor){
    guardandoTablaV2=valor;
    for(const e of [selector,ubicacionPrincipal,el("registroNavV2"),el("historialNavV2"),el("configNavV2")])e.disabled=valor;
    calendarioPrueba.disabled=valor||realCCI;
    for(const fila of t.filas.values()){
      fila.boton.disabled=valor||fila.a.estado!=="registrado"&&(t.j.estado!=="abierto"||calendarioPrueba.value<fechaRealPrueba||!analitos.some(x=>x.id===claveFilaTabla(fila.a)&&x.activo));
      renderMedicionesTabla(fila);
    }
    actualizarAccionesTabla();
  }
  async function consultarJornadaTabla(t){
    const q=new URLSearchParams({departamentoId:t.departamento.id,fecha:String(t.j.fechaRegistro).slice(0,10)});
    const d=await apiCaptura("/api/control/jornadas?"+q);
    if(tablaJornadaV2!==t||String(d.jornada?._id)!==String(t.j._id)||!Array.isArray(d.jornada.analitos))throw new Error("Recuperación de jornada inválida.");
    Object.assign(t.j,d.jornada);
    for(const fila of t.filas.values()){
      const actual=d.jornada.analitos.find(a=>claveFilaTabla(a)===claveFilaTabla(fila.a));
      if(!actual||actual.versionConfiguracion!==fila.a.versionConfiguracion||String(actual.equipoId)!==String(fila.a.equipoId))throw new Error("El catálogo cambió. Abre nuevamente la jornada.");
      const estabaPendiente=fila.a.estado==="pendiente";
      fila.a=actual;
      if(estabaPendiente&&actual.estado==="registrado"){
        // Mostrar los valores realmente registrados; nunca reenviar una fila ya registrada.
        await recuperarMedicionesRegistradasTabla(fila,t);
      }
    }
    actualizarResumenJornada(t.j);
    return t.j;
  }
  function ofrecerRecuperacionTabla(t,mensaje){
    const destino=el("mensajeV2");destino.textContent=mensaje+" ";
    const b=document.createElement("button");b.type="button";b.textContent="Recuperar jornada";
    b.onclick=async()=>{
      b.disabled=true;ponerBloqueoTabla(t,true);
      try{
        await consultarJornadaTabla(t);
        // Mantenemos las mediciones no confirmadas en memoria. Revalidar materiales antes de repetir.
        for(const f of t.filas.values())if(f.a.estado==="pendiente"){
          const originales=f.valores;
          const preparados=f.preparacion;
          const datos=await apiCaptura(`/api/control/jornadas/${t.j._id}/materiales/${f.a.analitoId}`);
          f.recuperados=datos.niveles;f.revision=datos.revisionActual??null;
          f.borradores=borradoresDesdePreparacionTabla(f.a,datos);
          try{
            const nueva=validarPreparacionRecuperadaTabla(f.a,f.borradores,String(t.j.fechaRegistro).slice(0,10),datos);
            if(firmaPreparacionTabla(nueva)!==firmaPreparacionTabla(preparados)&&[...originales.values()].some(v=>v.trim()!=="")){
              f.preparacion=null;destino.textContent="Los materiales cambiaron; revisa Capturar antes de reintroducir las mediciones.";continue;
            }
            f.preparacion=nueva;
          }catch{f.preparacion=null;}
        }
        t.incierto=false;destino.textContent="Jornada recuperada. Revisa los valores pendientes antes de guardar.";
      }catch(e){t.incierto=true;ofrecerRecuperacionTabla(t,e.message);}
      finally{ponerBloqueoTabla(t,false);}
    };
    destino.append(b);
  }
  async function guardarMedicionesTabla(){
    const t=tablaJornadaV2;
    if(!t||t.incierto||guardandoTablaV2||guardandoCapturaReal||el("guardarMedicionesTablaV2").disabled)return;
    const mensaje=el("mensajeV2"),seleccionadas=[...t.filas.values()].filter(f=>f.a.estado==="pendiente"&&[...f.valores.values()].some(v=>v.trim()!==""));
    let cargas;
    try{cargas=seleccionadas.map(f=>({f,datos:construirCapturaTabla(f)}));}
    catch(e){mensaje.textContent=e.message;return;}
    if(!cargas.length)return;
    ponerBloqueoTabla(t,true);let guardados=0,yaGuardados=0;
    try{
      const inicio=await apiCaptura("/api/sistema/estado");comprobarEstadoCCI(inicio,true);
      await consultarJornadaTabla(t);
      if(t.j.estado!=="abierto")throw new Error("La jornada ya está cerrada.");
      for(const {f,datos} of cargas){
        if(f.a.estado==="registrado"){yaGuardados++;continue;} // otro cliente pudo registrar antes
        /* Cada corrida conserva el mecanismo transaccional original. */
        const estado=await apiCaptura("/api/sistema/estado");if(tablaJornadaV2!==t)throw new Error("La sesión o jornada cambió.");comprobarEstadoCCI(estado,true);const resultado=await apiCaptura(`/api/control/jornadas/${t.j._id}/capturar`,"POST",datos);
        if(!resultado.corridaId)throw new Error("La API no confirmó el identificador de la corrida.");
        guardados++;
        // No sobrescribir la evidencia; consultar el documento oficial tras cada confirmación.
        await consultarJornadaTabla(t);
        if(f.a.estado!=="registrado"||String(f.a.corridaId)!==String(resultado.corridaId))throw new Error("No se pudo reconciliar la corrida guardada.");
        mensaje.textContent=`Guardando mediciones… ${guardados} de ${cargas.length}`;
      }
      mensaje.textContent=`${guardados} analito(s) guardados.${yaGuardados?` ${yaGuardados} ya registrados; no fueron sobrescritos.`:""} Revisa el avance y cierra la jornada cuando corresponda.`;
    }catch(e){t.incierto=true;if(tablaJornadaV2===t)ofrecerRecuperacionTabla(t,`Guardados confirmados: ${guardados}. ${e.message} No se reintentará automáticamente.`);}
    finally{if(tablaJornadaV2===t)ponerBloqueoTabla(t,false);else guardandoTablaV2=false;}
  }
  el("guardarMedicionesTablaV2").addEventListener("click",guardarMedicionesTabla);
  function actualizarResumenJornada(j){
    const total=j?.totalAnalitos||0, registrados=j?.totalRegistrados||0;
    const porcentaje=total?Math.round(100*registrados/total):0;
    el("progresoV2").textContent=`${registrados} de ${total} analitos registrados`;
    el("barraJornadaV2").value=porcentaje; el("porcentajeJornadaV2").textContent=`${porcentaje} %`;
    const estado=el("estadoJornadaV2"); estado.dataset.estado=j?.estado||"sin";
    estado.textContent=j?(j.estado==="abierto"?"Jornada abierta":"Jornada cerrada"):"Sin jornada";
  }
  function presentar(){
    if(guardandoTablaV2)return;
    const turno = ++consultaJornada;
    tablaJornadaV2=null;el("guardarMedicionesTablaV2").disabled=true;
    const departamento = departamentos.find(d=>d.id===selector.value&&d.u===ubicacionPrincipal.value);
    const cuerpo = el("filasV2"), mensaje = el("mensajeV2");
    const cerrar = el("cerrarJornadaV2");
    cerrar.disabled = true;
    cerrar.onclick = null;
    cuerpo.replaceChildren();
    actualizarResumenJornada(null);
    el("fechaV2").textContent = "—";
    function aviso(texto){const c=cuerpo.insertRow().insertCell();c.colSpan=8;c.textContent=texto;mensaje.textContent=texto;}
    if(realLectura && estadoCatalogos==="listo"){aviso("Base real conectada · Solo lectura. No se pueden abrir jornadas ni registrar datos todavía.");return;}
    if(estadoCatalogos!=="listo" || !departamento){aviso(realCaptura&&estadoCatalogos==="listo"?"Base real conectada. Registra o selecciona un laboratorio y departamento.":"Selecciona una ubicación y departamento disponibles.");return;}
    const boton = document.createElement("button");
    boton.type="button";boton.textContent="Abrir o recuperar jornada";
    mensaje.replaceChildren(boton);
    boton.addEventListener("click",async()=>{
      boton.disabled=true;
      try {
        if(realCaptura){
          const estado=await apiCaptura("/api/sistema/estado");comprobarEstadoCCI(estado,true);
          calendarioPrueba.value=fechaRealPrueba=estado.fechaLaboratorio;
        }else if(!fechaRealPrueba){const f=await apiCaptura("/api/control/jornadas/fecha-prueba");fechaRealPrueba=f.fecha;if(!calendarioPrueba.value)calendarioPrueba.value=f.fecha;}
        if(turno!==consultaJornada)return;
        const r=await window.ControlCalidadAuth.fetchAutenticado("/api/control/jornadas/abrir",{method:"POST",headers:{"Content-Type":"application/json",...cabeceraFechaPrueba()},body:JSON.stringify({departamentoId:departamento.id})});
        const datos=await r.json();
        if(turno!==consultaJornada)return;
        if(!r.ok)throw new Error(datos.mensaje||`HTTP ${r.status}`);
        const j=datos.jornada;
        if(!j || String(j.departamentoId)!==departamento.id || !Array.isArray(j.analitos))throw new Error("Respuesta de jornada inválida.");
        el("fechaV2").textContent=String(j.fechaRegistro).slice(0,10).split("-").reverse().join("/");
        cuerpo.replaceChildren();
        const tabla={j,departamento,turno,filas:new Map(),incierto:false};
        tablaJornadaV2=tabla;
        for(const a of j.analitos){
          const e=a.equipo,fila=cuerpo.insertRow(),registrado=a.estado==="registrado";
          for(const v of [a.nombre,e.nombre,e.numeroSerie,e.modelo,e.marca,e.ubicacion])fila.insertCell().textContent=v;
          const boton=document.createElement("button");boton.type="button";boton.className="cci-capturar-registro";boton.textContent="Capturar";
          const activo=analitos.some(x=>x.id===String(a.analitoId)&&x.activo);
          boton.disabled=!registrado&&(calendarioPrueba.value<fechaRealPrueba||j.estado!=="abierto"||a.estado!=="pendiente"||!activo);
          fila.insertCell().append(boton);
          const f={a,j,boton,celda:fila.insertCell(),valores:new Map(),preparacion:null,recuperados:[],borradores:null,editando:false,revision:null,turnoMateriales:0};
          tabla.filas.set(claveFilaTabla(a),f);
          boton.addEventListener("click",()=>{if(turno!==consultaJornada||boton.disabled||guardandoTablaV2)return;abrirCaptura(f.a,departamento,j);});
          renderMedicionesTabla(f);
          if(registrado)f.celda.textContent="—";
        }
        const filasPendientes=[...tabla.filas.values()];
        // Consultas limitadas; las celdas aparecen únicamente con materiales completos.
        (async()=>{for(let i=0;i<filasPendientes.length&&tablaJornadaV2===tabla;i+=4)await Promise.all(filasPendientes.slice(i,i+4).map(f=>f.a.estado==="registrado"?recuperarMedicionesRegistradasTabla(f,tabla):recuperarMaterialesTabla(f,tabla)));})();
        actualizarResumenJornada(j);
        mensaje.textContent = "";

        actualizarAccionesTabla();
        cerrar.onclick = async () => {
          if (cerrar.disabled || turno !== consultaJornada || guardandoCapturaReal || guardandoTablaV2) return;
          cerrar.disabled = true;
          const botones = [...cuerpo.querySelectorAll("button")];
          botones.forEach(b => b.disabled = true);
          try {
            const r = await window.ControlCalidadAuth.fetchAutenticado(`/api/control/jornadas/${j._id}/cerrar`, {method:"PATCH",headers:cabeceraFechaPrueba()});
            const datos = await r.json();
            if (!r.ok) throw new Error(datos.mensaje || `HTTP ${r.status}`);
            if (String(datos.jornada?._id) !== String(j._id) || datos.jornada.estado !== "cerrado") throw new Error("Respuesta de cierre inválida.");
            if (turno !== consultaJornada) return;
            actualizarResumenJornada(datos.jornada);
            j.estado="cerrado";
            for(const f of tabla.filas.values()){f.boton.disabled=f.a.estado!=="registrado";renderMedicionesTabla(f);}
            actualizarAccionesTabla();
            mensaje.textContent = "";
            cerrar.onclick = null;
          } catch (error) {
            if (turno !== consultaJornada) return;
            presentar();
            mensaje.prepend(document.createTextNode(`${error.message} Recupera la jornada antes de repetir. `));
          }
        };
      } catch(error){if(turno!==consultaJornada)return;mensaje.replaceChildren(document.createTextNode(error.message+" "),boton);boton.disabled=false;}
    });
  }
  let vistaCatalogo=false;
  let catalogo="departamentos", ubicacionForm=ubicaciones[0], guardandoDepartamento=false;
  const formCat=el("catalogoFormV2"), modalU=el("ubicacionModalV2");
  function entrada(padre,nombre,titulo,tipo="input"){const l=document.createElement("label");l.textContent=titulo;const x=document.createElement(tipo);x.name=nombre;x.required=true;if(tipo==="input")x.maxLength=100;l.append(x);padre.append(l);return x;}
  function mostrarCatalogo(){
    if(realLectura){
      vistaCatalogo=false;
      el("catalogoNuevoV2").disabled=true;
      el("catalogoMensajeV2").textContent="Base real en solo lectura. Altas y modificaciones deshabilitadas.";
    }
    const singular={departamentos:"departamento",equipos:"equipo",analitos:"analito"}[catalogo];
    el("catalogoTituloV2").textContent=`Nuevo ${singular}`;el("catalogoNuevoV2").textContent=`+ Nuevo ${singular}`;el("catalogoGuardarV2").textContent=`Guardar ${singular}`;el("catalogoGuardarV2").disabled=realLectura||guardandoDepartamento||estadoCatalogos!=="listo"||!ubicaciones.length;el("catalogoListaV2").textContent=`${catalogo[0].toUpperCase()+catalogo.slice(1)} registrados`;
    document.querySelectorAll("[data-catalogo]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.catalogo===catalogo)));
    const p=el("catalogoCamposV2");p.dataset.tipo=catalogo;p.replaceChildren();entrada(p,"nombre",`Nombre del ${singular}`);
    {const codigo=entrada(p,"codigo",`Código único del ${singular}`);codigo.maxLength=30;codigo.pattern="[A-Za-z0-9_\\-]+";}
    if(catalogo==="analitos"){
      entrada(p,"unidad","Unidad de medida").maxLength=50;
      const metodo=entrada(p,"metodo","Método (opcional)");metodo.required=false;metodo.maxLength=200;
      for(let i=1;i<=3;i++){
        const nivel=entrada(p,`nivel${i}`,`Nivel ${i}`,"select");nivel.required=false;
        opciones(nivel,[["bajo","Bajo"],["normal","Normal"],["alto","Alto"]],i===1?"bajo":i===2?"alto":"","No utilizar");
      }
      const cantidad=entrada(p,"cantidad","Mediciones por nivel","select");opciones(cantidad,[["1","1"],["2","2"]],"2");
    }
    if(catalogo==="equipos")for(const [n,t] of [["serie","Número de serie"],["modelo","Modelo"],["marca","Marca"]])entrada(p,n,t);
    const u=entrada(p,"u","Laboratorio","select");const listaU=()=>catalogo==="departamentos"?[...opcionesU(),["__nueva","+ Agregar ubicación"]]:opcionesU();opciones(u,listaU(),ubicacionForm);
    const d=catalogo!=="departamentos"?entrada(p,"d","Departamento","select"):null;
    const e=catalogo==="analitos"?entrada(p,"e","Equipo asignado","select"):null;
    const actualizarE=()=>{if(e)opciones(e,opcionesE(u.value,d.value));};
    const actualizarD=()=>{if(d)opciones(d,opcionesD(u.value));actualizarE();};
    u.addEventListener("change",()=>{if(u.value==="__nueva"){u.value=ubicacionForm;el("ubicacionNuevaV2").value="";el("ubicacionErrorV2").textContent="";modalU.showModal();return;}ubicacionForm=u.value;actualizarD();});if(d)d.addEventListener("change",actualizarE);actualizarD();
    for(const campo of [e,d,u])if(campo)p.prepend(campo.parentElement);
    const resumen=()=>{const n=[1,2,3].filter(i=>formCat.elements[`nivel${i}`]?.value).length;el("catalogoResumenV2").textContent=catalogo==="analitos"?`${n} niveles activos · ${n*Number(formCat.elements.cantidad.value)} mediciones por día`:"";};
    p.onchange=resumen;resumen();formCat.hidden=!vistaCatalogo;el("catalogoListadoV2").hidden=vistaCatalogo;
    mostrarFiltros();
  }
  function mostrarFiltros(){
    const p=el("catalogoFiltrosV2");p.replaceChildren();
    const u=entrada(p,"filtroU","Laboratorio","select");opciones(u,opcionesU(),ubicacionForm||ubicaciones[0]);
    const d=catalogo!=="departamentos"?entrada(p,"filtroD","Departamento","select"):null;
    const q=entrada(p,"buscar","Buscar por nombre o código");q.required=false;q.type="search";q.placeholder="Nombre o código";
    const inactivos=el("catalogoInactivosV2");
    function cambiar(){if(d)opciones(d,opcionesD(u.value),"","Todos los departamentos");tabla();}
    function tabla(){
      const t=el("catalogoTablaV2");t.replaceChildren();const h=t.createTHead().insertRow();
      const titulos=catalogo==="departamentos"?["Departamento","Código","Laboratorio"]:catalogo==="equipos"?["Equipo","Código","N.º de serie","Modelo","Marca","Departamento","Laboratorio"]:["Analito","Código","Unidad","Equipo","Departamento","Laboratorio"];
      titulos.push("Estado","Acciones");for(const titulo of titulos){const th=document.createElement("th");th.textContent=titulo;h.append(th);}
      const body=t.createTBody();const depNombre=id=>departamentos.find(x=>x.id===id)?.nombre||"";
      const filas=(catalogo==="departamentos"?departamentos:catalogo==="equipos"?equipos:analitos).filter(x=>x.u===u.value&&(!d?.value||x.d===d.value)&&(inactivos.checked||x.activo!==false)&&normal(`${x.nombre} ${x.codigo||""}`).includes(normal(q.value)));
      for(const x of filas){const r=body.insertRow();const vs=catalogo==="departamentos"?[x.nombre,x.codigo,nombreU(x.u)]:catalogo==="equipos"?[x.nombre,x.codigo,x.serie,x.modelo,x.marca,depNombre(x.d),nombreU(x.u)]:[x.nombre,x.codigo,x.unidad,equipos.find(e=>e.id===x.e)?.nombre,depNombre(x.d),nombreU(x.u)];for(const v of vs)r.insertCell().textContent=v??"—";
        const estado=document.createElement("span");estado.className="cci-cat-status "+(x.activo===false?"inactivo":x.activo===true?"activo":"");estado.textContent=x.activo===false?"Inactivo":x.activo===true?"✓ Activo":"Sin dato";r.insertCell().append(estado);
        const c=r.insertCell();if(!realLectura&&catalogo==="analitos"&&x.activo!==false){for(const [texto,accion] of [["✎ Editar",()=>editarAnalito(x)],["Desactivar",()=>eliminarAnalito(x)]]){const b=document.createElement("button");b.type="button";b.className="cci-cat-edit";b.textContent=texto;b.addEventListener("click",accion);c.append(b);}}else c.textContent="—";
      }
      if(!filas.length){const c=body.insertRow().insertCell();c.colSpan=titulos.length;c.textContent="No hay registros.";}el("catalogoTotalV2").textContent=`${filas.length} ${catalogo}`;
    }
    u.addEventListener("change",cambiar);if(d)d.addEventListener("change",tabla);q.addEventListener("input",tabla);inactivos.onchange=tabla;cambiar();
  }
  // editar o desactivar sin eliminar evidencia historica
  const modalAnalito=el("analitoModalV2"), formAnalito=el("analitoFormV2");
  let accionAnalito=null;
  function prepararModalAnalito(x, eliminar){
    const campos=el("analitoCamposV2"), aviso=el("analitoAvisoV2"), guardar=el("analitoGuardarV2");
    campos.replaceChildren();el("analitoErrorV2").textContent="";
    el("analitoTituloV2").textContent=eliminar?"Confirmar eliminación del analito":"Editar analito";
    guardar.textContent=eliminar?"Sí, eliminar analito":"Guardar cambios";
    guardar.classList.toggle("cci-analito-eliminar",eliminar);
    aviso.textContent=eliminar?`¿Estás seguro de que deseas eliminar ${x.nombre}? Su historial se conservará.`:"El código, ubicación, departamento y equipo están protegidos para conservar la identidad histórica. Los cambios estadísticos aplican a nuevas configuraciones.";
    accionAnalito={x,eliminar};
    if(!eliminar){
      for(const [n,t,v,max] of [["nombre","Nombre del analito",x.nombre,100],["codigo","Código único",x.codigo,30],["unidad","Unidad de medida",x.unidad,50],["metodo","Método (opcional)",x.metodo||"",200]]){
        const i=entrada(campos,n,t);i.value=v;i.maxLength=max;i.required=n!=="metodo";if(n==="codigo")i.readOnly=true;if(n==="nombre")i.minLength=2;
      }
      for(let i=1;i<=3;i++){const n=entrada(campos,`nivel${i}`,`Nivel ${i}`,"select");n.required=false;opciones(n,[["bajo","Bajo"],["normal","Normal"],["alto","Alto"]],x.niveles.find(n=>n.nivelControl===`Nivel ${i}`)?.tipoNivel||"","No utilizar");}
      const cantidad=entrada(campos,"cantidad","Mediciones por nivel","select");opciones(cantidad,[["1","1"],["2","2"]],String(x.mediciones));
      for(const [n,t,v] of [["u","Ubicación",nombreU(x.u)],["d","Departamento",departamentos.find(d=>d.id===x.d)?.nombre],["e","Equipo asignado",equipos.find(e=>e.id===x.e)?.nombre]]){const i=entrada(campos,n,t);i.value=v||"";i.readOnly=true;}
    }
    modalAnalito.showModal();
  }
  function editarAnalito(x){prepararModalAnalito(x,false);}
  function eliminarAnalito(x){prepararModalAnalito(x,true);}
  el("analitoCancelarV2").addEventListener("click",()=>modalAnalito.close());
  modalAnalito.addEventListener("cancel",ev=>{if(el("analitoGuardarV2").disabled)ev.preventDefault();});
  formAnalito.addEventListener("submit",async ev=>{
    ev.preventDefault();const guardar=el("analitoGuardarV2"), cancelar=el("analitoCancelarV2"), error=el("analitoErrorV2");
    if(guardar.disabled||!accionAnalito)return;
    const {x,eliminar}=accionAnalito,d=new FormData(formAnalito);
    const nivelesControl=[1,2,3].map(i=>({nivelControl:`Nivel ${i}`,tipoNivel:String(d.get(`nivel${i}`)||"")})).filter(n=>n.tipoNivel);
    const datos=eliminar?{activo:false}:{nombre:String(d.get("nombre")||"").trim(),unidadMedida:String(d.get("unidad")||"").trim(),metodo:String(d.get("metodo")||"").trim(),nivelesControl,medicionesPorNivel:Number(d.get("cantidad"))};
    if(!eliminar&&(!nivelesControl.length||datos.nombre.length<2||!datos.unidadMedida)){error.textContent="Completa los datos y selecciona al menos un nivel.";return;}
    guardar.disabled=cancelar.disabled=true;error.textContent="Guardando...";
    try{
      const r=await window.ControlCalidadAuth.fetchAutenticado(`/api/analitos/${encodeURIComponent(x.id)}${eliminar?"/estado":""}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(datos)});
      const cuerpo=await r.json();if(!r.ok)throw new Error(cuerpo.mensaje||`HTTP ${r.status}`);
      modalAnalito.close();await cargarCatalogos(x.u);
      el("catalogoMensajeV2").textContent=estadoCatalogos!=="listo"?"Cambio guardado. Recarga para actualizar el catálogo.":eliminar?"Analito eliminado del catálogo activo. Historial conservado.":"Analito actualizado correctamente.";
    }catch(e){error.textContent=e.message;}
    finally{guardar.disabled=cancelar.disabled=false;}
  });
  formCat.addEventListener("submit",async ev=>{
    ev.preventDefault();
    if(guardandoDepartamento)return;
    const datos=new FormData(formCat), mensaje=el("catalogoMensajeV2");
    const nombre=String(datos.get("nombre")||"").trim(), codigo=String(datos.get("codigo")||"").trim().toUpperCase(), ubicacionId=String(datos.get("u")||"");
    if(nombre.length<2||nombre.length>100||!/^[A-Z0-9_-]{1,30}$/.test(codigo)||!ubicaciones.includes(ubicacionId)){mensaje.textContent="Introduce nombre, código y ubicación válidos.";return;}
    const tipo=catalogo;
    const singular=tipo==="equipos"?"Equipo":tipo==="analitos"?"Analito":"Departamento";
    let solicitud={nombre,codigo,ubicacionId};
    if(tipo==="equipos"){
      const departamentoId=String(datos.get("d")||"");
      const numeroSerie=String(datos.get("serie")||"").trim(), modelo=String(datos.get("modelo")||"").trim(), marca=String(datos.get("marca")||"").trim();
      if(!departamentos.some(d=>d.id===departamentoId&&d.u===ubicacionId)||![numeroSerie,modelo,marca].every(v=>v.length>0&&v.length<=100)){mensaje.textContent="Selecciona un departamento válido y completa los datos del equipo.";return;}
      solicitud={nombre,codigo,departamentoId,numeroSerie,modelo,marca,ubicacion:nombreU(ubicacionId)};
    }
    if(tipo==="analitos"){
      const departamentoId=String(datos.get("d")||""), equipoId=String(datos.get("e")||"");
      const unidadMedida=String(datos.get("unidad")||"").trim(), metodo=String(datos.get("metodo")||"").trim();
      const nivelesControl=[1,2,3].map(i=>({nivelControl:`Nivel ${i}`,tipoNivel:String(datos.get(`nivel${i}`)||"")})).filter(n=>n.tipoNivel);
      const medicionesPorNivel=Number(datos.get("cantidad"));
      if(!equipos.some(e=>e.id===equipoId&&e.d===departamentoId&&e.u===ubicacionId)||!unidadMedida||unidadMedida.length>50||metodo.length>200||!nivelesControl.length||nivelesControl.some(n=>!["bajo","normal","alto"].includes(n.tipoNivel))||![1,2].includes(medicionesPorNivel)){mensaje.textContent="Completa el equipo, unidad y configuración de control válidos.";return;}
      solicitud={nombre,codigo,departamentoId,equipoId,unidadMedida,metodo,nivelesControl,medicionesPorNivel};
    }
    guardandoDepartamento=true;el("catalogoGuardarV2").disabled=true;mensaje.textContent=`Guardando ${singular.toLowerCase()}...`;
    try{
      const respuesta=await window.ControlCalidadAuth.fetchAutenticado(`/api/${tipo}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(solicitud)});
      const cuerpo=await respuesta.json();
      if(respuesta.status!==201)throw new Error(cuerpo.mensaje||`HTTP ${respuesta.status}`);
      vistaCatalogo=false;await cargarCatalogos(ubicacionId);
      mensaje.textContent=estadoCatalogos==="listo"?`${singular} guardado correctamente.`:`${singular} guardado; recarga la página para consultar el catálogo.`;
    }catch(error){mensaje.textContent=error.message;}
    finally{guardandoDepartamento=false;el("catalogoGuardarV2").disabled=estadoCatalogos!=="listo"||!ubicaciones.length;}
  });
  el("ubicacionFormV2").addEventListener("submit",async ev=>{
    ev.preventDefault();
    const form=ev.currentTarget, boton=form.querySelector('button[type="submit"]'), mensaje=el("ubicacionErrorV2");
    if(boton.disabled)return;
    const nombre=el("ubicacionNuevaV2").value.trim();
    if(nombre.length<2||nombre.length>100){mensaje.textContent="Introduce un nombre de 2 a 100 caracteres.";return;}
    boton.disabled=true; mensaje.textContent="Guardando ubicación...";
    try{
      const respuesta=await window.ControlCalidadAuth.fetchAutenticado("/api/ubicaciones",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({nombre})});
      const cuerpo=await respuesta.json();
      if(respuesta.status!==201)throw new Error(cuerpo.mensaje||`HTTP ${respuesta.status}`);
      const id=String(cuerpo.ubicacion?._id||"");
      if(!id)throw new Error("Respuesta sin identificador. Consulta el catálogo antes de reintentar.");
      modalU.close();
      await cargarCatalogos(id);
      el("catalogoMensajeV2").textContent=estadoCatalogos==="listo"?"Ubicación guardada correctamente.":"Ubicación guardada; recarga la página para consultar el catálogo.";
    }catch(error){mensaje.textContent=error.message;}
    finally{boton.disabled=false;}
  });
  for(const id of ["ubicacionXV2","ubicacionCancelarV2"])el(id).addEventListener("click",()=>modalU.close());
  document.querySelectorAll("[data-catalogo]").forEach(b=>b.addEventListener("click",()=>{if(guardandoDepartamento)return;vistaCatalogo=false;catalogo=b.dataset.catalogo;el("catalogoMensajeV2").textContent="";mostrarCatalogo();}));
    el("catalogoNuevoV2").addEventListener("click",()=>{if(realLectura||guardandoDepartamento)return;vistaCatalogo=true;mostrarCatalogo();el("catalogoMensajeV2").textContent="";});
  for(const id of ["catalogoCancelarV2","catalogoVolverV2"])el(id).addEventListener("click",()=>{if(guardandoDepartamento)return;vistaCatalogo=false;mostrarCatalogo();el("catalogoMensajeV2").textContent="";});
  function navegar(config){if(!config&&!el("registroPanelV2").hidden)return;if(!confirmarSalidaTabla())return;tablaJornadaV2=null;historialV2.reiniciar();el("historialPanelV2").hidden=true;el("historialNavV2").removeAttribute("aria-current");el("configPanelV2").hidden=!config;el("registroPanelV2").hidden=config;ubicacionPrincipal.hidden=config;selector.hidden=config;el("configNavV2").setAttribute("aria-pressed",String(config));if(config){vistaCatalogo=false;el("registroNavV2").removeAttribute("aria-current");mostrarCatalogo();}else{el("registroNavV2").setAttribute("aria-current","page");actualizarPrincipal();}}
  el("configNavV2").addEventListener("click",()=>navegar(true));el("registroNavV2").addEventListener("click",ev=>{ev.preventDefault();navegar(false);});
  ubicacionPrincipal.addEventListener("change",()=>{if(!confirmarSalidaTabla()){if(tablaJornadaV2)ubicacionPrincipal.value=tablaJornadaV2.departamento.u;return;}actualizarPrincipal();});
  const dialogo = el("capturaV2"), formulario = el("formCapturaV2"), nivelSelect = el("nivelV2");
  const confirmacion = el("confirmarLoteV2"), botonGuardar = formulario.querySelector('[type="submit"]');
  let capturaReal = null, guardandoCapturaReal = false, nivelVisible = "", pendiente = null, turnoCaptura = 0, listoCaptura = false;
  const borradores = new Map(), anteriores = new Map();
  const tipos = {control:"Control",calibrador:"Calibrador",reactivo:"Reactivo"};
  const camposMaterial = {control:[["referencia","Referencia","text"],["lote","Lote","text"],["fechaCaducidad","Caducidad","date"],["minimo","Mínimo DIANA","number"],["media","Media DIANA","number"],["maximo","Máximo DIANA","number"]],calibrador:[["referencia","Referencia","text"],["lote","Lote","text"],["fechaCaducidad","Caducidad","date"],["valorAsignado","Valor asignado","number"]],reactivo:[["referencia","Referencia","text"],["lote","Lote","text"],["fechaCaducidad","Caducidad","date"]]};
  async function apiCaptura(url, method="GET", body) {
    const r = await window.ControlCalidadAuth.fetchAutenticado(url,{method,headers:{...(url.startsWith("/api/control/jornadas/")?cabeceraFechaPrueba():{}),...(body?{"Content-Type":"application/json"}:{})},...(body ? {body:JSON.stringify(body)} : {})});
    if (!(r.headers.get("content-type") || "").includes("application/json")) throw new Error(`La API devolvió una respuesta no JSON (HTTP ${r.status}) en ${url}. Verifica el servidor y las rutas instaladas.`);
    const d = await r.json(); if (!r.ok) throw new Error(d.mensaje || `HTTP ${r.status}`); return d;
  }
  function campo(padre,texto,nombre,tipo,valor="") {
    const label=document.createElement("label"), input=document.createElement("input");
    label.textContent=texto; input.name=nombre; input.type=tipo; input.value=valor??""; input.required=true;
    if(tipo==="number") input.step="any"; if(tipo==="text") input.maxLength=100;
    label.append(input); padre.append(label); return input;
  }
  function inicial(nivel) {
    const previo=anteriores.get(nivel), materiales={};
    for(const tipo of Object.keys(tipos)) {
      materiales[tipo]={};
      for(const [k,,t] of camposMaterial[tipo]) {const v=previo?.finalizados.includes(tipo)?"":previo?.materiales?.[tipo]?.[k]; materiales[tipo][k]=t==="date"?String(v??"").slice(0,10):String(v??"");}
    }
    return {materiales};
  }
  function guardarBorrador() {
    if(!nivelVisible || !listoCaptura) return;
    const b=borradores.get(nivelVisible)||inicial(nivelVisible);
    for(const tipo of Object.keys(tipos)) for(const [k] of camposMaterial[tipo]) b.materiales[tipo][k]=formulario.elements.namedItem(`${tipo}_${k}`).value;
    borradores.set(nivelVisible,b);
  }
  function actualizarTotal() {
    el("totalMedicionesV2").textContent=`Niveles configurados: ${capturaReal?.a.nivelesControl.length||0}`;
  }
  function mostrarNivel() {
    nivelVisible=nivelSelect.value; for(const boton of el("pestanasNivelV2").children) boton.setAttribute("aria-pressed",String(boton.dataset.nivel===nivelVisible)); const b=borradores.get(nivelVisible)||inicial(nivelVisible); borradores.set(nivelVisible,b);
    const previo=anteriores.get(nivelVisible), panel=el("parametrosDianaV2"); panel.replaceChildren();
    el("avisoLoteV2").textContent=previo?.materiales?"Materiales recuperados de la última corrida. Revisa los datos antes de guardar.":"Introduce los materiales de este nivel.";
    const disponibles=Object.keys(tipos).filter(t=>previo?.materiales?.[t]&&!previo.finalizados.includes(t));
    for(const [i,tipo] of ["calibrador","control","reactivo"].entries()) {
      const grupo=document.createElement("details"), titulo=document.createElement("summary"), cuerpo=document.createElement("div"), grid=document.createElement("div");
      grupo.className="cci-material-card";grupo.open=tipo==="calibrador";titulo.textContent=`${i+1}. ${tipos[tipo]}`;cuerpo.className="cci-material-body";grid.className="cci-diana-campos";grupo.append(titulo,cuerpo);cuerpo.append(grid);panel.append(grupo);
      const campos=camposMaterial[tipo];
      for(const [k,texto,t] of campos.filter(([k])=>tipo!=="control"||!["minimo","media","maximo"].includes(k))) campo(grid,k==="fechaCaducidad"?"Fecha de caducidad":tipo==="control"&&k==="lote"?"Lote del material de control":texto,`${tipo}_${k}`,t,b.materiales[tipo][k]);
      if(tipo==="control") {const nivel=document.createElement("label");nivel.textContent="Nivel";const dato=document.createElement("input");dato.readOnly=true;dato.value=nivelSelect.selectedOptions[0].textContent;nivel.append(dato);grid.insertBefore(nivel,grid.lastElementChild);const h=document.createElement("h4"), d=document.createElement("div");h.textContent="Parámetros DIANA";d.className="cci-diana-triple";cuerpo.append(h,d);for(const [k,texto,t] of campos.slice(3))campo(d,texto,`${tipo}_${k}`,t,b.materiales[tipo][k]);}
      if(previo?.materiales?.[tipo]) {const aviso=document.createElement("p");aviso.className="cci-material-nota";aviso.textContent=previo.finalizados.includes(tipo)?"Lote finalizado: introduce un lote nuevo.":campos.every(([k,,t])=>b.materiales[tipo][k]===(t==="date"?String(previo.materiales[tipo][k]??"").slice(0,10):String(previo.materiales[tipo][k]??"")))?"✓ Datos recuperados automáticamente.":"Datos editados en esta captura.";cuerpo.append(aviso);}
    }
    const finalizar=el("finalizarMaterialV2");finalizar.disabled=!disponibles.length;finalizar.onclick=()=>{if(guardandoCapturaReal||!disponibles.length)return;guardarBorrador();const material=el("materialFinalizarV2"), tipo=el("tipoFinalizarV2");material.replaceChildren(...disponibles.map(t=>new Option(tipos[t],t)));tipo.value="vial";const actualizar=()=>{pendiente={nivel:nivelVisible,material:material.value,tipo:tipo.value};el("detalleFinalizarV2").textContent=`${tipos[material.value]} · ${nivelVisible} · Lote vigente: ${previo.materiales[material.value].lote}`;confirmacion.dataset.tipo=tipo.value;el("impactoFinalizarV2").textContent=tipo.value==="vial"?"ⓘ El ciclo continúa. Se conserva el lote actual, la media y la desviación estándar.":`⚠ Se cerrará el ciclo de ${nivelVisible}. Introduce el nuevo lote para iniciar otra recopilación. Los demás niveles se conservan.`;el("siFinalizarV2").textContent=`Sí, finalizar ${tipo.value}`;};material.onchange=tipo.onchange=actualizar;actualizar();confirmacion.showModal();};
    actualizarTotal();
  }
  el("dianaNuevaV2").onclick=()=>{if(!listoCaptura||guardandoCapturaReal)return;guardarBorrador();const b=borradores.get(nivelVisible);for(const k of Object.keys(b.materiales.control))b.materiales.control[k]="";mostrarNivel();el("avisoLoteV2").textContent="Introduce los nuevos parámetros DIANA.";};
  el("buscarLoteV2").onclick=()=>{if(!listoCaptura||guardandoCapturaReal)return;guardarBorrador();const previo=anteriores.get(nivelVisible);if(!previo?.materiales||previo.finalizados.includes("control")){el("avisoLoteV2").textContent="No existe un lote de control vigente para recuperar.";return;}borradores.get(nivelVisible).materiales=inicial(nivelVisible).materiales;mostrarNivel();};
  formulario.addEventListener("input",()=>{guardarBorrador();actualizarTotal();});
  nivelSelect.addEventListener("change",()=>{guardarBorrador();mostrarNivel();bloquear(false);});
  // registrar usos reales sin modificar los materiales ni los borradores de mediciones
  let consultandoCalibracion = false;
  const idCal = v => String(v?._id ?? v ?? "");
  const equipoCal = fila => idCal(fila.equipoId || fila.equipo?._id || analitos.find(x=>x.id===idCal(fila.analitoId))?.e);
  const apiCal = "/api/control/jornadas";
  async function consultarUsoCalibrador(j, departamentoId, equipoId, analitoId, fechaUso) {
    const q=new URLSearchParams({departamentoId,equipoId,desde:fechaUso,hasta:fechaUso});
    const datos=await apiCaptura(`${apiCal}/${encodeURIComponent(j._id)}/usos-calibrador/${encodeURIComponent(analitoId)}?${q}`);
    if(!Array.isArray(datos.usos))throw new Error("Respuesta inválida al consultar calibraciones.");
    return datos.usos.find(u=>idCal(u.registroDiarioId)===idCal(j._id)) || null;
  }
  function mostrarCalibracion({departamento, equipo, fecha, j, departamentoId, equipoId, fechaUso, analitosEquipo, catalogo, usos}) {
    const vista = el("calibracionV2");
    if (vista.open) return;
    const sesion = new AbortController();
    const escuchar = (obj, evento, accion) => obj.addEventListener(evento, accion, {signal:sesion.signal});
    const buscar = el("calBuscarV2"), cuerpo = el("calFilasV2"), menu = el("calMenuV2");
    const nuevo = el("calNuevoV2"), texto = el("calTextoV2"), agregar = el("calAgregarV2");
    const confirmar=el("calConfirmarV2"), cancelar=el("calCancelarV2");
    const opcionesCal = catalogo.map(c=>({id:idCal(c),nombre:c.nombre}));
    let actual = null, porRetirar=null, ocupado=false, incierto=false, mensaje="";
    el("calDepartamentoV2").textContent = departamento;
    el("calEquipoV2").textContent = equipo;
    el("calFechaV2").textContent = fecha;
    buscar.value = "";
    cancelar.textContent="Cancelar calibración";
    cuerpo.replaceChildren();

    function resumir() {
      const activos = filas.filter(f => f.marca.checked && !f.guardado);
      const registrados=filas.filter(f=>f.guardado).length;
      const cantidad = new Set(activos.flatMap(f => [...f.usados])).size;
      const cuenta = el("calCuentaV2");
      cuenta.replaceChildren();
      nodo("strong", activos.length + " de " + filas.length, cuenta);
      cuenta.append(" analitos seleccionados · ");
      nodo("strong", cantidad, cuenta);
      cuenta.append(cantidad === 1 ? " calibrador" : " calibradores");
      if(registrados)cuenta.append(` · ${registrados} ya registrados`);
      const completo = activos.length > 0 && activos.every(f => f.usados.size > 0 && f.usados.size<=20);
      confirmar.disabled=ocupado||incierto||!completo;
      const estado = el("calEstadoV2");
      estado.classList.toggle("cal-completo", !ocupado && completo && !mensaje);
      estado.textContent = incierto ? "Resultado incierto. Cierra y vuelve a consultar la jornada antes de repetir." : mensaje || (completo ? "✓  Selección completa" : activos.length ? "Faltan calibradores (máximo 20 por analito)" : registrados ? "Usos registrados en esta jornada" : "Sin selección");
      cancelar.textContent=registrados&&!activos.length?"Cerrar":"Cancelar calibración";
    }

    function colocar() {
      if (!actual) return;
      const rect = actual.caja.getBoundingClientRect();
      const zona = vista.getBoundingClientRect();
      if (rect.bottom < zona.top || rect.top > zona.bottom) return cerrarMenu(false);
      const abajo = innerHeight - rect.bottom - 12, arriba = rect.top - 12;
      const subir = abajo < Math.min(245, menu.scrollHeight + 2) && arriba > abajo;
      menu.style.maxHeight = Math.max(105, subir ? arriba : abajo) + "px";
      menu.style.left = Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, rect.right - menu.offsetWidth)) + "px";
      menu.style.top = Math.max(6, subir ? rect.top - menu.offsetHeight - 4 : rect.bottom + 4) + "px";
    }

    function cerrarMenu(devolver = true) {
      if (!actual) return;
      const fila = actual;
      actual = null;
      porRetirar = null;
      fila.boton.setAttribute("aria-expanded", "false");
      menu.hidden = true;
      texto.value = "";
      if (devolver && !fila.boton.disabled) fila.boton.focus({preventScroll:true});
    }

    function pintarEtiquetas(fila) {
      fila.etiquetas.replaceChildren();
      if(fila.guardado){
        for(const c of fila.guardado.calibradores||[]){
          const etiqueta=nodo("span",c.nombre,fila.etiquetas);
          etiqueta.className="cal-etiqueta cal-color-1";
        }
        nodo("span","✓ Uso registrado",fila.etiquetas).className="cal-registrado";
        fila.boton.hidden=true;
        return resumir();
      }
      fila.boton.hidden=false;
      for (const indice of fila.usados) {
        const nombre=opcionesCal[indice].nombre;
        const etiqueta = nodo("button", nombre, fila.etiquetas);
        etiqueta.type = "button";
        etiqueta.className = "cal-etiqueta cal-color-" + (indice % 4);
        etiqueta.disabled=ocupado;
        etiqueta.setAttribute("aria-label", "Quitar " + nombre + " de " + fila.nombre);
        etiqueta.onclick = () => {
          if(ocupado)return;
          cerrarMenu(false);
          fila.usados.delete(indice);
          mensaje="";
          pintarEtiquetas(fila);
          fila.boton.focus();
        };
      }
      fila.boton.textContent = fila.usados.size ? "" : "Seleccionar calibrador";
      resumir();
    }

    function pintarOpciones() {
      const fila = actual, lista = el("calOpcionesV2");
      lista.replaceChildren();
      if(!fila)return;
      if(!opcionesCal.some(c=>!c.retirado))nodo("p","No hay calibradores. Agrega uno al catálogo.",lista);
      opcionesCal.forEach(({nombre,retirado}, indice) => {
        if(retirado)return;
        const renglon = nodo("div", undefined, lista);
        renglon.className="cal-opcion-catalogo";
        const etiqueta = nodo("label", undefined, renglon);
        const check = nodo("input", undefined, etiqueta);
        check.type = "checkbox";
        check.checked = fila.usados.has(indice);
        check.disabled=ocupado||incierto;
        etiqueta.append(nombre);
        check.onchange = () => {
          if(check.checked && fila.usados.size>=20){check.checked=false;mensaje="Máximo 20 calibradores por analito.";resumir();return;}
          if (check.checked) fila.usados.add(indice);
          else fila.usados.delete(indice);
          mensaje="";
          pintarEtiquetas(fila);
          colocar();
        };
        check.dataset.indiceCal=String(indice);
        const eliminar=nodo("button",undefined,renglon);
        eliminar.type="button";
        eliminar.className="cal-eliminar-catalogo";
        eliminar.disabled=ocupado||incierto;
        eliminar.title="Eliminar "+nombre+" del catálogo";
        eliminar.setAttribute("aria-label",eliminar.title);
        eliminar.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>';
        eliminar.onclick=()=>{
          if(ocupado||incierto)return;
          porRetirar=indice;pintarOpciones();
          lista.querySelector(".cal-cancelar-retiro")?.focus({preventScroll:true});
        };
        if(porRetirar===indice){
          const aviso=nodo("div",undefined,lista);
          aviso.className="cal-confirmar-retiro";
          aviso.setAttribute("role","group");
          aviso.setAttribute("aria-label","Confirmar eliminación del catálogo");
          nodo("p",`¿Eliminar «${nombre}» del catálogo? Se quitará de la lista del departamento. Los usos registrados se conservarán.`,aviso);
          const acciones=nodo("div",undefined,aviso);
          const volver=nodo("button","Cancelar",acciones);
          volver.type="button";volver.className="cal-cancelar-retiro";
          volver.onclick=()=>{porRetirar=null;pintarOpciones();lista.querySelector(`input[data-indice-cal="${indice}"]`)?.focus();};
          const aceptar=nodo("button","Eliminar",acciones);
          aceptar.type="button";aceptar.className="cal-aceptar-retiro";
          aceptar.onclick=()=>retirarCalibrador(indice);
          volver.disabled=aceptar.disabled=ocupado||incierto;
        }
      });
      nuevo.hidden = true;
      agregar.hidden = false;
      agregar.disabled=ocupado||incierto;
      texto.value = "";
      colocar();
    }

    function abrirMenu(fila) {
      if(ocupado||fila.guardado)return;
      if (actual === fila) return cerrarMenu();
      cerrarMenu(false);
      actual = fila;
      fila.boton.setAttribute("aria-expanded", "true");
      el("calNombreV2").textContent = fila.nombre;
      menu.hidden = false;
      pintarOpciones();
      menu.scrollTop = 0;
      (el("calOpcionesV2").querySelector("input") || agregar).focus({preventScroll:true});
    }

    const filas = analitosEquipo.map(({nombre,analitoId}, i) => {
      const tr = cuerpo.insertRow();
      const etiqueta = nodo("label", undefined, tr.insertCell());
      const marca = nodo("input", undefined, etiqueta);
      marca.type = "checkbox";
      etiqueta.append(nombre);
      const celda = tr.insertCell();
      const vacio = nodo("span", "Sin selección", celda);
      const caja = nodo("div", undefined, celda);
      caja.className = "cal-caja";
      const etiquetas = nodo("div", undefined, caja);
      const boton = nodo("button", undefined, caja);
      boton.type = "button";
      boton.setAttribute("aria-label", "Elegir calibradores para " + nombre);
      boton.setAttribute("aria-controls", "calMenuV2");
      boton.setAttribute("aria-expanded", "false");
      const usados = new Set();
      const guardado=usos[i];
      const fila = {nombre,analitoId,tr,marca,vacio,caja,etiquetas,boton,usados,guardado};
      marca.checked = !!guardado;
      boton.onclick = () => abrirMenu(fila);
      marca.onchange = () => {
        cerrarMenu(false);
        if (!marca.checked) usados.clear();
        mensaje="";
        presentarFila(fila);
      };
      return fila;
    });

    function presentarFila(fila) {
      if(fila.guardado)fila.marca.checked=true;
      fila.marca.disabled=ocupado||!!fila.guardado;
      fila.boton.disabled=ocupado||!!fila.guardado;
      fila.caja.hidden = !fila.marca.checked;
      fila.vacio.hidden = fila.marca.checked;
      pintarEtiquetas(fila);
    }

    function filtrar() {
      cerrarMenu(false);
      const clave = normal(buscar.value);
      for (const f of filas) f.tr.hidden = !normal(f.nombre).includes(clave);
      el("calVacioV2").hidden = filas.some(f => !f.tr.hidden);
    }

    function bloquearModal(valor){
      ocupado=valor;
      buscar.disabled=cancelar.disabled=agregar.disabled=texto.disabled=el("calIncluirV2").disabled=el("calListoV2").disabled=valor;
      filas.forEach(presentarFila);
      el("calOpcionesV2").querySelectorAll("input,button").forEach(n=>n.disabled=valor||incierto);
      if(incierto)agregar.disabled=texto.disabled=el("calIncluirV2").disabled=true;
      resumir();
    }

    function incorporarCalibrador(c){
      if(!/^[a-f0-9]{24}$/i.test(idCal(c))||typeof c?.nombre!=="string"||!c.nombre.trim()||c.activo!==true)throw new Error("Respuesta inválida del catálogo.");
      const opcion={id:idCal(c),nombre:c.nombre};
      const indice=opcionesCal.findIndex(x=>x.id===opcion.id);
      if(indice<0)return opcionesCal.push(opcion)-1;
      opcionesCal[indice]=opcion;
      return indice;
    }

    async function retirarCalibrador(indice){
      if(ocupado||incierto||!actual||porRetirar!==indice||opcionesCal[indice]?.retirado)return;
      const opcion=opcionesCal[indice], fila=actual;
      let retirado=false;
      mensaje="Retirando calibrador del catálogo…";bloquearModal(true);
      try{
        const d=await apiCaptura(`${apiCal}/calibradores/${encodeURIComponent(opcion.id)}/estado`,"PATCH",{departamentoId,activo:false});
        if(idCal(d.calibrador)!==opcion.id||d.calibrador?.activo!==false)throw new Error("Respuesta inválida del catálogo.");
        retirado=true;
      }catch(e){
        // Comprobar el estado sin repetir una escritura de resultado incierto.
        try{
          const d=await apiCaptura(`${apiCal}/calibradores/${departamentoId}`);
          if(!Array.isArray(d.calibradores)||d.calibradores.some(c=>!/^([a-f0-9]{24})$/i.test(idCal(c))||c.activo!==true))throw new Error("Catálogo inválido.");
          retirado=!d.calibradores.some(c=>idCal(c)===opcion.id);
          if(!retirado)mensaje=e.message+" El calibrador sigue disponible.";
        }catch{incierto=true;mensaje="No se pudo comprobar el retiro.";}
      }finally{
        if(!sesion.signal.aborted){
          if(retirado){
            opcion.retirado=true;
            // Conservar índices estables y usos históricos; quitar solo selecciones pendientes.
            filas.filter(f=>!f.guardado).forEach(f=>f.usados.delete(indice));
            mensaje="Calibrador eliminado del catálogo. Usos registrados conservados.";
          }
          porRetirar=null;
          bloquearModal(false);
          if(actual===fila){
            pintarOpciones();
            (el("calOpcionesV2").querySelector("input:not(:disabled)")||(!agregar.disabled?agregar:el("calListoV2"))).focus({preventScroll:true});
          }
        }
      }
    }

    async function incluir() {
      if(ocupado||incierto||!actual)return;
      const nombre=texto.value.trim(), fila=actual;
      if(nombre.length<2||nombre.length>150){mensaje="Introduce un nombre de 2 a 150 caracteres.";resumir();return texto.focus();}
      if(fila.usados.size>=20){mensaje="Máximo 20 calibradores por analito.";return resumir();}
      let indice = opcionesCal.findIndex(x => !x.retirado && normal(x.nombre) === normal(nombre));
      if (indice < 0) {
        mensaje="Guardando calibrador en el catálogo…";bloquearModal(true);
        try{
          const d=await apiCaptura(`${apiCal}/calibradores`,"POST",{departamentoId,nombre});
          const c=d.calibrador;
          indice=incorporarCalibrador(c);
        }catch(e){
          // recuperar el catalogo si la respuesta de creacion fue incierta
          try{
            const d=await apiCaptura(`${apiCal}/calibradores/${departamentoId}`);
            const c=d.calibradores?.find(x=>normal(x.nombre)===normal(nombre));
            if(c)indice=incorporarCalibrador(c);
          }catch{}
          if(indice<0){mensaje=e.message+" Consulta el catálogo antes de repetir.";return;}
        }finally{bloquearModal(false);}
      }
      mensaje="";
      fila.usados.add(indice);
      pintarEtiquetas(fila);
      if(actual===fila){
        pintarOpciones();
        el("calOpcionesV2").querySelector(`input[data-indice-cal="${indice}"]`)?.focus();
      }
    }

    async function guardarUsos(){
      if(ocupado||incierto||confirmar.disabled)return;
      const seleccion=filas.filter(f=>f.marca.checked&&!f.guardado);
      if(!seleccion.length||seleccion.some(f=>!f.usados.size||f.usados.size>20))return;
      cerrarMenu(false);
      let guardados=0, error="";
      mensaje="Registrando usos de calibrador…";bloquearModal(true);
      try{
        for(const f of seleccion){
          const calibradorIds=[...f.usados].map(i=>opcionesCal[i].id);
          try{
            const d=await apiCaptura(`${apiCal}/${j._id}/usos-calibrador`,"POST",{departamentoId,analitoId:f.analitoId,equipoId,fechaUso,calibradorIds});
            if(!d.uso?._id)throw new Error("Respuesta de registro inválida.");
            f.guardado=d.uso;guardados++;
          }catch(e){
            // consultar antes de permitir repetir un registro con resultado incierto
            try{
              f.guardado=await consultarUsoCalibrador(j,departamentoId,equipoId,f.analitoId,fechaUso);
              if(f.guardado){
                const ids=new Set((f.guardado.calibradores||[]).map(c=>idCal(c.calibradorId)));
                if(ids.size===calibradorIds.length && calibradorIds.every(id=>ids.has(id))){guardados++;presentarFila(f);continue;}
                error=`${f.nombre}: existe un uso con una selección distinta. Se muestra el uso guardado.`;
              }else error=`${f.nombre}: ${e.message}`;
            }catch{incierto=true;error=`${f.nombre}: resultado incierto. Cierra y recupera la jornada antes de repetir.`;}
            break;
          }
          presentarFila(f);
        }
      }finally{
        mensaje=error?`${guardados} uso(s) confirmado(s). ${error}`:`✓ ${guardados} uso(s) de calibrador registrado(s) correctamente.`;
        bloquearModal(false);
      }
    }

    escuchar(buscar, "input", filtrar);
    escuchar(el("calListoV2"), "click", () => cerrarMenu());
    escuchar(agregar, "click", () => {
      if(ocupado||incierto)return;
      porRetirar=null;pintarOpciones();
      agregar.hidden = true;
      nuevo.hidden = false;
      colocar();
      texto.focus();
    });
    escuchar(el("calIncluirV2"), "click", incluir);
    escuchar(confirmar,"click",guardarUsos);
    escuchar(texto, "keydown", e => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        incluir();
      }
    });
    escuchar(vista, "pointerdown", e => {
      if (actual && !ocupado && !menu.contains(e.target) && !actual.caja.contains(e.target)) cerrarMenu(false);
    });
    escuchar(vista, "focusin", e => {
      if (actual && !ocupado && !menu.contains(e.target) && !actual.caja.contains(e.target)) cerrarMenu(false);
    });
    escuchar(vista, "scroll", colocar);
    escuchar(window, "resize", colocar);
    escuchar(vista, "cancel", e => {
      if(ocupado){e.preventDefault();return;}
      if (actual) {
        e.preventDefault();
        cerrarMenu();
      }
    });
    escuchar(cancelar, "click", () => {if(!ocupado)vista.close();});
    escuchar(vista, "close", () => {
      sesion.abort();
      cerrarMenu(false);
      cuerpo.replaceChildren();
      el("calOpcionesV2").replaceChildren();
      buscar.value = texto.value = "";
      confirmar.disabled=true;
      for (const id of ["calNombreV2","calDepartamentoV2","calEquipoV2","calFechaV2","calEstadoV2","calCuentaV2"]) el(id).replaceChildren();
    });
    filas.forEach(presentarFila);
    filtrar();
    vista.showModal();
    vista.scrollTop = 0;
  }
  el("abrirCalibracionV2").addEventListener("click", async () => {
    if (!dialogo.open || !capturaReal || guardandoCapturaReal || consultandoCalibracion) return;
    const contexto=capturaReal, {a, departamento, j}=contexto;
    const equipoId=equipoCal(a), departamentoId=departamento.id, fechaUso=String(j.fechaRegistro).slice(0,10);
    const analitosEquipo=j.analitos.filter(f=>equipoCal(f)===equipoId && analitos.some(x=>x.id===idCal(f.analitoId)&&x.activo)).map(f=>({nombre:f.nombre,analitoId:idCal(f.analitoId)}));
    const boton=el("abrirCalibracionV2"), error=el("errorCapturaV2");
    if(!equipoId||!analitosEquipo.length||j.estado!=="abierto"){error.textContent="No hay analitos activos disponibles en este equipo y jornada.";return;}
    consultandoCalibracion=true;boton.disabled=true;error.textContent="";
    try{
      const d=await apiCaptura(`${apiCal}/calibradores/${departamentoId}`);
      if(!Array.isArray(d.calibradores))throw new Error("Respuesta inválida del catálogo de calibradores.");
      const usos=[];
      // limitar solicitudes simultaneas durante la consulta inicial
      for(let i=0;i<analitosEquipo.length;i+=4){
        usos.push(...await Promise.all(analitosEquipo.slice(i,i+4).map(f=>consultarUsoCalibrador(j,departamentoId,equipoId,f.analitoId,fechaUso))));
        if(capturaReal!==contexto||!dialogo.open||guardandoCapturaReal)return;
      }
      if(capturaReal!==contexto||!dialogo.open||guardandoCapturaReal)return;
      mostrarCalibracion({departamento:departamento.nombre,equipo:a.equipo.nombre,fecha:el("fechaV2").textContent,j,departamentoId,equipoId,fechaUso,analitosEquipo,catalogo:d.calibradores,usos});
    }catch(e){if(capturaReal===contexto&&dialogo.open)error.textContent=e.message;}
    finally{consultandoCalibracion=false;boton.disabled=guardandoCapturaReal;}
  });
  dialogo.addEventListener("close", () => {
    if (el("calibracionV2").open) el("calibracionV2").close();
  });
  function bloquear(valor){
    guardandoCapturaReal=valor;
    const editable=capturaReal?.j.estado==="abierto"&&calendarioPrueba.value>=fechaRealPrueba&&analitos.some(x=>x.id===claveFilaTabla(capturaReal.a)&&x.activo);
    botonGuardar.disabled=valor||!listoCaptura||!editable;
    botonGuardar.hidden=!editable;
    nivelSelect.disabled=valor||!listoCaptura;
    for(const n of formulario.querySelectorAll("input, button, select")){
      if(n===botonGuardar||n===nivelSelect)continue;
      const salida=["cerrarCapturaV2","cancelarCapturaV2","verRegistroCapturaV2","abrirCalibracionV2"].includes(n.id);
      n.disabled=valor||(!listoCaptura&&!salida)||(!editable&&!salida&&!n.dataset.nivel);
    }
    for(const b of el("pestanasNivelV2").children)b.disabled=valor||!listoCaptura;
    el("abrirCalibracionV2").disabled=valor||consultandoCalibracion||!editable;
    el("finalizarMaterialV2").disabled=valor||!listoCaptura||!editable||(capturaReal?.a.estado==="registrado"&&!capturaReal.a.nivelesCapturados?.some(n=>n.nivelControl===nivelVisible))||!Object.keys(tipos).some(t=>anteriores.get(nivelVisible)?.materiales?.[t]&&!anteriores.get(nivelVisible).finalizados.includes(t));
  }
  async function abrirCaptura(a,departamento,j) {
    const turno=++turnoCaptura,fila=tablaJornadaV2?.filas.get(claveFilaTabla(a));
    capturaReal={a,departamento,j,fila};borradores.clear();anteriores.clear();nivelVisible="";listoCaptura=false;
    if(fila){fila.editando=true;++fila.turnoMateriales;}
    nivelSelect.replaceChildren(...a.nivelesControl.map(n=>new Option(`${n.nivelControl} - ${n.tipoNivel.toUpperCase()}`,n.nivelControl)));
    el("pestanasNivelV2").replaceChildren(...Array.from(nivelSelect.options,o=>{const b=document.createElement("button");b.type="button";b.dataset.nivel=o.value;b.textContent=o.textContent;b.onclick=()=>{if(!listoCaptura||guardandoCapturaReal)return;guardarBorrador();nivelSelect.value=o.value;mostrarNivel();bloquear(false);};return b;}));
    el("parametrosDianaV2").replaceChildren();el("errorCapturaV2").textContent="";el("avisoLoteV2").textContent="Recuperando materiales…";
    el("tituloCapturaV2").textContent=`Captura — ${a.nombre}`;el("contextoCapturaV2").textContent=`${nombreU(departamento.u)} · ${departamento.nombre} · ${a.equipo.nombre} · ${el("fechaV2").textContent}`;
    const ver=el("verRegistroCapturaV2");ver.hidden=a.estado!=="registrado";ver.onclick=()=>{if(!confirmarSalidaTabla())return;dialogo.close();tablaJornadaV2=null;historialV2.abrir(a,departamento,j);};
    dialogo.showModal();bloquear(false);
    try{
      const datos=(j.estado!=="abierto"||calendarioPrueba.value<fechaRealPrueba)&&a.estado==="registrado"?{niveles:a.nivelesControl.map(n=>({nivelControl:n.nivelControl,materiales:a.materialesPorNivel?.find(m=>m.control.nivelControl===n.nivelControl)||null,finalizados:[],cantidadDiaria:a.nivelesCapturados?.find(m=>m.nivelControl===n.nivelControl)?.cantidadMediciones??null}))}:await apiCaptura(`/api/control/jornadas/${j._id}/materiales/${a.analitoId}`);
      if(turno!==turnoCaptura||!dialogo.open)return;
      for(const n of datos.niveles)anteriores.set(n.nivelControl,n);
      capturaReal.revision=datos.revisionActual??null;
      const preparados=borradoresDesdePreparacionTabla(a,datos);
      for(const [n,b] of preparados)borradores.set(n,structuredClone(b));
      listoCaptura=true;mostrarNivel();bloquear(false);
    }catch(e){if(turno===turnoCaptura){el("errorCapturaV2").textContent=e.message;el("avisoLoteV2").textContent="No se pudieron recuperar los materiales.";}}
  }
  for(const id of ["cancelarCapturaV2","cerrarCapturaV2"])el(id).addEventListener("click",()=>{if(!guardandoCapturaReal)dialogo.close();});
  dialogo.addEventListener("cancel",e=>{if(guardandoCapturaReal)e.preventDefault();});
  el("noFinalizarV2").addEventListener("click",()=>{pendiente=null;confirmacion.close();});
  confirmacion.addEventListener("cancel",e=>{if(guardandoCapturaReal)e.preventDefault();else pendiente=null;});
  el("siFinalizarV2").addEventListener("click",async()=>{
    if(!pendiente||guardandoCapturaReal)return;const p=pendiente;pendiente=null;const {a,j,fila}=capturaReal;
    if(p.tipo==="lote"&&fila?.a.estado==="pendiente"&&[...fila.valores.values()].some(v=>v.trim()!=="")&&!window.confirm("Finalizar el lote descarta las mediciones aún no guardadas de este analito. ¿Continuar?")){confirmacion.close();return;}
    bloquear(true);el("siFinalizarV2").disabled=true;el("noFinalizarV2").disabled=true;
    try{await apiCaptura(`/api/control/jornadas/${j._id}/finalizar-material`,"PATCH",{analitoId:String(a.analitoId),nivelControl:p.nivel,material:p.material,tipo:p.tipo});if(p.tipo==="lote"){anteriores.get(p.nivel).finalizados.push(p.material);borradores.get(p.nivel).materiales[p.material]=inicial(p.nivel).materiales[p.material];const fila=capturaReal.fila;if(fila&&fila.a.estado==="pendiente"){fila.preparacion=null;fila.borradores=null;fila.valores.clear();renderMedicionesTabla(fila);}}mostrarNivel();el("avisoLoteV2").textContent=p.tipo==="lote"?"Lote finalizado. Introduce su sustitución.":"Vial finalizado. Se conservan los materiales.";}catch(e){el("errorCapturaV2").textContent=e.message+" Si el resultado es incierto, cierra y recupera la jornada antes de repetir.";listoCaptura=false;if(capturaReal.fila?.a.estado==="pendiente"){capturaReal.fila.preparacion=null;renderMedicionesTabla(capturaReal.fila);}}finally{confirmacion.close();el("siFinalizarV2").disabled=false;el("noFinalizarV2").disabled=false;bloquear(false);}
  });
  formulario.noValidate=true;
  formulario.addEventListener("submit",async e=>{
    e.preventDefault();if(!listoCaptura||guardandoCapturaReal||capturaReal.j.estado!=="abierto")return;
    guardarBorrador();const error=el("errorCapturaV2");error.textContent="";
    try{
      const {a,j,fila}=capturaReal;if(!fila||tablaJornadaV2?.j!==j)throw new Error("Recupera la jornada.");
      const recuperados=[...anteriores.values()];
      const nueva=construirMaterialesTabla(a,borradores,String(j.fechaRegistro).slice(0,10),recuperados);
      const cambio=fila.a.estado==="pendiente"&&firmaPreparacionTabla(nueva)!==firmaPreparacionTabla(fila.preparacion);
      if(cambio&&[...fila.valores.values()].some(v=>v.trim()!=="")&&!window.confirm("Cambiar materiales descarta las mediciones aún no guardadas de este analito. ¿Continuar?"))return;
      bloquear(true);
      const estado=await apiCaptura("/api/sistema/estado");comprobarEstadoCCI(estado,true);
      const d=await apiCaptura(`/api/control/jornadas/${j._id}/preparar-materiales`,"PATCH",{analitoId:claveFilaTabla(a),revision:capturaReal.revision??null,...nueva});
      if(typeof d.preparacion?.revision!=="string")throw new Error("El servidor no confirmó la preparación. Recupera antes de repetir.");
      fila.revision=d.preparacion.revision;
      if(fila.a.estado==="pendiente"){
        if(cambio)fila.valores.clear();
        fila.preparacion=nueva;fila.recuperados=structuredClone(recuperados);
        fila.borradores=new Map([...borradores].map(([n,b])=>[n,structuredClone(b)]));
        renderMedicionesTabla(fila);
      }
      dialogo.close();el("mensajeV2").textContent="Materiales guardados. Las corridas ya registradas no se modificaron.";
    }catch(e){
      error.textContent=e.message;
      if(guardandoCapturaReal){listoCaptura=false;if(capturaReal.fila?.a.estado==="pendiente"){capturaReal.fila.preparacion=null;renderMedicionesTabla(capturaReal.fila);}error.textContent+=" Cierra y vuelve a abrir Capturar para recuperar.";}
    }finally{bloquear(false);actualizarAccionesTabla();}
  });
  dialogo.addEventListener("close",()=>{if(capturaReal?.fila)capturaReal.fila.editando=false;actualizarAccionesTabla();});
  function nodo(tag,texto,padre){const n=document.createElement(tag);if(texto!==undefined)n.textContent=texto;if(padre)padre.append(n);return n;}

  // historial de la jornada y del ciclo mediante consultas autenticadas
  function configurarHistorial(){
    const panel=el("historialPanelV2"), consulta=el("histConsultaV2"), detalle=el("histDetalleV2");
    const hu=el("histUV2"), hd=el("histDV2"), ha=el("histAV2");
    const fecha=el("histFechaRealV2"), desde=el("histDesdeV2"), hasta=el("histHastaV2");
    const resultados=el("histResultadosV2"), aviso=el("histAvisoV2"), buscar=el("histConsultarV2");
    const secciones=["Resumen","Controles","Mediciones","Gráficas","Westgard","Grubbs"];
    const api="/api/control/jornadas";
    let rango=false, turno=0, operacionGrubbs=false, origen=null;
    const hoy=()=>{
      const partes=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
      const d=Object.fromEntries(partes.map(p=>[p.type,p.value]));
      return [d.year,d.month,d.day].join("-");
    };
    fecha.value=desde.value=hasta.value=hoy();
    const dia=v=>String(v||"").slice(0,10);
    const fechaTexto=v=>/^\d{4}-\d\d-\d\d$/.test(dia(v))?dia(v).split("-").reverse().join("/"):"—";
    const larga=v=>new Date(dia(v)+"T12:00:00Z").toLocaleDateString("es-MX",{dateStyle:"long",timeZone:"UTC"});
    const mostrar=v=>v==null||v===""?"—":typeof v==="boolean"?(v?"Sí":"No"):typeof v==="number"?String(Number(v.toPrecision(8))):String(v);
    const conUnidad=(v,u)=>v==null?"—":mostrar(v)+(u?" "+u:"");
    const conZ=v=>(v>0?"+":"")+mostrar(v);
    const cantidad=(n,singular,plural=singular+"s")=>mostrar(n)+" "+(n===1?singular:plural);
    const equipo=v=>typeof v==="string"?v:v?.nombre||"—";
    const etiquetas={valida:"Válida",excluida:"Excluida",pendiente_revision:"Pendiente de revisión",requiere_reemplazo:"Requiere reemplazo",
      dentro_rango:"Dentro de rango",fuera_rango:"Fuera de rango",dentro_del_rango:"Dentro de rango",fuera_del_rango:"Fuera de rango",
      rechazo:"Corrida rechazada",rechazada:"Corrida rechazada",rechazado:"Corrida rechazada",sin_alertas:"Sin alertas",advertencia:"Advertencia"};
    function etiqueta(v){
      if(!v)return "—";
      const s=String(v).replaceAll("_"," ");
      return etiquetas[v]||s[0].toUpperCase()+s.slice(1);
    }
    const etapa=ms=>[...new Set(ms.map(m=>m.tipoMedicion).filter(Boolean))].map(etiqueta).join(" / ")||"—";
    const coincide=(a,b)=>a!=null&&b!=null&&String(a)===String(b);
    const vigentes=(ms,d)=>ms.filter(m=>coincide(m.corridaId,d.corridaId));
    const colorW=w=>/rechaz/.test(w?.estado)?"rojo":/advert/.test(w?.estado)?"ambar":w?.estado==="sin_alertas"&&w.evaluacionCompleta===true?"verde":"azul";
    const estadoW=w=>w?.estado?etiqueta(w.estado):"Westgard sin evaluar";
    const alertasW=w=>w?.totalAlertas??w?.alertas?.length;
    const deNivel=(obj,nivel)=>obj?.materialesPorNivel?.find(m=>(m.control?.nivelControl||m.nivelControl)===nivel);
    function bloque(p,clase,tag="div",txt){
      const n=nodo(tag,txt,p);
      n.className="hx-"+clase;
      return n;
    }
    function boton(p,t,accion,clase="secundario"){
      const b=bloque(p,clase,"button",t);
      b.type="button";
      b.addEventListener("click",accion);
      return b;
    }
    function segmentos(p,titulo,items,indice,accion){
      const grupo=bloque(p,"segmentos");
      grupo.setAttribute("role","group");
      grupo.setAttribute("aria-label",titulo);
      items.forEach((t,i)=>boton(grupo,t,()=>accion(i)).setAttribute("aria-pressed",String(i===indice)));
      return grupo;
    }
    function fila(p,t){
      const f=bloque(p,"fila");
      if(t)nodo("h3",t,f);
      return f;
    }
    const nota=(p,t)=>bloque(p,"nota","p",t);
    const insignia=(p,t,color="azul")=>bloque(p,"chip hx-"+color,"span",t);
    function banda(p,t,descripcion,color="azul"){
      const f=bloque(p,"banda hx-"+color), cuerpo=nodo("div",undefined,f);
      nodo("h4",t,cuerpo);
      if(descripcion)nodo("p",descripcion,cuerpo);
      return f;
    }
    function campos(p,pares){
      const grupo=bloque(p,"datos");
      for(const [k,v] of pares){
        const campo=nodo("div",undefined,grupo);
        nodo("span",k,campo);
        nodo("strong",mostrar(v),campo);
      }
    }
    function tablaHist(p,titulos,filas){
      const zona=bloque(p,"tabla"), tabla=nodo("table",undefined,zona);
      const cab=nodo("tr",undefined,nodo("thead",undefined,tabla));
      for(const t of titulos)nodo("th",t,cab).scope="col";
      const cuerpo=nodo("tbody",undefined,tabla);
      return filas.map(datos=>{
        const tr=nodo("tr",undefined,cuerpo);
        for(const v of datos){
          const td=nodo("td",undefined,tr);
          if(typeof v==="function")v(td);
          else td.textContent=mostrar(v);
        }
        return tr;
      });
    }
    function enfocar(n){
      n.tabIndex=-1;
      n.focus({preventScroll:true});
      if(panel.getBoundingClientRect().top<0)panel.scrollIntoView({block:"start"});
    }
    function reiniciar(){
      ++turno;
      ++turnoGraficasV2;
      detalle.hidden=true;
      consulta.hidden=false;
      detalle.replaceChildren();
      origen=null;
      resultados.replaceChildren();
      aviso.textContent="";
      buscar.disabled=false;
    }
    function modalidad(esRango){
      reiniciar();
      rango=esRango;
      el("histDiaV2").setAttribute("aria-pressed",String(!rango));
      el("histRangoV2").setAttribute("aria-pressed",String(rango));
      el("histDiaCajaV2").hidden=fecha.disabled=rango;
      el("histRangoCajaV2").hidden=desde.disabled=hasta.disabled=!rango;
    }
    function seleccionarAnalito(nombre){
      const nombres=new Set(analitos.filter(a=>a.u===hu.value&&a.d===hd.value).map(a=>a.nombre));
      opciones(ha,[...nombres].map(n=>[n,n]),nombre);
      ha.disabled=!hd.value;
      reiniciar();
    }
    function seleccionarDepartamento(d,a){
      opciones(hd,opcionesD(hu.value),d);
      hd.disabled=!hu.value;
      seleccionarAnalito(a);
    }
    function abrir(a,departamento,j){
      el("registroPanelV2").hidden=el("configPanelV2").hidden=true;
      panel.hidden=false;
      el("registroNavV2").removeAttribute("aria-current");
      el("configNavV2").setAttribute("aria-pressed","false");
      el("historialNavV2").setAttribute("aria-current","page");
      opciones(hu,opcionesU(),departamento?.u||hu.value||ubicacionPrincipal.value);
      seleccionarDepartamento(departamento?.id||hd.value||selector.value,a?.nombre||ha.value);
      if(a){
        fecha.value=dia(j.fechaRegistro);
        modalidad(false);
        if(ha.value===a.nombre)void consultar(a.analitoId);
        else aviso.textContent="El analito no está disponible en el catálogo del historial.";
      }
    }
    hu.addEventListener("change",()=>seleccionarDepartamento());
    hd.addEventListener("change",()=>seleccionarAnalito());
    for(const campo of [ha,fecha,desde,hasta])campo.addEventListener("change",reiniciar);
    el("histDiaV2").addEventListener("click",()=>modalidad(false));
    el("histRangoV2").addEventListener("click",()=>modalidad(true));
    el("historialNavV2").addEventListener("click",ev=>{ev.preventDefault();if(confirmarSalidaTabla()){tablaJornadaV2=null;abrir();}});
    el("histFiltrosV2").addEventListener("submit",ev=>{ev.preventDefault();void consultar();});

    async function leer(url,permiteVacio=false){
      const r=await window.ControlCalidadAuth.fetchAutenticado(url);
      if(permiteVacio&&r.status===404)return null;
      if(!r.ok)throw new Error("No se pudo consultar el historial (HTTP "+r.status+").");
      return r.json();
    }
    function sinDatos(){
      const p=bloque(resultados,"card hx-vacio");
      bloque(p,"calendario","span").setAttribute("aria-hidden","true");
      nodo("h3",rango?"Sin registros en el periodo seleccionado":"Sin registros para el "+larga(fecha.value),p);
      nota(p,"No se encontraron mediciones de "+ha.value+" con los filtros seleccionados. Prueba con otra fecha o amplía el periodo.");
      const acciones=bloque(p,"acciones");
      boton(acciones,"Consultar por jornada",()=>{modalidad(false);fecha.focus();});
      boton(acciones,"Buscar por rango de fechas",()=>{modalidad(true);desde.focus();},"primario");
    }
    async function jornadas(lista,f,solicitud){
      const d=await leer(api+"?"+new URLSearchParams({departamentoId:hd.value,fecha:f}),true);
      if(turno!==solicitud||!d)return [];
      const filas=(d.jornada?.analitos||[]).filter(x=>x.estado==="registrado"&&lista.some(a=>coincide(a.id,x.analitoId)));
      return Promise.all(filas.map(async fila=>{
        const datos=await leer(api+"/"+encodeURIComponent(d.jornada._id)+"/historial/"+encodeURIComponent(fila.analitoId));
        const catalogo=lista.find(a=>coincide(a.id,fila.analitoId));
        const unidad=fila.unidadMedida||catalogo.unidad||"";
        return {fila,datos,catalogo,unidad,f};
      }));
    }
    async function intervalo(a,inicio,fin){
      const d=await leer(api+"/rango?"+new URLSearchParams({departamentoId:a.d,analitoId:a.id,desde:inicio,hasta:fin}));
      if(!Array.isArray(d.corridas))throw Error("Respuesta incompleta");
      return d.corridas.map(corrida=>({corrida,a}));
    }
    const fallo=e=>e.message?.startsWith("No se pudo consultar el historial (HTTP ")?e.message:"No se pudo recuperar el historial. Revisa la conexión e inténtalo de nuevo.";
    async function consultar(id){
      reiniciar();
      const lista=analitos.filter(a=>a.u===hu.value&&a.d===hd.value&&a.nombre===ha.value&&(id==null||coincide(id,a.id)));
      if(!lista.length){aviso.textContent="Selecciona ubicación, departamento y analito.";return;}
      if(rango?(!desde.value||!hasta.value||desde.value>hasta.value):!fecha.value){
        aviso.textContent=rango?"Selecciona un intervalo válido. La fecha inicial debe ser anterior o igual a la final.":"Selecciona la fecha de la jornada.";
        return;
      }
      const solicitud=turno;
      buscar.disabled=true;
      aviso.textContent="Consultando historial…";
      try{
        const registros=rango?(await Promise.all(lista.map(a=>intervalo(a,desde.value,hasta.value)))).flat():await jornadas(lista,fecha.value,solicitud);
        if(turno!==solicitud)return;
        aviso.textContent="";
        if(!registros.length)return sinDatos();
        if(rango)listarRango(registros);
        else for(const ctx of registros){
          if(!ctx.datos.controles?.length)nota(resultados,"Sin controles disponibles para "+equipo(ctx.fila.equipo)+".");
          for(const c of ctx.datos.controles||[])tarjeta(ctx,c);
        }
      }catch(e){if(turno===solicitud)aviso.textContent=fallo(e);}
      finally{if(turno===solicitud)buscar.disabled=false;}
    }
    function listarRango(registros){
      registros.sort((x,y)=>dia(y.corrida.fechaCorrida).localeCompare(dia(x.corrida.fechaCorrida)));
      const p=bloque(resultados,"card"), encabezado=fila(p,"Jornadas encontradas");
      const total=registros.reduce((n,x)=>n+x.corrida.mediciones.length,0);
      nota(encabezado,cantidad(registros.length,"corrida")+"   /   "+cantidad(total,"medición","mediciones"));
      const unidades=new Set(registros.map(x=>x.corrida.unidadMedida||x.a.unidad||""));
      const unidad=unidades.size===1?[...unidades][0]:"";
      const filas=[];
      for(const {corrida:r,a} of registros){
        const niveles=new Set([...(r.materialesPorNivel||[]).map(m=>m.control?.nivelControl),...r.mediciones.map(m=>m.nivelControl)].filter(Boolean));
        for(const nivel of niveles){
          const ms=r.mediciones.filter(m=>m.nivelControl===nivel);
          const valores=ms.map(m=>conUnidad(m.valor,unidad?"":r.unidadMedida||a.unidad)+(m.estado&&m.estado!=="valida"?" ("+etiqueta(m.estado)+")":"")).join("  /  ");
          const tipo=etapa(ms);
          const fase=tipo==="—"?etiqueta(r.etapa||r.tipoMedicion):tipo;
          const inicial=fase==="Inicial";
          filas.push([fechaTexto(r.fechaCorrida),equipo(r.equipo),nivel,fase,valores,td=>{
            boton(td,inicial?"Ver mediciones":"Ver jornada",ev=>abrirRango(a,r,nivel,inicial,ev.currentTarget),"enlace");
          }]);
        }
      }
      const tr=tablaHist(p,["Fecha","Equipo","Nivel","Etapa","Resultados"+(unidad?" ("+unidad+")":""),"Acción"],filas);
      if(tr.length)tr[0].className="hx-actual";
      nota(p,"El detalle de cada jornada incluye los lotes asociados a la corrida.");
    }
    async function abrirRango(a,r,nivel,inicial,b){
      const solicitud=++turno;
      aviso.textContent="Consultando jornada…";
      try{
        const [ctx]=await jornadas([a],dia(r.fechaCorrida),solicitud);
        if(turno!==solicitud)return;
        const c=ctx?.datos.controles?.find(c=>c.nivel===nivel);
        if(!c||(r.corridaId&&!coincide(r.corridaId,ctx.datos.corridaId))){
          aviso.textContent="No se encontró el detalle de esta corrida para el nivel seleccionado.";
          return;
        }
        aviso.textContent="";
        ctx.corrida=r;
        origen=b;
        abrirDetalle(ctx,c,inicial?2:0,inicial?"seleccionada":"");
      }catch(e){if(turno===solicitud)aviso.textContent=fallo(e);}
    }

    function tarjeta(ctx,c){
      const {datos,fila:f,unidad:u}=ctx, w=datos.westgard;
      const ms=vigentes(c.mediciones,datos), d=ms.find(m=>m.evaluacionDiana)?.evaluacionDiana;
      const p=bloque(resultados,"card hx-jornada");
      insignia(fila(p,"Jornada del "+larga(ctx.f)),estadoW(w),colorW(w));
      const cab=fila(p), titulo=nodo("div",undefined,cab);
      nodo("h3",f.nombre,titulo);
      nota(titulo,[equipo(f.equipo),c.nivel,etapa(ms)].join("    /    "));
      const ver=i=>ev=>{origen=ev.currentTarget;abrirDetalle(ctx,c,i);};
      boton(cab,"Ver jornada",ver(0),"primario");
      const medidas=ms.map((m,i)=>["Medición "+(m.numeroMedicion||i+1),conUnidad(m.valor,u)]);
      campos(p,[...medidas,["Intervalo DIANA",d?.minimo!=null&&d.maximo!=null?mostrar(d.minimo)+" – "+conUnidad(d.maximo,u):"—"],
        ["Alertas de Westgard",alertasW(w)==null?"Sin dato":cantidad(alertasW(w),"alerta")]]);
      const botones=bloque(p,"acciones");
      for(const i of [3,4,5])boton(botones,i===3?"Ver gráficas":"Ver "+secciones[i],ver(i));
    }
    function abrirDetalle(ctx,c,indice=0,sub=""){
      ++turnoGraficasV2;
      consulta.hidden=true;
      detalle.hidden=false;
      detalle.replaceChildren();
      const {datos,fila:f,unidad:u}=ctx, w=datos.westgard;
      const ms=[...c.mediciones].sort((a,b)=>dia(a.fecha).localeCompare(dia(b.fecha))||((a.numeroMedicion||0)-(b.numeroMedicion||0)));
      const actuales=vigentes(ms,datos), iniciales=ms.filter(m=>m.tipoMedicion==="inicial"), seguimiento=ms.filter(m=>m.tipoMedicion==="seguimiento");
      const validas=iniciales.filter(m=>m.estado==="valida");
      const dias=new Set(validas.map(m=>dia(m.fecha)).filter(Boolean)).size;
      const requeridas=c.analisis?.find(a=>a.medicionesRequeridas)?.medicionesRequeridas||([1,2].includes(f.medicionesPorNivel)?20*f.medicionesPorNivel:null);
      const progreso=validas.length+(requeridas?"/"+requeridas:"");
      const d=actuales.find(m=>m.evaluacionDiana)?.evaluacionDiana;
      const objetivo=actuales.find(m=>m.parametrosUtilizados)?.parametrosUtilizados;
      const ir=(i,s)=>abrirDetalle(ctx,c,i,s);
      const cab=fila(detalle), nombre=nodo("div",undefined,cab);
      const h=nodo("h2",f.nombre,nombre);
      nota(nombre,[fechaTexto(ctx.f),equipo(f.equipo),c.nivel,"Lote "+mostrar(c.lote)].join("    /    "));
      const controles=bloque(cab,"acciones");
      if(datos.controles.length>1){
        const niveles=nodo("select",undefined,controles);
        niveles.setAttribute("aria-label","Nivel de control");
        datos.controles.forEach((n,i)=>niveles.add(new Option(n.nivel,String(i))));
        niveles.value=String(datos.controles.indexOf(c));
        niveles.addEventListener("change",()=>abrirDetalle(ctx,datos.controles[Number(niveles.value)],indice));
      }
      boton(controles,"Cambiar consulta",()=>{
        ++turnoGraficasV2;
        detalle.replaceChildren();
        detalle.hidden=true;
        consulta.hidden=false;
        (origen?.isConnected?origen:buscar).focus();
      });
      segmentos(detalle,"Detalle de la jornada",secciones,indice,i=>ir(i));
      const p=bloque(detalle,indice===3?"graficas":"card");
      const estadoDiana=actuales.map(m=>etiqueta(m.evaluacionDiana?.estado));
      const lecturas=actuales.map(m=>conUnidad(m.valor,u)).join(" y ");
      const textoDiana=lecturas?lecturas+" · DIANA · "+[...new Set(estadoDiana)].join(" / "):"Sin mediciones vinculadas a la corrida.";
      const trazas=iniciales.filter(m=>m.estado==="excluida"||m.reemplazaMedicionId||m.investigacion?.fechaRevision);
      const numero=m=>m.numeroMedicion||ms.filter(x=>dia(x.fecha)===dia(m.fecha)&&coincide(x.corridaId,m.corridaId)).indexOf(m)+1||"—";
      function verTrazas(zona){
        if(trazas.length)boton(zona,"Ver trazabilidad",()=>ir(5,"trazas"));
      }
      function resumenNivel(){
        insignia(fila(p,"Resumen de control de calidad"),etapa(actuales));
        campos(p,[["Equipo",equipo(f.equipo)],["N.º de serie",f.equipo?.numeroSerie],["Modelo",f.equipo?.modelo],["Marca",f.equipo?.marca]]);
        const primera=banda(p,"Recopilación inicial",progreso+" mediciones válidas en "+cantidad(dias,"día")+".",requeridas&&validas.length>=requeridas?"verde":"azul");
        boton(primera,"Ver mediciones",()=>ir(2));
        boton(banda(p,etapa(actuales),textoDiana),"Ver gráficas",()=>ir(3));
        const mensaje=alertasW(w)==null?"Consulta la evaluación disponible para esta corrida.":cantidad(alertasW(w),"alerta")+" en la corrida.";
        boton(banda(p,"Westgard · "+estadoW(w),mensaje+(w?.evaluacionCompleta===false?" La evaluación está incompleta.":""),colorW(w)),"Ver alertas",()=>ir(4));
      }
      async function parametros(){
        insignia(fila(p,"Parámetros del "+c.nivel),progreso+" iniciales válidas",requeridas&&validas.length>=requeridas?"verde":"azul");
        campos(p,[["Lote de control",c.lote],["Caducidad del control",fechaTexto(d?.fechaCaducidad)],["Unidad de medida",u]]);
        const par=bloque(p,"par");
        for(const [titulo,pares] of [
          ["Intervalo DIANA",[["Mínimo",d?.minimo],["Media",d?.media],["Máximo",d?.maximo],["DE DIANA",d?.desviacionEstandarDiana??"Sin dato"]]],
          ["Parámetros propios",[["Media objetivo",objetivo?.media],["DE objetivo",objetivo?.desviacionEstandar],["Mediciones por día",f.medicionesPorNivel],["Mediciones de seguimiento",seguimiento.length]]]
        ]){
          const lado=nodo("div",undefined,par);
          nodo("h4",titulo,lado);
          tablaHist(lado,["Parámetro","Valor"],pares);
        }
        const lotes=nota(p,"Consultando lotes…");
        const materiales=()=>deNivel(ctx.corrida,c.nivel)||deNivel(datos,c.nivel)||deNivel(f,c.nivel);
        if(!materiales()&&!ctx.corrida){
          try{
            const rows=(await intervalo(ctx.catalogo,ctx.f,ctx.f)).filter(x=>dia(x.corrida.fechaCorrida)===ctx.f);
            if(!p.isConnected)return;
            ctx.corrida=rows.find(x=>coincide(x.corrida.corridaId||x.corrida._id,datos.corridaId))?.corrida;
            if(!ctx.corrida&&rows.length===1&&!rows[0].corrida.corridaId&&!rows[0].corrida._id)ctx.corrida=rows[0].corrida;
          }catch{lotes.textContent="No se pudieron consultar los lotes de materiales.";return;}
        }
        const m=materiales();
        lotes.textContent="Lotes de materiales      Calibrador   "+mostrar(m?.calibrador?.lote)+"      Reactivo   "+mostrar(m?.reactivo?.lote);
        if(datos.codigoReactivo||datos.tipoCorrida)nota(p,"Código de reactivo   "+mostrar(datos.codigoReactivo)+"      Tipo de corrida   "+etiqueta(datos.tipoCorrida));
      }
      function mediciones(tipo,pagina){
        p.replaceChildren();
        const barra=fila(p), lista=tipo?seguimiento:iniciales;
        segmentos(barra,"Mediciones",["Iniciales · "+iniciales.length,"Seguimiento · "+seguimiento.length],tipo,i=>mediciones(i,0));
        nota(barra,tipo?cantidad(lista.length,"medición","mediciones")+"   /   "+larga(ctx.f):progreso+" válidas   /   "+cantidad(dias,"jornada"));
        const inicio=pagina*8, visibles=lista.slice(inicio,inicio+8);
        if(!lista.length)nota(p,tipo?"Sin mediciones de seguimiento registradas.":"Sin mediciones iniciales registradas.");
        else {
          const rows=tablaHist(p,["Fecha","Medición","Valor"+(u?" ("+u+")":""),"Estado","DIANA","Z","Corrida seleccionada"],
            visibles.map(m=>[fechaTexto(m.fecha),numero(m),m.valor,etiqueta(m.estado),etiqueta(m.evaluacionDiana?.estado),conZ(m.zScore),actuales.includes(m)]));
          rows.forEach((r,i)=>{if(actuales.includes(visibles[i]))r.className="hx-actual";});
          const pie=fila(p), total=Math.ceil(lista.length/8);
          nota(pie,"Mediciones "+(inicio+1)+" a "+(inicio+visibles.length)+" de "+lista.length);
          if(total>1){
            const pags=bloque(pie,"paginas");
            for(let i=0;i<total;i++){
              if(i&&i<total-1&&Math.abs(i-pagina)>2&&total>7){
                if(i===1||i===pagina+3)nodo("span","…",pags);
                continue;
              }
              const b=boton(pags,String(i+1),()=>mediciones(tipo,i),i===pagina?"primario":"secundario");
              b.setAttribute("aria-label","Página "+(i+1));
              if(i===pagina)b.setAttribute("aria-current","page");
            }
          }
        }
        if(tipo&&actuales.some(m=>m.tipoMedicion==="seguimiento"))banda(p,estadoW(w),textoDiana,colorW(w));
        const pie=fila(p);
        nota(pie,"El ciclo incluye las mediciones posteriores a la fecha consultada, si las hay.");
        const acciones=bloque(pie,"acciones");
        if(tipo){
          boton(acciones,"Ver gráficas",()=>ir(3));
          boton(acciones,"Ver Westgard",()=>ir(4),"primario");
        }else verTrazas(acciones);
      }
      function graficas(){
        const nivel=f.controles?.find(n=>n.nivelControl===c.nivel);
        const ciclo=nivel?.cicloEstadisticoId||c.cicloEstadisticoId;
        if(!ciclo){nota(p,"No hay gráficas disponibles para este nivel.");return;}
        void mostrarGraficasCapturaV2({...f,corridaId:datos.corridaId,controles:[{nivelControl:c.nivel,loteControl:c.lote,cicloEstadisticoId:ciclo}]},p);
      }

      function westgard(){
        const tipo=sub==="inicial"?0:sub==="definitiva"||w?.estado?1:0;
        const criterios={"1-2s":"Límite de 2 DE","1-3s":"Límite de 3 DE","2-2s":"Dos resultados del mismo lado de 2 DE","R-4s":"Diferencia intracorrida","4-1s":"Cuatro resultados del mismo lado de 1 DE","7T":"Tendencia consecutiva","8x":"Desplazamiento de ocho resultados","10x":"Desplazamiento de diez resultados"};
        const todas=datos.controles.flatMap(control=>control.mediciones);
        function agrupar(alertas){
          const grupos=new Map();
          for(const a of alertas||[]){
            const clave=a.regla+"|"+a.tipo;
            if(!grupos.has(clave))grupos.set(clave,{regla:a.regla,tipo:a.tipo,eventos:[]});
            grupos.get(clave).eventos.push(a);
          }
          return [...grupos.values()].sort((a,b)=>Number(b.tipo==="rechazo")-Number(a.tipo==="rechazo"));
        }
        function evidencia(evento,conDetalle){
          return (evento.mediciones||[]).map(m=>{
            const original=todas.find(x=>coincide(x._id,m.medicionId));
            const v=m.valor??original?.valor, z=m.zScore??original?.zScore;
            const nivel=datos.controles.length>1&&m.nivelControl?m.nivelControl+" · ":"";
            return nivel+(v==null?"":conUnidad(v,conDetalle?u:""))+((conDetalle||v==null)&&z!=null?" (Z "+conZ(z)+")":"");
          }).filter(Boolean).join(" y ");
        }
        function interpretar(p,alertas){
          for(const g of agrupar(alertas)){
            const rechazo=g.tipo==="rechazo";
            const t=g.regla+"   ·   "+cantidad(g.eventos.length,g.tipo);
            const hechos=g.eventos.map(a=>evidencia(a,true)).filter(Boolean);
            const caja=banda(p,t,[criterios[g.regla]||"Consulta el criterio configurado.",...hechos].join(" · "),rechazo?"rojo":"ambar");
            const causa=["R-4s","1-3s"].includes(g.regla)?"Posible error aleatorio. ":"Posible error sistemático. ";
            nota(caja.firstElementChild,rechazo?causa+"Investiga la causa antes de liberar resultados según el procedimiento del laboratorio.":"Revisa las demás reglas y mantén los rechazos detectados. Una advertencia por sí sola no es concluyente.");
          }
        }
        if(sub==="interpretacion"){
          boton(fila(p,"Interpretación de resultados"),"Volver a la evaluación",()=>ir(4,"definitiva"));
          interpretar(p,w.alertas);
          return;
        }
        const barra=fila(p);
        segmentos(barra,"Etapa de Westgard",["Etapa inicial / historial","Evaluación definitiva"],tipo,i=>ir(4,i?"definitiva":"inicial"));
        nodo("h4","Reglas de Westgard",barra);
        if(!tipo){
          const primera=seguimiento[0], panelInicial=p;
          const completa=primera||c.analisis?.some(a=>["completo","completado","aprobado"].includes(a.estado));
          banda(p,completa?"Etapa inicial completada":"Recopilación inicial",datos.westgardInicial?.estado?"Hay una evaluación histórica de este periodo.":"En esta etapa se reúnen las mediciones para establecer los parámetros propios. Westgard se aplica en el seguimiento.");
          const periodo=iniciales.length?fechaTexto(iniciales[0].fecha)+" – "+fechaTexto(iniciales.at(-1).fecha):"—";
          campos(p,[["Periodo inicial",periodo],["Jornadas con mediciones válidas",dias+(requeridas?" de 20":"")],["Mediciones válidas",progreso]]);
          nodo("h4","Inicio del seguimiento",p);
          nota(p,primera?"El seguimiento del "+c.nivel+" inició el "+fechaTexto(primera.fecha)+" con "+cantidad(seguimiento.filter(m=>dia(m.fecha)===dia(primera.fecha)).length,"medición","mediciones")+".":"Todavía no hay mediciones de seguimiento para este nivel.");
          function resumen(destino,estado,alertas,fecha,clave){
            const n=alertas.filter(a=>a.tipo==="rechazo").length;
            banda(destino,"Evaluación histórica · "+estado,fecha+" · "+cantidad(n,"rechazo")+" y "+cantidad(alertas.filter(a=>a.tipo==="advertencia").length,"advertencia"),colorW({estado:clave}));
          }
          // conservar la evidencia anterior por nivel y las reglas combinadas
          const wi=datos.westgardInicial;
          if(wi?.estado){
            nodo("p","Evaluación histórica anterior al cambio de procedimiento. No representa una evaluación definitiva con parámetros propios.",panelInicial);
            const estados={sin_alertas:"Sin alertas",advertencia:"Advertencia",rechazo:"Rechazo",sin_referencia:"Sin referencia"};
            resumen(panelInicial,estados[wi.estado]||mostrar(wi.estado),wi.alertas||[],fechaTexto(wi.fechaEvaluacion),wi.estado);

            const actuales=datos.controles.flatMap(c=>c.mediciones).filter(m=>String(m.corridaId)===datos.corridaId);
            tablaHist(panelInicial,["Nivel","Medición","Media DIANA","DE DIANA","Z-score"],(wi.medicionesEvaluadas||[]).map(m=>[m.nivelControl,mostrar(actuales.find(a=>String(a._id)===String(m.medicionId))?.valor),mostrar(m.media),mostrar(m.desviacionEstandarDiana),mostrar(m.zScore)]));
            if(wi.alertas?.length) tablaHist(panelInicial,["Regla","Tipo","Niveles","Z-score"],wi.alertas.map(a=>[mostrar(a.regla),mostrar(a.tipo),(a.mediciones||[]).map(m=>m.nivelControl).join(", "),(a.mediciones||[]).map(m=>mostrar(m.zScore)).join(", ")]));
            for(const n of wi.evaluacionPorNivel||[]) {
              nodo("h4",n.nivelControl,panelInicial);
              const alertas=(wi.alertas||[]).filter(a=>a.mediciones?.length&&a.mediciones.every(m=>m.nivelControl===n.nivelControl&&String(m.cicloEstadisticoId)===String(n.cicloEstadisticoId)));
              const tieneReferencia=(wi.medicionesEvaluadas||[]).some(m=>m.nivelControl===n.nivelControl&&String(m.cicloEstadisticoId)===String(n.cicloEstadisticoId)&&String(m.corridaId)===datos.corridaId);
              tablaHist(panelInicial,["Regla","Criterio","Estado"],["1-2s","1-3s","2-2s","4-1s","7T","8x","10x"].map(regla=>{
                const alerta=alertas.find(a=>a.regla===regla);
                const evaluada=(n.evaluadas||[]).includes(regla)|| (tieneReferencia&&["1-2s","1-3s"].includes(regla));
                return [regla,criterios[regla],alerta?(alerta.tipo==="rechazo"?"Rechazo":"Advertencia"):evaluada?"Sin alerta":(n.pendientes||[]).includes(regla)||(wi.reglasIntracorridaPendientes||[]).includes(regla)?"Pendiente de mediciones":"Sin evidencia de evaluación"];
              }));
            }
            nodo("h4","Reglas combinadas entre niveles",panelInicial);
            const combinada=wi.evaluacionCombinada;
            tablaHist(panelInicial,["Regla","Criterio","Estado"],["2-2s","4-1s","8x","10x"].map(regla=>{
              const alerta=(wi.alertas||[]).find(a=>a.regla===regla&&new Set((a.mediciones||[]).map(m=>m.nivelControl)).size>1);
              return [regla,criterios[regla],alerta?"Rechazo":combinada?.evaluadas?.includes(regla)?"Sin alerta":combinada?.pendientes?.includes(regla)?"Pendiente de mediciones compatibles":"Sin evidencia de evaluación"];
            }));
            nodo("h4","Regla intracorrida",panelInicial);
            const r4=(wi.alertas||[]).some(a=>a.regla==="R-4s");
            const r4estado=r4?"Rechazo":wi.reglasIntracorridaPendientes?.includes("R-4s")?"Pendiente de mediciones":Array.isArray(wi.reglasIntracorridaPendientes)&&wi.medicionesEvaluadas?.length>=2?"Sin alerta":"Sin evidencia de evaluación";
            tablaHist(panelInicial,["Regla","Criterio","Estado"],[["R-4s",criterios["R-4s"],r4estado]]);
            interpretar(panelInicial,wi.alertas||[]);
            if(wi.sinReferencia?.length) nodo("p","Existen mediciones sin DE DIANA válida. No se interpretan como aprobadas.",panelInicial);
          }
          const pie=fila(p);
          boton(pie,"Ver mediciones iniciales",()=>ir(2));
          boton(pie,"Ver evaluación definitiva",()=>ir(4,"definitiva"),"primario");
          return;
        }
        if(!w?.estado){banda(p,"Westgard sin evaluar","No hay una evaluación definitiva guardada para esta corrida.");return;}
        const res=banda(p,estadoW(w),alertasW(w)==null?"Evaluación almacenada de la corrida.":cantidad(alertasW(w),"alerta")+" en la corrida"+(datos.controles.length>1?" de varios niveles.":"."),colorW(w));
        if(typeof w.evaluacionCompleta==="boolean")insignia(res,w.evaluacionCompleta?"Evaluación completa":"Evaluación incompleta",w.evaluacionCompleta?"azul":"ambar");
        const reglas=lista=>lista?.join(", ")||"—";
        campos(p,[["Reglas evaluadas",reglas(w.reglasEvaluadas)],["Reglas pendientes",reglas(w.reglasPendientes)],["Reglas detectadas",reglas(w.reglasDetectadas)]]);
        const grupos=agrupar(w.alertas);
        if(grupos.length)tablaHist(p,["Regla","Tipo","Alertas","Mediciones"+(u?" ("+u+")":"")],grupos.map(g=>[
          g.regla,td=>insignia(td,g.tipo==="rechazo"?"Rechazo":etiqueta(g.tipo),g.tipo==="rechazo"?"rojo":"ambar"),
          g.eventos.length,g.eventos.map(a=>evidencia(a,false)).filter(Boolean).join(" / ")||"—"
        ]));
        const pie=fila(p);
        nota(pie,"Evaluación guardada de la corrida. Se conserva el resultado original.");
        if(grupos.length)boton(pie,"Ver interpretación",()=>ir(4,"interpretacion"),"primario");
      }

      function trazabilidad(){
        insignia(fila(p,"Trazabilidad de revisión y reemplazo"),trazas.some(m=>m.reemplazaMedicionId)?"Reemplazo registrado":"Revisión");
        const linea=bloque(p,"linea");
        function evento(m,titulo,texto,extra,color){
          const item=bloque(linea,"evento hx-"+color);
          nodo("h4",fechaTexto(m)+"   ·   "+titulo,item);
          nodo("p",texto,item);
          if(extra)nota(item,extra);
        }
        for(const m of trazas){
          const valor=conUnidad(m.valor,u);
          if(m.reemplazaMedicionId){
            const original=iniciales.find(x=>coincide(x._id,m.reemplazaMedicionId));
            evento(m.fecha,"Medición de reemplazo",valor+"   ·   "+c.nivel,original?"Vinculada a la medición original de "+conUnidad(original.valor,u)+" del "+fechaTexto(original.fecha)+".":"Medición original no disponible en este ciclo.","verde");
          }
          if(m.estado==="excluida"||m.investigacion?.fechaRevision){
            const inv=m.investigacion, exc=m.exclusion;
            evento(m.fecha,"Medición original",valor+"   ·   Medición "+numero(m)+" del "+c.nivel,etiqueta(m.estado),m.estado==="excluida"?"rojo":"azul");
            if(inv||exc)evento(inv?.fechaRevision||exc?.fechaExclusion,"Revisión documentada",[inv?.nombreRevisor||exc?.nombreResponsable,inv?.observaciones].filter(Boolean).join("   /   ")||"Sin observaciones",exc?.motivo?"Motivo de exclusión   /   "+exc.motivo:"","ambar");
          }
        }
        boton(bloque(p,"acciones"),"Volver al resultado inicial",()=>ir(5));
      }
      function grubbs(){
        if(sub==="trazas"){trazabilidad();return;}
        const analisis=c.analisis||[];
        if(sub?.accion){accionesGrubbs(p,c,sub.accion);return;}
        if(!analisis.length){
          nodo("h3","Prueba de Grubbs",p);
          banda(p,"Recopilación inicial",progreso+" mediciones válidas. Aún no hay un análisis guardado.");
          verTrazas(bloque(p,"acciones"));
          return;
        }
        for(const a of analisis){
          const g=a.analisisGrubbs;
          const revisar=a.estado==="pendiente_revision", reemplazar=a.estado==="requiere_reemplazo";
          const color=revisar||reemplazar||g?.esAtipico?"ambar":g?.esAtipico===false?"verde":"azul";
          const conteo=mostrar(a.totalMedicionesValidas??validas.length)+"/"+mostrar(a.medicionesRequeridas??requeridas);
          insignia(fila(p,"Prueba de Grubbs"),conteo+" válidas · "+etiqueta(a.estado),color);
          if(!g)banda(p,"Sin resultado de Grubbs guardado","La evaluación todavía no está disponible.");
          else{
            const titulo=g.esAtipico===true?"Se detectó un valor atípico":g.esAtipico===false?"No se detectaron valores atípicos":"Resultado de Grubbs";
            banda(p,titulo,g.resultado||"Este resultado corresponde a las mediciones iniciales del ciclo.",color);
            const par=bloque(p,"par hx-grubbs");
            const valor=v=>conUnidad(v,u);
            tablaHist(par,["Parámetro","Resultado"],[["Número de mediciones",g.numeroMediciones],["Media",valor(g.media)],["Desviación estándar",valor(g.desviacionEstandar)],["Mínimo",valor(g.valorMinimo)],["Máximo",valor(g.valorMaximo)],["Valor sospechoso",valor(g.valorSospechoso)]]);
            tablaHist(par,["Parámetro","Resultado"],[["Distancia inferior",valor(g.distanciaInferior)],["Distancia superior",valor(g.distanciaSuperior)],["Distancia máxima",valor(g.distanciaMaxima)],["G calculado",g.estadisticoG],["G crítico",g.valorCritico],["Significancia",g.nivelSignificancia]]);
          }
          const pie=fila(p);
          if(g)nota(pie,"¿Hay algún valor atípico?     "+mostrar(g.esAtipico));
          const acciones=bloque(pie,"acciones");
          verTrazas(acciones);
          if(revisar||reemplazar)boton(acciones,revisar?"Revisar medición":"Registrar reemplazo",()=>ir(5,{accion:a}),"primario");
        }
      }
      function accionesGrubbs(caja,c,a){
        const sospechosa=a.analisisGrubbs?.medicionSospechosa;
        const pendientes=c.mediciones.filter(m=>
          m.estado==="pendiente_revision" && m.tipoMedicion==="inicial" &&
          sospechosa?.id && a._id && String(m._id)===String(sospechosa.id) &&
          sospechosa.nivelControl===c.nivel && m.valor===sospechosa.valor &&
          String(m.fecha)===String(sospechosa.fecha) &&
          (m.analisisId===undefined || String(m.analisisId)===String(a._id))
        );
        const revision=a.estado==="pendiente_revision";
        const reemplazo=a.estado==="requiere_reemplazo";
        if(!revision&&!reemplazo)return;
        insignia(fila(caja,revision?"Revisión de medición sospechosa":"Medición de reemplazo obligatoria"),etiqueta(a.estado),"ambar");
        const volver=()=>ir(5);
        if((revision&&pendientes.length!==1)||!a._id){
          nota(caja,"No se encontró una única medición pendiente vinculada. Consulta el análisis.");
          boton(caja,"Volver",volver);
          return;
        }
        const original=iniciales.find(m=>m.estado==="excluida"&&coincide(m._id,sospechosa?.id));
        if(revision){
          const m=pendientes[0];
          banda(caja,conUnidad(m.valor,u)+"   ·   "+fechaTexto(m.fecha)+"   ·   Medición "+numero(m),"Documenta la investigación antes de tomar una decisión. Si excluyes el valor, deberás registrar un reemplazo.","ambar");
        }else{
          banda(caja,mostrar(a.totalMedicionesValidas??validas.length)+" de "+mostrar(a.medicionesRequeridas??requeridas)+" mediciones válidas","La medición"+(original?" de "+conUnidad(original.valor,u):"")+" quedó excluida del cálculo. Su valor y el motivo de exclusión se conservan en el historial.","ambar");
        }
        const form=nodo("form",undefined,caja);
        const par=bloque(form,revision?"par hx-revision":"par");
        function campo(p,titulo,tipo){
          const l=nodo("label",titulo,p);
          const i=nodo(tipo==="textarea"?"textarea":"input",undefined,l);
          if(tipo!=="textarea")i.type=tipo;
          else i.rows=1;
          i.required=true;
          return i;
        }
        let decision="",obs,motivo,valor,fechaReemplazo;
        if(revision){
          const grupo=nodo("div",undefined,par);
          bloque(grupo,"label","span","Decisión");
          const botones=segmentos(grupo,"Decisión",["Conservar","Excluir"],-1,i=>{
            decision=i?"excluir":"conservar";
            [...botones.children].forEach((b,j)=>b.setAttribute("aria-pressed",String(i===j)));
            motivo.required=!!i;
            motivo.parentElement.hidden=!i;
          });
          obs=campo(par,"Observaciones de la investigación","textarea");
          motivo=campo(form,"Motivo técnico de exclusión","textarea");
          motivo.required=false;
          motivo.parentElement.hidden=true;
        }else{
          valor=campo(par,"Valor del reemplazo"+(u?" ("+u+")":""),"number");
          valor.step="any";
          fechaReemplazo=campo(par,"Fecha del reemplazo","date");
          fechaReemplazo.value=fechaReemplazo.max=hoy();
          nodo("h4","Vínculo con la medición original",form);
          nota(form,original?"El reemplazo quedará asociado a la medición "+numero(original)+" del "+fechaTexto(original.fecha)+".":"Se registrará un reemplazo para el análisis seleccionado del "+c.nivel+".");
        }
        const pie=fila(form);
        const aviso=nota(pie,"Se pedirá confirmación antes de guardar.");
        aviso.setAttribute("role","status");
        const acciones=bloque(pie,"acciones");
        boton(acciones,revision?"Cancelar":"Volver",volver);
        const guardar=bloque(acciones,"primario","button",revision?"Guardar revisión":"Registrar reemplazo");
        guardar.type="submit";
        let clave,cuerpoAnterior;
        form.addEventListener("submit",async ev=>{
          ev.preventDefault();
          if(operacionGrubbs||!caja.isConnected||panel.hidden||el("qc-contenido").hidden)return;
          if(revision&&!decision){aviso.textContent="Selecciona Conservar o Excluir.";return;}
          const body=revision?{decision,observaciones:obs.value.trim(),motivo:decision==="excluir"?motivo.value.trim():""}:{fecha:fechaReemplazo.value,valor:Number(valor.value)};
          if(revision&&(!body.observaciones||(decision==="excluir"&&!body.motivo))){aviso.textContent="Documenta la investigación y el motivo cuando corresponda.";return;}
          if(!revision&&(!valor.value||!Number.isFinite(body.valor)||!body.fecha||body.fecha>hoy()))return;
          if(!window.confirm(revision?"¿Confirmas guardar esta revisión documentada?":"¿Confirmas registrar esta medición de reemplazo?"))return;
          operacionGrubbs=true;
          guardar.disabled=true;
          try{
            const headers={"Content-Type":"application/json"};
            if(!revision){
              const serial=JSON.stringify(body);
              if(serial!==cuerpoAnterior){clave=crypto.randomUUID();cuerpoAnterior=serial;}
              headers["Idempotency-Key"]=clave;
            }
            const url=revision?"/api/control/revisar-medicion/"+encodeURIComponent(pendientes[0]._id):"/api/control/agregar-reemplazo/"+encodeURIComponent(a._id);
            const r=await window.ControlCalidadAuth.fetchAutenticado(url,{method:revision?"PATCH":"POST",headers,body:JSON.stringify(body)});
            const respuesta=await r.json();
            if(!r.ok){
              const msg=typeof respuesta.mensaje==="string"?respuesta.mensaje.replace(/\b[a-f\d]{24}\b/gi,"[dato interno]"):"No se pudo guardar (HTTP "+r.status+").";
              aviso.textContent=msg+" Consulta el historial antes de volver a intentarlo.";
              return;
            }
            if(caja.isConnected&&!panel.hidden){
              const siguiente=turno+1;
              await consultar();
              if(turno===siguiente&&!avisoPrincipal.textContent)avisoPrincipal.textContent=revision?"Revisión guardada.":"Reemplazo registrado.";
            }
          }catch{aviso.textContent="No se pudo verificar el registro. Consulta el historial antes de repetir la operación.";}
          finally{operacionGrubbs=false;guardar.disabled=false;}
        });
      }
      const avisoPrincipal=aviso;
      const seleccion=iniciales.findIndex(m=>actuales.includes(m));
      const vistas=[resumenNivel,parametros,()=>mediciones(0,sub==="seleccionada"&&seleccion>=0?Math.floor(seleccion/8):0),graficas,westgard,grubbs];
      vistas[indice]();
      enfocar(h);
    }
    return {abrir,reiniciar};
  }
  const historialV2=configurarHistorial();

  selector.addEventListener("change",()=>{if(!confirmarSalidaTabla()){if(tablaJornadaV2)selector.value=tablaJornadaV2.departamento.id;return;}presentar();});
  window.addEventListener("beforeunload",e=>{if(guardandoTablaV2||valoresSinGuardarTabla()){e.preventDefault();e.returnValue="";}});
  el("qc-salir").addEventListener("click",e=>{if(!confirmarSalidaTabla()){e.preventDefault();e.stopImmediatePropagation();}},true);
  actualizarPrincipal();
  const contenido = el("qc-contenido");
  const observar = new MutationObserver(()=>{
    if(!contenido.hidden)void cargarCatalogos();
    else {
      ++consultaJornada;++turnoCaptura;tablaJornadaV2=null;estadoCatalogos="pendiente";
      if(dialogo.open)dialogo.close();
      borradores.clear();anteriores.clear();capturaReal=null;
      el("filasV2").replaceChildren();el("guardarMedicionesTablaV2").disabled=true;el("cerrarJornadaV2").disabled=true;
      actualizarResumenJornada(null);historialV2.reiniciar();
    }
  });
  observar.observe(contenido,{attributes:true,attributeFilter:["hidden"]});
  if(!contenido.hidden) void cargarCatalogos();
})();
