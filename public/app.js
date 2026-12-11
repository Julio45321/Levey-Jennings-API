"use strict";
(() => {
  // catalogos reales de solo lectura durante la integracion
  const el = id => document.getElementById(id);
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
      const datos = await Promise.all(["ubicaciones","departamentos","equipos","analitos"].map(async nombre=>{
        const respuesta = await window.ControlCalidadAuth.fetchAutenticado(`/api/${nombre}`);
        if(!respuesta.ok) throw new Error(`No se pudo consultar ${nombre} (HTTP ${respuesta.status}).`);
        const cuerpo = await respuesta.json();
        if(!Array.isArray(cuerpo[nombre])) throw new Error(`Respuesta invalida: ${nombre}.`);
        return cuerpo[nombre];
      }));
      const [us,ds,es,as] = datos;
      const id = x=>String(x?._id ?? x ?? "");
      nombresUbicacion.clear();
      for(const u of us) nombresUbicacion.set(id(u),u.nombre);
      const deps = ds.filter(d=>nombresUbicacion.has(id(d.ubicacionId))).map(d=>({id:id(d),nombre:d.nombre,u:id(d.ubicacionId)}));
      const eq = es.map(e=>({id:id(e),nombre:e.nombre,serie:e.numeroSerie,modelo:e.modelo,marca:e.marca,u:deps.find(d=>d.id===id(e.departamentoId))?.u,d:id(e.departamentoId)})).filter(e=>e.u);
      const ans = as.map(a=>{const e=eq.find(e=>e.id===id(a.equipoId)&&e.d===id(a.departamentoId));return e?{id:id(a),nombre:a.nombre,unidad:a.unidadMedida,niveles:a.nivelesControl,mediciones:a.medicionesPorNivel,u:e.u,d:e.d,e:e.id}:null;}).filter(Boolean);
      ubicaciones.splice(0,ubicaciones.length,...nombresUbicacion.keys());
      departamentos.splice(0,departamentos.length,...deps);
      equipos.splice(0,equipos.length,...eq);
      analitos.splice(0,analitos.length,...ans);
      estadoCatalogos = "listo";
      ubicacionForm = ubicaciones.includes(preferido)?preferido:ubicaciones.includes(ubicacionForm)?ubicacionForm:ubicaciones[0];
      actualizarPrincipal();
      if(!el("configPanelV2").hidden) mostrarCatalogo();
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
  function presentar(){
    const turno = ++consultaJornada;
    const departamento = departamentos.find(d=>d.id===selector.value&&d.u===ubicacionPrincipal.value);
    const cuerpo = el("filasV2"), mensaje = el("mensajeV2");
    const cerrar = el("progresoV2").parentElement.querySelector("button");
    cerrar.disabled = true;
    cerrar.onclick = null;
    cuerpo.replaceChildren();
    el("progresoV2").textContent = "";
    el("fechaV2").textContent = "—";
    function aviso(texto){const c=cuerpo.insertRow().insertCell();c.colSpan=7;c.textContent=texto;mensaje.textContent=texto;}
    if(estadoCatalogos!=="listo" || !departamento){aviso("Selecciona una ubicación y departamento disponibles.");return;}
    const boton = document.createElement("button");
    boton.type="button";boton.textContent="Abrir o recuperar jornada";
    mensaje.replaceChildren(boton);
    boton.addEventListener("click",async()=>{
      boton.disabled=true;
      try {
        const r=await window.ControlCalidadAuth.fetchAutenticado("/api/control/jornadas/abrir",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({departamentoId:departamento.id})});
        const datos=await r.json();
        if(turno!==consultaJornada)return;
        if(!r.ok)throw new Error(datos.mensaje||`HTTP ${r.status}`);
        const j=datos.jornada;
        if(!j || String(j.departamentoId)!==departamento.id || !Array.isArray(j.analitos))throw new Error("Respuesta de jornada inválida.");
        el("fechaV2").textContent=String(j.fechaRegistro).slice(0,10).split("-").reverse().join("/");
        cuerpo.replaceChildren();
        for(const a of j.analitos){const e=a.equipo;const fila=cuerpo.insertRow();for(const v of [a.nombre,e.nombre,e.numeroSerie,e.modelo,e.marca,e.ubicacion])fila.insertCell().textContent=v;const b=document.createElement("button");b.type="button";b.disabled=j.estado!=="abierto"||a.estado!=="pendiente";b.addEventListener("click",()=>{if(turno===consultaJornada&&!b.disabled)abrirCaptura(a,departamento,j);});b.textContent=a.estado==="registrado"?"Registrado":"Capturar";fila.insertCell().append(b);}
        el("progresoV2").textContent=`Registrados: ${j.totalRegistrados}/${j.totalAnalitos}`;
        mensaje.textContent=`Jornada ${j.estado} · ID: ${j._id}`;
        cerrar.disabled = j.estado !== "abierto" || j.totalRegistrados < 1;
        cerrar.onclick = async () => {
          if (cerrar.disabled || turno !== consultaJornada || guardandoCapturaReal) return;
          cerrar.disabled = true;
          const botones = [...cuerpo.querySelectorAll("button")];
          botones.forEach(b => b.disabled = true);
          try {
            const r = await window.ControlCalidadAuth.fetchAutenticado(`/api/control/jornadas/${j._id}/cerrar`, {method:"PATCH"});
            const datos = await r.json();
            if (!r.ok) throw new Error(datos.mensaje || `HTTP ${r.status}`);
            if (String(datos.jornada?._id) !== String(j._id) || datos.jornada.estado !== "cerrado") throw new Error("Respuesta de cierre inválida.");
            if (turno !== consultaJornada) return;
            mensaje.textContent = `Jornada cerrada · ID: ${j._id}`;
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
  let catalogo="departamentos", ubicacionForm=ubicaciones[0], guardandoDepartamento=false;
  const formCat=el("catalogoFormV2"), modalU=el("ubicacionModalV2");
  function entrada(padre,nombre,titulo,tipo="input"){const l=document.createElement("label");l.textContent=titulo;const x=document.createElement(tipo);x.name=nombre;x.required=true;if(tipo==="input")x.maxLength=100;l.append(x);padre.append(l);return x;}
  function mostrarCatalogo(){
    const singular={departamentos:"departamento",equipos:"equipo",analitos:"analito"}[catalogo];
    el("catalogoTituloV2").textContent=`Registrar ${singular}`;el("catalogoGuardarV2").textContent=`Guardar ${singular}`;el("catalogoGuardarV2").disabled=guardandoDepartamento||estadoCatalogos!=="listo"||!ubicaciones.length;el("catalogoListaV2").textContent=`${catalogo[0].toUpperCase()+catalogo.slice(1)} registrados`;
    document.querySelectorAll("[data-catalogo]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.catalogo===catalogo)));
    const p=el("catalogoCamposV2");p.replaceChildren();entrada(p,"nombre",`Nombre del ${singular}`);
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
    const u=entrada(p,"u","Ubicación","select");const listaU=()=>catalogo==="departamentos"?[...opcionesU(),["__nueva","+ Agregar ubicación"]]:opcionesU();opciones(u,listaU(),ubicacionForm);
    const d=catalogo!=="departamentos"?entrada(p,"d","Departamento","select"):null;
    const e=catalogo==="analitos"?entrada(p,"e","Equipo asignado","select"):null;
    const actualizarE=()=>{if(e)opciones(e,opcionesE(u.value,d.value));};
    const actualizarD=()=>{if(d)opciones(d,opcionesD(u.value));actualizarE();};
    u.addEventListener("change",()=>{if(u.value==="__nueva"){u.value=ubicacionForm;el("ubicacionNuevaV2").value="";el("ubicacionErrorV2").textContent="";modalU.showModal();return;}ubicacionForm=u.value;actualizarD();});if(d)d.addEventListener("change",actualizarE);actualizarD();
    mostrarFiltros();
  }
  function mostrarFiltros(){const p=el("catalogoFiltrosV2");p.replaceChildren();const u=entrada(p,"filtroU","Filtrar por ubicación","select");opciones(u,opcionesU(),ubicacionForm||ubicaciones[0]);const d=catalogo!=="departamentos"?entrada(p,"filtroD","Filtrar por departamento","select"):null;function cambiar(){if(d)opciones(d,opcionesD(u.value),"","Todos los departamentos");tabla();}function tabla(){const t=el("catalogoTablaV2");t.replaceChildren();const h=t.createTHead().insertRow();const titulos=catalogo==="departamentos"?["Departamento","Ubicación"]:catalogo==="equipos"?["Equipo","No. Serie","Modelo","Marca","Departamento","Ubicación"]:["Analito","Unidad","Equipo","Departamento","Ubicación"];for(const titulo of titulos){const th=document.createElement("th");th.textContent=titulo;h.append(th);}const body=t.createTBody();const depNombre=id=>departamentos.find(x=>x.id===id)?.nombre||"";const filas=(catalogo==="departamentos"?departamentos:catalogo==="equipos"?equipos:analitos).filter(x=>x.u===u.value&&(!d?.value||x.d===d.value));for(const x of filas){const r=body.insertRow();const vs=catalogo==="departamentos"?[x.nombre,nombreU(x.u)]:catalogo==="equipos"?[x.nombre,x.serie,x.modelo,x.marca,depNombre(x.d),nombreU(x.u)]:[x.nombre,x.unidad,equipos.find(e=>e.id===x.e)?.nombre,depNombre(x.d),nombreU(x.u)];for(const v of vs)r.insertCell().textContent=v;}if(!filas.length){const c=body.insertRow().insertCell();c.colSpan=titulos.length;c.textContent="No hay registros.";}}u.addEventListener("change",cambiar);if(d)d.addEventListener("change",tabla);cambiar();}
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
      await cargarCatalogos(ubicacionId);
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
  document.querySelectorAll("[data-catalogo]").forEach(b=>b.addEventListener("click",()=>{catalogo=b.dataset.catalogo;el("catalogoMensajeV2").textContent="";mostrarCatalogo();}));
  el("catalogoCancelarV2").addEventListener("click",()=>{mostrarCatalogo();el("catalogoMensajeV2").textContent="";});
  function navegar(config){el("historialPanelV2").hidden=true;el("historialNavV2").removeAttribute("aria-current");el("configPanelV2").hidden=!config;el("registroPanelV2").hidden=config;ubicacionPrincipal.hidden=config;selector.hidden=config;el("configNavV2").setAttribute("aria-pressed",String(config));if(config){el("registroNavV2").removeAttribute("aria-current");mostrarCatalogo();}else{el("registroNavV2").setAttribute("aria-current","page");actualizarPrincipal();}}
  el("configNavV2").addEventListener("click",()=>navegar(true));el("registroNavV2").addEventListener("click",ev=>{ev.preventDefault();navegar(false);});
  ubicacionPrincipal.addEventListener("change",actualizarPrincipal);
  const dialogo = el("capturaV2");
  const formulario = el("formCapturaV2");
  function campo(padre, texto, nombre, tipo) {
    const etiqueta = document.createElement("label");
    etiqueta.textContent = texto;
    const entrada = document.createElement("input");
    entrada.name = nombre;
    entrada.type = tipo;
    entrada.required = true;
    if (tipo === "number") entrada.step = "any";
    etiqueta.append(entrada);
    padre.append(etiqueta);
  }
  // lotes ficticios para ensayar la compatibilidad, sin persistencia
  const nombres = {1:"Nivel 1 - BAJO",2:"Nivel 2 - NORMAL O PATOLÓGICO",3:"Nivel 3 - ALTO"};
  const lotesDemo = new Map([
    ["CONTROL-001", {1:{reactivo:"REACTIVO-001", valores:[97,100,107], fecha:"2027-01-29"}}],
    ["CONTROL-002", {2:{reactivo:"REACTIVO-002", valores:[190,200,210], fecha:"2027-03-31"}}],
    ["CONTROL-003", {3:{reactivo:"REACTIVO-003", valores:[285,300,315], fecha:"2027-03-31"}}]
  ]);
  let capturaReal = null;
  let lotesReales = new Map();
  let reactivosReales = [];
  async function apiCaptura(url, method="GET", body) {
    const r = await window.ControlCalidadAuth.fetchAutenticado(url,{method,...(body ? {headers:{"Content-Type":"application/json"},body:JSON.stringify(body)} : {})});
    const d = await r.json();
    if (!r.ok) throw new Error(d.mensaje || `HTTP ${r.status}`);
    return d;
  }
  let guardandoCapturaReal = false;
  let nivelesCaptura = {};
  let cantidadCaptura = 1;
  let nivelPredeterminado = "1";
  let modoCaptura = "nuevo";
  let contexto = "";
  const finalizados = new Set();
  const claveLote = (lote,nivel) => JSON.stringify([contexto,lote,nivel]);
  const nivelesDisponibles = lote => Object.keys(lotesReales.get(lote) || {});
  const confirmacion = el("confirmarLoteV2");
  const botonFinalizar = el("finalizarLoteV2");
  let pendiente = null;
  const nivelSelect = el("nivelV2");
  function registroActual() {
    return nivelesDisponibles(el("loteV2").value).includes(nivelSelect.value) ? lotesReales.get(el("loteV2").value)?.[nivelSelect.value] : undefined;
  }
  function actualizarNiveles() {
    nivelSelect.replaceChildren(new Option("Seleccionar nivel", ""));
    const disponibles = modoCaptura === "nuevo" ? Object.keys(nivelesCaptura) : nivelesDisponibles(el("loteV2").value);
    for (const n of disponibles) nivelSelect.add(new Option(nivelesCaptura[n], n));
    nivelSelect.disabled = disponibles.length === 0;
    if (modoCaptura === "nuevo") nivelSelect.value = disponibles.includes(nivelPredeterminado) ? nivelPredeterminado : disponibles[0] || "";
    if (modoCaptura === "buscar" && disponibles.length) nivelSelect.value = disponibles[0];
    mostrarNivel();
  }
  function mostrarNivel() {
    const nivel = nivelSelect.value;
    const registro = modoCaptura === "buscar" ? registroActual() : null;
    botonFinalizar.hidden = true;
    botonFinalizar.disabled = !registro;
    const panel = el("parametrosDianaV2");
    const contenedor = el("nivelesCapturaV2");
    panel.replaceChildren();
    contenedor.replaceChildren();
    el("errorCapturaV2").textContent = "";
    el("avisoLoteV2").textContent = registro ? "Parámetros DIANA recuperados para el nivel seleccionado." : "";
    if (!Object.hasOwn(nivelesCaptura,nivel) || (modoCaptura === "buscar" && !registro)) { actualizarTotal(); return; }
    const diana = document.createElement("fieldset");
    const titulo = document.createElement("legend");
    titulo.textContent = nivelesCaptura[nivel];
    diana.append(titulo);
    const referencias = document.createElement("div");
    referencias.className = "cci-diana-campos";
    for (const [texto,nombre] of [["Mínimo DIANA","min"],["Media DIANA","media"],["Máximo DIANA","max"]]) campo(referencias,texto,nombre,"number");
    diana.append(referencias);
    campo(diana,"Fecha de caducidad","fecha","date");
    panel.append(diana);
    if (registro) {
      for (const [i,nombre] of ["min","media","max","fecha"].entries()) {
        const entrada = formulario.elements.namedItem(nombre);
        entrada.value = i === 3 ? registro.fecha : registro.valores[i];
        entrada.readOnly = true;
      }
    }
    const grupo = document.createElement("fieldset");
    grupo.className = "cci-nivel-medicion";
    const leyenda = document.createElement("legend");
    leyenda.textContent = nivelesCaptura[nivel];
    grupo.append(leyenda);
    const etiqueta = document.createElement("label");
    etiqueta.textContent = "Mediciones:";
    const cantidad = document.createElement("select");
    cantidad.name = "cantidad";
    for (const n of [1,2]) cantidad.add(new Option(String(n),String(n)));
    cantidad.value = String(cantidadCaptura);
    etiqueta.append(cantidad);
    grupo.append(etiqueta);
    const campos = document.createElement("div");
    campos.className = "cci-medicion-campos";
    grupo.append(campos);
    contenedor.append(grupo);
    function mostrarMediciones() {
      campos.replaceChildren();
      for (let i=1;i<=Number(cantidad.value);i++) campo(campos,`Medición ${i}`,`m${i}`,"number");
      actualizarTotal();
    }
    cantidad.addEventListener("change",mostrarMediciones);
    mostrarMediciones();
  }
  function cambiarModo(modo) {
    modoCaptura = modo;
    el("modoNuevoV2").setAttribute("aria-pressed",String(modo === "nuevo"));
    el("modoBuscarV2").setAttribute("aria-pressed",String(modo === "buscar"));
    const reactivo = el("reactivoV2");
    reactivo.value = reactivosReales.find(r=>r.activo && String(r.fechaCaducidad).slice(0,10)>el("fechaV2").textContent.split("/").reverse().join("-"))?.codigoReactivo || "";
    reactivo.readOnly = false;
    reactivo.placeholder = modo === "buscar" ? "Asignación automática" : "Introducir código de reactivo";
    const lote = document.createElement(modo === "buscar" ? "select" : "input");
    lote.id = "loteV2";
    lote.required = true;
    if (modo === "buscar") {
      lote.add(new Option("Seleccionar lote registrado",""));
      for (const codigo of lotesReales.keys()) if (nivelesDisponibles(codigo).length) lote.add(new Option(codigo,codigo));
      lote.value = [...lotesReales.keys()][0] || "";
      lote.addEventListener("change",actualizarNiveles);
    } else {
      lote.maxLength = 100;
      lote.placeholder = "Introducir nuevo lote";
      lote.addEventListener("change",mostrarNivel);
    }
    el("loteV2").replaceWith(lote);
    actualizarNiveles();
  }
  nivelSelect.addEventListener("change",mostrarNivel);
  el("modoNuevoV2").addEventListener("click",()=>cambiarModo("nuevo"));
  el("modoBuscarV2").addEventListener("click",()=>cambiarModo("buscar"));
  async function abrirCaptura(a,departamento,j) {
    capturaReal = {a, departamento, j};
    nivelesCaptura = {...nombres, ...Object.fromEntries(a.nivelesControl.map(n=>[String(n.nivelControl).replace("Nivel ",""),`${n.nivelControl} - ${n.tipoNivel.toUpperCase()}`]))};
    nivelPredeterminado = String(a.nivelesControl[0]?.nivelControl || "Nivel 1").replace("Nivel ","");
    cantidadCaptura = a.medicionesPorNivel;
    contexto = JSON.stringify([j._id,a.analitoId]);
    el("modoBuscarV2").disabled = true;
    lotesReales = new Map(); reactivosReales = [];
    formulario.reset();
    cambiarModo("nuevo");
    el("tituloCapturaV2").textContent = `Captura de mediciones — ${a.nombre}`;
    el("contextoCapturaV2").textContent = `${nombreU(departamento.u)} · ${departamento.nombre} · ${a.equipo.nombre} · ${el("fechaV2").textContent}`;
    dialogo.showModal();
    const boton = formulario.querySelector('[type="submit"]');
    boton.disabled = true;
    try {
      const [r,d] = await Promise.all([apiCaptura(`/api/reactivos?analitoId=${encodeURIComponent(a.analitoId)}&incluirInactivos=true`),apiCaptura(`/api/control/jornadas/${j._id}/contexto/${a.analitoId}`)]);
      if (!dialogo.open || capturaReal?.a !== a) return;
      reactivosReales = r.reactivos;
      for(const x of d.controles) { if(!lotesReales.has(x.loteControl)) lotesReales.set(x.loteControl,{}); lotesReales.get(x.loteControl)[x.nivelControl.replace("Nivel ","")]={valores:[x.minimo,x.media,x.maximo],fecha:x.fechaCaducidad.slice(0,10)}; }
      el("modoBuscarV2").disabled = !lotesReales.size;
      cambiarModo(lotesReales.size ? "buscar" : "nuevo");
      boton.disabled = false;
    } catch(e) {el("errorCapturaV2").textContent=e.message+". Cierra y vuelve a abrir la captura.";}
  }
  function actualizarTotal() {
    el("totalMedicionesV2").textContent = `Total de mediciones: ${formulario.elements.namedItem("cantidad")?.value || 0}`;
  }
  el("cancelarCapturaV2").addEventListener("click",()=>dialogo.close());
  el("cerrarCapturaV2").addEventListener("click",()=>dialogo.close());
  botonFinalizar.addEventListener("click",()=>{
    if (modoCaptura !== "buscar" || !registroActual()) return;
    pendiente = {lote:el("loteV2").value,nivel:nivelSelect.value,contexto};
    el("detalleFinalizarV2").textContent = `${el("tituloCapturaV2").textContent} · ${pendiente.lote} · ${nombres[pendiente.nivel]}`;
    confirmacion.showModal();
  });
  el("noFinalizarV2").addEventListener("click",()=>{pendiente=null;confirmacion.close();});
  confirmacion.addEventListener("cancel",()=>{pendiente=null;});
  el("siFinalizarV2").addEventListener("click",()=>{
    const p = pendiente;
    pendiente = null;
    if (!p || p.contexto !== contexto || modoCaptura !== "buscar" || p.lote !== el("loteV2").value || p.nivel !== nivelSelect.value || !registroActual()) {confirmacion.close();return;}
    finalizados.add(claveLote(p.lote,p.nivel));
    confirmacion.close();
    cambiarModo("nuevo");
    nivelSelect.value = p.nivel;
    mostrarNivel();
    el("avisoLoteV2").textContent = `Lote ${p.lote} finalizado en esta simulación. Introduce los nuevos parámetros DIANA.`;
    el("loteV2").focus();
  });
  formulario.addEventListener("submit",async evento=>{
    evento.preventDefault();
    const error = el("errorCapturaV2");
    error.textContent = "";
    const nivel = nivelSelect.value;
    const lote = el("loteV2").value.trim();
    const reactivo = el("reactivoV2").value.trim();
    if (!lote || !reactivo || !Object.hasOwn(nivelesCaptura,nivel)) { error.textContent = "Selecciona un lote, código y nivel válidos."; return; }
    const datos = new FormData(formulario);
    const valores = ["min","media","max"].map(k=>datos.get(k));
    const fecha = datos.get("fecha");
    if (modoCaptura === "buscar") {
      const registro = registroActual();
      if (!registro || registro.fecha !== fecha || valores.some((v,i)=>v !== String(registro.valores[i]))) { error.textContent = "El lote, nivel y parámetros DIANA no coinciden."; return; }
    }
    const cantidad = datos.get("cantidad");
    const valido = v=>typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v));
    if (!["1","2"].includes(cantidad) || !Array.from({length:Number(cantidad)},(_,i)=>datos.get(`m${i+1}`)).every(valido)) { error.textContent = "Revisa las mediciones."; return; }
    const [min,media,max] = valores.map(Number);
    if (!valores.every(valido) || !(min < media && media < max)) { error.textContent = "El mínimo debe ser menor que la media y la media menor que el máximo."; return; }
    const partes = new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
    const parte = tipo=>partes.find(p=>p.type===tipo).value;
    if (!fecha || fecha < `${parte("year")}-${parte("month")}-${parte("day")}`) { error.textContent = "Caducidad DIANA inválida."; return; }
    if (guardandoCapturaReal || !capturaReal || formulario.querySelector('[type="submit"]').disabled) return;
    const {a,j} = capturaReal;
    guardandoCapturaReal = true;
    const boton = formulario.querySelector('[type="submit"]');
    if (boton) boton.disabled = true;
    async function api(url, method="GET", body) {
      const r = await window.ControlCalidadAuth.fetchAutenticado(url,{method,...(body ? {headers:{"Content-Type":"application/json"},body:JSON.stringify(body)} : {})});
      const d = await r.json();
      if (!r.ok) throw new Error(d.mensaje || `HTTP ${r.status}`);
      return d;
    }
    try {
      const estado = await api("/api/sistema/estado");
      if (!estado.modoPruebas || estado.baseDatos !== "cci_v2_integracion_test") throw new Error("Esta captura provisional solo admite la base de pruebas.");
      const nivelControl = `Nivel ${nivel}`;
      const solicitud = {analitoId:String(a.analitoId),codigoReactivo:reactivo,controles:[{nivelControl,loteControl:lote,cantidadMediciones:Number(cantidad),...(modoCaptura === "nuevo" ? {parametrosDiana:{nivelControl,minimo:min,media,maximo:max,fechaCaducidad:fecha}} : {})}],mediciones:Array.from({length:Number(cantidad)},(_,i)=>({nivelControl,numeroMedicion:i+1,valor:Number(datos.get(`m${i+1}`))}))};
      const resultado = await api(`/api/control/jornadas/${j._id}/capturar`,"POST",solicitud);
      dialogo.close();
      presentar();
      const mensaje = el("mensajeV2");
      mensaje.prepend(document.createTextNode(`Captura registrada. Corrida: ${resultado.corridaId}. `));
      const recuperar = mensaje.querySelector("button");
      if (recuperar) recuperar.click();
    } catch(e) { error.textContent = e.message + " Si hubo un fallo de conexión, recupera la jornada antes de repetir."; }
    finally { guardandoCapturaReal = false; if (boton) boton.disabled = false; }
  });
  // historial gráfico con catálogos compartidos y ejemplos aislados por analito
  const hu=el("histUV2"), hd=el("histDV2"), ha=el("histAV2");
  let hm="diana", hc="";
  const secciones=["Resumen de control de calidad","Conjunto de controles encontrados","Mediciones o corridas encontradas","Gráfica de Levey-Jennings","Reglas de Westgard","Prueba de Grubbs"];
  function nodo(tag,texto,padre){const n=document.createElement(tag);if(texto!==undefined)n.textContent=texto;if(padre)padre.append(n);return n;}
  function tablaHist(padre,headers,rows){const w=nodo("div",undefined,padre);w.className="tabla-contenedor";const t=nodo("table",undefined,w);t.className="cci-tabla";const r=t.createTHead().insertRow();headers.forEach(x=>nodo("th",x,r));const b=t.createTBody();rows.forEach(row=>{const r=b.insertRow();row.forEach(x=>r.insertCell().textContent=x);});}
  function cambiarHistU(){opciones(hd,opcionesD(hu.value));hd.disabled=!hu.value;cambiarHistD();}
  function cambiarHistD(){opciones(ha,[...new Set(analitos.filter(a=>a.u===hu.value&&a.d===hd.value).map(a=>a.nombre))].map(n=>[n,n]));ha.disabled=!hd.value;hc="";renderHist();}
  function graficaHist(padre,valores,limites){const ns="http://www.w3.org/2000/svg", svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox","0 0 720 260");svg.setAttribute("role","img");svg.setAttribute("aria-label","Gráfica ilustrativa de mediciones");svg.classList.add("cci-hist-grafica");padre.append(svg);const lo=Math.min(...valores,...limites.map(x=>x[0]))-1,hi=Math.max(...valores,...limites.map(x=>x[0]))+1;const y=v=>220-(v-lo)/(hi-lo)*190;const x=i=>95+i*590/Math.max(1,valores.length-1);function elem(tag,attrs,text){const n=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(text!==undefined)n.textContent=text;svg.append(n);}limites.forEach(([v,t,c])=>{elem("line",{x1:85,x2:700,y1:y(v),y2:y(v),stroke:c,"stroke-dasharray":"5 3"});elem("text",{x:80,y:y(v)+4,"text-anchor":"end","font-size":11,fill:c},t);});elem("polyline",{points:valores.map((v,i)=>`${x(i)},${y(v)}`).join(" "),fill:"none",stroke:"#1976b9","stroke-width":2});valores.forEach((v,i)=>{elem("circle",{cx:x(i),cy:y(v),r:3,fill:"#1976b9"});if(i===0||i===valores.length-1||i%5===4)elem("text",{x:x(i),y:245,"text-anchor":"middle","font-size":11,fill:"#475569"},String(i+1));});}
  function renderHist(){const lista=analitos.filter(a=>a.u===hu.value&&a.d===hd.value&&a.nombre===ha.value);el("histDetalleV2").hidden=!lista.length;el("histAvisoV2").hidden=!!lista.length;if(!lista.length)return;el("histNombreV2").textContent=ha.value;el("histContextoV2").textContent=`${hu.value} · ${departamentos.find(d=>d.id===hd.value)?.nombre}`;document.querySelectorAll("[data-histmodo]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.histmodo===hm)));const root=el("histSeccionesV2");const abiertos=[...root.querySelectorAll("details")].map(d=>d.open);root.replaceChildren();const panels=secciones.map((t,i)=>{const d=nodo("details",undefined,root);d.open=abiertos.length?abiertos[i]:i<2;nodo("summary",t,d);const p=nodo("div",undefined,d);p.className="cci-hist-cuerpo";return p;});
    const controles=[];for(const a of lista.filter(a=>a.id==="a0"||a.id==="a5")){const e=equipos.find(e=>e.id===a.e);for(const [lote,ns] of lotesDemo)for(const [nivel,r] of Object.entries(ns)){const key=JSON.stringify([JSON.stringify([a.u,a.id]),lote,nivel]);const base=r.valores[1];const offsets=[-1,1,-2,2,0,1,-1,2,-2,0,1,-1,2,-2,0,1,-1,2,-2,0];const valores=offsets.slice(0,nivel==="3"?12:20).map(v=>base+v);controles.push({key,a,e,lote,nivel,r,valores,estado:finalizados.has(key)?"Finalizado":"Activo"});}}
    if(!controles.some(c=>c.key===hc))hc=controles[0]?.key||"";const c=controles.find(c=>c.key===hc);tablaHist(panels[0],["Analito","Equipo","No. Serie","Modelo","Marca"],lista.map(a=>{const e=equipos.find(e=>e.id===a.e);return [a.nombre,e?.nombre,e?.serie,e?.modelo,e?.marca];}));nodo("p",hm==="diana"?"Evaluación por límites DIANA":"Establecimiento de parámetros propios y seguimiento",panels[0]);tablaHist(panels[1],["Equipo","Lote","Nivel","Mediciones","Estado"],controles.map(c=>[c.e.nombre,c.lote,nombres[c.nivel],c.valores.length,c.estado]));if(!c){panels.slice(1).forEach(p=>nodo("p","Sin controles de ejemplo para este analito.",p));return;}const sel=entrada(panels[1],"histControl","Consultar conjunto de control","select");opciones(sel,controles.map(c=>[c.key,`${c.e.nombre} · ${c.lote} · ${nombres[c.nivel]} · ${c.estado}`]),hc);sel.addEventListener("change",()=>{hc=sel.value;renderHist();});const [min,media,max]=c.r.valores;const n=c.valores.length;const promedio=c.valores.reduce((s,v)=>s+v,0)/n;const de=Math.sqrt(c.valores.reduce((s,v)=>s+(v-promedio)**2,0)/(n-1));nodo("p",`${c.lote} · ${nombres[c.nivel]} · ${c.estado}`,panels[2]);tablaHist(panels[2],["Fecha","Medición","Valor","Evaluación DIANA"],c.valores.map((v,i)=>[`${String(i+1).padStart(2,"0")}/11/2026`,1,v,v>=min&&v<=max?"Dentro del rango":"Fuera del rango"]));if(hm==="diana"){tablaHist(panels[0],["Mínimo","Media DIANA","Máximo","Caducidad"],[[min,media,max,c.r.fecha]]);nodo("p","Seguimiento DIANA: límites del fabricante, no desviaciones estándar.",panels[3]);graficaHist(panels[3],c.valores,[[min,`${min} Mín.`,"#b91c1c"],[media,`${media} Media`,"#334155"],[max,`${max} Máx.`,"#b91c1c"]]);nodo("p","No aplica Westgard únicamente con límites DIANA.",panels[4]);nodo("p","Grubbs corresponde a la modalidad de parámetros propios.",panels[5]);}else{nodo("p",`Progreso ilustrativo: ${n}/20 mediciones iniciales.`,panels[0]);if(n===20){tablaHist(panels[0],["Media descriptiva","DE muestral","CV (%)"],[[promedio.toFixed(4),de.toFixed(4),(de/Math.abs(promedio)*100).toFixed(4)]]);nodo("p","Vista ilustrativa de límites estadísticos; no son parámetros validados.",panels[3]);graficaHist(panels[3],c.valores,[-3,-2,-1,0,1,2,3].map(k=>[promedio+k*de,k===0?"Media":`${k>0?"+":""}${k} DE`,Math.abs(k)===3?"#b91c1c":Math.abs(k)===2?"#c87512":k===0?"#334155":"#15803d"]));}else nodo("p","Pendiente de completar 20 mediciones válidas.",panels[3]);if(n===20 && de>0){
      const limites=[-3,-2,-1,0,1,2,3].map(k=>[promedio+k*de,k===0?"Media":`${k>0?"+":""}${k} DE`,Math.abs(k)===3?"#b91c1c":Math.abs(k)===2?"#c87512":k===0?"#334155":"#15803d"]);
      nodo("h3","Gráficas individuales de Levey-Jennings",panels[3]);
      nodo("p","Corrida ficticia de seguimiento · 01/12/2026 · solo niveles con parámetros de ejemplo",panels[3]);
      const grid=nodo("div",undefined,panels[3]);grid.className="cci-hist-tarjetas";
      const tarjetas=controles.filter(t=>t.a.id===c.a.id&&t.valores.length===20&&t.estado==="Activo");
      for(const t of tarjetas){const m=t.valores.reduce((a,b)=>a+b,0)/20;const sd=Math.sqrt(t.valores.reduce((a,b)=>a+(b-m)**2,0)/19);if(!sd)continue;const vs=[m+(t.key===c.key?5:0),m+1];const card=nodo("article",undefined,grid);card.className="cci-hist-tarjeta";nodo("h4",`${nombres[t.nivel]} · ${t.lote}`,card);nodo("p","Versión de parámetros: 1 (ejemplo)",card);for(const v of vs){const z=(v-m)/sd;tablaHist(card,["Medición","Media","Z-score"],[[v.toFixed(2),m.toFixed(2),z.toFixed(4)]]);const msg=nodo("p",Math.abs(z)>=3?"Alcanza o supera ±3 DE":Math.abs(z)>=2?"Alcanza o supera ±2 DE":"Dentro de ±2 DE",card);msg.className=Math.abs(z)>=3?"cci-hist-rojo":Math.abs(z)>=2?"cci-hist-ambar":"cci-hist-verde";}graficaHist(card,vs,[-3,-2,-1,0,1,2,3].map(k=>[m+k*sd,k===0?"Media":`${k>0?"+":""}${k} DE`,Math.abs(k)===3?"#b91c1c":Math.abs(k)===2?"#c87512":"#64748b"]));nodo("p","La posición del punto no determina por sí sola la aceptación de la corrida. Consulta Westgard.",card);}
      if(!tarjetas.length)nodo("p","No hay niveles activos con parámetros de ejemplo.",grid);
      nodo("p","Maqueta de evaluación de una corrida ficticia; no es un resultado calculado ni almacenado.",panels[4]);
      const estado=nodo("p","Rechazada (ejemplo visual)",panels[4]);estado.className="cci-hist-rojo";nodo("p","Evaluación incompleta: existen reglas o alcances pendientes.",panels[4]);const wg=nodo("div",undefined,panels[4]);wg.className="cci-hist-tarjetas";const iz=nodo("div",undefined,wg),der=nodo("div",undefined,wg);nodo("h4","Evaluación de reglas",iz);tablaHist(iz,["Regla","Resultado"],[["1-2s","Advertencia"],["1-3s","Rechazo"],["2-2s","Evaluación pendiente"],["2de3-2s","Evaluación pendiente"],["R-4s","Evaluación pendiente"],["3-1s","Evaluación pendiente"],["4-1s","Evaluación pendiente"],["10x","Evaluación pendiente"],["12x","Evaluación pendiente"]]);nodo("h4","Interpretación de resultados",der);for(const [titulo,parrafos] of [["1-3s se presenta",["Ejemplo: un resultado alcanza o supera ±3 DE.","Alcance: intracorrida.","Error asociado: principalmente aleatorio; también puede ser sistemático.","Interpretación: investigar una corrida fuera de control.","Acción: rechazar conforme al procedimiento del laboratorio e investigar antes de liberar resultados."]],["1-2s se presenta",["Ejemplo de señal de advertencia.","Error asociado: no concluyente.","Interpretación: no establece por sí sola la causa del error.","Acción: revisar las reglas detectadas."]]]){const card=nodo("article",undefined,der);card.className="cci-hist-tarjeta";nodo("h4",titulo,card).className=titulo.startsWith("1-3")?"cci-hist-rojo":"cci-hist-ambar";parrafos.forEach(t=>nodo("p",t,card));}nodo("p","El tipo de error asociado orienta la investigación; no confirma su causa.",panels[4]);
      const minimo=Math.min(...c.valores),maximo=Math.max(...c.valores),di=promedio-minimo,ds=maximo-promedio,dm=Math.max(di,ds),g=dm/de,f=v=>v.toFixed(4),unidad=c.a.unidad;
      nodo("p","Cálculos descriptivos de ejemplo; decisión de Grubbs pendiente del motor.",panels[5]);tablaHist(panels[5],["Parámetro","Cálculo","Resultado","Unidades"],[["Número de resultados (N)","N/A",n,"S/U"],["X̄","Media",f(promedio),unidad],["DE","Desviación estándar",f(de),unidad],["X mínimo","Resultado más bajo",f(minimo),unidad],["X máximo","Resultado más alto",f(maximo),unidad],["D inferior","X̄ − X mínimo",f(di),unidad],["D superior","X máximo − X̄",f(ds),unidad],["D máximo","Mayor distancia",f(dm),unidad],["G calculado","D máximo / DE",f(g),"S/U"],["G crítico bilateral (α = 0.05; n = 20)","N/A","2.7082 (referencia)","S/U"]]);nodo("p","Conclusión e investigación pendientes de integrar con el motor Grubbs.",panels[5]);nodo("h3","Historial de investigación de valores atípicos",panels[5]);nodo("p",`${c.a.nombre} · ${nombres[c.nivel]} · ${c.lote}`,panels[5]);const resumen=nodo("div",undefined,panels[5]);resumen.className="cci-hist-contadores";for(const [label,v,cl] of [["Registradas",n,""],["Válidas","—","cci-hist-verde"],["Excluidas","—","cci-hist-rojo"],["Pendientes","—",""]]){const card=nodo("div",undefined,resumen);card.className="cci-hist-tarjeta";nodo("p",label,card);nodo("strong",v,card).className=cl;}nodo("p","Estado del análisis: pendiente de integración. Información exclusivamente de consulta.",panels[5]);
    }else{nodo("p","Westgard pendiente: se requieren parámetros propios válidos.",panels[4]);nodo("p","Grubbs pendiente de completar el conjunto inicial y evaluarlo.",panels[5]);}}}

  hu.addEventListener("change",cambiarHistU);hd.addEventListener("change",cambiarHistD);ha.addEventListener("change",()=>{hc="";renderHist();});document.querySelectorAll("[data-histmodo]").forEach(b=>b.addEventListener("click",()=>{hm=b.dataset.histmodo;renderHist();}));el("historialNavV2").addEventListener("click",ev=>{ev.preventDefault();el("registroPanelV2").hidden=true;el("configPanelV2").hidden=true;el("historialPanelV2").hidden=false;el("registroNavV2").removeAttribute("aria-current");el("configNavV2").setAttribute("aria-pressed","false");el("historialNavV2").setAttribute("aria-current","page");const u=hu.value||ubicacionPrincipal.value;const d=hd.value;const a=ha.value;opciones(hu,opcionesU(),u);opciones(hd,opcionesD(hu.value),d);hd.disabled=!hu.value;opciones(ha,[...new Set(analitos.filter(a=>a.u===hu.value&&a.d===hd.value).map(a=>a.nombre))].map(n=>[n,n]),a);ha.disabled=!hd.value;renderHist();});
  selector.addEventListener("change", presentar);
  actualizarPrincipal();
  const contenido = el("qc-contenido");
  const observar = new MutationObserver(()=>{if(!contenido.hidden) void cargarCatalogos();});
  observar.observe(contenido,{attributes:true,attributeFilter:["hidden"]});
  if(!contenido.hidden) void cargarCatalogos();
})();
