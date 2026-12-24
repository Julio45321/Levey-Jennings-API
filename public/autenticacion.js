(() => {
  "use strict";

  // limitar la comunicacion a los origenes ionic autorizados
  const modalidadCCI = document.querySelector('meta[name="cci-entorno"]')?.content;
  const realCCI = ["real-captura", "real-lectura"].includes(modalidadCCI);
  const incrustadoReal = realCCI && window.parent !== window;
  const tabletaHabilitada = modalidadCCI === "real-captura" &&
    document.querySelector('meta[name="cci-tableta-origen"]')?.content === "https://localhost" &&
    window.parent === window.top;
  const origenesIonic = new Set(realCCI
    ? (tabletaHabilitada ? ["https://localhost"] : [])
    : ["http://localhost:8101", "https://localhost"]);
  let autorizadoIonicReal = false;

  // identificar el origen de la ventana padre
  let origenIonic = null;

  try {
    const origenReferente = new URL(document.referrer).origin;

    if (origenesIonic.has(origenReferente)) {
      origenIonic = origenReferente;
    }
  } catch {
    origenIonic = null;
  }

  let pendiente = null;
  let cerrada = false;
  const solicitudes = new AbortController();

  // autenticar el acceso directo sin alterar la comunicacion ionic
  const directo = window.parent === window && document.querySelector('meta[name="qc-auth-mode"]')?.content === "firebase";
  let authWeb = null;
  let usuarioWeb = null;
  let autorizadoWeb = false;
  let resolverInicio;
  const inicioWeb = new Promise(resolve => { resolverInicio = resolve; });
  const sdk = window.ControlCalidadFirebase;
  const panel = document.getElementById("qc-login");
  const contenido = document.getElementById("qc-contenido");
  const mensaje = document.getElementById("qc-login-mensaje");
  const formulario = document.getElementById("qc-login-form");
  const boton = document.getElementById("qc-login-boton");
  const salir = document.getElementById("qc-salir");
  const clave = document.getElementById("qc-clave");
  const visible = document.getElementById("qc-clave-visible");
  const textoBoton = document.getElementById("qc-login-boton-texto");
  const indicador = boton?.querySelector(".qc-login-spinner");

  // controlar la visibilidad sin modificar las credenciales
  function mostrarClave(mostrar) {
    if (!clave || !visible) return;
    clave.type = mostrar ? "text" : "password";
    visible.textContent = mostrar ? "Ocultar" : "Mostrar";
    visible.setAttribute("aria-label", mostrar ? "Ocultar contraseña" : "Mostrar contraseña");
    visible.setAttribute("aria-pressed", String(mostrar));
  }
  visible?.addEventListener("click", () => mostrarClave(clave.type === "password"));

  // reflejar el estado de autenticacion en la interfaz
  function estadoCarga(cargando, deshabilitado = cargando) {
    boton.disabled = deshabilitado;
    if (indicador) indicador.hidden = !cargando;
    if (textoBoton) textoBoton.textContent = cargando ? "Verificando…" : "Iniciar sesión";
    formulario?.setAttribute("aria-busy", String(cargando));
  }
  function bloquearWeb(texto) {
    autorizadoWeb = false;
    contenido.hidden = true;
    panel.hidden = false;
    mensaje.textContent = texto;
  }
  async function cerrarWeb() {
    cerrada = true;
    solicitudes.abort();
    bloquearWeb("Cerrando sesion...");
    try { await sdk.signOut(authWeb); window.location.reload(); }
    catch { mensaje.textContent = "No se pudo cerrar la sesion. Intenta nuevamente."; }
  }
  async function iniciarWeb() {
    bloquearWeb("Comprobando sesion...");
    estadoCarga(true);
    try {
      authWeb = sdk.getAuth(sdk.initializeApp({
  apiKey: 'AIzaSyBZVxi3zTpn2S05i7_swyyAvmtWf117MrI',
  authDomain: 'abarcausuarios.firebaseapp.com',
  projectId: 'abarcausuarios',
  storageBucket: 'abarcausuarios.firebasestorage.app',
  messagingSenderId: '677991306137',
  appId: '1:677991306137:web:f8a91dfa07472724caf908'
}));
      await sdk.setPersistence(authWeb, sdk.browserSessionPersistence);
      formulario.addEventListener("submit", async evento => {
        evento.preventDefault();
        if (boton.disabled) return;
        estadoCarga(true);
        mensaje.textContent = "Verificando credenciales...";
        try {
          await sdk.signInWithEmailAndPassword(authWeb, document.getElementById("qc-correo").value.trim(), document.getElementById("qc-clave").value);
        } catch { mensaje.textContent = "No se pudo iniciar sesion. Verifica tus credenciales."; estadoCarga(false); }
        finally { document.getElementById("qc-clave").value = ""; mostrarClave(false); }
      });
      salir.addEventListener("click", cerrarWeb);
      sdk.onAuthStateChanged(authWeb, async usuario => {
        usuarioWeb = usuario;
        if (cerrada) return;
        if (!usuario) {
          bloquearWeb("Ingresa con tu cuenta autorizada.");
          estadoCarga(false);
          resolverInicio();
          return;
        }
        estadoCarga(true);
        bloquearWeb("Verificando autorizacion...");
        try {
          const token = await usuario.getIdToken();
          const respuesta = await fetch("/api/sistema/estado", {headers:{Authorization:`Bearer ${token}`}, credentials:"omit", redirect:"error", cache:"no-store", signal:solicitudes.signal});
          if (!respuesta.ok) throw new Error("Acceso no autorizado.");
          if (cerrada || authWeb.currentUser !== usuario) return;
          autorizadoWeb = true;
          const nombreVisible = document.getElementById("cciUsuarioV2");
          if (nombreVisible) { nombreVisible.textContent = usuario.displayName || ""; nombreVisible.hidden = !usuario.displayName; }
          estadoCarga(false);
          panel.hidden = true;
          contenido.hidden = false;
          salir.hidden = false;
        } catch {
          if (cerrada) return;
          bloquearWeb("Acceso no autorizado o servicio no disponible.");
          try { await sdk.signOut(authWeb); } catch {}
          mensaje.textContent = "Acceso no autorizado o servicio no disponible.";
          estadoCarga(false);
        } finally { resolverInicio(); }
      });
    } catch {
      estadoCarga(false, true);
      bloquearWeb("No se pudo inicializar la autenticacion.");
      resolverInicio();
    }
  }

  // finalizar una solicitud de token sin conservar credenciales
  function finalizar(error, token) {
    if (!pendiente) return;

    const actual = pendiente;
    pendiente = null;

    clearTimeout(actual.temporizador);

    if (error) actual.rechazar(error);
    else actual.resolver(token);
  }

  // aceptar mensajes exclusivamente de la ventana padre autorizada
  window.addEventListener("message", evento => {
    if (
      window.parent === window ||
      evento.source !== window.parent ||
      !origenesIonic.has(evento.origin) ||
      (origenIonic && evento.origin !== origenIonic)
    ) return;

    const datos = evento.data;

    if (!datos || typeof datos !== "object") return;

    if (datos.tipo === "QC_CERRAR_SESION") {
      cerrada = true;
      solicitudes.abort();
      finalizar(new Error("Sesion finalizada."));
      if (incrustadoReal) bloquearIonicReal("Sesión finalizada. Regresa a AppAbarcaLab.");
      return;
    }

    if (!pendiente || datos.id !== pendiente.id) return;

    if (datos.tipo === "QC_ERROR_TOKEN") {
      finalizar(new Error("No se pudo autenticar la sesion."));
    } else if (datos.tipo === "QC_TOKEN") {
      if (
        typeof datos.token !== "string" ||
        datos.token.length > 16384 ||
        !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(datos.token)
      ) {
        finalizar(new Error("Token invalido."));
        return;
      }

      origenIonic = evento.origin;

      finalizar(null, datos.token);
    }
  });

  // solicitar un token vigente al sdk de ionic
  function obtenerToken() {
    if (directo) {
      return inicioWeb.then(() => {
        if (cerrada || !autorizadoWeb || !usuarioWeb || authWeb.currentUser !== usuarioWeb) throw new Error("Sesion no autorizada.");
        return usuarioWeb.getIdToken();
      });
    }
    if (cerrada || window.parent === window || !origenesIonic.size) {
      return Promise.reject(
        new Error("Acceso disponible desde ionic.")
      );
    }

    if (pendiente) return pendiente.promesa;

    const id = crypto.randomUUID();

    let resolver, rechazar;

    const promesa = new Promise((resolve, reject) => {
      resolver = resolve;
      rechazar = reject;
    });

    pendiente = {
      id,
      promesa,
      resolver,
      rechazar,
      temporizador: setTimeout(
        () => finalizar(
          new Error("Tiempo de autenticacion agotado.")
        ),
        10000
      )
    };

    try {
      const mensaje = {
        tipo: "QC_SOLICITAR_TOKEN",
        id,
        ...(incrustadoReal ? { entorno: "real-captura" } : {})
      };

      if (origenIonic) {
        window.parent.postMessage(mensaje, origenIonic);
      } else {
        // solicitar el token solamente a los origenes permitidos
        for (const origen of origenesIonic) {
          window.parent.postMessage(mensaje, origen);
        }
      }
    } catch {
      finalizar(
        new Error("No se pudo comunicar con ionic.")
      );
    }

    return promesa;
  }

  // enviar credenciales solamente a rutas api del mismo origen
  async function fetchAutenticado(ruta, opciones = {}) {
    const url = new URL(ruta, window.location.href);

    if (
      url.origin !== window.location.origin ||
      !url.pathname.startsWith("/api/") ||
      url.username ||
      url.password
    ) {
      throw new Error("Destino no autorizado.");
    }

    if (incrustadoReal && !autorizadoIonicReal &&
        (url.pathname !== "/api/sistema/estado" || url.search ||
         (opciones.method || "GET") !== "GET")) {
      throw new Error("Primero debe verificarse el entorno real.");
    }
    const token = await obtenerToken();

    if (cerrada) {
      throw new Error("Sesion finalizada.");
    }

    const headers = new Headers(opciones.headers);

    headers.set("Authorization", `Bearer ${token}`);

    const signal = opciones.signal
      ? AbortSignal.any([
          opciones.signal,
          solicitudes.signal
        ])
      : solicitudes.signal;

    const respuesta = await fetch(url.href, {
      ...opciones,
      headers,
      signal,
      credentials: "omit",
      redirect: "error",
      cache: "no-store"
    });
    if (directo && [401, 403].includes(respuesta.status)) {
      void cerrarWeb();
    } else if (incrustadoReal && [401, 403].includes(respuesta.status)) {
      cerrada = true;
      solicitudes.abort();
      finalizar(new Error("Sesion no autorizada."));
      bloquearIonicReal("Acceso no autorizado. Regresa a AppAbarcaLab.");
    }
    return respuesta;
  }

  // En la tableta no se solicita contraseña en el iframe. Solo se valida el token
  // recibido del padre y la base real que confirma la API.
  function notificarEstadoIonic(estado) {
    if (origenIonic === "https://localhost" && tabletaHabilitada) {
      window.parent.postMessage({ tipo: "QC_ESTADO_REAL", entorno: "real-captura", estado }, origenIonic);
    }
  }

  function bloquearIonicReal(texto) {
    autorizadoIonicReal = false;
    contenido.hidden = true;
    panel.hidden = false;
    formulario.hidden = true;
    formulario.style.display = "none";
    mensaje.textContent = texto;
    notificarEstadoIonic("no_disponible");
  }

  async function iniciarIonicReal() {
    contenido.hidden = true;
    panel.hidden = false;
    formulario.hidden = true;
    formulario.style.display = "none";
    mensaje.textContent = "Verificando sesión de AppAbarcaLab...";
    try {
      if (!tabletaHabilitada) throw new Error("Origen no autorizado.");
      const respuesta = await fetchAutenticado("/api/sistema/estado");
      if (!respuesta.ok) throw new Error("Acceso no autorizado.");
      const estado = await respuesta.json();
      if (cerrada || estado.estado !== "operativo" || estado.modoPruebas !== false ||
          estado.baseDatos !== "cci_v2_laboratorio_real" || estado.entorno !== "real-captura" ||
          estado.escriturasHabilitadas !== true || estado.mongoDBConectado !== true ||
          !/^\d{4}-\d{2}-\d{2}$/.test(estado.fechaLaboratorio)) {
        throw new Error("Destino real no confirmado.");
      }
      autorizadoIonicReal = true;
      panel.hidden = true;
      contenido.hidden = false;
      notificarEstadoIonic("operativo");
    } catch {
      cerrada = true;
      solicitudes.abort();
      finalizar(new Error("Sesion no disponible."));
      bloquearIonicReal("Acceso no autorizado o servicio no disponible. Regresa a AppAbarcaLab e intenta de nuevo.");
    }
  }

  window.ControlCalidadAuth = Object.freeze({
    fetchAutenticado
  });
  if (directo) void iniciarWeb();
  else if (incrustadoReal) void iniciarIonicReal();
  else contenido.hidden = false;
})();