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
      const deps = ds.filter(d=>nombresUbicacion.has(id(d.ubicacionId))).map(d=>({id:id(d),nombre:d.nombre,u:id(d.ubicacionId)}));
      const eq = es.map(e=>({id:id(e),nombre:e.nombre,serie:e.numeroSerie,modelo:e.modelo,marca:e.marca,u:deps.find(d=>d.id===id(e.departamentoId))?.u,d:id(e.departamentoId)})).filter(e=>e.u);
      const ans = as.map(a=>{const e=eq.find(e=>e.id===id(a.equipoId)&&e.d===id(a.departamentoId));return e?{id:id(a),nombre:a.nombre,activo:a.activo,codigo:a.codigo,metodo:a.metodo,unidad:a.unidadMedida,niveles:a.nivelesControl,mediciones:a.medicionesPorNivel,u:e.u,d:e.d,e:e.id}:null;}).filter(Boolean);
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
      for (const [etapa,nombre] of [["diana","Intervalo DIANA"],["preliminar","Levey-Jennings inicial"],["seguimiento","Levey-Jennings definitiva"]]) {
        if (turno !== turnoGraficasV2 || !panel.isConnected) return;
        const bloque = document.createElement("section");
        const encabezado = document.createElement("h4"); encabezado.textContent = nombre;
        const estado = document.createElement("p"); estado.textContent = "Consultando gráfica…";
        bloque.append(encabezado,estado); graficas.append(bloque);
        try {
          const url = `${base}?etapa=${etapa}`;
          let r = await window.ControlCalidadAuth.fetchAutenticado(`${url}&corridaId=${encodeURIComponent(fila.corridaId)}`);
          // consultar el ciclo completo cuando la corrida pertenece a otra etapa
          if (r.status === 404) r = await window.ControlCalidadAuth.fetchAutenticado(url);
          if (turno !== turnoGraficasV2 || !panel.isConnected) return;
          if (r.status === 404) { estado.textContent = "Sin mediciones disponibles para esta gráfica."; continue; }
          if (!r.ok || !r.headers.get("Content-Type")?.includes("image/png")) throw new Error(`Gráfica no disponible (HTTP ${r.status}).`);
          const blob = await r.blob();
          if (turno !== turnoGraficasV2 || !panel.isConnected) return;
          const src = URL.createObjectURL(blob);
          const img = document.createElement("img");
          img.alt = `${nombre} — ${fila.nombre} ${control.nivelControl}`;
          img.style.width = "100%"; img.style.height = "auto";
          img.addEventListener("load",()=>URL.revokeObjectURL(src),{once:true});
          img.addEventListener("error",()=>{URL.revokeObjectURL(src);estado.textContent="No se pudo mostrar la gráfica.";},{once:true});
          img.src = src;
          estado.textContent = etapa === "diana" ? "Intervalo del fabricante durante el ciclo." : etapa === "preliminar" ? "Etapa inicial: consultar la referencia indicada en la gráfica." : "Seguimiento con parámetros propios establecidos.";
          bloque.append(img);
        } catch(e) { if (turno === turnoGraficasV2 && panel.isConnected) estado.textContent = e.message; }
      }
    }));
  }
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
        for(const a of j.analitos){const e=a.equipo;const fila=cuerpo.insertRow();for(const v of [a.nombre,e.nombre,e.numeroSerie,e.modelo,e.marca,e.ubicacion])fila.insertCell().textContent=v;const b=document.createElement("button");b.type="button";b.disabled=j.estado!=="abierto"||a.estado!=="pendiente"||!analitos.some(x=>x.id===String(a.analitoId)&&x.activo);b.addEventListener("click",()=>{if(turno===consultaJornada&&!b.disabled)abrirCaptura(a,departamento,j);});b.textContent=a.estado==="registrado"?"Registrado":b.disabled&&!analitos.some(x=>x.id===String(a.analitoId)&&x.activo)?"No disponible":"Capturar";fila.insertCell().append(b);}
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
  function mostrarFiltros(){const p=el("catalogoFiltrosV2");p.replaceChildren();const u=entrada(p,"filtroU","Filtrar por ubicación","select");opciones(u,opcionesU(),ubicacionForm||ubicaciones[0]);const d=catalogo!=="departamentos"?entrada(p,"filtroD","Filtrar por departamento","select"):null;function cambiar(){if(d)opciones(d,opcionesD(u.value),"","Todos los departamentos");tabla();}function tabla(){const t=el("catalogoTablaV2");t.replaceChildren();const h=t.createTHead().insertRow();const titulos=catalogo==="departamentos"?["Departamento","Ubicación"]:catalogo==="equipos"?["Equipo","No. Serie","Modelo","Marca","Departamento","Ubicación"]:["Analito","Unidad","Equipo","Departamento","Ubicación","Acciones"];for(const titulo of titulos){const th=document.createElement("th");th.textContent=titulo;h.append(th);}const body=t.createTBody();const depNombre=id=>departamentos.find(x=>x.id===id)?.nombre||"";const filas=(catalogo==="departamentos"?departamentos:catalogo==="equipos"?equipos:analitos.filter(a=>a.activo)).filter(x=>x.u===u.value&&(!d?.value||x.d===d.value));for(const x of filas){const r=body.insertRow();const vs=catalogo==="departamentos"?[x.nombre,nombreU(x.u)]:catalogo==="equipos"?[x.nombre,x.serie,x.modelo,x.marca,depNombre(x.d),nombreU(x.u)]:[x.nombre,x.unidad,equipos.find(e=>e.id===x.e)?.nombre,depNombre(x.d),nombreU(x.u)];for(const v of vs)r.insertCell().textContent=v;if(catalogo==="analitos"){const c=r.insertCell();c.className="cci-analito-acciones";for(const [texto,accion] of [["Editar",()=>editarAnalito(x)],["Eliminar",()=>eliminarAnalito(x)]]){const b=document.createElement("button");b.type="button";b.textContent=texto;if(texto==="Eliminar")b.className="cci-analito-eliminar";b.addEventListener("click",accion);c.append(b);}}}if(!filas.length){const c=body.insertRow().insertCell();c.colSpan=titulos.length;c.textContent="No hay registros.";}}u.addEventListener("change",cambiar);if(d)d.addEventListener("change",tabla);cambiar();}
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
  const borradores = new Map();
  let nivelVisible = "";
  function guardarBorrador() {
    if (!nivelVisible) return;
    const d = new FormData(formulario);
    const lote = el("loteV2").value.trim();
    const cantidad = d.get("cantidad") || "1";
    const mediciones = Array.from({length:Number(cantidad)},(_,i)=>d.get(`m${i+1}`)||"");
    if (!mediciones.some(v=>v.trim()!=="")) { borradores.delete(nivelVisible); return; }
    borradores.set(nivelVisible,{lote,modo:modoCaptura,cantidad,mediciones,valores:[d.get("min"),d.get("media"),d.get("max")],fecha:d.get("fecha"),de:d.get("deDiana"),deInvalida:formulario.elements.namedItem("deDiana")?.validity.badInput === true});
  }
  let nivelPredeterminado = "1";
  let modoCaptura = "nuevo";
  let contexto = "";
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
    nivelVisible = nivel;
    const registro = modoCaptura === "buscar" ? registroActual() : null;
    botonFinalizar.hidden = !registro;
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
    campo(referencias,"Desviación estándar DIANA","deDiana","number");
    const entradaDe = referencias.querySelector('[name="deDiana"]');
    entradaDe.required = !registro;
    diana.append(referencias);
    campo(diana,"Fecha de caducidad","fecha","date");
    panel.append(diana);
    if (registro) {
      entradaDe.value = registro.de ?? "";
      entradaDe.readOnly = true;
      entradaDe.placeholder = "No registrada";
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
    const b = borradores.get(nivel);
    if (b && b.modo === modoCaptura && b.lote === el("loteV2").value.trim()) {
      cantidad.value=b.cantidad; mostrarMediciones();
      if (!registro) ["min","media","max","fecha"].forEach((k,i)=>formulario.elements.namedItem(k).value=i===3?b.fecha:b.valores[i]);
      if (!registro) entradaDe.value = b.de ?? "";
      b.mediciones.forEach((v,i)=>formulario.elements.namedItem(`m${i+1}`).value=v);
    }
    actualizarTotal();
  }
  function cambiarModo(modo) {
    guardarBorrador();
    modoCaptura = modo;
    el("modoNuevoV2").setAttribute("aria-pressed",String(modo === "nuevo"));
    el("modoBuscarV2").setAttribute("aria-pressed",String(modo === "buscar"));
    const reactivo = el("reactivoV2");
    reactivo.value = reactivo.value || reactivosReales.find(r=>r.activo && String(r.fechaCaducidad).slice(0,10)>el("fechaV2").textContent.split("/").reverse().join("-"))?.codigoReactivo || "";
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
      
    }
    el("loteV2").replaceWith(lote);
    actualizarNiveles();
  }
  nivelSelect.addEventListener("change",()=>{
    guardarBorrador();
    const b=borradores.get(nivelSelect.value);
    if (b && b.modo===modoCaptura) el("loteV2").value=b.lote;
    else if (modoCaptura==="nuevo") el("loteV2").value="";
    mostrarNivel();
  });
  el("modoNuevoV2").addEventListener("click",()=>cambiarModo("nuevo"));
  el("modoBuscarV2").addEventListener("click",()=>cambiarModo("buscar"));
  async function abrirCaptura(a,departamento,j) {
    borradores.clear(); nivelVisible="";
    capturaReal = {a, departamento, j};
    nivelesCaptura = {...nombres, ...Object.fromEntries(a.nivelesControl.map(n=>[String(n.nivelControl).replace("Nivel ",""),`${n.nivelControl} - ${n.tipoNivel.toUpperCase()}`]))};
    nivelPredeterminado = String(a.nivelesControl[0]?.nivelControl || "Nivel 1").replace("Nivel ","");
    cantidadCaptura = a.medicionesPorNivel;
    contexto = JSON.stringify([j._id,a.analitoId]);
    el("modoBuscarV2").disabled = true;
    lotesReales = new Map(); reactivosReales = [];
    formulario.reset();
    nivelVisible="";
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
      for(const x of d.controles) { if(!lotesReales.has(x.loteControl)) lotesReales.set(x.loteControl,{}); lotesReales.get(x.loteControl)[x.nivelControl.replace("Nivel ","")]={cicloId:x.cicloEstadisticoId,valores:[x.minimo,x.media,x.maximo],de:x.desviacionEstandarDiana,fecha:x.fechaCaducidad.slice(0,10)}; }
      el("modoBuscarV2").disabled = !lotesReales.size;
      cambiarModo(lotesReales.size ? "buscar" : "nuevo");
      boton.disabled = false;
    } catch(e) {el("errorCapturaV2").textContent=e.message+". Cierra y vuelve a abrir la captura.";}
  }
  function actualizarTotal() {
    const otros=[...borradores].filter(([n])=>n!==nivelVisible);
    el("totalMedicionesV2").textContent = `Total de mediciones: ${otros.reduce((a,[,b])=>a+Number(b.cantidad),0)+Number(formulario.elements.namedItem("cantidad")?.value||0)}${otros.length ? " · niveles conservados: "+otros.map(([n])=>n).join(", "):""}`;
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
  el("siFinalizarV2").addEventListener("click",async()=>{
    const p = pendiente;
    pendiente = null;
    if (!p || p.contexto !== contexto || modoCaptura !== "buscar" || p.lote !== el("loteV2").value || p.nivel !== nivelSelect.value || !registroActual()) {confirmacion.close();return;}
    const boton = el("siFinalizarV2");
    boton.disabled = true;
    try {
      await apiCaptura(`/api/control/jornadas/${capturaReal.j._id}/finalizar-lote`,"PATCH",{analitoId:capturaReal.a.analitoId,cicloId:registroActual().cicloId});
      delete lotesReales.get(p.lote)[p.nivel];
      if (!nivelesDisponibles(p.lote).length) lotesReales.delete(p.lote);
      borradores.delete(p.nivel);
      nivelVisible = "";
      confirmacion.close();
      el("modoBuscarV2").disabled = !lotesReales.size;
      cambiarModo("nuevo");
      nivelSelect.value = p.nivel;
      mostrarNivel();
      el("avisoLoteV2").textContent = `Lote ${p.lote} finalizado. Introduce los nuevos parámetros DIANA.`;
      el("loteV2").focus();
    } catch(e) {
      confirmacion.close();
      el("errorCapturaV2").textContent = e.message;
    } finally { boton.disabled = false; }
  });
  formulario.noValidate = true;
  formulario.addEventListener("submit",async evento=>{
    evento.preventDefault();
    const error = el("errorCapturaV2");
    error.textContent = "";
    const deActual = formulario.elements.namedItem("deDiana");
    if (modoCaptura === "nuevo" && deActual && (!deActual.value.trim() || !Number.isFinite(Number(deActual.value)) || Number(deActual.value) <= 0)) { error.textContent = "La desviación estándar DIANA es obligatoria y debe ser positiva."; deActual.focus(); return; }
    guardarBorrador();
    const reactivo = el("reactivoV2").value.trim();
    if (!reactivo || !borradores.size) {error.textContent="Introduce el código de reactivo y al menos una medición.";return;}
    const controles=[], mediciones=[];
    const valido=v=>typeof v==="string" && v.trim()!=="" && Number.isFinite(Number(v));
    for (const [nivel,b] of borradores) {
      const nivelControl=`Nivel ${nivel}`;
      const [minimo,media,maximo]=b.valores.map(Number);
      if (!b.lote || !b.valores.every(valido) || !(minimo<media && media<maximo) || !b.fecha || !["1","2"].includes(b.cantidad) || !b.mediciones.every(valido)) {error.textContent=`Revisa los datos incompletos de ${nivelControl}.`;return;}
      if (b.modo === "nuevo" && (b.deInvalida || !valido(b.de) || Number(b.de) <= 0)) {error.textContent=`La DE DIANA de ${nivelControl} es obligatoria y debe ser positiva y finita.`;return;}
      controles.push({nivelControl,loteControl:b.lote,cantidadMediciones:Number(b.cantidad),...(b.modo==="nuevo"?{parametrosDiana:{nivelControl,minimo,media,maximo,fechaCaducidad:b.fecha,desviacionEstandarDiana:Number(b.de)}}:{})});
      b.mediciones.forEach((v,i)=>mediciones.push({nivelControl,numeroMedicion:i+1,valor:Number(v)}));
    }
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
      const solicitud = {analitoId:String(a.analitoId),codigoReactivo:reactivo,controles,mediciones};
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
  const fechaHistorial = el("histFechaRealV2");
    const partes = Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(p=>[p.type,p.value]));
    fechaHistorial.value = `${partes.year}-${partes.month}-${partes.day}`;
  fechaHistorial.addEventListener("change",renderHist);
  let hm="diana", hc="";
  const secciones=["Resumen de control de calidad","Conjunto de controles encontrados","Mediciones de parámetros DIANA","20 mediciones del analito","Gráfica de Levey-Jennings","Reglas de Westgard","Prueba de Grubbs"];
  function nodo(tag,texto,padre){const n=document.createElement(tag);if(texto!==undefined)n.textContent=texto;if(padre)padre.append(n);return n;}
  function tablaHist(padre,headers,rows){const w=nodo("div",undefined,padre);w.className="tabla-contenedor";const t=nodo("table",undefined,w);t.className="cci-tabla";const r=t.createTHead().insertRow();headers.forEach(x=>nodo("th",x,r));const b=t.createTBody();rows.forEach(row=>{const r=b.insertRow();row.forEach(x=>r.insertCell().textContent=x);});}
  function cambiarHistU(){opciones(hd,opcionesD(hu.value));hd.disabled=!hu.value;cambiarHistD();}
  function cambiarHistD(){opciones(ha,[...new Set(analitos.filter(a=>a.u===hu.value&&a.d===hd.value).map(a=>a.nombre))].map(n=>[n,n]));ha.disabled=!hd.value;hc="";renderHist();}
  function graficaHist(padre,valores,limites){const ns="http://www.w3.org/2000/svg", svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox","0 0 720 260");svg.setAttribute("role","img");svg.setAttribute("aria-label","Gráfica ilustrativa de mediciones");svg.classList.add("cci-hist-grafica");padre.append(svg);const lo=Math.min(...valores,...limites.map(x=>x[0]))-1,hi=Math.max(...valores,...limites.map(x=>x[0]))+1;const y=v=>220-(v-lo)/(hi-lo)*190;const x=i=>95+i*590/Math.max(1,valores.length-1);function elem(tag,attrs,text){const n=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(text!==undefined)n.textContent=text;svg.append(n);}limites.forEach(([v,t,c])=>{elem("line",{x1:85,x2:700,y1:y(v),y2:y(v),stroke:c,"stroke-dasharray":"5 3"});elem("text",{x:80,y:y(v)+4,"text-anchor":"end","font-size":11,fill:c},t);});elem("polyline",{points:valores.map((v,i)=>`${x(i)},${y(v)}`).join(" "),fill:"none",stroke:"#1976b9","stroke-width":2});valores.forEach((v,i)=>{elem("circle",{cx:x(i),cy:y(v),r:3,fill:"#1976b9"});if(i===0||i===valores.length-1||i%5===4)elem("text",{x:x(i),y:245,"text-anchor":"middle","font-size":11,fill:"#475569"},String(i+1));});}
  function renderHist(){++turnoGraficasV2;const lista=analitos.filter(a=>a.u===hu.value&&a.d===hd.value&&a.nombre===ha.value);el("histDetalleV2").hidden=!lista.length;el("histAvisoV2").hidden=!!lista.length;if(!lista.length)return;el("histNombreV2").textContent=ha.value;el("histContextoV2").textContent=`${nombreU(hu.value)} · ${departamentos.find(d=>d.id===hd.value)?.nombre}`;document.querySelectorAll("[data-histmodo]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.histmodo===hm)));const root=el("histSeccionesV2");const abiertos=[...root.querySelectorAll("details")].map(d=>d.open);root.replaceChildren();const panels=secciones.map((t,i)=>{const d=nodo("details",undefined,root);d.open=abiertos.length?abiertos[i]:i<2;nodo("summary",t,d);const p=nodo("div",undefined,d);p.className="cci-hist-cuerpo";return p;});
    tablaHist(panels[0],["Analito","Equipo","No. Serie","Modelo","Marca"],lista.map(a=>{const e=equipos.find(e=>e.id===a.e);return [a.nombre,e?.nombre,e?.serie,e?.modelo,e?.marca];}));
    const cuerpos = [1,2,3,5,6].map(i=>nodo("div",undefined,panels[i]));
    const mostrar = v=>v == null ? "—" : typeof v === "number" ? String(Number(v.toPrecision(8))) : typeof v === "boolean" ? (v?"Sí":"No") : String(v);
    const fechaTexto = v=>v ? String(v).slice(0,10) : "—";
    let operacionGrubbs = false;
    function accionesGrubbs(p,c,a){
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
      const caja=nodo("div",undefined,p);caja.className="wg-alerta wg-aviso";
      nodo("h4",revision?"Revisión de medición sospechosa":"Medición de reemplazo obligatoria",caja);
      if(revision&&pendientes.length!==1){nodo("p","No se encontró una única medición pendiente vinculada. Consulta el análisis.",caja);return;}
      const form=nodo("form",undefined,caja);
      const campo=(titulo,tipo)=>{const l=nodo("label",titulo,form);const i=nodo(tipo==="textarea"?"textarea":"input",undefined,l);if(tipo!=="textarea")i.type=tipo;i.required=true;return i;};
      let decision,obs,motivo,valor,fechaReemplazo;
      if(revision){
        nodo("p",`Valor: ${mostrar(pendientes[0].valor)} · Fecha: ${fechaTexto(pendientes[0].fecha)}`,form);
        decision=nodo("select",undefined,nodo("label","Decisión",form));
        for(const [v,t] of [["","Selecciona"],["conservar","Conservar"],["excluir","Excluir"]]){const o=nodo("option",t,decision);o.value=v;}decision.required=true;
        obs=campo("Observaciones de la investigación","textarea");motivo=campo("Motivo técnico de exclusión","textarea");motivo.required=false;
        decision.addEventListener("change",()=>{motivo.required=decision.value==="excluir";});
      }else{valor=campo("Valor del reemplazo","number");valor.step="any";fechaReemplazo=campo("Fecha del reemplazo","date");const f=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());const d=Object.fromEntries(f.map(x=>[x.type,x.value]));fechaReemplazo.value=fechaReemplazo.max=`${d.year}-${d.month}-${d.day}`;}
      const boton=nodo("button",revision?"Guardar revisión":"Registrar reemplazo",form);boton.type="submit";
      const aviso=nodo("p","",form);aviso.setAttribute("role","status");
      let clave, cuerpoAnterior;
      form.addEventListener("submit",async ev=>{
        ev.preventDefault();if(operacionGrubbs)return;
        const body=revision?{decision:decision.value,observaciones:obs.value.trim(),motivo:motivo.value.trim()}:{fecha:fechaReemplazo.value,valor:Number(valor.value)};
        if(revision&&(!body.observaciones||(body.decision==="excluir"&&!body.motivo))){aviso.textContent="Documenta la investigación y el motivo cuando corresponda.";return;}
        if(!revision&&(!valor.value||!Number.isFinite(body.valor)))return;
        if(!window.confirm(revision?"¿Confirmas guardar esta revisión documentada?":"¿Confirmas registrar esta medición de reemplazo?"))return;
        operacionGrubbs=true;boton.disabled=true;
        try{
          const headers={"Content-Type":"application/json"};
          if(!revision){const serial=JSON.stringify(body);if(serial!==cuerpoAnterior){clave=crypto.randomUUID();cuerpoAnterior=serial;}headers["Idempotency-Key"]=clave;}
          const url=revision?`/api/control/revisar-medicion/${encodeURIComponent(pendientes[0]._id)}`:`/api/control/agregar-reemplazo/${encodeURIComponent(a._id)}`;
          const r=await window.ControlCalidadAuth.fetchAutenticado(url,{method:revision?"PATCH":"POST",headers,body:JSON.stringify(body)});
          const datos=await r.json();if(!r.ok)throw new Error(datos.mensaje||`HTTP ${r.status}`);
          if(caja.isConnected)await consultar();
        }catch(e){aviso.textContent=e.message+" Consulta el historial antes de repetir si hubo un fallo de conexión.";}
        finally{operacionGrubbs=false;boton.disabled=false;}
      });
    }
    function evidencia(datos,fila){
      const [controles,mediciones,seguimiento,westgard,grubbs]=cuerpos;
      for(const p of cuerpos) nodo("h4",`${fila.nombre} · ${fila.equipo?.nombre || ""}`,p);
      nodo("p",`Corrida: ${datos.tipoCorrida || "—"} · Reactivo: ${datos.codigoReactivo || "—"}`,controles);
      for(const c of datos.controles){
        const titulo=`${c.nivel} · ${c.lote}`;
        for(const p of [controles,mediciones,seguimiento,grubbs]) nodo("h4",titulo,p);
        const actuales=c.mediciones.filter(m=>String(m.corridaId)===datos.corridaId);
        const d=actuales.find(m=>m.evaluacionDiana)?.evaluacionDiana;
        const objetivo=actuales.find(m=>m.parametrosUtilizados)?.parametrosUtilizados;
        const validas=c.mediciones.filter(m=>m.tipoMedicion==="inicial"&&m.estado==="valida");
        tablaHist(controles,["Parámetro","Valor"],[["Mediciones iniciales válidas del ciclo",`${validas.length}/20`],...[ ["Mínimo DIANA",d?.minimo],["Media DIANA",d?.media],["Máximo DIANA",d?.maximo],["DE DIANA",d?.desviacionEstandarDiana],["Caducidad del control",fechaTexto(d?.fechaCaducidad)],["Media objetivo utilizada",objetivo?.media],["DE objetivo utilizada",objetivo?.desviacionEstandar]].map(([k,v])=>[k,mostrar(v)])]);
        nodo("p","Historial completo del ciclo seleccionado; incluye fechas posteriores si existen.",mediciones);
        const columnas=["Fecha","Medición","Tipo","Estado","DIANA","Z","Corrida seleccionada"];
        const filas=ms=>ms.map(m=>[fechaTexto(m.fecha),mostrar(m.valor),mostrar(m.tipoMedicion),mostrar(m.estado),mostrar(m.evaluacionDiana?.estado),mostrar(m.zScore),String(m.corridaId)===datos.corridaId?"Sí":"No"]);
        const iniciales=c.mediciones.filter(m=>m.tipoMedicion==="inicial");
        const definitivas=c.mediciones.filter(m=>m.tipoMedicion==="seguimiento");
        tablaHist(mediciones,columnas,filas(iniciales));
        nodo("p",`${definitivas.length} mediciones de seguimiento del ciclo; historial sin límite de 20.`,seguimiento);
        if(definitivas.length) tablaHist(seguimiento,columnas,filas(definitivas));
        else nodo("p","Sin mediciones de seguimiento registradas.",seguimiento);
        const evidenciaRevision=iniciales.filter(m=>m.estado==="excluida"||m.reemplazaMedicionId||m.investigacion?.fechaRevision);
        if(evidenciaRevision.length){
          nodo("h4","Trazabilidad de revisión y reemplazo",mediciones);
          tablaHist(mediciones,["Valor","Estado","Observaciones","Motivo de exclusión","Responsable","Fecha de revisión","Valor original reemplazado"],evidenciaRevision.map(m=>[mostrar(m.valor),mostrar(m.estado),mostrar(m.investigacion?.observaciones||null),mostrar(m.exclusion?.motivo||null),mostrar(m.exclusion?.autorizadoPor||m.investigacion?.revisadoPor),fechaTexto(m.investigacion?.fechaRevision),mostrar(iniciales.find(o=>String(o._id)===String(m.reemplazaMedicionId))?.valor)]));
        }
        if(!c.analisis.length) nodo("p",`Recolección inicial: ${validas.length}/20 mediciones válidas. Sin análisis guardado.`,grubbs);
        for(const a of c.analisis){
          nodo("p",`Estado: ${a.estado} · ${a.totalMedicionesValidas ?? 0}/${a.medicionesRequeridas ?? 20} válidas`,grubbs);
          accionesGrubbs(grubbs,c,a);
          const g=a.analisisGrubbs;
          if(!g){nodo("p","Sin resultado de Grubbs guardado; no se interpreta como aprobado.",grubbs);continue;}
          tablaHist(grubbs,["Parámetro","Resultado"],[["Número de mediciones",g.numeroMediciones],["Media",g.media],["Desviación estándar",g.desviacionEstandar],["Mínimo",g.valorMinimo],["Máximo",g.valorMaximo],["Distancia inferior",g.distanciaInferior],["Distancia superior",g.distanciaSuperior],["Distancia máxima",g.distanciaMaxima],["Valor sospechoso",g.valorSospechoso],["G calculado",g.estadisticoG],["G crítico",g.valorCritico],["Significancia",g.nivelSignificancia],["Atípico",g.esAtipico],["Resultado",g.resultado]].map(([k,v])=>[k,mostrar(v)]));
        }
      }
      const bloque=nodo("section",undefined,westgard); bloque.className="wg-panel";
      const barra=nodo("div",undefined,bloque); barra.className="wg-tabs";
      const botones=["Evaluación inicial","Evaluación definitiva"].map(t=>{const b=nodo("button",t,barra);b.type="button";return b;});
      const panelInicial=nodo("div",undefined,bloque),panelDefinitivo=nodo("div",undefined,bloque);
      const paneles=[panelInicial,panelDefinitivo];
      function elegir(i){paneles.forEach((p,j)=>p.hidden=i!==j);botones.forEach((b,j)=>b.setAttribute("aria-pressed",String(i===j)));}
      botones.forEach((b,i)=>b.addEventListener("click",()=>elegir(i))); elegir(datos.westgardInicial?.estado||!datos.westgard?.estado?0:1);
      const criterios={"1-2s":"Límite de 2 DE","1-3s":"Límite de 3 DE","2-2s":"Dos resultados del mismo lado de 2 DE","R-4s":"Diferencia intracorrida","4-1s":"Cuatro resultados del mismo lado de 1 DE","7T":"Tendencia consecutiva","8x":"Desplazamiento de ocho resultados","10x":"Desplazamiento de diez resultados"};
      function resumen(p,estado,alertas,fecha,clave){
        const caja=nodo("div",undefined,p);caja.className="wg-resumen";
        nodo("p","Estado del control",caja);const h=nodo("h3",estado,caja);h.className=clave==="rechazo"?"wg-rojo":clave==="advertencia"?"wg-amarillo":"";
        nodo("p",`Fecha de evaluación: ${fecha}`,caja);
        const g=nodo("div",undefined,caja);g.className="wg-grid";
        for(const [tipo,titulo,clase] of [["rechazo","Rechazos","wg-rojo"],["advertencia","Advertencias","wg-amarillo"]]){const c=nodo("div",undefined,g);nodo("strong",String(alertas.filter(a=>a.tipo===tipo).length),c).className=clase;nodo("span",titulo,c);}
      }
      function interpretar(p,alertas){
        if(!alertas.length)return;
        nodo("h4","Interpretación de resultados",p);
        for(const a of [...alertas].sort((a,b)=>Number(b.tipo==="rechazo")-Number(a.tipo==="rechazo"))){
          const c=nodo("div",undefined,p);c.className="wg-alerta "+(a.tipo==="rechazo"?"wg-rechazo":"wg-aviso");
          nodo("h4",`${a.regla} — ${a.tipo==="rechazo"?"Rechazo":"Advertencia"}`,c);
          nodo("p",`Criterio: ${criterios[a.regla]||"Consultar el criterio configurado."}`,c);
          nodo("p",`Evidencia: ${(a.mediciones||[]).map(m=>`${m.nivelControl}: Z ${mostrar(m.zScore)}`).join(" · ")||"Consultar evaluación almacenada"}`,c);
          nodo("p",`Error asociado: ${a.regla==="1-2s"?"No concluyente":a.regla==="R-4s"||a.regla==="1-3s"?"Posible error aleatorio; investigar la causa":"Posible error sistemático; investigar la causa"}.`,c);
          nodo("p",a.tipo==="rechazo"?"Acción: rechazar la corrida e investigar antes de liberar resultados, según el procedimiento del laboratorio.":"Acción: revisar las demás reglas y mantener cualquier rechazo detectado.",c);
        }
      }
      nodo("h4","Evaluación inicial — Parámetros DIANA",panelInicial);
      for(const c of datos.controles) {
        const validas=c.mediciones.filter(m=>m.tipoMedicion==="inicial"&&m.estado==="valida").length;
        nodo("p",`${c.nivel} · ${c.lote}: ${validas}/20 mediciones iniciales válidas del ciclo (actualizado al consultar).`,panelInicial);
      }
      const wi=datos.westgardInicial;
      if(!wi?.estado) nodo("p","Sin evaluación inicial registrada.",panelInicial);
      else {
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
        if(wi.sinReferencia?.length) nodo("p","Existen mediciones sin DE DIANA válida; no se interpretan como aprobadas.",panelInicial);
      }
      nodo("h4","Evaluación definitiva — Parámetros propios",panelDefinitivo);
      for(const c of datos.controles) {
        const validas=c.mediciones.filter(m=>m.tipoMedicion==="inicial"&&m.estado==="valida").length;
        nodo("p",`${c.nivel} · ${c.lote}: ${validas}/20 mediciones iniciales válidas.`,panelDefinitivo);
      }
      const w=datos.westgard;
      if(!w?.estado) nodo("p","Westgard no evaluado en esta corrida.",panelDefinitivo);
      else {
        tablaHist(panelDefinitivo,["Parámetro","Resultado"],[["Estado",w.estado],["Evaluación completa",mostrar(w.evaluacionCompleta)],["Reglas evaluadas",(w.reglasEvaluadas||[]).join(", ")||"—"],["Reglas pendientes",(w.reglasPendientes||[]).join(", ")||"—"],["Alertas",mostrar(w.totalAlertas)],["Reglas detectadas",(w.reglasDetectadas||[]).join(", ")||"—"]]);
        if(w.alertas?.length) tablaHist(panelDefinitivo,["Regla","Tipo"],w.alertas.map(a=>[mostrar(a.regla),mostrar(a.tipo)]));
      }
      if(w?.estado) interpretar(panelDefinitivo,w.alertas||[]);
      for(const p of paneles){for(const td of p.querySelectorAll("td")){const t=td.textContent;if(t==="Rechazo")td.classList.add("wg-rojo");else if(t==="Advertencia")td.classList.add("wg-amarillo");else if(t==="Sin alerta")td.classList.add("wg-verde");}}
      nodo("p","Evaluación almacenada de la corrida; no recalculada al consultar.",bloque).className="wg-nota";

    }
    const fecha = fechaHistorial;
    const destino = nodo("div",undefined,panels[4]);
    panels[4].parentElement.open = true;
    async function consultar(){
      const solicitud = ++turnoGraficasV2;
      destino.replaceChildren();
      cuerpos.forEach(p=>{p.replaceChildren();nodo("p","Consultando evidencia…",p);});
      const aviso = nodo("p","Consultando jornada…",destino);
      if(!fecha.value){aviso.textContent="Selecciona una fecha de jornada.";cuerpos.forEach(p=>p.textContent=aviso.textContent);return;}
      try {
        const r = await window.ControlCalidadAuth.fetchAutenticado(`/api/control/jornadas?departamentoId=${encodeURIComponent(hd.value)}&fecha=${encodeURIComponent(fecha.value)}`);
        if(solicitud !== turnoGraficasV2 || !destino.isConnected) return;
        if(r.status===404){aviso.textContent="No hay jornada para esta fecha.";cuerpos.forEach(p=>p.textContent=aviso.textContent);return;}
        if(!r.ok) throw new Error(`No se pudo consultar la jornada (HTTP ${r.status}).`);
        const datos = await r.json();
        if(solicitud !== turnoGraficasV2 || !destino.isConnected) return;
        const filas = (datos.jornada?.analitos || []).filter(f=>f.estado==="registrado" && lista.some(a=>a.id===String(f.analitoId)));
        aviso.textContent = filas.length ? "Gráficas de los niveles registrados en la jornada seleccionada." : "Sin mediciones registradas para este analito en la fecha seleccionada.";
        cuerpos.forEach(p=>p.replaceChildren());
        if(!filas.length) cuerpos.forEach(p=>nodo("p","Sin registros para la fecha seleccionada.",p));
        await Promise.all([Promise.all(filas.map(f=>mostrarGraficasCapturaV2(f,destino))), ...filas.map(async f=>{
          try {
            const r=await window.ControlCalidadAuth.fetchAutenticado(`/api/control/jornadas/${encodeURIComponent(datos.jornada._id)}/historial/${encodeURIComponent(f.analitoId)}`);
            if(!r.ok) throw new Error(`Historial no disponible (HTTP ${r.status}).`);
            const evidenciaReal=await r.json();
            if(solicitud===turnoGraficasV2 && destino.isConnected) evidencia(evidenciaReal,f);
          } catch(e){if(solicitud===turnoGraficasV2) cuerpos.forEach(p=>nodo("p",e.message,p));}
        })]);
      } catch(e){if(solicitud===turnoGraficasV2){aviso.textContent=e.message;cuerpos.forEach(p=>p.textContent=e.message);}}
    }
    void consultar();
  }

  hu.addEventListener("change",cambiarHistU);hd.addEventListener("change",cambiarHistD);ha.addEventListener("change",()=>{hc="";renderHist();});document.querySelectorAll("[data-histmodo]").forEach(b=>b.addEventListener("click",()=>{hm=b.dataset.histmodo;renderHist();}));el("historialNavV2").addEventListener("click",ev=>{ev.preventDefault();el("registroPanelV2").hidden=true;el("configPanelV2").hidden=true;el("historialPanelV2").hidden=false;el("registroNavV2").removeAttribute("aria-current");el("configNavV2").setAttribute("aria-pressed","false");el("historialNavV2").setAttribute("aria-current","page");const u=hu.value||ubicacionPrincipal.value;const d=hd.value;const a=ha.value;opciones(hu,opcionesU(),u);opciones(hd,opcionesD(hu.value),d);hd.disabled=!hu.value;opciones(ha,[...new Set(analitos.filter(a=>a.u===hu.value&&a.d===hd.value).map(a=>a.nombre))].map(n=>[n,n]),a);ha.disabled=!hd.value;renderHist();});
  selector.addEventListener("change", presentar);
  actualizarPrincipal();
  const contenido = el("qc-contenido");
  const observar = new MutationObserver(()=>{if(!contenido.hidden) void cargarCatalogos();});
  observar.observe(contenido,{attributes:true,attributeFilter:["hidden"]});
  if(!contenido.hidden) void cargarCatalogos();
})();
