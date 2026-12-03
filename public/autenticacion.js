
(() => {
  "use strict";

  // limitar la comunicacion a los origenes ionic autorizados
  const origenesIonic = new Set([
    "http://localhost:8101",
    "https://localhost"
  ]);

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
    if (cerrada || window.parent === window) {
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
        id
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

    return fetch(url.href, {
      ...opciones,
      headers,
      signal,
      credentials: "omit",
      redirect: "error",
      cache: "no-store"
    });
  }

  window.ControlCalidadAuth = Object.freeze({
    fetchAutenticado
  });
})();