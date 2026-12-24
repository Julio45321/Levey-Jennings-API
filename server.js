const grubbsIdentidadV2 = require("./utils/grubbsIdentidadCCI_V2");
require("dotenv").config({ quiet: true });
const mongoose = require("mongoose");
if (["real","real-captura"].includes(process.env.CCI_V2_MODO)) {
  mongoose.set("autoCreate", false);
  mongoose.set("autoIndex", false);
  mongoose.set("bufferCommands", false);
}

const express = require("express");
const app = express();

// proteger las solicitudes antes de procesar datos o servir archivos
const { validarAccesoFirebaseDemo, autenticarFirebaseDemo } = require("./middleware/autenticacionFirebase");
const path = require("node:path");
const { politicaLecturaReal } = require("./config/politicaLecturaCCIReal");
const { BASE_CCI_V2, BASE_CCI_REAL, validarEntornoCCI_V2, escriturasRealesHabilitadas, esRenderReal, origenTabletaCCIReal } = require("./config/entornoCCI_V2");

// seleccionar una modalidad sin permitir acceso alternativo en demo firebase
function validarModalidadAcceso() {
  validarEntornoCCI_V2();
  validarAccesoFirebaseDemo();
  return "firebase";
}

// permitir exclusivamente archivos estaticos conocidos en demo firebase
const recursosDemo = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/historial.html", "historial.html"],
  ["/estilos.css", "estilos.css"],
  ["/app.js", "app.js"],
  ["/historial.js", "historial.js"],
  ["/autenticacion.js", "autenticacion.js"],
  ["/firebase-web.bundle.js", "firebase-web.bundle.js"]
]);

app.use((req, res, next) => {
  let modalidad, base;
  try {
    modalidad = validarModalidadAcceso();
    base = validarEntornoCCI_V2();
  } catch {
    return res.status(503).set("Cache-Control", "no-store").json({ mensaje: "Demostracion no disponible." });
  }
  if (modalidad !== "firebase") return res.status(503).end();
  res.set("Cache-Control", "no-store");
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Referrer-Policy", "no-referrer");
  const documentoTableta = ["/", "/index.html"].includes(req.path) && ["GET", "HEAD"].includes(req.method);
  const origenTableta = base === BASE_CCI_REAL && documentoTableta ? origenTabletaCCIReal() : null;
  // Las API, archivos restantes, lectura y entorno local conservan el bloqueo de incrustacion.
  res.set("Content-Security-Policy", base === BASE_CCI_REAL
    ? "frame-ancestors " + (origenTableta || "'none'")
    : "frame-ancestors 'self' http://localhost:8101 https://localhost");
  // Salud publica minima para Render. Nunca incluye estado interno, datos ni identidad.
  if (base === BASE_CCI_REAL && esRenderReal() && req.path === "/salud-cci-real" &&
      ["GET", "HEAD"].includes(req.method)) {
    const disponible = mongoose.connection.readyState === 1 && mongoose.connection.name === BASE_CCI_REAL;
    return res.status(disponible ? 200 : 503).type("text").send(disponible ? "OK" : "NO DISPONIBLE");
  }
  const archivo = recursosDemo.get(req.path);
  if (archivo && ["GET", "HEAD"].includes(req.method)) {
    // indicar la modalidad firebase en el documento servido
    if (archivo === "index.html" || archivo === "historial.html") {
      return require("node:fs").readFile(path.join(__dirname, "public", archivo), "utf8", (error, html) => {
        const marca = '<meta name="qc-auth-mode" content="basic" />';
        if (error || !html.includes(marca)) return res.status(503).end();
        let salida = html.replace(marca, '<meta name="qc-auth-mode" content="firebase" />');
        if (base === BASE_CCI_REAL) {
          const etiqueta = '<meta name="cci-entorno" content="pruebas" />';
          if (!salida.includes(etiqueta)) return res.status(503).end();
          const marcaReal = escriturasRealesHabilitadas() ? '<meta name="cci-entorno" content="real-captura" />' : '<meta name="cci-entorno" content="real-lectura" />';
          salida = salida.replace(etiqueta, marcaReal + (origenTableta ? '\n    <meta name="cci-tableta-origen" content="https://localhost" />' : ''));
          salida = salida.replace("autenticacion.js?v=b21", "autenticacion.js?v=b21p5a");
        }
        return res.type("html").send(salida);
      });
    }
    return res.sendFile(archivo, { root: path.join(__dirname, "public"), cacheControl: false, dotfiles: "deny" }, error => {
      if (error && !res.headersSent) res.status(404).end();
      else if (error) next(error);
    });
  }
  return autenticarFirebaseDemo(req, res, () => {
    if (base === BASE_CCI_REAL) return politicaLecturaReal(req, res, next, mongoose.connection, escriturasRealesHabilitadas());
    return next();
  });
});
app.use(express.json());
// los recursos estaticos se sirven exclusivamente desde la lista autorizada

// rutas del catalogo de ubicaciones cci v2
const ubicacionesRoutes = require("./routes/ubicaciones.routes");
app.use("/api/ubicaciones", ubicacionesRoutes);

// rutas del catalogo de departamentos cci v2
const departamentosRoutes = require("./routes/departamentos.routes");
app.use("/api/departamentos", departamentosRoutes);

// ruta del catalogo de equipos cci v2
const equiposRoutes = require("./routes/equipos.routes");
app.use("/api/equipos", equiposRoutes);

// ruta del catalogo de analitos cciv2
const analitosRoutes = require("./routes/analitos.routes");
app.use("/api/analitos", analitosRoutes);

// ruta del catalogo de reactivo cciv2
const reactivosRoutes = require("./routes/reactivos.routes");
app.use("/api/reactivos", reactivosRoutes);

// rutas del registro diario agrupado cci v2
const jornadasRoutes = require("./routes/jornadas.routes");
app.use("/api/control/jornadas", jornadasRoutes);

const { generarGraficaLeveyJennings } = require("./utils/grafica");
const { pruebaGrubbsPrecisa } = require("./utils/grubbs");

const { generarFirmaConjunto } = require("./utils/firmaConjunto");

const Medicion = require("./models/medicion");
const ParametroControl = require("./models/parametroControl");
const { calcularEstadisticasPrecisas } = require("./utils/estadisticas");
const Analisis = require("./models/analisis");
const CorridaControl = require("./models/corridaControl");

const { registrarParametrosDesdeGrubbs, validarParametrosControl, activarParametrosControl, activarDesdeGrubbsCompleto } = require("./services/parametrosPropios.service");

const { obtenerParametrosVigentes } = require("./utils/parametrosControl");

const {
  clasificarNivelesControl,
  ejecutarEvaluacionWestgard,
} = require("./utils/integracionWestgard");

const { calcularZScoreDecimal, calcularLimiteControlDecimal } = require("./utils/precisionEstadistica");




const {
  obtenerFechaLaboratorio,
  validarFechaCalendario,
  normalizarFechaLaboratorio,
  esFechaFuturaLaboratorio,
} = require("./utils/fechasLaboratorio");

const conectarDB = require("./config/database");

const PORT = Number(process.env.PORT || 3000);
// seleccionar la interfaz de red segun el entorno
const ENTORNO_DEMO = process.env.ENTORNO_DEMO === "true";
const HOST = process.env.RENDER === "true" ? "0.0.0.0" : (process.env.HOST || "127.0.0.1"); // permitir configurar el acceso segun el entorno

// consultar el estado real de la conexion sin modificar datos
app.get("/api/sistema/estado", (req, res) => {
  const modoPruebas = process.env.MODO_PRUEBAS === "true";
  const mongoDBConectado = mongoose.connection.readyState === 1;
  const baseDatos = mongoose.connection.name || null;
  const baseEsperada = validarEntornoCCI_V2();
  const real = baseEsperada === BASE_CCI_REAL;
  const operativo = mongoDBConectado && baseDatos === baseEsperada &&
    (real ? !modoPruebas : modoPruebas);

  res.set("Cache-Control", "no-store");
  return res.status(operativo ? 200 : 503).json({
    estado: operativo ? "operativo" : "no_disponible",
    modoPruebas,
    baseDatos,
    mongoDBConectado,
    ...(real ? { entorno: escriturasRealesHabilitadas() ? "real-captura" : "real-lectura", escriturasHabilitadas: escriturasRealesHabilitadas(),
      fechaLaboratorio: obtenerFechaLaboratorio(new Date()) } : {}),
  });
});

/**
 * ==========================================
 * REGISTRO DE CORRIDAS DE CONTROL
 * ==========================================
 */


// identificar los endpoints antiguos que no deben utilizarse

const endpointsDeshabilitados = [
  // bloquear escrituras anteriores hasta adaptar su trazabilidad a cci v2
  { metodo: "POST", ruta: /^\/api\/control\/(?:registrar-corrida|registrar-completo)\/?$/i },
  { metodo: "PATCH", ruta: /^\/api\/control\/resolver-empate\/[^/]+\/?$/i },
  { metodo: "POST", ruta: /^\/api\/control\/analisis\/[^/]+\/registrar-parametros\/?$/i },
  { metodo: "PATCH", ruta: /^\/api\/control\/parametros\/[^/]+\/(?:validar|activar)\/?$/i },

  {
    metodo: "GET",
    ruta: /^\/api\/control\/probar-grubbs-20\/?$/i,
  },
  {
    metodo: "POST",
    ruta: /^\/api\/control\/registrar\/?$/i,
  },
  {
    metodo: "POST",
    ruta: /^\/api\/control\/iniciar-analito\/?$/i,
  },
  {
    metodo: "POST",
    ruta: /^\/api\/control\/registrar-diario(?:\/[^/]+)?\/?$/i,
  },
  {
    metodo: "POST",
    ruta: /^\/api\/control\/registrar-lote\/?$/i,
  },
  {
    metodo: "POST",
    ruta: /^\/api\/control\/finalizar-analisis\/[^/]+\/?$/i,
  },
  {
  metodo: "POST",
  ruta: /^\/api\/levey-jennings\/calcular\/?$/i,
},
];

// bloquear el acceso a los endpoints antiguos

app.use((req, res, next) => {

  const endpointDeshabilitado =
    endpointsDeshabilitados.some((endpoint) =>
      endpoint.metodo === req.method &&
      endpoint.ruta.test(req.path)
    );

  if (endpointDeshabilitado) {

    return res.status(410).json({

      mensaje:
        "Este endpoint ha sido deshabilitado. Utiliza el procedimiento actualizado de control de calidad.",

      codigo: "ENDPOINT_DESHABILITADO",

    });

  }

  next();

});


// construir errores de validacion del registro
function errorRegistroL4(status, mensaje, codigo = null) {
  return Object.assign(new Error(mensaje), { status, codigo });
}

// preparar el inicio de seguimiento sin modificar el historial
async function prepararInicioSeguimientoL4({ identificacion, clasificacion, session, responsable, confirmacion }) {
  validarEntornoCCI_V2();
  const autorizado = mongoose.connection.readyState === 1 && mongoose.connection.name === validarEntornoCCI_V2() && typeof responsable === "string" && !!responsable.trim();
  if (!autorizado) {
    if (confirmacion === undefined) return [];
    throw errorRegistroL4(403, "Inicio automatico no autorizado.", "SEGUIMIENTO_NO_AUTORIZADO");
  }
  const candidatos = [];
  for (const nivel of clasificacion.nivelesIniciales) {
    const identidad = { ...identificacion, nivelControl: nivel.nombre };
    const pendiente = await Analisis.exists({ ...identidad, estado: { $in: ["en_recopilacion", "pendiente_revision", "requiere_reemplazo", "requiere_revision_empate"] } }).session(session);
    if (pendiente) continue;
    const completos = await Analisis.find({ ...identidad, estado: "completo" }).limit(2).session(session).lean();
    if (!completos.length) continue;
    if (completos.length !== 1) throw errorRegistroL4(409, "Existen varios analisis completos para el mismo nivel.", "SEGUIMIENTO_AMBIGUO");
    const a = completos[0];
    if (a.parametrosUtilizados != null || a.medicionesRequeridas !== 20 || a.totalMedicionesValidas !== 20 || !Number.isFinite(a.media) || !Number.isFinite(a.desviacionEstandar) || a.desviacionEstandar <= 0) {
      throw errorRegistroL4(409, "El analisis no permite iniciar el seguimiento automaticamente.", "SEGUIMIENTO_NO_DISPONIBLE");
    }
    // impedir la sustitucion automatica de versiones anteriores o ajenas
    const versiones = await ParametroControl.find(identidad).limit(2).session(session).lean();
    if (versiones.length > 1 || versiones.some(p => String(p.analisisOrigenId) !== String(a._id) || p.activo !== false || p.version !== 1 || p.fechaActivacion != null || p.fechaDesactivacion != null || p.activadoPor != null || p.desactivadoPor != null || p.media !== a.media || p.desviacionEstandar !== a.desviacionEstandar || !["pendiente_validacion", "validado"].includes(p.estado))) {
      throw errorRegistroL4(409, "Existen versiones que requieren revision manual.", "PARAMETROS_PENDIENTES");
    }
    candidatos.push({ analisisId: String(a._id), nivelControl: nivel.nombre, media: a.media, desviacionEstandar: a.desviacionEstandar, totalMedicionesValidas: 20 });
  }
  if (!candidatos.length && confirmacion === undefined) return [];
  if (confirmacion === undefined) {
    const error = errorRegistroL4(409, `Â¿Quieres darle seguimiento a ${identificacion.prueba}?`, "CONFIRMAR_INICIO_SEGUIMIENTO");
    error.candidatos = candidatos;
    throw error;
  }
  // comprobar que la confirmacion corresponda a los analisis y estadisticos mostrados
  if (!Array.isArray(confirmacion) || !candidatos.length || confirmacion.length !== candidatos.length || !candidatos.every(c => confirmacion.filter(v => v && v.analisisId === c.analisisId && v.nivelControl === c.nivelControl && v.media === c.media && v.desviacionEstandar === c.desviacionEstandar).length === 1)) {
    throw errorRegistroL4(409, "La confirmacion ya no coincide con los analisis disponibles. Consulta nuevamente.", "CONFIRMACION_SEGUIMIENTO_INVALIDA");
  }
  const resultados = [];
  for (const candidato of candidatos) {
    const registro = await registrarParametrosDesdeGrubbs({ analisisId: candidato.analisisId, session });
    if (registro.estado === "pendiente_validacion") await validarParametrosControl({ parametroId: registro.parametroId, responsable, session });
    else if (registro.estado !== "validado") throw errorRegistroL4(409, "Estado de parametros incompatible.");
    const activacion = await activarParametrosControl({ parametroId: registro.parametroId, responsable, session });
    resultados.push({ ...candidato, parametroId: registro.parametroId, version: activacion.versionActivada });
  }
  return resultados;
}

// procesar una corrida dentro de la transaccion del solicitante
async function procesarCorridaL4(datos, session, historico = false, responsable = null) {
    // obtener los datos enviados desde la web

    const {
      prueba,
      lote,
      equipo,
      fechaCorrida,
      numeroNiveles,
      medicionesPorNivel,
      N,
      mediciones,
    } = datos || {};

    // validar la identificacion del conjunto de control

    if (
      [prueba, lote, equipo].some(
        (campo) => typeof campo !== "string" || !campo.trim(),
      )
    ) {
      throw errorRegistroL4(400, "Debes proporcionar prueba, lote y equipo.");
    }

    const identificacion = {
      prueba: prueba.trim(),
      lote: lote.trim(),
      equipo: equipo.trim(),
    };

    // validar la fecha de la corrida

    // validar la fecha de calendario del laboratorio

    const fechaValida = validarFechaCalendario(fechaCorrida);

    if (!fechaValida) {
      throw errorRegistroL4(400, "La fecha de la corrida no es valida.");
    }

    // obtener la fecha actual del laboratorio

    const fechaHoy = obtenerFechaLaboratorio();
    if (historico ? fechaCorrida > fechaHoy : fechaCorrida !== fechaHoy) {
      throw errorRegistroL4(400, historico ? "La fecha no puede ser futura." : "El registro diario debe corresponder a la fecha actual.");
    }

    // validar la cantidad de niveles

    if (![1, 2, 3].includes(numeroNiveles)) {
      throw errorRegistroL4(400, "La corrida debe tener uno, dos o tres niveles.");
    }

    // validar la cantidad total de mediciones
    if (!Number.isSafeInteger(N) || N < 1 || N > 6 ||
        !Array.isArray(mediciones) || mediciones.length !== N) {
      throw errorRegistroL4(400, "Debes proporcionar entre una y seis mediciones coherentes con N.");
    }

    // construir la configuracion individual de cada nivel
    const grupos = new Map();
    for (const medicion of mediciones) {
      if (!medicion ||
          !["Nivel 1", "Nivel 2", "Nivel 3"].includes(medicion.nivelControl) ||
          !["bajo", "normal", "alto"].includes(medicion.tipoNivel) ||
          ![1, 2].includes(medicion.numeroMedicion) ||
          medicion.fecha !== fechaCorrida || !Number.isFinite(medicion.valor)) {
        throw errorRegistroL4(400, "Se encontro una medicion invalida.");
      }
      if (!grupos.has(medicion.nivelControl)) {
        grupos.set(medicion.nivelControl, { nombre: medicion.nivelControl, tipo: medicion.tipoNivel, numeros: new Set() });
      }
      const grupo = grupos.get(medicion.nivelControl);
      if (grupo.tipo !== medicion.tipoNivel || grupo.numeros.has(medicion.numeroMedicion)) {
        throw errorRegistroL4(400, "Tipo de nivel inconsistente o numero de medicion duplicado.");
      }
      grupo.numeros.add(medicion.numeroMedicion);
    }
    if (grupos.size !== numeroNiveles || [...grupos.values()].some(g => !g.numeros.has(1))) {
      throw errorRegistroL4(400, "Cantidad de niveles incorrecta o falta la primera medicion de un nivel.");
    }
    const niveles = [...grupos.values()].map(g => ({ nombre: g.nombre, tipo: g.tipo, cantidadMediciones: g.numeros.size })).sort((a,b) => a.nombre.localeCompare(b.nombre));
    const cantidadGeneral = niveles.every(n => n.cantidadMediciones === niveles[0].cantidadMediciones) ? niveles[0].cantidadMediciones : null;
    if (medicionesPorNivel != null && medicionesPorNivel !== cantidadGeneral) {
      throw errorRegistroL4(400, "La cantidad general no coincide con las mediciones por nivel.");
    }

    // normalizar la fecha para almacenarla en mongodb

    const fechaNormalizada = normalizarFechaLaboratorio(fechaCorrida);

    // comprobar que no exista otra corrida diaria

    const corridaExistente = await CorridaControl.findOne({
      prueba: identificacion.prueba,
      equipo: identificacion.equipo,
      fechaCorrida: fechaNormalizada,
    }).session(session);

    if (corridaExistente) {
      const error = new Error(
        "Ya existe una corrida para este analito, equipo y fecha.",
      );

      error.status = 409;
      error.codigo = "CORRIDA_DIARIA_DUPLICADA";

      throw error;
    }

    // clasificar automaticamente los niveles

    let clasificacion = await clasificarNivelesControl({
      ...identificacion,
      fechaCorrida,
      niveles,
      session,
    });

    // iniciar el seguimiento exclusivamente en el registro diario
    const seguimientoIniciado = historico ? [] : await prepararInicioSeguimientoL4({
      identificacion, clasificacion, session, responsable,
      confirmacion: datos.confirmacionSeguimiento,
    });
    if (seguimientoIniciado.length) {
      clasificacion = await clasificarNivelesControl({ ...identificacion, fechaCorrida, niveles, session });
    }

    // comprobar si existen parametros pendientes o inactivos

    // comprobar si se permite registrar mediciones iniciales

    for (const nivel of clasificacion.nivelesIniciales) {
      const conjuntoControl = {
        ...identificacion,
        nivelControl: nivel.nombre,
      };

      // comprobar si existen parametros pendientes o inactivos

      const parametrosExistentes =
        await ParametroControl.exists(conjuntoControl).session(session);

      if (parametrosExistentes) {
        const error = new Error(
          `Existen parametros para ${nivel.nombre}, ` +
            "pero no hay una version activa. " +
            "Revisa su validacion y activacion.",
        );

        error.status = 409;
        error.codigo = "PARAMETROS_PENDIENTES";

        throw error;
      }

      // comprobar si existe un analisis pendiente de resolucion

      const analisisPendiente = await Analisis.findOne({
        ...conjuntoControl,

        estado: {
          $in: [
            "en_recopilacion",
            "pendiente_revision",
            "requiere_reemplazo",
            "requiere_revision_empate",
          ],
        },
      })
        .session(session)
        .lean();

      if (analisisPendiente) {
        const mensajes = {
          en_recopilacion:
            "Existe un analisis en recopilacion que debe revisarse.",

          pendiente_revision: "Existe una medicion pendiente de investigacion.",

          requiere_reemplazo:
            "Debes registrar el reemplazo mediante el procedimiento correspondiente.",

          requiere_revision_empate:
            "Existe un empate significativo pendiente de investigacion.",
        };

        const error = new Error(
          `${nivel.nombre}: ` + mensajes[analisisPendiente.estado],
        );

        error.status = 409;
        error.codigo = "ANALISIS_GRUBBS_PENDIENTE";

        throw error;
      }

      // comprobar si grubbs ya fue completado

      const analisisCompleto = await Analisis.findOne({
        ...conjuntoControl,

        estado: "completo",
      })
        .session(session)
        .lean();

      if (analisisCompleto) {
        const error = new Error(
          `${nivel.nombre}: el analisis de Grubbs ya esta completo. ` +
            "Debes registrar, validar y activar los parametros objetivo.",
        );

        error.status = 409;
        error.codigo = "GRUBBS_COMPLETO_SIN_PARAMETROS";

        throw error;
      }

      // contar las mediciones iniciales disponibles

      const totalIniciales = await Medicion.countDocuments({
        ...conjuntoControl,

        tipoMedicion: "inicial",

        estado: "valida",

        corridaId: { $ne: null },

        analisisId: null,
      }).session(session);

      // impedir superar el conjunto inicial de 20 mediciones

      if (totalIniciales + grupos.get(nivel.nombre).numeros.size > 20) {
        const error = new Error(
          `${nivel.nombre}: ya existen ${totalIniciales} ` +
            "mediciones iniciales disponibles. La corrida superaria las 20 requeridas. " +
            "Debes revisar el conjunto antes de continuar.",
        );

        error.status = 409;
        error.codigo = "CONJUNTO_GRUBBS_COMPLETO";

        throw error;
      }
    }

    // generar el identificador de la corrida

    const corridaId = new mongoose.Types.ObjectId();

    // preparar los mapas de clasificacion

    const nivelesMap = new Map(
      clasificacion.niveles.map((nivel) => [nivel.nombre, nivel]),
    );

    const parametrosMap = new Map(
      clasificacion.parametrosPorNivel.map((parametro) => [
        parametro.nivelControl,
        parametro,
      ]),
    );

    // preparar las mediciones iniciales y de seguimiento

    const nuevasMediciones = mediciones.map((medicion, indice) => {
      const nivel = nivelesMap.get(medicion.nivelControl);

      return {
        _id: new mongoose.Types.ObjectId(),

        ...identificacion,

        nivelControl: medicion.nivelControl,

        valor: medicion.valor,

        fecha: fechaNormalizada,

        corridaId,

        numeroMedicion: medicion.numeroMedicion,

        ordenAnalitico: indice + 1,

        fechaHoraMedicion: null,

        tipoMedicion: nivel.tipoMedicion,

        estado: "valida",
      };
    });

    // ejecutar westgard antes de guardar la corrida

    const resultadoWestgard = await ejecutarEvaluacionWestgard({
      corridaId,
      fechaCorrida,
      clasificacion,
      medicionesActuales: nuevasMediciones,
      session,
    });

    // completar los datos de seguimiento

    for (const medicion of nuevasMediciones) {
      if (medicion.tipoMedicion !== "seguimiento") {
        continue;
      }

      const parametro = parametrosMap.get(medicion.nivelControl);

      medicion.parametrosUtilizados = {
        parametroId: parametro.parametroId,

        version: parametro.version,

        media: parametro.media,

        desviacionEstandar: parametro.desviacionEstandar,
      };

      medicion.zScore = calcularZScoreDecimal(
        medicion.valor,
        parametro.media,
        parametro.desviacionEstandar,
      ).toNumber();

      medicion.fechaEvaluacion =
        resultadoWestgard.evaluacionParaGuardar.fechaEvaluacion;

      medicion.versionEvaluacion =
        resultadoWestgard.evaluacionParaGuardar.versionEvaluacion;
    }

    // preparar el documento de la corrida

    const datosCorrida = {
      _id: corridaId,

      ...identificacion,

      fechaCorrida: fechaNormalizada,

      niveles: clasificacion.niveles.map(nivel => ({ ...nivel, cantidadMediciones: grupos.get(nivel.nombre).numeros.size })),

      tipoCorrida: clasificacion.tipoCorrida,

      numeroNiveles: clasificacion.niveles.length,

      medicionesPorNivel: cantidadGeneral,

      N,

      estado: resultadoWestgard.estadoCorrida,
    };

    // incorporar la evaluacion cuando corresponda

    if (resultadoWestgard.aplicaWestgard) {
      datosCorrida.evaluacionWestgard = resultadoWestgard.evaluacionParaGuardar;
    }

    // guardar la corrida de control

    const [nuevaCorrida] = await CorridaControl.create([datosCorrida], {
      session,
    });

    // guardar las mediciones relacionadas

    const medicionesGuardadas = await Medicion.insertMany(nuevasMediciones, {
      session,
    });

    // consultar el progreso de grubbs

    const progresoGrubbsPorNivel = [];

    for (const nivel of clasificacion.nivelesIniciales) {
      const conjunto = await obtenerConjuntoGrubbs({
        ...identificacion,
        nivelControl: nivel.nombre,
        session,
      });

      let analisisAutomatico = null;

      // ejecutar grubbs cuando existan 20 mediciones

      if (conjunto.conjuntoCompleto) {
        analisisAutomatico = await crearAnalisisGrubbsAutomatico({
          ...identificacion,
          nivelControl: nivel.nombre,
          session,
        });
      }

      progresoGrubbsPorNivel.push({
        nivelControl: nivel.nombre,

        medicionesAcumuladas: conjunto.totalSeleccionadas,

        medicionesRequeridas: 20,

        medicionesFaltantes: Math.max(0, 20 - conjunto.totalSeleccionadas),

        conjuntoCompleto: conjunto.conjuntoCompleto,

        analisisAutomatico,
      });
    }

    return {
      mensaje: "Corrida de control registrada correctamente.",

      corridaId: nuevaCorrida._id,

      ...identificacion,

      fechaCorrida,

      numeroNiveles,

      medicionesPorNivel: cantidadGeneral,

      N,

      tipoCorrida: clasificacion.tipoCorrida,

      estado: nuevaCorrida.estado,

      totalMedicionesGuardadas: medicionesGuardadas.length,

      niveles: clasificacion.niveles.map(nivel => ({ ...nivel, cantidadMediciones: grupos.get(nivel.nombre).numeros.size })),

      aplicaGrubbs: clasificacion.aplicaGrubbs,

      aplicaWestgard: clasificacion.aplicaWestgard,

      progresoGrubbsPorNivel,
      seguimientoIniciado,

      evaluacionWestgard: resultadoWestgard.evaluacion,

      resumenHistorialWestgard: resultadoWestgard.resumenHistorial || null,

      mediciones: medicionesGuardadas,
    };
}

// conservar el registro diario con su propia transaccion
app.post("/api/control/registrar-corrida", async (req, res) => {
  let session = null;
  try {
    session = await mongoose.startSession();
    session.startTransaction();
    const resultado = await procesarCorridaL4(req.body, session, false, req.usuarioFirebase?.uid);
    await confirmarTransaccion(session);
    return res.status(201).json(resultado);
  } catch (error) {
    console.error("Error al registrar el control:", error);

    // comprobar si la confirmacion es desconocida

    const confirmacionDesconocida =
      typeof error.hasErrorLabel === "function" &&
      error.hasErrorLabel("UnknownTransactionCommitResult");

    if (confirmacionDesconocida) {
      return res.status(503).json({
        mensaje: "No se pudo confirmar el registro de la corrida.",

        accion: "Consulta los registros antes de repetir la solicitud.",
      });
    }

    // revertir las operaciones cuando exista un error

    if (session?.inTransaction()) {
      await session.abortTransaction().catch(console.error);
    }

    // controlar los conflictos de escritura

    const conflicto =
      error.code === 11000 ||
      error.code === 112 ||
      (typeof error.hasErrorLabel === "function" &&
        error.hasErrorLabel("TransientTransactionError"));

    if (conflicto) {
      console.error("Diagnostico de conflicto:", {
  codigo: error.code,
  nombre: error.codeName,
  mensaje: error.message,
  indice: error.keyPattern,
  valores: error.keyValue,
  etiquetas: error.errorLabels
});
      return res.status(409).json({
        mensaje: "Existe una corrida equivalente o un conflicto de escritura.",

        accion: "Consulta los registros antes de intentar nuevamente.",
      });
    }

    // devolver los errores de validacion controlados

    if ([400, 403, 404, 409, 422].includes(error.status)) {
      return res.status(error.status).json({
        mensaje: error.message,

        codigo: error.codigo || null,
        ...(error.candidatos ? { candidatos: error.candidatos } : {}),
      });
    }

    // controlar los errores internos

    return res.status(500).json({
      mensaje: "Error al procesar la corrida de control.",

      error: error.message,
    });
  } finally {
    // cerrar la sesion de mongodb

    if (session) {
      await session.endSession();
    }
  }
});



// preparar las corridas completas antes de escribir en mongodb
function prepararRegistroCompletoL4(datos) {
  const { prueba, lote, equipo, niveles } = datos || {};
  const fallo = mensaje => { throw errorRegistroL4(400, mensaje); };
  if ([prueba,lote,equipo].some(v => typeof v !== "string" || !v.trim())) fallo("Debes proporcionar prueba, lote y equipo.");
  if (!Array.isArray(niveles) || niveles.length < 1 || niveles.length > 3) fallo("Configura de uno a tres niveles.");
  const nombres = new Set();
  const dias = new Map();
  for (const nivel of niveles) {
    if (!nivel || !["Nivel 1","Nivel 2","Nivel 3"].includes(nivel.nombre) || nombres.has(nivel.nombre) || !["bajo","normal","alto"].includes(nivel.tipo)) fallo("Nivel invalido o duplicado.");
    nombres.add(nivel.nombre);
    if (!Array.isArray(nivel.mediciones) || nivel.mediciones.length !== 20) fallo(`${nivel.nombre}: se requieren exactamente 20 mediciones.`);
    for (const m of nivel.mediciones) {
      if (!m || !validarFechaCalendario(m.fecha) || m.fecha > obtenerFechaLaboratorio() || !Number.isFinite(m.valor)) fallo(`${nivel.nombre}: fecha o valor invalido.`);
      if (!dias.has(m.fecha)) dias.set(m.fecha, new Map());
      const grupos = dias.get(m.fecha);
      if (!grupos.has(nivel.nombre)) grupos.set(nivel.nombre, []);
      const grupo = grupos.get(nivel.nombre);
      if (grupo.length >= 2) fallo(`${nivel.nombre}: maximo dos mediciones por fecha.`);
      grupo.push({ nivelControl: nivel.nombre, tipoNivel: nivel.tipo, numeroMedicion: grupo.length + 1, fecha: m.fecha, valor: m.valor });
    }
  }
  return [...dias.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([fechaCorrida, grupos]) => {
    if (grupos.size !== nombres.size) fallo(`${fechaCorrida}: faltan niveles de control en la corrida.`);
    const mediciones = [...grupos.entries()].sort(([a],[b]) => a.localeCompare(b)).flatMap(([,grupo]) => grupo);
    return { prueba: prueba.trim(), lote: lote.trim(), equipo: equipo.trim(), fechaCorrida, numeroNiveles: nombres.size, N: mediciones.length, mediciones };
  });
}

// registrar el conjunto completo de forma atomica y cronologica
app.post("/api/control/registrar-completo", async (req, res) => {
  let session = null;
  try {
    const corridas = prepararRegistroCompletoL4(req.body);
    session = await mongoose.startSession();
    session.startTransaction();
    const primera = corridas[0];
    // impedir inserciones retrospectivas que alteren evaluaciones ya guardadas
    const posterior = await CorridaControl.exists({ prueba: primera.prueba, equipo: primera.equipo, fechaCorrida: { $gte: normalizarFechaLaboratorio(primera.fechaCorrida) } }).session(session);
    if (posterior) throw errorRegistroL4(409, "Existe una corrida en la fecha inicial o posterior. Consulta el historial antes de registrar.", "HISTORIAL_SUPERPUESTO");
    const resultados = [];
    for (const corrida of corridas) resultados.push(await procesarCorridaL4(corrida, session, true));
  
    await confirmarTransaccion(session);
    return res.status(201).json({ mensaje: "Registro completo guardado correctamente.", totalCorridas: resultados.length, totalMedicionesGuardadas: resultados.reduce((n,r) => n+r.totalMedicionesGuardadas,0), corridas: resultados });
  } catch (error) {
    console.error("Error al registrar el control:", error);

    // comprobar si la confirmacion es desconocida

    const confirmacionDesconocida =
      typeof error.hasErrorLabel === "function" &&
      error.hasErrorLabel("UnknownTransactionCommitResult");

    if (confirmacionDesconocida) {
      return res.status(503).json({
        mensaje: "No se pudo confirmar el registro de la corrida.",

        accion: "Consulta los registros antes de repetir la solicitud.",
      });
    }

    // revertir las operaciones cuando exista un error

    if (session?.inTransaction()) {
      await session.abortTransaction().catch(console.error);
    }

    // controlar los conflictos de escritura

    const conflicto =
      error.code === 11000 ||
      error.code === 112 ||
      (typeof error.hasErrorLabel === "function" &&
        error.hasErrorLabel("TransientTransactionError"));

    if (conflicto) {
      console.error("Diagnostico de conflicto:", {
  codigo: error.code,
  nombre: error.codeName,
  mensaje: error.message,
  indice: error.keyPattern,
  valores: error.keyValue,
  etiquetas: error.errorLabels
});
      return res.status(409).json({
        mensaje: "Existe una corrida equivalente o un conflicto de escritura.",

        accion: "Consulta los registros antes de intentar nuevamente.",
      });
    }

    // devolver los errores de validacion controlados

    if ([400, 404, 409, 422].includes(error.status)) {
      return res.status(error.status).json({
        mensaje: error.message,

        codigo: error.codigo || null,
      });
    }

    // controlar los errores internos

    return res.status(500).json({
      mensaje: "Error al procesar la corrida de control.",

      error: error.message,
    });
  } finally {
    // cerrar la sesion de mongodb

    if (session) {
      await session.endSession();
    }
  }
});



// consultar una corrida de control y su evaluacion original

app.get("/api/control/corridas/:corridaId", async (req, res) => {

  try {

    const { corridaId } = req.params;

    // validar el identificador de la corrida

    if (!mongoose.isValidObjectId(corridaId)) {

      return res.status(400).json({
        mensaje: "El identificador de la corrida no es valido.",
        codigo: "CORRIDA_ID_INVALIDO",
      });

    }

    // recuperar la corrida almacenada

    const corrida = await CorridaControl.findById(
      corridaId
    ).lean();

    if (!corrida) {

      return res.status(404).json({
        mensaje: "No se encontro la corrida de control.",
        codigo: "CORRIDA_NO_ENCONTRADA",
      });

    }

    // recuperar las mediciones asociadas a la corrida

    const mediciones = await Medicion.find({

      corridaId: corrida._id,

    })
      .sort({
        nivelControl: 1,
        numeroMedicion: 1,
        _id: 1,
      })
      .lean();

    // verificar la cantidad de mediciones almacenadas

    if (mediciones.length !== corrida.N) {

      return res.status(409).json({

        mensaje:
          "La cantidad de mediciones no coincide con la corrida registrada.",

        codigo: "CORRIDA_INCONSISTENTE",

        corridaId: corrida._id,

        medicionesEsperadas: corrida.N,

        medicionesEncontradas: mediciones.length,

      });

    }

    // separar las mediciones por etapa de control

    const medicionesIniciales = mediciones.filter(
      (m) => m.tipoMedicion === "inicial"
    );

    const medicionesSeguimiento = mediciones.filter(
      (m) => m.tipoMedicion === "seguimiento"
    );

    // verificar la clasificacion de las mediciones

    if (
      medicionesIniciales.length +
      medicionesSeguimiento.length !== mediciones.length
    ) {

      return res.status(409).json({

        mensaje:
          "La corrida contiene mediciones con una clasificacion inconsistente.",

        codigo: "CLASIFICACION_INCONSISTENTE",

      });

    }

    // comprobar que exista la evaluacion cuando corresponda

    if (
  medicionesSeguimiento.length > 0 &&
  (
    !corrida.evaluacionWestgard ||
    !corrida.evaluacionWestgard.estado ||
    !corrida.evaluacionWestgard.fechaEvaluacion ||
    !corrida.evaluacionWestgard.versionEvaluacion
  )
) {

      return res.status(409).json({

        mensaje:
          "La corrida contiene mediciones de seguimiento sin una evaluacion almacenada.",

        codigo: "EVALUACION_WESTGARD_NO_ENCONTRADA",

      });

    }

    // devolver la evidencia original sin recalcular westgard

    return res.status(200).json({

      mensaje: "Corrida de control consultada correctamente.",

      corridaId: corrida._id,

      prueba: corrida.prueba,

      lote: corrida.lote,

      equipo: corrida.equipo,

      fechaCorrida: corrida.fechaCorrida,

      tipoCorrida: corrida.tipoCorrida,

      estado: corrida.estado,

      numeroNiveles: corrida.numeroNiveles,

      medicionesPorNivel: corrida.medicionesPorNivel,

      N: corrida.N,

      niveles: corrida.niveles,

      aplicaGrubbs: medicionesIniciales.length > 0,

      aplicaWestgard: medicionesSeguimiento.length > 0,

      resumen: {

        totalMediciones: mediciones.length,

        totalIniciales: medicionesIniciales.length,

        totalSeguimiento: medicionesSeguimiento.length,

      },

     evaluacionWestgard:
  medicionesSeguimiento.length > 0
    ? corrida.evaluacionWestgard
    : null,

      mediciones,

      fechaRegistro: corrida.createdAt,

      consultaRetrospectiva: true,

      evaluacionRecalculada: false,

    });

  } catch (error) {

    console.error(
      "Error al consultar la corrida de control:",
      error
    );

    return res.status(500).json({

      mensaje:
        "Ocurrio un error al consultar la corrida de control.",

    });

  }

});


// Endpoint para consultar las mediciones de un nivel especÃ­fico de una corrida

/**
 * ==========================================
 * CONSULTAR MEDICIONES POR NIVEL DE CONTROL
 * ==========================================
 */

app.get("/api/control/mediciones-por-nivel", async (req, res) => {
  try {
    const { prueba, nivelControl, lote, equipo } = req.query;

    // ==========================================
    // 1. VALIDAR PARÃMETROS OBLIGATORIOS
    // ==========================================

    if (
      typeof prueba !== "string" ||
      !prueba.trim() ||
      typeof nivelControl !== "string" ||
      !nivelControl.trim() ||
      typeof lote !== "string" ||
      !lote.trim() ||
      typeof equipo !== "string" ||
      !equipo.trim()
    ) {
      return res.status(400).json({
        mensaje: "Debes proporcionar prueba, nivelControl, lote y equipo.",
      });
    }

    // Limpiar espacios
    const pruebaLimpia = prueba.trim();
    const nivelLimpio = nivelControl.trim();
    const loteLimpio = lote.trim();
    const equipoLimpio = equipo.trim();

    // ==========================================
    // 2. CONSULTAR ANÃLISIS ACTIVO DEL NIVEL
    // ==========================================

    const analisisActivo = await Analisis.findOne({
      prueba: pruebaLimpia,
      nivelControl: nivelLimpio,
      lote: loteLimpio,
      equipo: equipoLimpio,
      estado: {
        $in: [
          "en_recopilacion",
          "pendiente_revision",
          "requiere_reemplazo",
          "requiere_revision_empate",
        ],
      },
    })
      .select("_id estado medicionesRequeridas totalMedicionesValidas")
      .lean();

    // consultar el Ãºltimo anÃ¡lisis completo del nivel
    const ultimoAnalisisCompleto = await Analisis.findOne({
      prueba: pruebaLimpia,
      nivelControl: nivelLimpio,
      lote: loteLimpio,
      equipo: equipoLimpio,
      estado: "completo",
    })
      .sort({ createdAt: -1, _id: -1 })
      .select(
        "_id estado media desviacionEstandar coeficienteVariacion " +
          "totalMediciones totalMedicionesValidas medicionesRequeridas " +
          "mediciones analisisGrubbs createdAt",
      )
      .lean();

    // ==========================================
    // 3. CONSULTAR MEDICIONES EN MONGODB
    // ==========================================

    // Buscar mediciones vÃ¡lidas que pertenezcan
    // a una corrida y no tengan anÃ¡lisis asignado

    // consultar exclusivamente mediciones iniciales disponibles para grubbs

    const mediciones = await Medicion.find({
      prueba: pruebaLimpia,
      nivelControl: nivelLimpio,
      lote: loteLimpio,
      equipo: equipoLimpio,
      tipoMedicion: "inicial",
      estado: "valida",
      corridaId: { $ne: null },
      analisisId: null,
    })
      .sort({ fecha: 1, ordenAnalitico: 1, _id: 1 })
      .lean();

    // ==========================================
    // 4. CALCULAR PROGRESO PARA GRUBBS
    // ==========================================

    const totalMediciones = mediciones.length;
    const medicionesRequeridas = 20;

    const medicionesFaltantes = Math.max(
      0,
      medicionesRequeridas - totalMediciones,
    );

    const conjuntoCompleto = totalMediciones >= medicionesRequeridas;

    // ==========================================
    // 5. PREPARAR CONJUNTO DE 20 MEDICIONES
    // ==========================================

    const medicionesParaGrubbs = mediciones.slice(0, medicionesRequeridas);

    const listoParaGrubbs =
      medicionesParaGrubbs.length === medicionesRequeridas;

    const datosParaGrubbs = medicionesParaGrubbs.map((medicion) => ({
      id: medicion._id,
      fecha: medicion.fecha,
      valor: medicion.valor,
    }));

    // ==========================================
    // 6. CONTROL DE EJECUCIÃ“N DE GRUBBS
    // ==========================================

    let estadoGrubbs = "incompleto";
    let mensajeGrubbs = "";
    let resultadoGrubbs = null;

    if (listoParaGrubbs) {
      resultadoGrubbs = pruebaGrubbsPrecisa(
        datosParaGrubbs.map((medicion) => ({
          fecha: medicion.fecha,
          valor: medicion.valor,
        })),
      );

      // Validar que el cÃ¡lculo se realizÃ³
      if (!resultadoGrubbs || resultadoGrubbs.error) {
        throw new Error(
          resultadoGrubbs?.error || "No se pudo realizar la prueba de Grubbs.",
        );
      }

      estadoGrubbs = "analizado";

      // ==========================================
      // IDENTIFICAR MEDICIÃ“N SOSPECHOSA
      // ==========================================

      if (resultadoGrubbs.esAtipico) {
        const indice = resultadoGrubbs.indiceSospechoso;

        const medicionSospechosa = datosParaGrubbs[indice];

        if (!medicionSospechosa) {
          throw new Error("No se pudo identificar la mediciÃ³n sospechosa.");
        }

        resultadoGrubbs.medicionSospechosa = {
          id: medicionSospechosa.id,
          fecha: medicionSospechosa.fecha,
          valor: medicionSospechosa.valor,
          nivelControl: nivelLimpio,
        };

        mensajeGrubbs =
          "Se detectÃ³ un resultado atÃ­pico. " +
          "Es necesario investigar y documentar la mediciÃ³n.";
      } else if (resultadoGrubbs.requiereRevisionEmpate) {
        estadoGrubbs = "requiere_revision_empate";

        mensajeGrubbs =
          "Se detectÃ³ un empate significativo entre los valores extremos. " +
          "Es necesario investigar el conjunto de mediciones.";
      } else {
        mensajeGrubbs =
          "Prueba de Grubbs realizada correctamente. " +
          "No se detectaron resultados atÃ­picos.";
      }
    } else {
      estadoGrubbs = "incompleto";

      mensajeGrubbs =
        `Faltan ${medicionesFaltantes} mediciones ` +
        "para completar el conjunto de Grubbs.";
    }

    // ==========================================
    // 7. DEVOLVER RESULTADOS
    // ==========================================

    return res.status(200).json({
      mensaje: "Mediciones consultadas correctamente.",

      prueba: pruebaLimpia,
      nivelControl: nivelLimpio,
      lote: loteLimpio,
      equipo: equipoLimpio,

      // devolver la informaciÃ³n del anÃ¡lisis activo
      analisisActivo: analisisActivo
        ? {
            id: analisisActivo._id,
            estado: analisisActivo.estado,
            medicionesRequeridas: analisisActivo.medicionesRequeridas,
            totalMedicionesValidas: analisisActivo.totalMedicionesValidas,
          }
        : null,

      // devolver el Ãºltimo anÃ¡lisis completo almacenado
      ultimoAnalisisCompleto: ultimoAnalisisCompleto
        ? {
            id: ultimoAnalisisCompleto._id,
            estado: ultimoAnalisisCompleto.estado,
            media: ultimoAnalisisCompleto.media,
            desviacionEstandar: ultimoAnalisisCompleto.desviacionEstandar,
            coeficienteVariacion: ultimoAnalisisCompleto.coeficienteVariacion,
            totalMediciones: ultimoAnalisisCompleto.totalMediciones,
            totalMedicionesValidas:
              ultimoAnalisisCompleto.totalMedicionesValidas,
            medicionesRequeridas: ultimoAnalisisCompleto.medicionesRequeridas,
            mediciones: ultimoAnalisisCompleto.mediciones,
            analisisGrubbs: ultimoAnalisisCompleto.analisisGrubbs,
            fechaCreacion: ultimoAnalisisCompleto.createdAt,
          }
        : null,

      totalMediciones,

      progresoGrubbs: {
        medicionesRequeridas,
        medicionesAcumuladas: totalMediciones,
        medicionesFaltantes,
        conjuntoCompleto,
        listoParaGrubbs,
        totalSeleccionadas: medicionesParaGrubbs.length,
      },

      datosParaGrubbs,

      controlGrubbs: {
        estado: estadoGrubbs,
        mensaje: mensajeGrubbs,
        resultado: resultadoGrubbs,
      },

      mediciones,
    });
  } catch (error) {
    console.error("Error al consultar mediciones por nivel:", error);

    return res.status(500).json({
      mensaje: "Error al consultar las mediciones.",
      error: error.message,
    });
  }
});

/**
 * ==========================================
 * PRUEBA TEMPORAL DE GRUBBS CON 20 MEDICIONES
 * ==========================================
 */

app.get("/api/control/probar-grubbs-20", async (req, res) => {
  try {
    // Datos ficticios para comprobar el cÃ¡lculo
    const valores = [
      100, 101, 99, 102, 98, 100, 101, 99, 102, 100, 98, 101, 100, 99, 102, 101,
      100, 98, 99, 150,
    ];
    // Preparar las 20 mediciones con fechas
    const mediciones = valores.map((valor, index) => ({
      fecha: new Date(Date.UTC(2026, 10, index + 1, 12)),
      valor,
    }));

    // Ejecutar nuestra funciÃ³n existente
    const resultadoGrubbs = pruebaGrubbsPrecisa(mediciones);

    if (resultadoGrubbs.esAtipico) {
      const indice = resultadoGrubbs.indiceSospechoso;

      const medicionSospechosa = mediciones[indice];

      if (!medicionSospechosa) {
        throw new Error("No se pudo identificar la mediciÃ³n sospechosa.");
      }

      resultadoGrubbs.medicionSospechosa = {
        indice,
        fecha: medicionSospechosa.fecha,
        valor: medicionSospechosa.valor,
      };
    }

    // ==========================================
    // GENERAR ALERTA DE RESULTADO ATÃPICO
    // ==========================================

    let alertaGrubbs = null;

    if (resultadoGrubbs.esAtipico) {
      const fechaSospechosa = new Date(resultadoGrubbs.fechaValorSospechoso);

      const fechaFormateada = fechaSospechosa
        .toISOString()
        .slice(0, 10)
        .split("-")
        .reverse()
        .join("/");

      alertaGrubbs = {
        tipo: "atipico",
        fecha: fechaFormateada,
        valor: resultadoGrubbs.valorSospechoso,
        mensaje:
          `Resultado atÃ­pico detectado: ${fechaFormateada} - ` +
          `Valor: ${resultadoGrubbs.valorSospechoso}. ` +
          "Se requiere investigaciÃ³n y documentaciÃ³n.",
      };
    }

    // ==========================================
    // PREPARAR TABLA DE RESULTADOS DE GRUBBS
    // ==========================================

    const tablaGrubbs = [
      {
        parametro: "NÃºmero de mediciones",
        calculo: "n",
        resultado: resultadoGrubbs.numeroMediciones,
        unidades: "datos",
      },
      {
        parametro: "Media aritmÃ©tica",
        calculo: "Î£xi / n",
        resultado: resultadoGrubbs.media,
        unidades: "",
      },
      {
        parametro: "DesviaciÃ³n estÃ¡ndar",
        calculo: "s",
        resultado: resultadoGrubbs.desviacionEstandar,
        unidades: "",
      },
      {
        parametro: "Valor mÃ­nimo",
        calculo: "xmin",
        resultado: resultadoGrubbs.valorMinimo,
        unidades: "",
      },
      {
        parametro: "Valor mÃ¡ximo",
        calculo: "xmax",
        resultado: resultadoGrubbs.valorMaximo,
        unidades: "",
      },
      {
        parametro: "Distancia mÃ¡xima",
        calculo: "max(|xi - media|)",
        resultado: resultadoGrubbs.distanciaMaxima,
        unidades: "",
      },
      {
        parametro: "EstadÃ­stico G",
        calculo: "Distancia mÃ¡xima / desviaciÃ³n estÃ¡ndar",
        resultado: resultadoGrubbs.estadisticoG,
        unidades: "Adimensional",
      },
      {
        parametro: "Valor crÃ­tico",
        calculo: "G crÃ­tico (n=20, Î±=0.05)",
        resultado: resultadoGrubbs.valorCritico,
        unidades: "Adimensional",
      },

      {
        parametro: "Distancia inferior",
        calculo: "|Media - valor mÃ­nimo|",
        resultado: resultadoGrubbs.distanciaInferior,
        unidades: "",
      },
      {
        parametro: "Distancia superior",
        calculo: "|Valor mÃ¡ximo - media|",
        resultado: resultadoGrubbs.distanciaSuperior,
        unidades: "",
      },
      {
        parametro: "Nivel de significancia",
        calculo: "Î±",
        resultado: resultadoGrubbs.nivelSignificancia,
        unidades: "Adimensional",
      },
      {
        parametro: "Valor sospechoso",
        calculo: "Valor con mayor distancia absoluta",
        resultado: resultadoGrubbs.valorSospechoso,
        unidades: "",
      },
      {
        parametro: "Lado sospechoso",
        calculo: "Superior o inferior",
        resultado: resultadoGrubbs.ladoSospechoso,
        unidades: "",
      },
      {
        parametro: "Resultado de Grubbs",
        calculo: "G > G crÃ­tico",
        resultado: resultadoGrubbs.resultado,
        unidades: "",
      },
    ];

    return res.status(200).json({
      mensaje: "Prueba de Grubbs ejecutada correctamente.",
      totalMediciones: mediciones.length,
      resultadoGrubbs,
      tablaGrubbs,
      alertaGrubbs,
    });
  } catch (error) {
    console.error("Error al probar Grubbs:", error);

    return res.status(500).json({
      mensaje: "Error al ejecutar la prueba de Grubbs.",
      error: error.message,
    });
  }
});

// Endpoint para registrar una mediciÃ³n individual

app.post("/api/control/registrar", async (req, res) => {
  try {
    const { prueba, nivelControl, valor, fecha, lote, equipo } = req.body;

    // Validar campos obligatorios
    if (
      !prueba ||
      !nivelControl ||
      valor === undefined ||
      !fecha ||
      !lote ||
      !equipo
    ) {
      return res.status(400).json({
        mensaje: "Todos los campos son obligatorios",
      });
    }

    // Validar valor numÃ©rico
    if (typeof valor !== "number" || !Number.isFinite(valor)) {
      return res.status(400).json({
        mensaje: "El valor debe ser un nÃºmero vÃ¡lido",
      });
    }

    // Validar fecha
    const fechaMedicion = new Date(fecha);

    if (isNaN(fechaMedicion.getTime())) {
      return res.status(400).json({
        mensaje: "La fecha no es vÃ¡lida",
      });
    }

    // Crear mediciÃ³n
    const nuevaMedicion = new Medicion({
      prueba,
      nivelControl,
      valor,
      fecha: fechaMedicion,
      lote,
      equipo,
    });

    // Guardar en MongoDB
    await nuevaMedicion.save();

    res.status(201).json({
      mensaje: "MediciÃ³n registrada correctamente",
      medicion: nuevaMedicion,
    });
  } catch (error) {
    console.error("Error al registrar mediciÃ³n:", error);

    res.status(500).json({
      mensaje: "Error al registrar la mediciÃ³n",
      error: error.message,
    });
  }
});

// Enpoint para iniciar un nuevo registro de analito sin necesidad de enviar las 20 mediciones
app.post("/api/control/iniciar-analito", async (req, res) => {
  try {
    const { prueba, nivelControl, lote, equipo, fecha, valor } = req.body || {};

    // Validar los datos de identificaciÃ³n
    const campos = [prueba, nivelControl, lote, equipo];

    if (campos.some((campo) => typeof campo !== "string" || !campo.trim())) {
      return res.status(400).json({
        mensaje: "Debes proporcionar prueba, nivelControl, lote y equipo.",
      });
    }

    // Validar fecha y valor
    if (
      typeof fecha !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(fecha) ||
      !Number.isFinite(Date.parse(fecha)) ||
      typeof valor !== "number" ||
      !Number.isFinite(valor)
    ) {
      return res.status(400).json({
        mensaje:
          "Debes proporcionar una fecha YYYY-MM-DD y un valor numÃ©rico vÃ¡lido.",
      });
    }

    const identificacion = {
      prueba: prueba.trim(),
      nivelControl: nivelControl.trim(),
      lote: lote.trim(),
      equipo: equipo.trim(),
    };

    // Evitar iniciar otro anÃ¡lisis inicial activo
    // para la misma combinaciÃ³n.
    const analisisExistente = await Analisis.findOne({
      ...identificacion,
      estado: {
        $in: ["en_recopilacion", "pendiente_revision", "requiere_reemplazo"],
      },
    });

    if (analisisExistente) {
      return res.status(409).json({
        mensaje: "Ya existe un anÃ¡lisis inicial activo para este control.",
        analisisId: analisisExistente._id,
      });
    }

    // Crear un identificador para relacionar ambos registros
    const analisisId = new mongoose.Types.ObjectId();

    // Crear el anÃ¡lisis inicial
    const analisis = await Analisis.create({
      _id: analisisId,
      ...identificacion,
      estado: "en_recopilacion",
      medicionesRequeridas: 20,
      totalMedicionesValidas: 1,
      totalMediciones: 1,
      mediciones: [
        {
          fecha: new Date(`${fecha}T12:00:00.000Z`),
          valor,
        },
      ],
    });

    try {
      // Guardar la primera mediciÃ³n
      const medicion = await Medicion.create({
        ...identificacion,
        fecha: new Date(`${fecha}T12:00:00.000Z`),
        valor,
        tipoMedicion: "inicial",
        analisisId: analisis._id,
        estado: "valida",
      });

      return res.status(201).json({
        mensaje: "Analito iniciado y primera mediciÃ³n registrada.",
        analisisId: analisis._id,
        analisis,
        medicion,
        progreso: {
          registradas: 1,
          requeridas: 20,
          faltantes: 19,
        },
      });
    } catch (errorMedicion) {
      // Evitar dejar un anÃ¡lisis sin su primera mediciÃ³n
      await Analisis.findByIdAndDelete(analisis._id);
      throw errorMedicion;
    }
  } catch (error) {
    console.error("Error al iniciar analito:", error);

    return res.status(500).json({
      mensaje: "Error al iniciar el registro del analito.",
      error: error.message,
    });
  }
});

/**
 * Agregar una mediciÃ³n inicial diaria
 * a un anÃ¡lisis existente.
 */
app.post("/api/control/registrar-diario/:analisisId", async (req, res) => {
  try {
    const { analisisId } = req.params;
    const { fecha, valor } = req.body || {};

    // Validar ID
    if (!mongoose.Types.ObjectId.isValid(analisisId)) {
      return res.status(400).json({
        mensaje: "El ID del anÃ¡lisis no es vÃ¡lido.",
      });
    }

    // Validar fecha y valor
    if (
      typeof fecha !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(fecha) ||
      !Number.isFinite(Date.parse(fecha)) ||
      typeof valor !== "number" ||
      !Number.isFinite(valor)
    ) {
      return res.status(400).json({
        mensaje:
          "Debes proporcionar una fecha YYYY-MM-DD y un valor numÃ©rico vÃ¡lido.",
      });
    }

    // Buscar anÃ¡lisis
    const analisis = await Analisis.findById(analisisId);

    if (!analisis) {
      return res.status(404).json({
        mensaje: "No se encontrÃ³ el anÃ¡lisis.",
      });
    }

    if (analisis?.estado === "interrumpido") {
      return res.status(409).json({
        mensaje: "El analisis fue interrumpido por la finalizacion de un lote.",
        codigo: "ANALISIS_INTERRUMPIDO",
      });
    }

    if (analisis.estado !== "en_recopilacion") {
      return res.status(409).json({
        mensaje: "El anÃ¡lisis no estÃ¡ en etapa de recopilaciÃ³n.",
      });
    }

    // Consultar mediciones iniciales relacionadas
    const mediciones = await Medicion.find({
      analisisId: analisis._id,
      tipoMedicion: "inicial",
    });

    const requeridas = analisis.medicionesRequeridas || 20;

    if (mediciones.length >= requeridas) {
      return res.status(409).json({
        mensaje:
          "Ya se registraron las 20 mediciones iniciales. Corresponde realizar la evaluaciÃ³n de Grubbs.",
      });
    }

    const fechaMedicion = new Date(`${fecha}T12:00:00.000Z`);

    // Iniciar una sesiÃ³n de MongoDB
    session = await mongoose.startSession();

    // Iniciar una transacciÃ³n para proteger el reemplazo
    session.startTransaction();

    // Consultar nuevamente el anÃ¡lisis dentro de la transacciÃ³n
    const analisisEnTransaccion =
      await Analisis.findById(analisisId).session(session);

    if (!analisisEnTransaccion) {
      throw new Error("El anÃ¡lisis ya no existe al iniciar la transacciÃ³n.");
    }

    // Utilizar el documento consultado dentro de la transacciÃ³n
    analisis = analisisEnTransaccion;

    // Comprobar nuevamente el estado del anÃ¡lisis
    // dentro de la transacciÃ³n
    if (analisis.estado !== "requiere_reemplazo") {
      await session.abortTransaction();

      return res.status(409).json({
        mensaje: "El anÃ¡lisis ya no estÃ¡ esperando mediciones de reemplazo.",
        estadoActual: analisis.estado,
      });
    }

    // Registrar nueva mediciÃ³n

    // Registrar la mediciÃ³n dentro de la transacciÃ³n
    const [nuevaMedicion] = await Medicion.create(
      [
        {
          // IdentificaciÃ³n del analito
          prueba: analisis.prueba,
          nivelControl: analisis.nivelControl,
          lote: analisis.lote,
          equipo: analisis.equipo,

          // Datos de la mediciÃ³n
          fecha: new Date(`${fecha}T12:00:00.000Z`),
          valor,

          // Pertenece al conjunto inicial
          tipoMedicion: "inicial",

          // RelaciÃ³n con el anÃ¡lisis
          analisisId: analisis._id,

          // Pendiente de evaluaciÃ³n mediante Grubbs
          estado: "pendiente_revision",
        },
      ],
      { session },
    );

    // Actualizar el anÃ¡lisis
    analisis.mediciones.push({
      fecha: fechaMedicion,
      valor,
    });

    analisis.totalMediciones = mediciones.length + 1;
    analisis.totalMedicionesValidas = mediciones.length + 1;

    // Cuando se completen las 20 mediciones,
    // ejecutar automÃ¡ticamente la prueba de Grubbs.
    if (analisis.totalMediciones === requeridas) {
      // Consultar las 20 mediciones iniciales
      const medicionesIniciales = await Medicion.find({
        analisisId: analisis._id,
        tipoMedicion: "inicial",
      }).sort({ fecha: 1, _id: 1 });

      // Ejecutar Grubbs con fecha y valor
      const resultadoGrubbs = pruebaGrubbsPrecisa(
        medicionesIniciales.map((medicion) => ({
          fecha: medicion.fecha,
          valor: medicion.valor,
        })),
      );

      // Guardar el resultado de Grubbs
      analisis.analisisGrubbs = resultadoGrubbs;

      if (resultadoGrubbs.esAtipico === true) {
        // Identificar el documento sospechoso
        const medicionSospechosa =
          medicionesIniciales[resultadoGrubbs.indiceSospechoso];

        if (!medicionSospechosa) {
          throw new Error("No se pudo identificar la mediciÃ³n sospechosa.");
        }

        // Marcar la mediciÃ³n para investigaciÃ³n
        medicionSospechosa.estado = "pendiente_revision";
        await medicionSospechosa.save();

        // Contar las mediciones que siguen aceptadas provisionalmente
        const totalValidas = await Medicion.countDocuments({
          analisisId: analisis._id,
          tipoMedicion: "inicial",
          estado: "valida",
        });

        // El anÃ¡lisis requiere revisar el valor sospechoso
        analisis.estado = "pendiente_revision";
        analisis.totalMedicionesValidas = totalValidas;
      } else if (resultadoGrubbs.hayEmpate === true) {
        // El resultado requiere revisiÃ³n antes de finalizar
        analisis.estado = "requiere_revision_empate";
      } else {
        // Calcular las estadÃ­sticas del conjunto inicial
        const valores = medicionesIniciales.map((medicion) => medicion.valor);

        const estadisticas = calcularEstadisticasPrecisas(valores);

        analisis.media = estadisticas.media;
        analisis.desviacionEstandar = estadisticas.desviacionEstandar;
        analisis.coeficienteVariacion = estadisticas.coeficienteVariacion;

        analisis.estado = "completo";
      }
    }

    await analisis.save();

    return res.status(201).json({
      mensaje: "MediciÃ³n diaria registrada correctamente.",
      analisisId: analisis._id,
      medicion: nuevaMedicion,
      progreso: {
        registradas: mediciones.length + 1,
        requeridas,
        faltantes: requeridas - (mediciones.length + 1),
      },
    });
  } catch (error) {
    console.error("Error al registrar mediciÃ³n diaria:", error);

    return res.status(500).json({
      mensaje: "Error al registrar la mediciÃ³n diaria.",
      error: error.message,
    });
  }
});

/**
 * Consultar el progreso de un anÃ¡lisis diario.
 */
app.get("/api/control/progreso-diario/:analisisId", async (req, res) => {
  try {
    const { analisisId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(analisisId)) {
      return res.status(400).json({
        mensaje: "El ID del anÃ¡lisis no es vÃ¡lido.",
      });
    }

    const analisis = await Analisis.findById(analisisId);

    if (!analisis) {
      return res.status(404).json({
        mensaje: "No se encontrÃ³ el anÃ¡lisis.",
      });
    }

    const mediciones = await Medicion.find({
      analisisId: analisis._id,
      tipoMedicion: "inicial",
    }).sort({ fecha: 1, _id: 1 });

    const requeridas = analisis.medicionesRequeridas || 20;

    const validas = mediciones.filter(
      (medicion) => medicion.estado === "valida",
    ).length;

    const pendientes = mediciones.filter(
      (medicion) => medicion.estado === "pendiente_revision",
    ).length;

    const excluidas = mediciones.filter(
      (medicion) => medicion.estado === "excluida",
    ).length;

    return res.status(200).json({
      mensaje: "Progreso consultado correctamente.",
      analisisId: analisis._id,
      prueba: analisis.prueba,
      nivelControl: analisis.nivelControl,
      lote: analisis.lote,
      equipo: analisis.equipo,
      estado: analisis.estado,

      progreso: {
        registradas: mediciones.length,
        validas,
        pendientesRevision: pendientes,
        excluidas,
        requeridas,
        faltantes: Math.max(0, requeridas - validas),
      },

      estadisticas: {
        media: analisis.media,
        desviacionEstandar: analisis.desviacionEstandar,
        coeficienteVariacion: analisis.coeficienteVariacion,
      },

      analisisGrubbs: analisis.analisisGrubbs,

      mediciones: mediciones.map((medicion) => ({
        id: medicion._id,
        fecha: medicion.fecha,
        valor: medicion.valor,
        estado: medicion.estado,
      })),
    });
  } catch (error) {
    console.error("Error al consultar progreso:", error);

    return res.status(500).json({
      mensaje: "Error al consultar el progreso del anÃ¡lisis.",
      error: error.message,
    });
  }
});

app.post("/api/control/registrar-lote", async (req, res) => {
  let session = null;

  try {
    const { prueba, nivelControl, lote, equipo, mediciones } = req.body || {};

    // 1. Validar identificaciÃ³n del control
    const identificacion = {
      prueba,
      nivelControl,
      lote,
      equipo,
    };

    if (
      Object.values(identificacion).some(
        (campo) => typeof campo !== "string" || !campo.trim(),
      )
    ) {
      return res.status(400).json({
        mensaje: "Debes proporcionar prueba, nivelControl, lote y equipo.",
      });
    }

    // 2. Validar exactamente 20 mediciones
    if (!Array.isArray(mediciones) || mediciones.length !== 20) {
      return res.status(400).json({
        mensaje: "Debes enviar exactamente 20 mediciones.",
      });
    }

    const fechas = new Set();

    for (let i = 0; i < mediciones.length; i++) {
      const { fecha, valor } = mediciones[i] || {};

      const fechaValida =
        typeof fecha === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(fecha) &&
        Number.isFinite(Date.parse(fecha)) &&
        new Date(`${fecha}T12:00:00.000Z`).toISOString().slice(0, 10) === fecha;

      if (
        !fechaValida ||
        typeof valor !== "number" ||
        !Number.isFinite(valor)
      ) {
        return res.status(400).json({
          mensaje: `La mediciÃ³n ${i + 1} contiene datos invÃ¡lidos.`,
        });
      }

      if (fechas.has(fecha)) {
        return res.status(400).json({
          mensaje: `La fecha ${fecha} estÃ¡ duplicada.`,
        });
      }

      fechas.add(fecha);
    }

    // 3. Normalizar identificaciÃ³n
    for (const campo of Object.keys(identificacion)) {
      identificacion[campo] = identificacion[campo].trim();
    }

    // 4. Ordenar cronolÃ³gicamente
    const medicionesOrdenadas = [...mediciones].sort((a, b) =>
      a.fecha.localeCompare(b.fecha),
    );

    const datosGrubbs = medicionesOrdenadas.map((m) => ({
      fecha: new Date(`${m.fecha}T12:00:00.000Z`),
      valor: m.valor,
    }));

    // 5. Ejecutar Grubbs
    const resultadoGrubbs = pruebaGrubbsPrecisa(datosGrubbs);

    if (resultadoGrubbs.error) {
      return res.status(422).json({
        mensaje: "No fue posible calcular Grubbs.",
        error: resultadoGrubbs.error,
      });
    }

    const hayAtipico = resultadoGrubbs.esAtipico === true;
    const hayEmpate = resultadoGrubbs.hayEmpate === true;

    if (
      hayAtipico &&
      (!Number.isInteger(resultadoGrubbs.indiceSospechoso) ||
        resultadoGrubbs.indiceSospechoso < 0 ||
        resultadoGrubbs.indiceSospechoso >= 20)
    ) {
      return res.status(422).json({
        mensaje: "Grubbs detectÃ³ un atÃ­pico, pero no identificÃ³ su posiciÃ³n.",
      });
    }

    // Un empate ambiguo debe resolverse antes de registrar
    // el lote para evitar una revisiÃ³n sin mediciÃ³n identificada.
    if (hayEmpate) {
      return res.status(422).json({
        mensaje: "Grubbs detectÃ³ un empate que requiere revisiÃ³n.",
        analisisGrubbs: resultadoGrubbs,
      });
    }

    // 6. Preparar mediciones
    const analisisId = new mongoose.Types.ObjectId();

    const nuevasMediciones = datosGrubbs.map((m, indice) => ({
      ...identificacion,
      analisisId,
      tipoMedicion: "inicial",
      fecha: m.fecha,
      valor: m.valor,
      estado:
        hayAtipico && indice === resultadoGrubbs.indiceSospechoso
          ? "pendiente_revision"
          : "valida",
    }));

    const totalValidas = nuevasMediciones.filter(
      (m) => m.estado === "valida",
    ).length;

    // 7. Solo calcular estadÃ­sticas definitivas
    // cuando no existan mediciones pendientes.
    const estadisticas = hayAtipico
      ? null
      : calcularEstadisticasPrecisas(nuevasMediciones.map((m) => m.valor));

    const estado = hayAtipico ? "pendiente_revision" : "completo";

    // 8. Guardar anÃ¡lisis y mediciones en una transacciÃ³n
    session = await mongoose.startSession();
    session.startTransaction();

    const analisisActivo = await Analisis.findOne({
      ...identificacion,
      estado: {
        $in: [
          "en_recopilacion",
          "pendiente_revision",
          "requiere_reemplazo",
          "requiere_revision_empate",
        ],
      },
    }).session(session);

    if (analisisActivo) {
      await session.abortTransaction();

      return res.status(409).json({
        mensaje: "Ya existe un anÃ¡lisis inicial activo para este control.",
        analisisId: analisisActivo._id,
      });
    }

    const resultadoMediciones = await Medicion.insertMany(nuevasMediciones, {
      session,
    });

    const [nuevoAnalisis] = await Analisis.create(
      [
        {
          _id: analisisId,
          ...identificacion,

          media: estadisticas?.media ?? null,
          desviacionEstandar: estadisticas?.desviacionEstandar ?? null,
          coeficienteVariacion: estadisticas?.coeficienteVariacion ?? null,

          totalMediciones: 20,
          medicionesRequeridas: 20,
          totalMedicionesValidas: totalValidas,

          analisisGrubbs: resultadoGrubbs,
          estado,

          mediciones: hayAtipico
            ? []
            : resultadoMediciones.map((m) => ({
                fecha: m.fecha,
                valor: m.valor,
              })),
        },
      ],
      { session },
    );

    await confirmarTransaccion(session);

    const medicionSospechosa = hayAtipico
      ? resultadoMediciones[resultadoGrubbs.indiceSospechoso]
      : null;

    return res.status(201).json({
      mensaje: "Las 20 mediciones se registraron y analizaron correctamente.",

      analisisId: nuevoAnalisis._id,
      prueba: nuevoAnalisis.prueba,
      estado: nuevoAnalisis.estado,

      resumen: {
        totalRegistradas: 20,
        totalValidas,
        totalPendientes: hayAtipico ? 1 : 0,
        totalExcluidas: 0,
        medicionesRequeridas: 20,
      },

      analisisGrubbs: resultadoGrubbs,

      medicionSospechosa: medicionSospechosa
        ? {
            id: medicionSospechosa._id,
            fecha: medicionSospechosa.fecha,
            valor: medicionSospechosa.valor,
            estado: medicionSospechosa.estado,
          }
        : null,
    });
  } catch (error) {
    console.error("Error al registrar lote:", error);

    const confirmacionDesconocida =
      typeof error.hasErrorLabel === "function" &&
      error.hasErrorLabel("UnknownTransactionCommitResult");

    if (!confirmacionDesconocida && session?.inTransaction()) {
      try {
        await session.abortTransaction();
      } catch (errorAbort) {
        console.error("Error al revertir:", errorAbort);
      }
    }

    if (confirmacionDesconocida) {
      return res.status(503).json({
        mensaje: "No se pudo confirmar si el lote quedÃ³ registrado.",
        accion: "Consulta MongoDB antes de repetir la peticiÃ³n.",
      });
    }

    return res.status(500).json({
      mensaje: "Error al registrar las mediciones.",
      error: error.message,
    });
  } finally {
    if (session) {
      await session.endSession();
    }
  }
});

app.get("/api/control/reevaluar-grubbs/:analisisId", async (req, res) => {
  try {
    const { analisisId } = req.params;

    // Validar el ID
    if (!/^[a-f\d]{24}$/i.test(analisisId)) {
      return res.status(400).json({
        mensaje: "El ID del anÃ¡lisis no es vÃ¡lido.",
      });
    }

    // Buscar el anÃ¡lisis
    let analisis = await Analisis.findById(analisisId);

    if (!analisis) {
      return res.status(404).json({
        mensaje: "No se encontrÃ³ el anÃ¡lisis.",
      });
    }

    // Consultar todas las mediciones del anÃ¡lisis
    if (analisis?.estado === "interrumpido") {
      return res.status(409).json({
        mensaje: "El analisis fue interrumpido por la finalizacion de un lote.",
        codigo: "ANALISIS_INTERRUMPIDO",
      });
    }

    const mediciones = await Medicion.find({
      analisisId: analisis._id,
    }).sort({ fecha: 1, _id: 1 });

    grubbsIdentidadV2.validarConjunto(analisis, mediciones);

    // Excluir los valores descartados
    const candidatas = mediciones.filter(
      (m) => m.estado === "valida" || m.estado === "pendiente_revision",
    );

    const excluidas = mediciones.filter((m) => m.estado === "excluida");

    const requeridas = analisis.medicionesRequeridas ?? 20;
    if (![20, 40].includes(requeridas) ||
        (requeridas === 40 && !grubbsIdentidadV2.validarConjunto(analisis, mediciones))) {
      return res.status(409).json({ mensaje: "Cantidad de mediciones incompatible con el analisis." });
    }

    // grubbs debe trabajar con la cantidad requerida del analisis
    if (candidatas.length !== requeridas) {
      return res.status(409).json({
        mensaje: `Se necesitan exactamente ${requeridas} mediciones candidatas.`,
        totalCandidatas: candidatas.length,
        totalExcluidas: excluidas.length,
      });
    }

    // Preparar los datos para Grubbs
    const datosGrubbs = candidatas.map((m) => ({
      fecha: m.fecha,
      valor: m.valor,
    }));

    // Ejecutar la prueba
    const resultadoGrubbs = pruebaGrubbsPrecisa(datosGrubbs);

    if (!resultadoGrubbs || resultadoGrubbs.error) {
      return res.status(422).json({
        mensaje: resultadoGrubbs?.error || "No se obtuvo un resultado de Grubbs.",
      });
    }

    return res.status(200).json({
      mensaje: "ReevaluaciÃ³n de Grubbs realizada correctamente.",
      prueba: analisis.prueba,
      totalRegistradas: mediciones.length,
      totalCandidatas: candidatas.length,
      totalExcluidas: excluidas.length,
      resultadoGrubbs,
    });
  } catch (error) {
    console.error("Error al reevaluar Grubbs:", error);

    if (error.codigo === "GRUBBS_IDENTIDAD_INCOMPATIBLE" || error.codigo === "IDENTIDAD_ESTADISTICA_INVALIDA") return res.status(409).json({mensaje:error.message,codigo:error.codigo});
    return res.status(500).json({
      mensaje: "Error al reevaluar la prueba de Grubbs.",
      error: error.message,
    });
  }
});

app.post("/api/control/finalizar-analisis/:analisisId", async (req, res) => {
  let session = null;

  try {
    const { analisisId } = req.params;

    if (!mongoose.isValidObjectId(analisisId)) {
      return res.status(400).json({
        mensaje: "El ID del anÃ¡lisis no es vÃ¡lido.",
      });
    }

    session = await mongoose.startSession();
    session.startTransaction();

    const analisis = await Analisis.findById(analisisId).session(session);

    if (!analisis) {
      await session.abortTransaction();
      return res.status(404).json({
        mensaje: "No se encontrÃ³ el anÃ¡lisis.",
      });
    }

    if (analisis?.estado === "interrumpido") {
      await cancelarTransaccionSiActiva(session);
      return res.status(409).json({
        mensaje: "El analisis fue interrumpido por la finalizacion de un lote.",
        codigo: "ANALISIS_INTERRUMPIDO",
      });
    }

    if (analisis.estado !== "pendiente_revision") {
      await session.abortTransaction();
      return res.status(409).json({
        mensaje: "El anÃ¡lisis no estÃ¡ pendiente de revisiÃ³n.",
      });
    }

    const mediciones = await Medicion.find({
      analisisId: analisis._id,
      tipoMedicion: "inicial",
    })
      .sort({ fecha: 1, _id: 1 })
      .session(session);

    const validas = mediciones.filter((m) => m.estado === "valida");

    const pendientes = mediciones.filter(
      (m) => m.estado === "pendiente_revision",
    );

    const excluidas = mediciones.filter((m) => m.estado === "excluida");

    const requeridas = analisis.medicionesRequeridas || 20;

    // RecuperaciÃ³n controlada: exactamente una pendiente
    // y 19 mediciones vÃ¡lidas.
    if (
      pendientes.length !== 1 ||
      validas.length !== requeridas - 1 ||
      excluidas.length < 1
    ) {
      await session.abortTransaction();

      return res.status(409).json({
        mensaje: "El anÃ¡lisis no cumple las condiciones de recuperaciÃ³n.",
        totalValidas: validas.length,
        totalPendientes: pendientes.length,
        totalExcluidas: excluidas.length,
      });
    }

    const pendiente = pendientes[0];

    // Este procedimiento solo se aplica al reemplazo
    // especÃ­fico que quedÃ³ pendiente por el error anterior.
    if (String(pendiente._id) !== "6afc8a8b6261f25db769a089") {
      await session.abortTransaction();

      return res.status(409).json({
        mensaje: "La mediciÃ³n pendiente no corresponde al reemplazo esperado.",
      });
    }

    const candidatas = mediciones.filter((m) => m.estado !== "excluida");

    if (candidatas.length !== requeridas) {
      await session.abortTransaction();

      return res.status(409).json({
        mensaje: "No existen exactamente 20 mediciones candidatas.",
      });
    }

    const resultadoGrubbs = pruebaGrubbsPrecisa(
      candidatas.map((m) => ({
        fecha: m.fecha,
        valor: m.valor,
      })),
    );

    if (
      !resultadoGrubbs ||
      resultadoGrubbs.error ||
      resultadoGrubbs.hayEmpate ||
      resultadoGrubbs.esAtipico
    ) {
      await session.abortTransaction();

      return res.status(422).json({
        mensaje: "Grubbs no permite finalizar automÃ¡ticamente este anÃ¡lisis.",
        resultadoGrubbs,
      });
    }

    // Proteger la recuperaciÃ³n frente a escrituras simultÃ¡neas
    const bloqueo = await Analisis.updateOne(
      {
        _id: analisis._id,
        estado: "pendiente_revision",
        versionReemplazos: analisis.versionReemplazos,
      },
      {
        $inc: { versionReemplazos: 1 },
      },
      { session },
    );

    if (bloqueo.modifiedCount !== 1) {
      throw new Error("No se pudo bloquear el anÃ¡lisis.");
    }

    // Confirmar la mediciÃ³n de reemplazo
    pendiente.estado = "valida";
    await pendiente.save({ session });

    const estadisticas = calcularEstadisticasPrecisas(candidatas.map((m) => m.valor));

    analisis.media = estadisticas.media;
    analisis.desviacionEstandar = estadisticas.desviacionEstandar;
    analisis.coeficienteVariacion = estadisticas.coeficienteVariacion;

    analisis.mediciones = candidatas.map((m) => ({
      fecha: m.fecha,
      valor: m.valor,
    }));

    analisis.analisisGrubbs = resultadoGrubbs;
    analisis.totalMediciones = requeridas;
    analisis.totalMedicionesValidas = requeridas;
    analisis.estado = "completo";
    analisis.versionReemplazos += 1;

    await analisis.save({ session });

    await confirmarTransaccion(session);

    return res.status(200).json({
      mensaje: "AnÃ¡lisis recuperado y finalizado correctamente.",
      analisisId: analisis._id,
      estado: analisis.estado,
      estadisticas: {
        media: analisis.media,
        desviacionEstandar: analisis.desviacionEstandar,
        coeficienteVariacion: analisis.coeficienteVariacion,
      },
      analisisGrubbs: resultadoGrubbs,
      resumen: {
        totalRegistradas: mediciones.length,
        totalValidas: requeridas,
        totalExcluidas: excluidas.length,
        totalPendientes: 0,
      },
    });
  } catch (error) {
    console.error("Error al finalizar anÃ¡lisis:", error);

    if (session && session.inTransaction()) {
      await session.abortTransaction().catch(console.error);
    }

    const conflicto =
      error.code === 112 ||
      error.codeName === "WriteConflict" ||
      (typeof error.hasErrorLabel === "function" &&
        error.hasErrorLabel("TransientTransactionError"));

    if (conflicto) {
      return res.status(409).json({
        mensaje:
          "El anÃ¡lisis fue modificado simultÃ¡neamente. Consulta su estado.",
      });
    }

    if (
      typeof error.hasErrorLabel === "function" &&
      error.hasErrorLabel("UnknownTransactionCommitResult")
    ) {
      return res.status(503).json({
        mensaje: "No se pudo confirmar el resultado de la transacciÃ³n.",
        accion: "Consulta el progreso antes de intentar nuevamente.",
      });
    }

    return res.status(500).json({
      mensaje: "Error al finalizar el anÃ¡lisis.",
      error: error.message,
    });
  } finally {
    if (session) {
      if (session.inTransaction()) {
        await session.abortTransaction().catch(console.error);
      }

      await session.endSession();
    }
  }
});

// Funcion para confirmar una transaccion
async function confirmarTransaccion(session) {
  const maxIntentos = 3;

  for (let intento = 1; intento <= maxIntentos; intento++) {
    try {
      await session.commitTransaction();
      return;
    } catch (error) {
      const confirmacionDesconocida =
        typeof error.hasErrorLabel === "function" &&
        error.hasErrorLabel("UnknownTransactionCommitResult");

      if (!confirmacionDesconocida) {
        throw error;
      }

      console.warn(
        `ConfirmaciÃ³n desconocida. Intento ${intento} de ${maxIntentos}.`,
      );

      if (intento === maxIntentos) {
        throw error;
      }
    }
  }
}

app.post("/api/control/agregar-reemplazo/:analisisId", async (req, res) => {
  const uid = req.usuarioFirebase?.uid;
  if (typeof uid !== "string" || !uid.trim()) return res.status(401).json({ mensaje: "Autenticacion requerida." });
  if (mongoose.connection.readyState !== 1 || mongoose.connection.name !== validarEntornoCCI_V2()) return res.status(503).json({ mensaje: "Entorno CCI V2 no disponible." });
  let session = null;

  try {
    const { analisisId } = req.params;
    const { fecha, valor } = req.body || {};

    // obtener la clave de idempotencia enviada en la solicitud
    const claveIdempotencia = req.get("Idempotency-Key");

    // validar que la clave tenga un formato correcto
    if (
      typeof claveIdempotencia !== "string" ||
      !/^[a-zA-Z0-9_-]{8,100}$/.test(claveIdempotencia)
    ) {
      return res.status(400).json({
        mensaje:
          "Debes proporcionar una clave Idempotency-Key vÃ¡lida de 8 a 100 caracteres.",
      });
    }

    // 1. Validar los datos recibidos
    if (!mongoose.isValidObjectId(analisisId)) {
      return res.status(400).json({
        mensaje: "El ID del anÃ¡lisis no es vÃ¡lido.",
      });
    }

    // validar la fecha y el valor del reemplazo

    const fechaValida = validarFechaCalendario(fecha);

    if (!fechaValida || typeof valor !== "number" || !Number.isFinite(valor)) {
      return res.status(400).json({
        mensaje: "Proporciona una fecha YYYY-MM-DD y un valor numerico valido.",
      });
    }

    // impedir reemplazos con fechas futuras

    if (esFechaFuturaLaboratorio(fecha)) {
      return res.status(400).json({
        mensaje: "La fecha del reemplazo no puede ser futura.",

        codigo: "FECHA_REEMPLAZO_FUTURA",
      });
    }

    // 2. Iniciar la transacciÃ³n antes de consultar o modificar
    session = await mongoose.startSession();
    session.startTransaction();

    // consultar si esta solicitud de reemplazo ya fue registrada
    const medicionExistente = await Medicion.findOne({
      claveIdempotencia,
    }).session(session);

    if (medicionExistente) {
      // comprobar que la clave corresponde a la misma operaciÃ³n
      const mismaOperacion =
        medicionExistente.registradoReemplazoPor === uid &&
        String(medicionExistente.analisisId) === String(analisisId) &&
        medicionExistente.fecha.toISOString().slice(0, 10) === fecha &&
        medicionExistente.valor === valor;

      // impedir reutilizar una clave con datos diferentes
      if (!mismaOperacion) {
        return res.status(409).json({
          mensaje:
            "La clave de idempotencia ya fue utilizada con datos diferentes.",
          codigo: "CLAVE_IDEMPOTENCIA_EN_CONFLICTO",
        });
      }

      // devolver la mediciÃ³n existente sin registrar otra
      return res.status(200).json({
        mensaje: "Esta solicitud de reemplazo ya fue procesada anteriormente.",
        codigo: "SOLICITUD_REPETIDA",
        analisisId: medicionExistente.analisisId,
        medicion: medicionExistente,
      });
    }

    const analisis = await Analisis.findById(analisisId).session(session);

    if (!analisis) {
      await session.abortTransaction();
      return res.status(404).json({
        mensaje: "No se encontrÃ³ el anÃ¡lisis.",
      });
    }

    if (analisis?.estado === "interrumpido") {
      await cancelarTransaccionSiActiva(session);
      return res.status(409).json({
        mensaje: "El analisis fue interrumpido por la finalizacion de un lote.",
        codigo: "ANALISIS_INTERRUMPIDO",
      });
    }

    const requeridas = analisis.medicionesRequeridas;
    if (![20, 40].includes(requeridas)) {
      await session.abortTransaction();
      return res.status(409).json({ mensaje: "Cantidad estadistica no autorizada." });
    }

    if (analisis.estado !== "requiere_reemplazo") {
      await session.abortTransaction();
      return res.status(409).json({
        mensaje: "El anÃ¡lisis no estÃ¡ esperando un reemplazo.",
      });
    }

    // 3. Consultar todas las mediciones del anÃ¡lisis
    const mediciones = await Medicion.find({
      analisisId: analisis._id,
      tipoMedicion: "inicial",
    }).session(session);

    grubbsIdentidadV2.exigirV2(analisis, mediciones);

    const validas = mediciones.filter((m) => m.estado === "valida");

    const excluidas = mediciones.filter((m) => m.estado === "excluida");

    const pendientes = mediciones.filter(
      (m) => m.estado === "pendiente_revision",
    );

    if (pendientes.length > 0) {
      await session.abortTransaction();
      return res.status(409).json({
        mensaje: "Primero debes resolver las mediciones pendientes.",
      });
    }

    // comprobar que no existan reemplazos pendientes de revisiÃ³n
    const reemplazosPendientes = await Medicion.countDocuments({
      analisisId: analisis._id,
      tipoMedicion: "inicial",
      estado: "pendiente_revision",
    }).session(session);

    // impedir registrar otro reemplazo mientras exista uno pendiente
    if (reemplazosPendientes > 0) {
      await session.abortTransaction();

      return res.status(409).json({
        mensaje:
          "Existe una mediciÃ³n pendiente de revisiÃ³n. Debes resolverla antes de registrar otro reemplazo.",
        totalPendientes: reemplazosPendientes,
      });
    }

    if (excluidas.length === 0 || validas.length >= requeridas) {
      await session.abortTransaction();
      return res.status(409).json({
        mensaje: "Este anÃ¡lisis no necesita reemplazos.",
      });
    }


// identificar las mediciones que ya tienen un reemplazo

const idsReemplazados = new Set(
  mediciones
    .filter((m) => m.reemplazaMedicionId != null)
    .map((m) => String(m.reemplazaMedicionId))
);

// identificar las exclusiones que todavia necesitan reemplazo

const exclusionesSinReemplazo = excluidas
  .filter((m) => !idsReemplazados.has(String(m._id)))
  .sort((a, b) => {

    const diferenciaFecha =
      a.fecha.getTime() - b.fecha.getTime();

    return diferenciaFecha ||
      String(a._id).localeCompare(String(b._id));

  });

// comprobar que exista una exclusion disponible

if (exclusionesSinReemplazo.length === 0) {

  await session.abortTransaction();

  return res.status(409).json({
    mensaje: "No existe una medicion excluida disponible para reemplazar.",
    codigo: "EXCLUSION_NO_DISPONIBLE"
  });

}

// impedir asignaciones ambiguas cuando existen reemplazos antiguos

if (mediciones.some(
  (m) => m.claveIdempotencia && !m.esReemplazo
)) {

  await session.abortTransaction();

  return res.status(409).json({
    mensaje: "Existen reemplazos anteriores sin trazabilidad. Debes revisar el historial.",
    codigo: "TRAZABILIDAD_REEMPLAZO_INCOMPLETA"
  });

}

// seleccionar la primera exclusion sin reemplazo

const medicionAReemplazar = exclusionesSinReemplazo[0];

// comprobar la coherencia de la fecha del reemplazo

if (
  fecha < medicionAReemplazar.fecha.toISOString().slice(0, 10)
) {

  await session.abortTransaction();

  return res.status(400).json({
    mensaje: "El reemplazo no puede ser anterior a la medicion original.",
    codigo: "FECHA_REEMPLAZO_INVALIDA"
  });

}

// determinar el siguiente numero de reemplazo

const numeroReemplazo = Math.max(
  0,
  ...mediciones
    .filter((m) => m.esReemplazo === true)
    .map((m) => m.numeroReemplazo)
) + 1;


    // 4. Bloqueo de escritura para evitar reemplazos simultÃ¡neos
    const bloqueo = await Analisis.updateOne(
      {
        _id: analisis._id,
        estado: "requiere_reemplazo",
        versionReemplazos: analisis.versionReemplazos,
      },
      {
        $inc: { versionReemplazos: 1 },
      },
      { session },
    );

    if (bloqueo.modifiedCount !== 1) {
      await session.abortTransaction();
      return res.status(409).json({
        mensaje: "El anÃ¡lisis fue modificado. Consulta su estado nuevamente.",
      });
    }

    // 5. Crear la mediciÃ³n de reemplazo

    // crear la mediciÃ³n de reemplazo con su clave de idempotencia
   
// crear la medicion de reemplazo con trazabilidad

const [nuevaMedicion] = await Medicion.create(
  [
    {
      ...grubbsIdentidadV2.datosReemplazo(analisis, medicionAReemplazar, valor, normalizarFechaLaboratorio(fecha)),
      prueba: analisis.prueba,
      nivelControl: analisis.nivelControl,
      lote: analisis.lote,
      equipo: analisis.equipo,
      fecha: normalizarFechaLaboratorio(fecha),
      valor,
      tipoMedicion: "inicial",
      analisisId: analisis._id,
      claveIdempotencia,
      esReemplazo: true,
      registradoReemplazoPor: uid,
      reemplazaMedicionId: medicionAReemplazar._id,
      numeroReemplazo,
      estado: "pendiente_revision",
    },
  ],
  { session },
);


    // 6. Recuperar las mediciones candidatas
    const candidatas = await Medicion.find({
      analisisId: analisis._id,
      tipoMedicion: "inicial",
      estado: { $ne: "excluida" },
    })
      .sort({ fecha: 1, _id: 1 })
      .session(session);

    if (candidatas.length > requeridas) {
      throw new Error("El conjunto supera las mediciones requeridas.");
    }

    // 7. Si todavÃ­a faltan candidatas, seguir recopilando
    if (candidatas.length < requeridas) {
      nuevaMedicion.estado = "valida";
      await nuevaMedicion.save({ session });

      // actualizar el nÃºmero de mediciones vÃ¡lidas
      analisis.totalMedicionesValidas = candidatas.length;

      // contar todas las mediciones histÃ³ricas, incluidas las excluidas
      analisis.totalMediciones = mediciones.length + 1;

      // mantener el anÃ¡lisis esperando los reemplazos faltantes
      analisis.estado = "requiere_reemplazo";
      analisis.media = null;
      analisis.desviacionEstandar = null;
      analisis.coeficienteVariacion = null;
      analisis.mediciones = [];

      // Evitar sobrescribir la versiÃ³n actualizada
      analisis.versionReemplazos += 1;
      await analisis.save({ session });

      await confirmarTransaccion(session);

      return res.status(201).json({
        mensaje: "Reemplazo registrado. TodavÃ­a faltan mediciones.",
        analisisId: analisis._id,
        medicion: nuevaMedicion,
        resumen: {
          totalCandidatas: candidatas.length,
          faltantes: requeridas - candidatas.length,
          estado: analisis.estado,
        },
      });
    }

    // 8. Reevaluar Grubbs con exactamente 20 candidatas
    const datosGrubbs = candidatas.map((m) => ({
      fecha: m.fecha,
      valor: m.valor,
    }));

    const resultadoGrubbs = pruebaGrubbsPrecisa(datosGrubbs);

    // verificar que la prueba de grubbs se haya ejecutado correctamente
    if (!resultadoGrubbs || resultadoGrubbs.error) {
      await session.abortTransaction();

      return res.status(422).json({
        mensaje: "No se pudo completar la evaluaciÃ³n de Grubbs.",
        motivo:
          resultadoGrubbs?.error ||
          "La prueba de Grubbs no devolviÃ³ un resultado vÃ¡lido.",
        reemplazoRegistrado: false,
      });
    }

    // impedir una decisiÃ³n automÃ¡tica cuando existe un empate significativo
    
// conservar el reemplazo cuando existe un empate significativo

if (resultadoGrubbs.requiereRevisionEmpate) {

  nuevaMedicion.estado = "valida";

  await nuevaMedicion.save({ session });

  analisis.analisisGrubbs = resultadoGrubbs;

  analisis.estado = "requiere_revision_empate";

  analisis.media = null;

  analisis.desviacionEstandar = null;

  analisis.coeficienteVariacion = null;

  analisis.mediciones = [];

  analisis.totalMediciones = mediciones.length + 1;

  // impedir considerar definitivo un conjunto con empate

  analisis.totalMedicionesValidas = 0;

  analisis.versionReemplazos += 1;

  await analisis.save({ session });

  await confirmarTransaccion(session);

  return res.status(201).json({

    mensaje:
      "Reemplazo registrado. Grubbs detecto un empate significativo que requiere investigacion.",

    codigo: "REQUIERE_REVISION_EMPATE",

    reemplazoRegistrado: true,

    analisisId: analisis._id,

    medicion: nuevaMedicion,

    analisisGrubbs: resultadoGrubbs,

    resumen: {

      totalRegistradas: mediciones.length + 1,

      totalCandidatas: candidatas.length,

      totalExcluidas: excluidas.length,

      totalValidasConfirmadas: 0,

      medicionesRequeridas: requeridas,

      estado: analisis.estado

    }

  });

}


    analisis.analisisGrubbs = resultadoGrubbs;

    let sospechosa = null;

    // 9. Revisar si Grubbs encontrÃ³ un nuevo atÃ­pico
    if (resultadoGrubbs.esAtipico) {
      const indice = resultadoGrubbs.indiceSospechoso;

      if (
        !Number.isInteger(indice) ||
        indice < 0 ||
        indice >= candidatas.length
      ) {
        throw new Error("No se pudo identificar la mediciÃ³n sospechosa.");
      }

      sospechosa = candidatas[indice];

      const firmaActual = generarFirmaConjunto(candidatas);

      const yaInvestigada =
        sospechosa.decisionRevision === "conservar" &&
        sospechosa.investigacion?.fechaRevision != null &&
        sospechosa.firmaConjuntoRevision === firmaActual;

      if (!yaInvestigada) {
        // El nuevo reemplazo es vÃ¡lido provisionalmente
        // si otra mediciÃ³n resultÃ³ sospechosa
        if (String(sospechosa._id) !== String(nuevaMedicion._id)) {
          nuevaMedicion.estado = "valida";
          await nuevaMedicion.save({ session });
        }

        sospechosa.estado = "pendiente_revision";
        await sospechosa.save({ session });
      }
    }

    // Si Grubbs no detectÃ³ valores atÃ­picos,
    // aceptar el reemplazo antes de contar pendientes.
    if (!resultadoGrubbs.esAtipico) {
      nuevaMedicion.estado = "valida";
      await nuevaMedicion.save({ session });
    }

    // 10. Aceptar el conjunto cuando no haya revisiÃ³n pendiente
    const pendientesFinales = await Medicion.countDocuments({
      analisisId: analisis._id,
      tipoMedicion: "inicial",
      estado: "pendiente_revision",
    }).session(session);

    if (pendientesFinales === 0) {
      nuevaMedicion.estado = "valida";
      await nuevaMedicion.save({ session });

      const estadisticas = calcularEstadisticasPrecisas(candidatas.map((m) => m.valor), requeridas);

      analisis.media = estadisticas.media;
      analisis.desviacionEstandar = estadisticas.desviacionEstandar;
      analisis.coeficienteVariacion = estadisticas.coeficienteVariacion;

      analisis.mediciones = candidatas.map((m) => ({
        fecha: m.fecha,
        valor: m.valor,
      }));

      analisis.estado = "completo";
    } else {
      analisis.estado = "pendiente_revision";
      analisis.media = null;
      analisis.desviacionEstandar = null;
      analisis.coeficienteVariacion = null;
      analisis.mediciones = [];
    }

    // 11. Actualizar los conteos
    const totalValidas = await Medicion.countDocuments({
      analisisId: analisis._id,
      tipoMedicion: "inicial",
      estado: "valida",
    }).session(session);

    const totalExcluidas = await Medicion.countDocuments({
      analisisId: analisis._id,
      tipoMedicion: "inicial",
      estado: "excluida",
    }).session(session);

    // actualizar el nÃºmero de mediciones aceptadas
    analisis.totalMedicionesValidas = totalValidas;

    // contar todas las mediciones registradas, incluidas las excluidas
    analisis.totalMediciones =
      totalValidas + totalExcluidas + pendientesFinales;

    // incrementar la versiÃ³n del proceso de reemplazo
    analisis.versionReemplazos += 1;

    if (
      analisis.estado === "completo" &&
      (totalValidas !== requeridas || pendientesFinales !== 0)
    ) {
      throw new Error(
        "No se puede completar un anÃ¡lisis con mediciones faltantes.",
      );
    }

    await analisis.save({ session });
    if (analisis.estado === "completo") await activarDesdeGrubbsCompleto({ analisisId: analisis._id, responsable: uid, session });

    // 12. Confirmar la transacciÃ³n
    await confirmarTransaccion(session);

    return res.status(201).json({
      mensaje: "MediciÃ³n de reemplazo registrada y evaluada correctamente.",
      analisisId: analisis._id,
      medicion: nuevaMedicion,
      analisisGrubbs: resultadoGrubbs,
      medicionSospechosa: sospechosa
        ? {
            id: sospechosa._id,
            fecha: sospechosa.fecha,
            valor: sospechosa.valor,
            estado: sospechosa.estado,
          }
        : null,
      resumen: {
        totalRegistradas: totalValidas + totalExcluidas + pendientesFinales,
        totalValidas,
        totalExcluidas,
        totalPendientes: pendientesFinales,
        medicionesRequeridas: requeridas,
        estado: analisis.estado,
      },
    });
  } catch (error) {
    console.error("Error al registrar reemplazo:", error);

    if (session && session.inTransaction()) {
      await session.abortTransaction().catch(console.error);
    }

    // detectar una clave de idempotencia duplicada
    if (error.code === 11000) {
      // buscar la mediciÃ³n que ya tiene registrada esa clave
      const medicionExistente = await Medicion.findOne({
        claveIdempotencia: req.get("Idempotency-Key"),
      }).catch(() => null);

      // comprobar si corresponde exactamente a la misma solicitud
      if (medicionExistente) {
        const { analisisId } = req.params;
        const { fecha, valor } = req.body || {};

        const mismaOperacion =
          String(medicionExistente.analisisId) === String(analisisId) &&
          medicionExistente.fecha.toISOString().slice(0, 10) === fecha &&
          medicionExistente.valor === valor;

        // devolver la mediciÃ³n existente cuando sea un reintento
        if (mismaOperacion) {
          return res.status(200).json({
            mensaje:
              "Esta solicitud de reemplazo ya fue procesada anteriormente.",
            codigo: "SOLICITUD_REPETIDA",
            analisisId: medicionExistente.analisisId,
            medicion: medicionExistente,
          });
        }
      }

      // rechazar una clave utilizada con datos diferentes
      return res.status(409).json({
        mensaje:
          "La clave de idempotencia ya fue utilizada con datos diferentes.",
        codigo: "CLAVE_IDEMPOTENCIA_EN_CONFLICTO",
      });
    }

    const conflicto =
      error.code === 112 ||
      error.codeName === "WriteConflict" ||
      (typeof error.hasErrorLabel === "function" &&
        error.hasErrorLabel("TransientTransactionError"));

    if (conflicto) {
      return res.status(409).json({
        mensaje: "Otro proceso modificÃ³ el anÃ¡lisis.",
        accion: "Consulta el progreso antes de reintentar.",
      });
    }

    if (
      typeof error.hasErrorLabel === "function" &&
      error.hasErrorLabel("UnknownTransactionCommitResult")
    ) {
      return res.status(503).json({
        mensaje: "No se pudo confirmar el resultado de la transacciÃ³n.",
        accion: "Consulta el historial antes de reintentar.",
      });
    }

    if (error.codigo === "GRUBBS_IDENTIDAD_INCOMPATIBLE" || error.codigo === "IDENTIDAD_ESTADISTICA_INVALIDA") return res.status(409).json({mensaje:error.message,codigo:error.codigo});
    return res.status(500).json({
      mensaje: "Error al registrar el reemplazo.",
      error: error.message,
    });
  } finally {
    if (session) {
      if (session.inTransaction()) {
        await session.abortTransaction().catch(console.error);
      }
      await session.endSession();
    }
  }
});


// consultar la evidencia de un empate significativo

app.get("/api/control/evidencia-empate/:analisisId", async (req, res) => {

  try {

    const { analisisId } = req.params;

    // validar el identificador del analisis

    if (!mongoose.isValidObjectId(analisisId)) {

      return res.status(400).json({
        mensaje: "El identificador del analisis no es valido.",
      });

    }

    // recuperar el analisis

    const analisis = await Analisis.findById(
      analisisId
    ).lean();

    if (!analisis) {

      return res.status(404).json({
        mensaje: "No se encontro el analisis.",
      });

    }

    // verificar que exista un empate pendiente

    if (analisis.estado !== "requiere_revision_empate") {

      return res.status(409).json({
        mensaje:
          "El analisis no presenta un empate pendiente de investigacion.",
        estadoActual: analisis.estado,
      });

    }

    // recuperar las mediciones iniciales del analisis

    const mediciones = await Medicion.find({
      analisisId: analisis._id,
      tipoMedicion: "inicial",
    })
      .sort({ fecha: 1, _id: 1 })
      .lean();

    // separar las mediciones segun su estado

    const candidatas = mediciones.filter(
      (m) => m.estado === "valida"
    );

    const excluidas = mediciones.filter(
      (m) => m.estado === "excluida"
    );

    const pendientes = mediciones.filter(
      (m) => m.estado === "pendiente_revision"
    );

    const requeridas = analisis.medicionesRequeridas || 20;

    // comprobar la integridad del conjunto

    if (
      candidatas.length !== requeridas ||
      pendientes.length !== 0 ||
      candidatas.length + excluidas.length !== mediciones.length
    ) {

      return res.status(409).json({
        mensaje:
          "El conjunto de mediciones no es coherente con el estado del analisis.",
      });

    }

    // reevaluar el conjunto para confirmar el empate

    const resultadoGrubbs = pruebaGrubbsPrecisa(
      candidatas.map((m) => ({
        fecha: m.fecha,
        valor: m.valor,
      }))
    );

    if (
      !resultadoGrubbs ||
      resultadoGrubbs.error ||
      resultadoGrubbs.requiereRevisionEmpate !== true
    ) {

      return res.status(409).json({
        mensaje:
          "No se pudo confirmar el empate significativo.",
      });

    }

    // identificar las mediciones extremas

    const medicionesExtremas = candidatas
      .filter(
        (m) =>
          m.valor === resultadoGrubbs.valorMinimo ||
          m.valor === resultadoGrubbs.valorMaximo
      )
      .map((m) => ({

        id: m._id,

        fecha: m.fecha,

        valor: m.valor,

        nivelControl: m.nivelControl,

        extremo:
          m.valor === resultadoGrubbs.valorMinimo
            ? "inferior"
            : "superior",

        distanciaRespectoMedia:
          Math.abs(m.valor - resultadoGrubbs.media),

        estado: m.estado,

      }));

    // generar la firma del conjunto investigado

    const firmaConjunto = generarFirmaConjunto(
      candidatas
    );

    // devolver la evidencia sin modificar los registros

    return res.status(200).json({

      mensaje:
        "Evidencia del empate consultada correctamente.",

      analisisId: analisis._id,

      prueba: analisis.prueba,

      nivelControl: analisis.nivelControl,

      lote: analisis.lote,

      equipo: analisis.equipo,

      estado: analisis.estado,

      firmaConjunto,

      resumen: {

        totalRegistradas: mediciones.length,

        totalCandidatas: candidatas.length,

        totalExcluidas: excluidas.length,

        totalPendientes: pendientes.length,

        totalValidasConfirmadas: 0,

        medicionesRequeridas: requeridas,

      },

      resultadoGrubbs,

      medicionesExtremas,

      investigacionesAnteriores:
        analisis.investigacionesEmpate || [],

      permiteGenerarParametros: false,

      requiereInvestigacion: true,

    });

  } catch (error) {

    console.error(
      "Error al consultar la evidencia del empate:",
      error
    );

    return res.status(500).json({
      mensaje:
        "Ocurrio un error al consultar la evidencia del empate.",
    });

  }

});


// resolver una investigacion de empate significativo en grubbs

app.patch("/api/control/resolver-empate/:analisisId", async (req, res) => {

  let session;

  try {

    const { analisisId } = req.params;

    const {
      decision,
      observaciones,
      motivo,
      autorizadoPor,
      medicionId,
      firmaConjunto,
    } = req.body || {};

    // validar el identificador del analisis

    if (!mongoose.isValidObjectId(analisisId)) {

      return res.status(400).json({
        mensaje: "El identificador del analisis no es valido.",
      });

    }

    // validar la decision documentada

    if (!["conservar", "excluir"].includes(decision)) {

      return res.status(400).json({
        mensaje: "La decision debe ser conservar o excluir.",
      });

    }

    // validar los datos de la investigacion

    const camposObligatorios = [
      observaciones,
      motivo,
      autorizadoPor,
      firmaConjunto,
    ];

    if (
      camposObligatorios.some(
        (campo) =>
          typeof campo !== "string" ||
          campo.trim().length === 0
      )
    ) {

      return res.status(400).json({
        mensaje:
          "Debes proporcionar observaciones, motivo, responsable y firma del conjunto.",
      });

    }

    if (
      decision === "excluir" &&
      !mongoose.isValidObjectId(medicionId)
    ) {

      return res.status(400).json({
        mensaje: "Debes identificar la medicion que deseas excluir.",
      });

    }

    // iniciar la transaccion

    session = await mongoose.startSession();

    session.startTransaction();

    // recuperar el analisis pendiente de investigacion

    const analisis = await Analisis.findById(
      analisisId
    ).session(session);

    if (analisis?.estado === "interrumpido") {
      await cancelarTransaccionSiActiva(session);
      return res.status(409).json({
        mensaje: "El analisis fue interrumpido por la finalizacion de un lote.",
        codigo: "ANALISIS_INTERRUMPIDO",
      });
    }

    if (
      !analisis ||
      analisis.estado !== "requiere_revision_empate"
    ) {

      await cancelarTransaccionSiActiva(session);

      return res.status(409).json({
        mensaje:
          "El analisis no se encuentra pendiente de resolucion de empate.",
      });

    }

    // recuperar el historial completo de mediciones iniciales

    const mediciones = await Medicion.find({
      analisisId: analisis._id,
      tipoMedicion: "inicial",
    })
      .sort({ fecha: 1, _id: 1 })
      .session(session);

    const candidatas = mediciones.filter(
      (m) => m.estado === "valida"
    );

    const pendientes = mediciones.filter(
      (m) => m.estado === "pendiente_revision"
    );

    const requeridas = analisis.medicionesRequeridas || 20;

    // comprobar la integridad del conjunto

    if (
      candidatas.length !== requeridas ||
      pendientes.length !== 0
    ) {

      await cancelarTransaccionSiActiva(session);

      return res.status(409).json({
        mensaje:
          "El conjunto no contiene las mediciones necesarias para resolver el empate.",
      });

    }

    // verificar que el conjunto no haya cambiado

    const firmaActual = generarFirmaConjunto(candidatas);

    if (firmaConjunto !== firmaActual) {

      await cancelarTransaccionSiActiva(session);

      return res.status(409).json({
        mensaje:
          "El conjunto de mediciones ha cambiado. Consulta nuevamente el analisis.",
        codigo: "CONJUNTO_MODIFICADO",
      });

    }

    // comprobar nuevamente el resultado estadistico

    const resultadoGrubbs = pruebaGrubbsPrecisa(
      candidatas.map((m) => ({
        fecha: m.fecha,
        valor: m.valor,
      }))
    );

    if (
      !resultadoGrubbs ||
      resultadoGrubbs.error ||
      resultadoGrubbs.requiereRevisionEmpate !== true
    ) {

      await cancelarTransaccionSiActiva(session);

      return res.status(409).json({
        mensaje:
          "No se pudo confirmar el empate significativo.",
      });

    }

    // identificar las mediciones extremas

    const medicionesExtremas = candidatas.filter(
      (m) =>
        m.valor === resultadoGrubbs.valorMinimo ||
        m.valor === resultadoGrubbs.valorMaximo
    );

    let medicionExcluida = null;

    // impedir la exclusion de una medicion ajena al empate

    if (decision === "excluir") {

      medicionExcluida = medicionesExtremas.find(
        (m) => String(m._id) === String(medicionId)
      );

      if (!medicionExcluida) {

        await cancelarTransaccionSiActiva(session);

        return res.status(400).json({
          mensaje:
            "La medicion seleccionada no pertenece a los valores extremos del empate.",
        });

      }

    }

    // bloquear modificaciones simultaneas del analisis

    const bloqueo = await Analisis.updateOne(
      {
        _id: analisis._id,
        estado: "requiere_revision_empate",
        versionReemplazos: analisis.versionReemplazos,
      },
      {
        $inc: {
          versionReemplazos: 1,
        },
      },
      { session }
    );

    if (bloqueo.modifiedCount !== 1) {

      await cancelarTransaccionSiActiva(session);

      return res.status(409).json({
        mensaje:
          "El analisis esta siendo modificado por otra solicitud.",
      });

    }

    analisis.versionReemplazos += 1;

    const fechaRevision = new Date();

    // conservar la evidencia de la investigacion

    analisis.investigacionesEmpate.push({

      firmaConjunto: firmaActual,

      decision,

      observaciones: observaciones.trim(),

      motivo: motivo.trim(),

      autorizadoPor: autorizadoPor.trim(),

      fechaRevision,

      medicionesInvestigadas:
        medicionesExtremas.map((m) => m._id),

      medicionExcluidaId:
        medicionExcluida?._id || null,

      resultadoGrubbs,

    });

    // documentar la exclusion cuando corresponda

    if (decision === "excluir") {

      medicionExcluida.estado = "excluida";

      medicionExcluida.decisionRevision = "excluir";

      medicionExcluida.firmaConjuntoRevision = firmaActual;

      medicionExcluida.investigacion = {
        observaciones: observaciones.trim(),
        fechaRevision,
      };

      medicionExcluida.exclusion = {
        motivo: motivo.trim(),
        autorizadoPor: autorizadoPor.trim(),
        fechaExclusion: fechaRevision,
      };

      await medicionExcluida.save({ session });

      analisis.estado = "requiere_reemplazo";

      analisis.totalMedicionesValidas =
        candidatas.length - 1;

    } else {

      // conservar la evidencia sin aprobar el empate significativo

      analisis.estado = "requiere_revision_empate";

      analisis.totalMedicionesValidas = 0;

    }

    // mantener bloqueadas las estadisticas definitivas

    analisis.media = null;

    analisis.desviacionEstandar = null;

    analisis.coeficienteVariacion = null;

    analisis.mediciones = [];

    analisis.totalMediciones = mediciones.length;

    analisis.analisisGrubbs = resultadoGrubbs;

    await analisis.save({ session });

    await confirmarTransaccion(session);

    return res.status(200).json({

      mensaje:
        decision === "excluir"
          ? "Exclusion documentada. Se requiere una medicion de reemplazo."
          : "Investigacion documentada. El empate significativo permanece bloqueado.",

      analisisId: analisis._id,

      estado: analisis.estado,

      decision,

      medicionExcluidaId:
        medicionExcluida?._id || null,

      totalRegistradas: analisis.totalMediciones,

      totalValidas: analisis.totalMedicionesValidas,

      medicionesRequeridas: requeridas,

      permiteGenerarParametros: false,

    });

  } catch (error) {

    await cancelarTransaccionSiActiva(session);

    console.error(
      "Error al resolver el empate:",
      error
    );

    if (
      error.code === 112 ||
      error.hasErrorLabel?.("TransientTransactionError")
    ) {

      return res.status(409).json({
        mensaje:
          "Conflicto de escritura. Consulta nuevamente el analisis.",
      });

    }

    if (
      error.hasErrorLabel?.("UnknownTransactionCommitResult")
    ) {

      return res.status(503).json({
        mensaje:
          "No se pudo confirmar el resultado de la transaccion. Consulta el analisis antes de reintentar.",
      });

    }

    return res.status(500).json({
      mensaje:
        "Ocurrio un error al documentar la investigacion del empate.",
    });

  } finally {

    if (session) {

      await session.endSession();

    }

  }

});


app.patch("/api/control/revisar-medicion/:id", async (req, res) => {
  const uid = req.usuarioFirebase?.uid;
  if (typeof uid !== "string" || !uid.trim()) return res.status(401).json({ mensaje: "Autenticacion requerida." });
  if (mongoose.connection.readyState !== 1 || mongoose.connection.name !== validarEntornoCCI_V2()) return res.status(503).json({ mensaje: "Entorno CCI V2 no disponible." });
  let session = null;

  try {
    const { id } = req.params;

    const { decision, observaciones, motivo } = req.body || {};
    const autorizadoPor = uid;

    // Validar el identificador de MongoDB
    if (!/^[a-f\d]{24}$/i.test(id)) {
      return res.status(400).json({
        mensaje: "El ID de la mediciÃ³n no es vÃ¡lido.",
      });
    }

    // Iniciar la sesiÃ³n de transacciÃ³n
    session = await mongoose.startSession();

    session.startTransaction();

    const medicion = await Medicion.findById(id).session(session);

    if (!medicion) {
      await cancelarTransaccionSiActiva(session);
      return res.status(404).json({
        mensaje: "No se encontrÃ³ la mediciÃ³n.",
      });
    }

    // Verificar que pertenezca al conjunto inicial
    if (medicion.tipoMedicion !== "inicial") {
      await cancelarTransaccionSiActiva(session);
      return res.status(409).json({
        mensaje:
          "Este endpoint solo permite revisar mediciones iniciales. Las mediciones de seguimiento se evalÃºan mediante Levey-Jennings y Westgard.",
      });
    }

    // Verificar que estÃ© vinculada a un anÃ¡lisis
    if (!medicion.analisisId) {
      await cancelarTransaccionSiActiva(session);
      return res.status(409).json({
        mensaje: "La mediciÃ³n inicial no estÃ¡ vinculada a un anÃ¡lisis.",
      });
    }

    //Verificar que el anÃ¡lisis exista y estÃ© pendiente de revisiÃ³n

    const analisisAsociado = await Analisis.findById(
      medicion.analisisId,
    ).session(session);

    if (!analisisAsociado) {
      await cancelarTransaccionSiActiva(session);

      return res.status(409).json({
        mensaje:
          "La mediciÃ³n tiene un anÃ¡lisis asociado, pero no se encontrÃ³ el documento en MongoDB.",
        codigo: "ANALISIS_NO_ENCONTRADO",
      });
    }

    if (analisisAsociado?.estado === "interrumpido") {
      await cancelarTransaccionSiActiva(session);
      return res.status(409).json({
        mensaje: "El analisis fue interrumpido por la finalizacion de un lote.",
        codigo: "ANALISIS_INTERRUMPIDO",
      });
    }

    grubbsIdentidadV2.exigirV2(analisisAsociado, [medicion]);

    const requeridas = analisisAsociado.medicionesRequeridas;
    if (![20, 40].includes(requeridas)) {
      await cancelarTransaccionSiActiva(session);
      return res.status(409).json({ mensaje: "Cantidad estadistica no autorizada." });
    }

    // Verificar que el anÃ¡lisis permita revisar mediciones
    if (analisisAsociado.estado !== "pendiente_revision") {
      await cancelarTransaccionSiActiva(session);

      return res.status(409).json({
        mensaje:
          "El anÃ¡lisis no se encuentra pendiente de revisiÃ³n de mediciones.",
        estadoActual: analisisAsociado.estado,
      });
    }

    // Solo se pueden revisar mediciones pendientes
    if (medicion.estado !== "pendiente_revision") {
      await cancelarTransaccionSiActiva(session);
      return res.status(409).json({
        mensaje: "Esta mediciÃ³n no estÃ¡ pendiente de revisiÃ³n.",
      });
    }

    // Validar la decisiÃ³n
    if (!["conservar", "excluir"].includes(decision)) {
      await cancelarTransaccionSiActiva(session);
      return res.status(400).json({
        mensaje: "La decisiÃ³n debe ser conservar o excluir.",
      });
    }

    // Exigir observaciones de la investigaciÃ³n
    if (typeof observaciones !== "string" || !observaciones.trim()) {
      await cancelarTransaccionSiActiva(session);
      return res.status(400).json({
        mensaje: "Debes documentar las observaciones de la investigaciÃ³n.",
      });
    }

    // Para excluir, exigir motivo tÃ©cnico y autorizaciÃ³n
    if (decision === "excluir") {
      if (
        typeof motivo !== "string" ||
        !motivo.trim() ||
        typeof autorizadoPor !== "string" ||
        !autorizadoPor.trim()
      ) {
        await cancelarTransaccionSiActiva(session);
        return res.status(400).json({
          mensaje:
            "Para excluir debes indicar el motivo tÃ©cnico y quiÃ©n autorizÃ³.",
        });
      }
    }

    // PROTEGER CONTRA REVISIONES SIMULTÃNEAS

    const bloqueoRevision = await Medicion.updateOne(
      {
        _id: medicion._id,
        analisisId: medicion.analisisId,
        tipoMedicion: "inicial",
        estado: "pendiente_revision",
      },
      {
        $currentDate: {
          updatedAt: true,
        },
      },
      { session },
    );

    if (bloqueoRevision.matchedCount !== 1) {
      await cancelarTransaccionSiActiva(session);

      return res.status(409).json({
        mensaje:
          "La mediciÃ³n ya no estÃ¡ disponible para revisiÃ³n. Consulta su estado actualizado.",
      });
    }

    //iniciar transaccion de revision

    medicion.investigacion = {
      observaciones: observaciones.trim(),
      revisadoPor: uid,
      fechaRevision: new Date(),
    };

    if (decision === "excluir") {
      // Registrar la decisiÃ³n de excluir
      medicion.estado = "excluida";
      medicion.decisionRevision = "excluir";

      // Documentar la exclusiÃ³n
      medicion.exclusion = {
        motivo: motivo.trim(),
        autorizadoPor: autorizadoPor.trim(),
        fechaExclusion: new Date(),
      };
    } else {
      // Conservar la mediciÃ³n despuÃ©s de investigarla
      medicion.estado = "valida";
      medicion.decisionRevision = "conservar";

      // consultar las mediciones del conjunto inicial
      const medicionesConjunto = await Medicion.find({
        analisisId: medicion.analisisId,
        tipoMedicion: "inicial",
        estado: { $ne: "excluida" },
      })
        .sort({ fecha: 1, _id: 1 })
        .session(session);

      // comprobar que el conjunto tenga 20 mediciones
      if (medicionesConjunto.length !== requeridas) {
        throw new Error(
          "No se puede conservar la mediciÃ³n porque el conjunto inicial no contiene la cantidad requerida de mediciones.",
        );
      }

      // incluir la mediciÃ³n investigada en el conjunto actualizado
      const conjuntoActualizado = medicionesConjunto.map((m) => {
        if (String(m._id) === String(medicion._id)) {
          return medicion;
        }

        return m;
      });

      // Generar una firma de las mediciones evaluadas
      medicion.firmaConjuntoRevision = generarFirmaConjunto(medicionesConjunto);
    }

    await medicion.save({ session });

   
// actualizar el analisis relacionado con la medicion

const analisis = analisisAsociado;

// recuperar todas las mediciones iniciales del analisis

const medicionesAnalisis = await Medicion.find({
  analisisId: analisis._id,
  tipoMedicion: "inicial",
})
  .sort({ fecha: 1, _id: 1 })
  .session(session);

// separar las mediciones segun su estado

grubbsIdentidadV2.validarConjunto(analisis, medicionesAnalisis);

const medicionesValidas = medicionesAnalisis.filter(
  (m) => m.estado === "valida"
);

const medicionesPendientes = medicionesAnalisis.filter(
  (m) => m.estado === "pendiente_revision"
);

const medicionesExcluidas = medicionesAnalisis.filter(
  (m) => m.estado === "excluida"
);



// actualizar los conteos historicos

analisis.totalMediciones = medicionesAnalisis.length;

analisis.totalMedicionesValidas = medicionesValidas.length;

// limpiar las estadisticas hasta confirmar el conjunto definitivo

analisis.media = null;

analisis.desviacionEstandar = null;

analisis.coeficienteVariacion = null;

analisis.mediciones = [];

// comprobar la integridad de los conteos

if (
  medicionesValidas.length +
  medicionesPendientes.length +
  medicionesExcluidas.length !== medicionesAnalisis.length
) {

  throw new Error(
    "Los estados de las mediciones no son coherentes."
  );

}

if (
  medicionesValidas.length +
  medicionesPendientes.length > requeridas
) {

  throw new Error(
    "El conjunto supera las mediciones requeridas."
  );

}

// determinar el estado del analisis

if (medicionesPendientes.length > 0) {

  analisis.estado = "pendiente_revision";

} else if (medicionesValidas.length < requeridas) {

  analisis.estado = "requiere_reemplazo";

} else {

  // preparar las mediciones para reevaluar grubbs

  const datosGrubbs = medicionesValidas.map((m) => ({
    fecha: m.fecha,
    valor: m.valor,
  }));

  const resultadoGrubbs = pruebaGrubbsPrecisa(datosGrubbs);

  // comprobar que la evaluacion sea valida

  if (!resultadoGrubbs || resultadoGrubbs.error) {

    throw new Error(
      resultadoGrubbs?.error ||
      "No se pudo completar la evaluacion de Grubbs."
    );

  }

  analisis.analisisGrubbs = resultadoGrubbs;

  let puedeCompletar = false;

  // comprobar si existe un empate significativo

  if (resultadoGrubbs.requiereRevisionEmpate) {

    analisis.estado = "requiere_revision_empate";

    analisis.totalMedicionesValidas = 0;

  } else if (resultadoGrubbs.esAtipico) {

    // identificar la medicion sospechosa

    const indice = resultadoGrubbs.indiceSospechoso;

    if (
      !Number.isInteger(indice) ||
      indice < 0 ||
      indice >= medicionesValidas.length
    ) {

      throw new Error(
        "No se pudo identificar la medicion sospechosa."
      );

    }

    const medicionSospechosa = medicionesValidas[indice];

    // conservar la identificacion exacta de la medicion

    resultadoGrubbs.medicionSospechosa = {
      id: medicionSospechosa._id,
      fecha: medicionSospechosa.fecha,
      valor: medicionSospechosa.valor,
      nivelControl: medicionSospechosa.nivelControl,
    };

    // comprobar si ya fue investigada para este conjunto

    const firmaActual = generarFirmaConjunto(
      medicionesValidas
    );

    const yaFueInvestigada =
      medicionSospechosa.decisionRevision === "conservar" &&
      medicionSospechosa.investigacion?.fechaRevision != null &&
      medicionSospechosa.firmaConjuntoRevision === firmaActual;

    if (yaFueInvestigada) {

      puedeCompletar = true;

    } else {

      // solicitar una nueva investigacion

      medicionSospechosa.estado = "pendiente_revision";

      await medicionSospechosa.save({ session });

      analisis.estado = "pendiente_revision";

      analisis.totalMedicionesValidas =
        medicionesValidas.length - 1;

    }

  } else {

    // permitir completar el conjunto sin valores atipicos

    puedeCompletar = true;

  }

  analisis.analisisGrubbs = resultadoGrubbs;

  // calcular las estadisticas definitivas cuando corresponda

  if (puedeCompletar) {

    if (medicionesValidas.length !== requeridas) {

      throw new Error(
        "El analisis no contiene las mediciones validas requeridas."
      );

    }

    const estadisticasFinales = calcularEstadisticasPrecisas(
      medicionesValidas.map((m) => m.valor), requeridas
    );

    analisis.media = estadisticasFinales.media;

    analisis.desviacionEstandar =
      estadisticasFinales.desviacionEstandar;

    analisis.coeficienteVariacion =
      estadisticasFinales.coeficienteVariacion;

    analisis.totalMedicionesValidas =
      medicionesValidas.length;

    analisis.mediciones = medicionesValidas.map((m) => ({
      fecha: m.fecha,
      valor: m.valor,
    }));

    analisis.estado = "completo";

  }

}

// guardar el estado actualizado dentro de la transaccion

await analisis.save({ session });
    if (analisis.estado === "completo") await activarDesdeGrubbsCompleto({ analisisId: analisis._id, responsable: uid, session });



    await confirmarTransaccion(session);

    return res.status(200).json({
      mensaje:
        decision === "excluir"
          ? "MediciÃ³n excluida y documentada correctamente."
          : "MediciÃ³n revisada y conservada correctamente.",
      medicion,
    });
  } catch (error) {
    // Cancelar Ãºnicamente si la transacciÃ³n sigue activa.
    if (session && session.inTransaction()) {
      try {
        await session.abortTransaction();
      } catch (errorCancelacion) {
        console.error("Error al cancelar la transacciÃ³n:", errorCancelacion);
      }
    }

    // CONFIRMACIÃ“N DE TRANSACCIÃ“N DESCONOCIDA

    const confirmacionDesconocida =
      typeof error.hasErrorLabel === "function" &&
      error.hasErrorLabel("UnknownTransactionCommitResult");

    if (confirmacionDesconocida) {
      console.error(
        "No fue posible confirmar el resultado de la transacciÃ³n:",
        error.message,
      );

      return res.status(503).json({
        mensaje:
          "No se pudo determinar si la revisiÃ³n fue guardada. Consulta el estado actualizado de la mediciÃ³n antes de intentar nuevamente.",
        codigo: "CONFIRMACION_DESCONOCIDA",
        medicionId: req.params.id,
      });
    }

    // IDENTIFICAR CONFLICTOS DE CONCURRENCIA
    const conflictoTransaccion =
      typeof error.hasErrorLabel === "function" &&
      error.hasErrorLabel("TransientTransactionError");

    const conflictoEscritura =
      error.code === 112 || error.codeName === "WriteConflict";

    if (conflictoTransaccion || conflictoEscritura) {
      console.warn("Conflicto al revisar la mediciÃ³n:", error.message);

      return res.status(409).json({
        mensaje:
          "La mediciÃ³n estÃ¡ siendo modificada por otra operaciÃ³n. Consulta su estado actualizado antes de volver a intentar.",
        codigo: "CONFLICTO_REVISION",
      });
    }

    // OTROS ERRORES DEL SERVIDOR

    console.error("Error al revisar mediciÃ³n:", error);

    if (error.codigo === "GRUBBS_IDENTIDAD_INCOMPATIBLE" || error.codigo === "IDENTIDAD_ESTADISTICA_INVALIDA") return res.status(409).json({mensaje:error.message,codigo:error.codigo});
    return res.status(500).json({
      mensaje: "Error al revisar la mediciÃ³n.",
      error: error.message,
    });
  } finally {
    // Liberar la sesiÃ³n de MongoDB.
    if (session) {
      await session.endSession();
    }
  }
});

// Endpoint de bienvenida para comprobar que la API funciona
app.get("/", (req, res) => {
  res.json({
    mensaje: "API funcionando correctamente",
  });
});

// Endpoint para calcular los lÃ­mites de control
app.post("/api/levey-jennings/calcular", (req, res) => {
  const { prueba, media, desviacionEstandar, resultados } = req.body;

  // Validar los parÃ¡metros estadÃ­sticos
  if (
    typeof media !== "number" ||
    !Number.isFinite(media) ||
    typeof desviacionEstandar !== "number" ||
    !Number.isFinite(desviacionEstandar) ||
    desviacionEstandar <= 0
  ) {
    return res.status(400).json({
      error:
        "La media debe ser numÃ©rica y la desviaciÃ³n estÃ¡ndar debe ser mayor que cero.",
    });
  }

  // Validar los resultados recibidos
  if (
    !Array.isArray(resultados) ||
    resultados.length === 0 ||
    resultados.some(
      (r) =>
        !r ||
        typeof r.fecha !== "string" ||
        Number.isNaN(Date.parse(r.fecha)) ||
        typeof r.valor !== "number" ||
        !Number.isFinite(r.valor),
    )
  ) {
    return res.status(400).json({
      error: "EnvÃ­a al menos un resultado con fecha vÃ¡lida y valor numÃ©rico.",
    });
  }

  // Calcular las lÃ­neas de control
  const limitesControl = {
    menos3DE: calcularLimiteControlDecimal(media, desviacionEstandar, -3).toNumber(),
    menos2DE: calcularLimiteControlDecimal(media, desviacionEstandar, -2).toNumber(),
    menos1DE: calcularLimiteControlDecimal(media, desviacionEstandar, -1).toNumber(),
    media: media,
    mas1DE: calcularLimiteControlDecimal(media, desviacionEstandar, 1).toNumber(),
    mas2DE: calcularLimiteControlDecimal(media, desviacionEstandar, 2).toNumber(),
    mas3DE: calcularLimiteControlDecimal(media, desviacionEstandar, 3).toNumber(),
  };

  // Ordenar los resultados cronolÃ³gicamente
  const resultadosOrdenados = [...resultados].sort(
    (a, b) => Date.parse(a.fecha) - Date.parse(b.fecha),
  );

  // Calcular el Z-score de cada resultado
  const resultadosCalculados = resultadosOrdenados.map((r) => ({
    fecha: r.fecha,
    valor: r.valor,
    zScore: (r.valor - media) / desviacionEstandar,
  }));

  // Revisar las reglas de Westgard
  const alertas = [];

  // Regla 1_2s: advertencia si un resultado supera Â±2 DE
  resultadosCalculados.forEach((r) => {
    if (Math.abs(r.zScore) >= 2 && Math.abs(r.zScore) < 3) {
      alertas.push({
        regla: "1_2s",
        nivel: "advertencia",
        tipoError: "no_determinado",
        fechas: [r.fecha],
        mensaje: "Un resultado supera Â±2 desviaciones estÃ¡ndar.",
      });
    }

    // Regla 1_3s: un resultado supera Â±3 DE
    if (Math.abs(r.zScore) >= 3) {
      alertas.push({
        regla: "1_3s",
        nivel: "rechazo",
        tipoError: "aleatorio",
        fechas: [r.fecha],
        mensaje: "Un resultado supera Â±3 desviaciones estÃ¡ndar.",
      });
    }
  });

  // Revisar reglas que dependen de resultados consecutivos
  for (let i = 1; i < resultadosCalculados.length; i++) {
    const anterior = resultadosCalculados[i - 1];
    const actual = resultadosCalculados[i];

    // Regla 2_2s: dos resultados >2 DE en el mismo lado
    if (
      Math.abs(anterior.zScore) >= 2 &&
      Math.abs(actual.zScore) >= 2 &&
      Math.sign(anterior.zScore) === Math.sign(actual.zScore)
    ) {
      alertas.push({
        regla: "2_2s",
        nivel: "rechazo",
        tipoError: "sistematico",
        fechas: [anterior.fecha, actual.fecha],
        mensaje:
          "Dos resultados consecutivos superan 2 DE en el mismo lado de la media.",
      });
    }

    // Regla R_4s: uno supera +2 DE y otro -2 DE
    if (
      (anterior.zScore >= 2 && actual.zScore <= -2) ||
      (anterior.zScore <= -2 && actual.zScore >= 2)
    ) {
      alertas.push({
        regla: "R_4s",
        nivel: "rechazo",
        tipoError: "aleatorio",
        fechas: [anterior.fecha, actual.fecha],
        mensaje:
          "Dos resultados consecutivos presentan una diferencia de al menos 4 DE.",
      });
    }
  }

  // Regla 4_1s: cuatro resultados consecutivos mÃ¡s allÃ¡ de 1 DE
  for (let i = 3; i < resultadosCalculados.length; i++) {
    const grupo = resultadosCalculados.slice(i - 3, i + 1);
    const todosPositivos = grupo.every((r) => r.zScore > 1);
    const todosNegativos = grupo.every((r) => r.zScore < -1);

    if (todosPositivos || todosNegativos) {
      alertas.push({
        regla: "4_1s",
        nivel: "rechazo",
        tipoError: "sistematico",
        fechas: grupo.map((r) => r.fecha),
        mensaje:
          "Cuatro resultados consecutivos superan 1 DE en el mismo lado de la media.",
      });
    }
  }

  // Regla 10x: diez resultados consecutivos al mismo lado de la media
  for (let i = 9; i < resultadosCalculados.length; i++) {
    const grupo = resultadosCalculados.slice(i - 9, i + 1);
    const todosPositivos = grupo.every((r) => r.zScore > 0);
    const todosNegativos = grupo.every((r) => r.zScore < 0);

    if (todosPositivos || todosNegativos) {
      alertas.push({
        regla: "10x",
        nivel: "rechazo",
        tipoError: "sistematico",
        fechas: grupo.map((r) => r.fecha),
        mensaje:
          "Diez resultados consecutivos estÃ¡n del mismo lado de la media.",
      });
    }
  }

  // Responder con cÃ¡lculos y alertas
  res.json({
    prueba: prueba || "Sin especificar",
    media,
    desviacionEstandar,
    limitesControl,
    resultados: resultadosCalculados,
    alertas,
  });
});

// Endpoint para generar la grÃ¡fica Levey-Jennings
app.post("/api/levey-jennings/grafica", async (req, res) => {
  try {
    const {
      prueba,
      media,
      desviacionEstandar,
      resultados,
      alertas = [],
    } = req.body;

    // Validar media y desviaciÃ³n estÃ¡ndar
    if (
      typeof media !== "number" ||
      !Number.isFinite(media) ||
      typeof desviacionEstandar !== "number" ||
      !Number.isFinite(desviacionEstandar) ||
      desviacionEstandar <= 0
    ) {
      return res.status(400).json({
        error:
          "La media debe ser numÃ©rica y la desviaciÃ³n estÃ¡ndar debe ser mayor que cero.",
      });
    }

    // Validar resultados
    if (
      !Array.isArray(resultados) ||
      resultados.length === 0 ||
      resultados.some(
        (r) =>
          !r ||
          typeof r.fecha !== "string" ||
          Number.isNaN(Date.parse(r.fecha)) ||
          typeof r.valor !== "number" ||
          !Number.isFinite(r.valor),
      )
    ) {
      return res.status(400).json({
        error: "EnvÃ­a al menos un resultado con fecha vÃ¡lida y valor numÃ©rico.",
      });
    }

    // Ordenar resultados por fecha
    const resultadosOrdenados = [...resultados].sort(
      (a, b) => Date.parse(a.fecha) - Date.parse(b.fecha),
    );

    // Generar imagen PNG
    const imagen = await generarGraficaLeveyJennings({
      prueba,
      media,
      desviacionEstandar,
      resultados: resultadosOrdenados,
      alertas,
    });

    // Enviar imagen al cliente
    res.setHeader("Content-Type", "image/png");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="grafica-levey-jennings.png"',
    );

    res.send(imagen);
  } catch (error) {
    console.error("Error al generar grÃ¡fica:", error);

    res.status(500).json({
      error: "No fue posible generar la grÃ¡fica.",
    });
  }
});

//Endpoint para generar la grafica automaticamente

// endpoint para generar la grafica automatica con parametros versionados

app.get("/api/control/analisis/:analisisId/grafica", async (req, res) => {
  try {
    const { analisisId } = req.params;

    // validar el identificador del analisis

    if (!mongoose.isValidObjectId(analisisId)) {
      return res.status(400).json({
        mensaje: "El ID del anÃ¡lisis no es vÃ¡lido.",
      });
    }

    // consultar el analisis en mongodb

    const analisis = await Analisis.findById(analisisId);

    if (!analisis) {
      return res.status(404).json({
        mensaje: "No se encontrÃ³ el anÃ¡lisis.",
      });
    }

    // verificar que el analisis este completo

    if (analisis.estado !== "completo") {
      return res.status(409).json({
        mensaje: "El anÃ¡lisis debe estar completo para generar la grÃ¡fica.",
        estado: analisis.estado,
      });
    }

    // recuperar exclusivamente las mediciones validas

    const mediciones = await Medicion.find({
      analisisId: analisis._id,
      tipoMedicion: "inicial",
      estado: "valida",
    }).sort({
      fecha: 1,
      _id: 1,
    });

    // verificar que exista el conjunto completo

    const requeridas = analisis.medicionesRequeridas || 20;

    if (mediciones.length !== requeridas) {
      return res.status(409).json({
        mensaje:
          "El anÃ¡lisis no tiene el nÃºmero requerido de mediciones vÃ¡lidas.",
        requeridas,
        encontradas: mediciones.length,
      });
    }

    // recuperar los parametros objetivo vinculados al analisis

    const parametros = analisis.parametrosUtilizados;

    // generar la grafica preliminar cuando no existan parametros vinculados

if (!parametros || !parametros.parametroId) {

  if (
    requeridas !== 20 ||
    analisis.totalMedicionesValidas !== 20 ||
    mediciones.length !== 20 ||
    !Number.isFinite(analisis.media) ||
    !Number.isFinite(analisis.desviacionEstandar) ||
    analisis.desviacionEstandar <= 0
  ) {
    return res.status(409).json({
      codigo: "ESTADISTICAS_PRELIMINARES_INVALIDAS",
      mensaje:
        "El analisis no cuenta con estadisticas validas para generar la grafica preliminar."
    });
  }

  // comprobar la identidad y validez de las mediciones

  const medicionesInvalidas = mediciones.some(
    medicion =>
      medicion.prueba !== analisis.prueba ||
      medicion.nivelControl !== analisis.nivelControl ||
      medicion.lote !== analisis.lote ||
      medicion.equipo !== analisis.equipo ||
      !Number.isFinite(medicion.valor) ||
      !(medicion.fecha instanceof Date) ||
      !Number.isFinite(medicion.fecha.getTime())
  );

  if (medicionesInvalidas) {
    return res.status(409).json({
      codigo: "MEDICIONES_INCONSISTENTES",
      mensaje:
        "Las mediciones del analisis presentan inconsistencias."
    });
  }

  // preparar las mediciones iniciales validas

  const resultadosPreliminares = mediciones.map(
    medicion => ({
      medicionId: medicion._id.toString(),
      fecha: medicion.fecha.toISOString().slice(0, 10),
      valor: medicion.valor
    })
  );

  // generar la grafica con las estadisticas del conjunto inicial

  const imagenPreliminar =
    await generarGraficaLeveyJennings({
      prueba: `${analisis.prueba} - Preliminar`,
      nivelControl: analisis.nivelControl,
      lote: analisis.lote,
      equipo: analisis.equipo,
      media: analisis.media,
      desviacionEstandar: analisis.desviacionEstandar,
      resultados: resultadosPreliminares,
      alertas: [],
      etapa: "inicial"
    });

  // identificar la grafica como preliminar

  res.setHeader(
    "X-Tipo-Grafica",
    "preliminar"
  );

  res.setHeader(
    "Cache-Control",
    "no-store"
  );

  res.setHeader(
    "Content-Type",
    "image/png"
  );

  res.setHeader(
    "Content-Disposition",
    'inline; filename="levey-jennings-preliminar.png"'
  );

  return res.status(200).send(imagenPreliminar);

}

    // verificar que existan parametros vinculados

    if (!parametros) {
      return res.status(409).json({
        mensaje: "El anÃ¡lisis no cuenta con parÃ¡metros objetivo vinculados.",
        codigo: "PARAMETROS_NO_VINCULADOS",
        analisisId: analisis._id,
        prueba: analisis.prueba,
        nivelControl: analisis.nivelControl,
        lote: analisis.lote,
        equipo: analisis.equipo,
      });
    }

    // validar la referencia a los parametros objetivo

    if (
      !parametros.parametroId ||
      !mongoose.isValidObjectId(parametros.parametroId)
    ) {
      return res.status(409).json({
        mensaje: "La referencia a los parÃ¡metros objetivo no es vÃ¡lida.",
        codigo: "REFERENCIA_PARAMETROS_INVALIDA",
      });
    }

    // validar la version de los parametros utilizados

    if (!Number.isSafeInteger(parametros.version) || parametros.version < 1) {
      return res.status(409).json({
        mensaje: "La versiÃ³n de los parÃ¡metros objetivo no es vÃ¡lida.",
        codigo: "VERSION_PARAMETROS_INVALIDA",
      });
    }

    // validar los parametros estadisticos almacenados

    if (
      !Number.isFinite(parametros.media) ||
      !Number.isFinite(parametros.desviacionEstandar) ||
      parametros.desviacionEstandar <= 0
    ) {
      return res.status(422).json({
        mensaje: "Los parÃ¡metros objetivo vinculados no son vÃ¡lidos.",
        codigo: "PARAMETROS_ESTADISTICOS_INVALIDOS",
      });
    }

    // validar la trazabilidad de los parametros

    const fechasTrazabilidad = [
      parametros.fechaValidacion,
      parametros.fechaActivacion,
      parametros.fechaVinculacion,
    ];

    const responsablesTrazabilidad = [
      parametros.validadoPor,
      parametros.activadoPor,
    ];

    if (
      fechasTrazabilidad.some(
        (fecha) =>
          !(fecha instanceof Date) || !Number.isFinite(fecha.getTime()),
      ) ||
      responsablesTrazabilidad.some(
        (responsable) =>
          typeof responsable !== "string" || responsable.trim() === "",
      )
    ) {
      return res.status(409).json({
        mensaje:
          "Los parÃ¡metros vinculados no cuentan con trazabilidad completa.",
        codigo: "TRAZABILIDAD_PARAMETROS_INCOMPLETA",
      });
    }

    // verificar la coherencia cronologica de la trazabilidad

    if (
      parametros.fechaValidacion.getTime() >
        parametros.fechaActivacion.getTime() ||
      parametros.fechaActivacion.getTime() >
        parametros.fechaVinculacion.getTime() ||
      parametros.fechaVinculacion.getTime() > Date.now()
    ) {
      return res.status(409).json({
        mensaje:
          "Las fechas de trazabilidad de los parÃ¡metros no son coherentes.",
        codigo: "FECHAS_TRAZABILIDAD_INVALIDAS",
      });
    }

    // validar las mediciones recuperadas

    const medicionesInvalidas = mediciones.some(
      (medicion) =>
        !Number.isFinite(medicion.valor) ||
        !(medicion.fecha instanceof Date) ||
        !Number.isFinite(medicion.fecha.getTime()),
    );

    if (medicionesInvalidas) {
      return res.status(422).json({
        mensaje:
          "El anÃ¡lisis contiene mediciones no vÃ¡lidas para generar la grÃ¡fica.",
        codigo: "MEDICIONES_INVALIDAS",
      });
    }

    // preparar los resultados para la grafica

    const resultados = mediciones.map((medicion) => ({
      fecha: medicion.fecha.toISOString().slice(0, 10),
      valor: medicion.valor,
    }));

    // generar la grafica con los parametros originales vinculados

    const imagen = await generarGraficaLeveyJennings({
  prueba: analisis.prueba,
  nivelControl: analisis.nivelControl,
  lote: analisis.lote,
  equipo: analisis.equipo,
  version: parametros.version,
  media: parametros.media,
  desviacionEstandar: parametros.desviacionEstandar,
  resultados,
  alertas: [],
  etapa: "inicial"
});

res.setHeader(
  "X-Tipo-Grafica",
  "inicial-versionada"
);

    // incluir la identificacion de los parametros utilizados

    res.setHeader("X-Parametro-Control-Id", parametros.parametroId.toString());

    res.setHeader("X-Version-Parametros", parametros.version.toString());

    // evitar almacenar una copia desactualizada de la grafica

    res.setHeader("Cache-Control", "no-store");

    // devolver la grafica en formato png

    res.setHeader("Content-Type", "image/png");

    res.setHeader(
      "Content-Disposition",
      'inline; filename="grafica-levey-jennings.png"',
    );

    return res.status(200).send(imagen);
  } catch (error) {
    // controlar los errores del servidor

    console.error("Error al generar la grafica de Levey-Jennings:", error);

    return res.status(500).json({
      mensaje: "No fue posible generar la grÃ¡fica de Levey-Jennings.",
    });
  }
});

// Endpoint para consultar el historial de mediciones con filtros

app.get("/api/control/historial", async (req, res) => {
  try {
    // Obtener filtros enviados desde la URL
    const { prueba, nivelControl, lote, equipo } = req.query;

    // Construir filtros para MongoDB
    const filtros = {};

    if (prueba) {
      filtros.prueba = prueba;
    }

    if (nivelControl) {
      filtros.nivelControl = nivelControl;
    }

    if (lote) {
      filtros.lote = lote;
    }

    if (equipo) {
      filtros.equipo = equipo;
    }

    // Consultar MongoDB aplicando los filtros
    const mediciones = await Medicion.find(filtros).sort({ fecha: 1 });

    res.status(200).json({
      mensaje: "Historial consultado correctamente",
      filtrosAplicados: filtros,
      total: mediciones.length,
      mediciones: mediciones,
    });
  } catch (error) {
    console.error("Error al consultar historial:", error);

    res.status(500).json({
      mensaje: "Error al consultar el historial",
      error: error.message,
    });
  }
});

// endpoint para registrar versiones de parametros de control

app.post("/api/control/parametros", (req, res) => {
  return res.status(409).json({ codigo: "REGISTRO_MANUAL_DESHABILITADO", mensaje: "Los parametros propios deben proceder de Grubbs en CCI V2." });
});

// endpoint para registrar parametros candidatos desde grubbs

app.post(
  "/api/control/analisis/:analisisId/registrar-parametros",
  async (req, res) => {
    let session;

    try {
      const { analisisId } = req.params;

      // validar el identificador del analisis

      if (!mongoose.isValidObjectId(analisisId)) {
        return res.status(400).json({
          mensaje: "El ID del anÃ¡lisis no es vÃ¡lido.",
        });
      }

      // iniciar la sesion de mongodb

      session = await mongoose.startSession();

      let resultadoRegistro;

      // ejecutar el registro dentro de una transaccion

      await session.withTransaction(async () => {
        // consultar el analisis de origen

        const analisis = await Analisis.findById(analisisId).session(session);

        // comprobar que exista el analisis

        if (!analisis) {
          const error = new Error("No se encontrÃ³ el anÃ¡lisis de Grubbs.");

          error.status = 404;

          throw error;
        }

        // comprobar que el analisis este completo

        if (analisis.estado !== "completo") {
          const error = new Error(
            "El anÃ¡lisis debe estar completo para registrar los parÃ¡metros.",
          );

          error.status = 409;

          throw error;
        }

        // verificar el numero de mediciones validas

        if (
          analisis.medicionesRequeridas !== 20 ||
          analisis.totalMedicionesValidas !== 20
        ) {
          const error = new Error(
            "El anÃ¡lisis debe contar con 20 mediciones vÃ¡lidas.",
          );

          error.status = 409;

          throw error;
        }

        // verificar los estadisticos definitivos

        if (
          !Number.isFinite(analisis.media) ||
          !Number.isFinite(analisis.desviacionEstandar) ||
          analisis.desviacionEstandar <= 0
        ) {
          const error = new Error(
            "Los estadÃ­sticos definitivos del anÃ¡lisis no son vÃ¡lidos.",
          );

          error.status = 422;

          throw error;
        }

        // registrar los parametros candidatos

        resultadoRegistro = await registrarParametrosDesdeGrubbs({
          analisisId,
          session,
        });
      });

      // comprobar si los parametros ya estaban registrados

      if (!resultadoRegistro.creado) {
        return res.status(200).json({
          mensaje: "El anÃ¡lisis ya cuenta con parÃ¡metros registrados.",
          ...resultadoRegistro,
        });
      }

      // devolver el resultado del nuevo registro

      return res.status(201).json({
        mensaje:
          "ParÃ¡metros candidatos registrados correctamente desde Grubbs.",
        ...resultadoRegistro,
      });
    } catch (error) {
      // controlar conflictos de unicidad

      if (error.code === 11000) {
        return res.status(409).json({
          mensaje:
            "Existe un conflicto con el registro o la versiÃ³n de los parÃ¡metros.",
          codigo: "CONFLICTO_REGISTRO_PARAMETROS",
        });
      }

      // controlar errores identificados

      if (error.status) {
        return res.status(error.status).json({
          mensaje: error.message,
        });
      }

      // controlar errores inesperados

      console.error("Error al registrar parametros desde Grubbs:", error);

      return res.status(500).json({
        mensaje: "No fue posible registrar los parÃ¡metros desde Grubbs.",
      });
    } finally {
      // cerrar la sesion de mongodb

      if (session) {
        await session.endSession();
      }
    }
  },
);

// validar una version de parametros de control

// endpoint para validar una version de los parametros objetivo

app.patch("/api/control/parametros/:id/validar", async (req, res) => {
  let session;
  try {
    const responsable = req.usuarioFirebase?.uid;
    if (!responsable) return res.status(403).json({ mensaje: "Responsable no autorizado." });
    session = await mongoose.startSession();
    const parametroValidado = await session.withTransaction(() => validarParametrosControl({ parametroId: req.params.id, responsable, session }));
    return res.status(200).json({ mensaje: "Parametros de control validados correctamente.", version: parametroValidado.version, requiereActivacion: true, parametro: parametroValidado });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ mensaje: error.message, codigo: error.codigo });
    console.error("Error al validar parametros:", error);
    return res.status(500).json({ mensaje: "No fue posible validar los parametros de control." });
  } finally {
    if (session) await session.endSession();
  }
});

app.patch("/api/control/parametros/:id/activar", async (req, res) => {
  let session;

  try {
    const { id } = req.params;

    const { activadoPor } = req.body || {};
    const responsable = req.usuarioFirebase?.uid;

    // validar identificador de mongodb

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        mensaje: "El ID del parametro no es valido.",
      });
    }

    // validar el responsable de la activacion

    if (typeof responsable !== "string" || responsable.trim() === "") {
      return res.status(400).json({
        mensaje: "El responsable de la activacion es obligatorio.",
      });
    }

    // normalizar el nombre del responsable

    const responsableActivacion = responsable.trim();

    // iniciar la sesion de mongodb

    session = await mongoose.startSession();

    let resultadoActivacion;

    // ejecutar la activacion mediante una transaccion

    await session.withTransaction(async () => {
      resultadoActivacion = await activarParametrosControl({
        parametroId: id,
        responsable: responsableActivacion,
        session,
      });
    });

    // devolver el resultado despues de confirmar la transaccion

    return res.status(200).json(resultadoActivacion);
  } catch (error) {
    // controlar los conflictos de unicidad

    if (error.code === 11000) {
      return res.status(409).json({
        mensaje: "Existe un conflicto entre las versiones activas.",
      });
    }

    // controlar los errores de validacion

    if (error.status) {
      return res.status(error.status).json({
        mensaje: error.message,
      });
    }

    // controlar los errores del servidor

    console.error("Error al activar parametros:", error);

    return res.status(500).json({
      mensaje: "Error al activar la version de los parametros.",
    });
  } finally {
    // finalizar la sesion de mongodb

    if (session) {
      await session.endSession();
    }
  }
});

// endpoint para consultar parametros de control con filtros y versiones

app.get("/api/control/parametros", async (req, res) => {
  try {
    // obtener los filtros de la consulta

    const { prueba, nivelControl, lote, equipo, version, estado, activo } =
      req.query;

    // construir los filtros de identificacion

    const filtros = {};

    const camposIdentificacion = {
      prueba,
      nivelControl,
      lote,
      equipo,
    };

    // validar y normalizar los filtros de identificacion

    for (const [campo, valor] of Object.entries(camposIdentificacion)) {
      if (valor !== undefined) {
        if (typeof valor !== "string" || valor.trim() === "") {
          return res.status(400).json({
            mensaje: `El filtro ${campo} no es valido.`,
          });
        }

        filtros[campo] = valor.trim();
      }
    }

    // validar el filtro de version

    if (version !== undefined) {
      if (
        typeof version !== "string" ||
        !/^[1-9]\d*$/.test(version) ||
        !Number.isSafeInteger(Number(version))
      ) {
        return res.status(400).json({
          mensaje: "El numero de version no es valido.",
        });
      }

      filtros.version = Number(version);
    }

    // validar el filtro de estado

    if (estado !== undefined) {
      const estadosPermitidos = ["pendiente_validacion", "validado"];

      if (!estadosPermitidos.includes(estado)) {
        return res.status(400).json({
          mensaje: "El estado de los parametros no es valido.",
        });
      }

      filtros.estado = estado;
    }

    // validar el filtro de activacion

    if (activo !== undefined) {
      if (activo !== "true" && activo !== "false") {
        return res.status(400).json({
          mensaje: "El filtro activo debe ser true o false.",
        });
      }

      filtros.activo = activo === "true";
    }

    // consultar los parametros en mongodb

    const parametros = await ParametroControl.find(filtros)
      .sort({
        prueba: 1,
        nivelControl: 1,
        lote: 1,
        equipo: 1,
        version: -1,
      })
      .lean();

    // devolver el resultado de la consulta

    return res.status(200).json({
      mensaje: "ParÃ¡metros consultados correctamente",
      total: parametros.length,
      filtrosAplicados: filtros,
      parametros,
    });
  } catch (error) {
    // controlar los errores del servidor

    console.error("Error al consultar parametros:", error);

    return res.status(500).json({
      mensaje: "Error al consultar los parametros",
    });
  }
});

// endpoint para consultar un analisis completo con sus parametros vinculados

app.get("/api/control/analisis", async (req, res) => {
  try {
    const { prueba, nivelControl, lote, equipo } = req.query;

    // validar los filtros obligatorios

    const campos = [prueba, nivelControl, lote, equipo];

    if (
      campos.some((campo) => typeof campo !== "string" || campo.trim() === "")
    ) {
      return res.status(400).json({
        mensaje: "Debes proporcionar prueba, nivelControl, lote y equipo.",
      });
    }

    // normalizar la identificacion del conjunto de control

    const conjuntoControl = {
      prueba: prueba.trim(),
      nivelControl: nivelControl.trim(),
      lote: lote.trim(),
      equipo: equipo.trim(),
    };

    // recuperar el ultimo analisis completo

    const analisis = await Analisis.findOne({
      ...conjuntoControl,
      estado: "completo",
    })
      .sort({
        createdAt: -1,
        _id: -1,
      })
      .lean();

    if (!analisis) {
      return res.status(404).json({
        mensaje: "No se encontrÃ³ un anÃ¡lisis completo para esta combinaciÃ³n.",
      });
    }

    // recuperar los parametros vinculados al analisis

    const parametros = analisis.parametrosUtilizados;

    if (!parametros) {
      return res.status(409).json({
        codigo: "PARAMETROS_NO_VINCULADOS",
        mensaje: "El anÃ¡lisis todavÃ­a no cuenta con parÃ¡metros vinculados.",
        analisisId: analisis._id,
      });
    }

    // validar la informacion estadistica y su version

    if (
      !mongoose.isValidObjectId(parametros.parametroId) ||
      !Number.isSafeInteger(parametros.version) ||
      parametros.version < 1 ||
      !Number.isFinite(parametros.media) ||
      !Number.isFinite(parametros.desviacionEstandar) ||
      parametros.desviacionEstandar <= 0
    ) {
      return res.status(409).json({
        codigo: "PARAMETROS_VINCULADOS_INVALIDOS",
        mensaje: "Los parÃ¡metros vinculados al anÃ¡lisis no son vÃ¡lidos.",
      });
    }

    // validar las fechas de trazabilidad

    const fechasTrazabilidad = [
      parametros.fechaValidacion,
      parametros.fechaActivacion,
      parametros.fechaVinculacion,
    ];

    const fechasValidas = fechasTrazabilidad.every(
      (fecha) => fecha instanceof Date && Number.isFinite(fecha.getTime()),
    );

    // validar los responsables de los parametros

    const responsablesValidos = [
      parametros.validadoPor,
      parametros.activadoPor,
    ].every(
      (responsable) =>
        typeof responsable === "string" && responsable.trim() !== "",
    );

    if (
      !fechasValidas ||
      !responsablesValidos ||
      parametros.fechaValidacion > parametros.fechaActivacion ||
      parametros.fechaActivacion > parametros.fechaVinculacion ||
      parametros.fechaVinculacion.getTime() > Date.now()
    ) {
      return res.status(409).json({
        codigo: "TRAZABILIDAD_INVALIDA",
        mensaje: "Los parÃ¡metros no cuentan con una trazabilidad vÃ¡lida.",
      });
    }

    // recuperar las mediciones validas del analisis

    const mediciones = await Medicion.find({
      analisisId: analisis._id,
      tipoMedicion: "inicial",
      estado: "valida",
    })
      .sort({
        fecha: 1,
        _id: 1,
      })
      .lean();

    // comprobar que existan las 20 mediciones requeridas

    if (
      analisis.medicionesRequeridas !== 20 ||
      analisis.totalMedicionesValidas !== 20 ||
      mediciones.length !== 20
    ) {
      return res.status(409).json({
        codigo: "MEDICIONES_INCOMPLETAS",
        mensaje:
          "El anÃ¡lisis no cuenta con las 20 mediciones vÃ¡lidas requeridas.",
        encontradas: mediciones.length,
        requeridas: 20,
      });
    }

    // comprobar la integridad de las mediciones

    const medicionesIncompatibles = mediciones.some(
      (medicion) =>
        !Number.isFinite(medicion.valor) ||
        !(medicion.fecha instanceof Date) ||
        !Number.isFinite(medicion.fecha.getTime()) ||
        Object.entries(conjuntoControl).some(
          ([campo, valor]) => medicion[campo] !== valor,
        ),
    );

    if (medicionesIncompatibles) {
      return res.status(409).json({
        codigo: "MEDICIONES_INCOMPATIBLES",
        mensaje: "El anÃ¡lisis contiene mediciones incompatibles.",
      });
    }

    // recuperar la media y desviacion estandar vinculadas

    const { media, desviacionEstandar } = parametros;

    // calcular los valores z para consulta retrospectiva

    const resultados = mediciones.map((medicion) => {
      const valorZ = (medicion.valor - media) / desviacionEstandar;

      return {
        id: medicion._id,
        prueba: medicion.prueba,
        nivelControl: medicion.nivelControl,
        lote: medicion.lote,
        equipo: medicion.equipo,
        fecha: medicion.fecha,
        valor: medicion.valor,
        valorZ,
        valorZPresentacion: Number(valorZ.toFixed(4)),
      };
    });

    // calcular los limites de control

    const limitesControl = {
      menos3DE: calcularLimiteControlDecimal(media, desviacionEstandar, -3).toNumber(),
      menos2DE: calcularLimiteControlDecimal(media, desviacionEstandar, -2).toNumber(),
      menos1DE: calcularLimiteControlDecimal(media, desviacionEstandar, -1).toNumber(),
      media,
      mas1DE: calcularLimiteControlDecimal(media, desviacionEstandar, 1).toNumber(),
      mas2DE: calcularLimiteControlDecimal(media, desviacionEstandar, 2).toNumber(),
      mas3DE: calcularLimiteControlDecimal(media, desviacionEstandar, 3).toNumber(),
    };

    // comprobar que los calculos sean finitos

    if (
      resultados.some((resultado) => !Number.isFinite(resultado.valorZ)) ||
      Object.values(limitesControl).some((limite) => !Number.isFinite(limite))
    ) {
      return res.status(409).json({
        codigo: "CALCULOS_INVALIDOS",
        mensaje: "No fue posible obtener resultados estadÃ­sticos vÃ¡lidos.",
      });
    }

    // devolver el resultado sin reevaluar westgard

    return res.status(200).json({
      mensaje: "AnÃ¡lisis consultado correctamente.",

      tipoConsulta: "retrospectiva_grubbs",

      analisisId: analisis._id,

      estado: analisis.estado,

      parametros: {
        ...conjuntoControl,
        parametroId: parametros.parametroId,
        version: parametros.version,
        media,
        desviacionEstandar,
        fechaValidacion: parametros.fechaValidacion,
        validadoPor: parametros.validadoPor,
        fechaActivacion: parametros.fechaActivacion,
        activadoPor: parametros.activadoPor,
        fechaVinculacion: parametros.fechaVinculacion,
      },

      limitesControl,

      totalMediciones: resultados.length,

      resultados,

      westgard: {
        evaluado: false,
        estado: "no_evaluado",
        mensaje:
          "Esta consulta es retrospectiva. Westgard se evalÃºa mediante el registro de corridas de control.",
      },
    });
  } catch (error) {
    console.error("Error al consultar el anÃ¡lisis:", error);

    return res.status(500).json({
      mensaje: "Error al consultar el anÃ¡lisis.",
    });
  }
});

/**
 * GET /api/control/analisis-guardado/:analisisId
 *
 * Recupera un anÃ¡lisis guardado en MongoDB
 * junto con todas sus mediciones.
 */

// Endpoint para recuperar un anÃ¡lisis guardado y sus mediciones

app.get("/api/control/analisis-guardado/:analisisId", async (req, res) => {
  try {
    const { analisisId } = req.params;

    // Validar el identificador de MongoDB
    if (!mongoose.Types.ObjectId.isValid(analisisId)) {
      return res.status(400).json({
        mensaje: "El identificador del anÃ¡lisis no es vÃ¡lido.",
      });
    }

    // Buscar el anÃ¡lisis guardado
    const analisis = await Analisis.findById(analisisId);

    if (!analisis) {
      return res.status(404).json({
        mensaje: "No se encontrÃ³ el anÃ¡lisis solicitado.",
      });
    }

    // Recuperar todas las mediciones relacionadas
    const mediciones = await Medicion.find({
      analisisId: analisis._id,
    }).sort({
      fecha: 1,
      _id: 1,
    });

    // Contar las mediciones por estado
    const totalValidas = mediciones.filter(
      (medicion) => medicion.estado === "valida",
    ).length;

    const totalExcluidas = mediciones.filter(
      (medicion) => medicion.estado === "excluida",
    ).length;

    const totalPendientes = mediciones.filter(
      (medicion) => medicion.estado === "pendiente_revision",
    ).length;

    // Enviar la informaciÃ³n a la pÃ¡gina web
    return res.status(200).json({
      mensaje: "AnÃ¡lisis recuperado correctamente.",

      analisis: analisis,

      resumen: {
        totalRegistradas: mediciones.length,
        totalValidas: totalValidas,
        totalExcluidas: totalExcluidas,
        totalPendientes: totalPendientes,
        medicionesRequeridas: analisis.medicionesRequeridas,
      },

      mediciones: mediciones,
    });
  } catch (error) {
    console.error("Error al recuperar el anÃ¡lisis:", error);

    return res.status(500).json({
      mensaje: "Error al recuperar el anÃ¡lisis.",
      error: error.message,
    });
  }
});

// Endpoint para generar la grÃ¡fica Levey-Jennings desde parÃ¡metros guardados en MongoDB

// endpoint temporalmente deshabilitado hasta completar
// la integracion de graficas con parametros versionados

app.get("/api/control/grafica", async (req, res) => {

  try {

    // recuperar los filtros de consulta

    const {
      prueba,
      nivelControl,
      lote,
      equipo,
      version,
      fechaDesde,
      fechaHasta
    } = req.query;

    // validar los campos obligatorios

    const campos = [
      prueba,
      nivelControl,
      lote,
      equipo
    ];

    if (
      campos.some(
        campo =>
          typeof campo !== "string" ||
          campo.trim() === ""
      )
    ) {
      return res.status(400).json({
        codigo: "FILTROS_INCOMPLETOS",
        mensaje:
          "Debes proporcionar prueba, nivel de control, lote y equipo."
      });
    }

    // validar el nivel de control

    if (
      !["Nivel 1", "Nivel 2", "Nivel 3"]
        .includes(nivelControl)
    ) {
      return res.status(400).json({
        codigo: "NIVEL_INVALIDO",
        mensaje: "El nivel de control no es valido."
      });
    }

    // validar la version solicitada

    const versionNumerica = Number(version);

    if (
      typeof version !== "string" ||
      !/^[1-9]\d*$/.test(version) ||
      !Number.isSafeInteger(versionNumerica)
    ) {
      return res.status(400).json({
        codigo: "VERSION_INVALIDA",
        mensaje:
          "Debes proporcionar una version valida de los parametros."
      });
    }

    // validar las fechas opcionales

    if (
      (fechaDesde !== undefined &&
        !validarFechaCalendario(fechaDesde)) ||
      (fechaHasta !== undefined &&
        !validarFechaCalendario(fechaHasta))
    ) {
      return res.status(400).json({
        codigo: "FECHAS_INVALIDAS",
        mensaje:
          "Las fechas deben tener el formato AAAA-MM-DD."
      });
    }

    if (
      fechaDesde &&
      fechaHasta &&
      fechaDesde > fechaHasta
    ) {
      return res.status(400).json({
        codigo: "RANGO_FECHAS_INVALIDO",
        mensaje:
          "La fecha inicial no puede ser posterior a la fecha final."
      });
    }

    // establecer la identidad del conjunto de control

    const identidad = {
      prueba: prueba.trim(),
      nivelControl,
      lote: lote.trim(),
      equipo: equipo.trim()
    };

    // preparar los filtros de las mediciones

    const filtro = {
      ...identidad,
      tipoMedicion: "seguimiento",
      "parametrosUtilizados.version": versionNumerica
    };

    // aplicar el rango de fechas solicitado

    if (fechaDesde || fechaHasta) {

      filtro.fecha = {};

      if (fechaDesde) {
        filtro.fecha.$gte =
          new Date(`${fechaDesde}T00:00:00.000Z`);
      }

      if (fechaHasta) {
        filtro.fecha.$lte =
          new Date(`${fechaHasta}T23:59:59.999Z`);
      }

    }

    // recuperar las mediciones originales

    const mediciones = await Medicion.find(filtro)
      .sort({
        fecha: 1,
        ordenAnalitico: 1,
        _id: 1
      })
      .lean();

    if (mediciones.length === 0) {
      return res.status(404).json({
        codigo: "MEDICIONES_NO_ENCONTRADAS",
        mensaje:
          "No existen mediciones de seguimiento para los filtros indicados."
      });
    }

    // recuperar los parametros originales almacenados

    const parametros =
      mediciones[0].parametrosUtilizados;

    if (
      !parametros ||
      !mongoose.isValidObjectId(
        parametros.parametroId
      ) ||
      !Number.isFinite(parametros.media) ||
      !Number.isFinite(
        parametros.desviacionEstandar
      ) ||
      parametros.desviacionEstandar <= 0
    ) {
      return res.status(409).json({
        codigo: "PARAMETROS_INVALIDOS",
        mensaje:
          "Las mediciones no cuentan con parametros originales validos."
      });
    }

    // comprobar la coherencia de todas las mediciones

    const medicionesInconsistentes = mediciones.some(
      medicion => {

        const utilizados =
          medicion.parametrosUtilizados;

        return (
          !utilizados ||
          String(utilizados.parametroId) !==
            String(parametros.parametroId) ||
          utilizados.version !== versionNumerica ||
          utilizados.media !== parametros.media ||
          utilizados.desviacionEstandar !==
            parametros.desviacionEstandar ||
          !Number.isFinite(medicion.valor) ||
          !(medicion.fecha instanceof Date) ||
          !Number.isFinite(medicion.fecha.getTime()) ||
          !mongoose.isValidObjectId(
            medicion.corridaId
          )
        );

      }
    );

    if (medicionesInconsistentes) {
      return res.status(409).json({
        codigo: "MEDICIONES_INCONSISTENTES",
        mensaje:
          "Las mediciones contienen parametros o referencias inconsistentes."
      });
    }

    // obtener los identificadores de las corridas

    const corridasIds = [
      ...new Set(
        mediciones.map(
          medicion => String(medicion.corridaId)
        )
      )
    ];

    // recuperar las evaluaciones originales

    const corridas = await CorridaControl.find({
      _id: {
        $in: corridasIds
      }
    }).lean();

    if (corridas.length !== corridasIds.length) {
      return res.status(409).json({
        codigo: "CORRIDAS_INCOMPLETAS",
        mensaje:
          "No fue posible recuperar todas las corridas relacionadas."
      });
    }

    // organizar las corridas por identificador

    const corridasPorId = new Map(
      corridas.map(corrida => [
        String(corrida._id),
        corrida
      ])
    );

    // preparar los resultados y alertas de la grafica

    const resultados = [];
    const alertas = [];

    const corridasParciales = new Set();

    for (const medicion of mediciones) {

      const corrida = corridasPorId.get(
        String(medicion.corridaId)
      );

      const evaluacion =
        corrida?.evaluacionWestgard;

      // comprobar la existencia de la evaluacion original

      if (
        !corrida ||
        corrida.prueba !== identidad.prueba ||
        corrida.lote !== identidad.lote ||
        corrida.equipo !== identidad.equipo ||
        !evaluacion ||
        !evaluacion.estado ||
        !evaluacion.versionEvaluacion ||
        !Array.isArray(evaluacion.alertas) ||
        !Array.isArray(
          evaluacion.medicionesEvaluadas
        )
      ) {
        return res.status(409).json({
          codigo: "EVALUACION_INCONSISTENTE",
          mensaje:
            "Una corrida no cuenta con una evaluacion original valida.",
          corridaId: medicion.corridaId
        });
      }

      // verificar la medicion dentro de la evaluacion

      const evidenciaMedicion =
        evaluacion.medicionesEvaluadas.find(
          evidencia =>
            String(evidencia.medicionId) ===
              String(medicion._id) &&
            evidencia.esCorridaActual === true
        );

      if (
        !evidenciaMedicion ||
        evidenciaMedicion.valor !== medicion.valor ||
        evidenciaMedicion.nivelControl !== nivelControl ||
        String(evidenciaMedicion.corridaId) !==
          String(medicion.corridaId) ||
        String(evidenciaMedicion.parametroId) !==
          String(parametros.parametroId) ||
        evidenciaMedicion.version !== versionNumerica ||
        evidenciaMedicion.mediaObjetivo !==
          parametros.media ||
        evidenciaMedicion.desviacionEstandarObjetivo !==
          parametros.desviacionEstandar
      ) {
        return res.status(409).json({
          codigo: "EVIDENCIA_MEDICION_INCONSISTENTE",
          mensaje:
            "La medicion no coincide con la evaluacion almacenada.",
          medicionId: medicion._id
        });
      }

      // registrar las evaluaciones parciales

      if (evaluacion.evaluacionCompleta !== true) {
        corridasParciales.add(String(corrida._id));
      }

      // agregar la medicion a la grafica

      resultados.push({
        medicionId: String(medicion._id),
        corridaId: String(medicion.corridaId),
        fecha: medicion.fecha
          .toISOString()
          .slice(0, 10),
        valor: medicion.valor
      });

      // representar las alertas de la corrida original

      for (const alerta of evaluacion.alertas) {

        alertas.push({
          medicionId: String(medicion._id),
          corridaId: String(corrida._id),
          regla: alerta.regla,
          tipo: alerta.tipo,
          origen: alerta.origen,
          mensaje: alerta.mensaje
        });

      }

    }

    // generar la grafica de seguimiento

    const imagen =
      await generarGraficaLeveyJennings({
        prueba: identidad.prueba,
        nivelControl: identidad.nivelControl,
        lote: identidad.lote,
        equipo: identidad.equipo,
        version: versionNumerica,
        media: parametros.media,
        desviacionEstandar:
          parametros.desviacionEstandar,
        resultados,
        alertas,
        etapa: "seguimiento"
      });

    // establecer los encabezados de trazabilidad

    res.setHeader(
      "X-Tipo-Grafica",
      "seguimiento"
    );

    res.setHeader(
      "X-Parametro-Control-Id",
      String(parametros.parametroId)
    );

    res.setHeader(
      "X-Version-Parametros",
      String(versionNumerica)
    );

    res.setHeader(
      "X-Total-Mediciones",
      String(mediciones.length)
    );

    res.setHeader(
      "X-Total-Corridas-Parciales",
      String(corridasParciales.size)
    );

    res.setHeader(
      "Cache-Control",
      "no-store"
    );

    res.setHeader(
      "Content-Type",
      "image/png"
    );

    res.setHeader(
      "Content-Disposition",
      'inline; filename="levey-jennings-seguimiento.png"'
    );

    return res.status(200).send(imagen);

  } catch (error) {

    console.error(
      "Error al generar la grafica de seguimiento:",
      error
    );

    return res.status(500).json({
      codigo: "ERROR_GRAFICA_SEGUIMIENTO",
      mensaje:
        "No fue posible generar la grafica de seguimiento."
    });

  }

});
// mantener compatibilidad con la ruta anterior de levey-jennings

app.get("/api/control/levey-jennings/:analisisId/grafica", (req, res) => {
  const { analisisId } = req.params;

  // validar el identificador del analisis

  if (!mongoose.isValidObjectId(analisisId)) {
    return res.status(400).json({
      mensaje: "El ID del anÃ¡lisis no es vÃ¡lido.",
    });
  }

  // evitar almacenar la redireccion en cache

  res.setHeader("Cache-Control", "no-store");

  // redirigir hacia el endpoint principal de la grafica

  return res.redirect(
    307,
    `/api/control/analisis/${encodeURIComponent(analisisId)}/grafica`,
  );
});

// Endpoint para buscar anÃ¡lisis por nombre de prueba

app.get("/api/control/buscar-analisis", async (req, res) => {
  try {
    const nombre = String(req.query.prueba || "").trim();

    if (nombre.length < 2) {
      return res.status(400).json({
        mensaje: "Introduce al menos 2 caracteres.",
      });
    }

    // Escapar caracteres especiales de expresiones regulares
    const nombreSeguro = nombre.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    const analisis = await Analisis.find({
      prueba: {
        $regex: nombreSeguro,
        $options: "i",
      },
    })
      .select(
        "_id prueba estado createdAt " +
          "totalMedicionesValidas medicionesRequeridas",
      )
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();

    return res.status(200).json({
      mensaje: "BÃºsqueda realizada correctamente.",
      total: analisis.length,
      analisis,
    });
  } catch (error) {
    console.error("Error al buscar anÃ¡lisis:", error);

    return res.status(500).json({
      mensaje: "Error al buscar anÃ¡lisis.",
    });
  }
});

// Endpoint para generar la grÃ¡fica Levey-Jennings desde un anÃ¡lisis guardado en MongoDB

app.get("/api/control/grafica-analisis/:analisisId", async (req, res) => {
  try {
    const { analisisId } = req.params;

    // Validar el identificador de MongoDB
    if (!mongoose.Types.ObjectId.isValid(analisisId)) {
      return res.status(400).json({
        mensaje: "El ID del anÃ¡lisis no es vÃ¡lido.",
      });
    }

    // Recuperar el anÃ¡lisis guardado
    const analisis = await Analisis.findById(analisisId);

    if (!analisis) {
      return res.status(404).json({
        mensaje: "No se encontrÃ³ el anÃ¡lisis.",
      });
    }

    // Solo generar la grÃ¡fica con anÃ¡lisis completos
    if (analisis.estado !== "completo") {
      return res.status(409).json({
        mensaje:
          "El anÃ¡lisis todavÃ­a no estÃ¡ completo. " +
          "Se requieren 20 mediciones vÃ¡lidas.",
      });
    }

    // Recuperar exclusivamente las mediciones vÃ¡lidas
    const mediciones = await Medicion.find({
      analisisId: analisis._id,
      estado: "valida",
    }).sort({ fecha: 1, _id: 1 });

    if (mediciones.length !== 20) {
      return res.status(409).json({
        mensaje:
          "El anÃ¡lisis no contiene exactamente " + "20 mediciones vÃ¡lidas.",
      });
    }

    // Validar los parÃ¡metros estadÃ­sticos
    if (
      !Number.isFinite(analisis.media) ||
      !Number.isFinite(analisis.desviacionEstandar) ||
      analisis.desviacionEstandar <= 0
    ) {
      return res.status(409).json({
        mensaje:
          "No se puede generar la grÃ¡fica porque " +
          "la media o desviaciÃ³n estÃ¡ndar no son vÃ¡lidas.",
      });
    }

    const resultados = mediciones.map((medicion) => ({
      fecha: medicion.fecha,
      valor: medicion.valor,
    }));

    // Generar la grÃ¡fica PNG
    const imagen = await generarGraficaLeveyJennings({
      prueba: analisis.prueba,
      media: analisis.media,
      desviacionEstandar: analisis.desviacionEstandar,
      resultados,
    });

    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "no-store");

    return res.send(imagen);
  } catch (error) {
    console.error("Error al generar grÃ¡fica del anÃ¡lisis:", error);

    return res.status(500).json({
      mensaje: "Error al generar la grÃ¡fica de Levey-Jennings.",
    });
  }
});

/* ==========================================
   REGISTRO DIARIO DE MEDICIONES
========================================== */

app.post("/api/control/registrar-diario", async (req, res) => {
  let session = null;

  try {
    const { prueba, nivelControl, lote, equipo, fecha, valor } = req.body || {};

    // Validar identificaciÃ³n
    const identificacion = {
      prueba,
      nivelControl,
      lote,
      equipo,
    };

    if (
      Object.values(identificacion).some(
        (campo) => typeof campo !== "string" || !campo.trim(),
      )
    ) {
      return res.status(400).json({
        mensaje: "Debes proporcionar prueba, nivelControl, lote y equipo.",
      });
    }

    // Validar valor
    if (typeof valor !== "number" || !Number.isFinite(valor)) {
      return res.status(400).json({
        mensaje: "El valor debe ser un nÃºmero vÃ¡lido.",
      });
    }

    // Validar fecha
    const fechaValida =
      typeof fecha === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(fecha) &&
      Number.isFinite(Date.parse(fecha)) &&
      new Date(`${fecha}T12:00:00.000Z`).toISOString().slice(0, 10) === fecha;

    if (!fechaValida) {
      return res.status(400).json({
        mensaje: "La fecha no es vÃ¡lida.",
      });
    }

    // Normalizar identificaciÃ³n
    for (const campo of Object.keys(identificacion)) {
      identificacion[campo] = identificacion[campo].trim();
    }

    session = await mongoose.startSession();

    session.startTransaction();

    // Buscar anÃ¡lisis en recopilaciÃ³n
    let analisis = await Analisis.findOne({
      ...identificacion,
      estado: "en_recopilacion",
    }).session(session);

    // Evitar crear otro anÃ¡lisis si ya existe
    // uno pendiente de revisiÃ³n o reemplazo.
    if (!analisis) {
      const analisisBloqueado = await Analisis.findOne({
        ...identificacion,
        estado: {
          $in: [
            "pendiente_revision",
            "requiere_reemplazo",
            "requiere_revision_empate",
          ],
        },
      }).session(session);

      if (analisisBloqueado) {
        await session.abortTransaction();

        return res.status(409).json({
          mensaje:
            "Existe un anÃ¡lisis activo pendiente de revisiÃ³n, reemplazo o resoluciÃ³n de empate.",
          analisisId: analisisBloqueado._id,
        });
      }

      // Crear nuevo anÃ¡lisis
      const nuevosAnalisis = await Analisis.create(
        [
          {
            ...identificacion,
            estado: "en_recopilacion",
            medicionesRequeridas: 20,
            totalMediciones: 0,
            totalMedicionesValidas: 0,
            mediciones: [],
          },
        ],
        { session },
      );

      analisis = nuevosAnalisis[0];
    }

    // Consultar mediciones iniciales existentes
    const medicionesExistentes = await Medicion.find({
      analisisId: analisis._id,
      tipoMedicion: "inicial",
    }).session(session);

    if (medicionesExistentes.length >= 20) {
      await session.abortTransaction();

      return res.status(409).json({
        mensaje: "El anÃ¡lisis ya tiene 20 mediciones iniciales.",
      });
    }

    // Evitar fechas duplicadas
    const fechaNormalizada = new Date(`${fecha}T12:00:00.000Z`);

    const fechaDuplicada = medicionesExistentes.some(
      (medicion) => medicion.fecha.toISOString().slice(0, 10) === fecha,
    );

    if (fechaDuplicada) {
      await session.abortTransaction();

      return res.status(409).json({
        mensaje: `Ya existe una mediciÃ³n registrada para la fecha ${fecha}.`,
      });
    }

    // Guardar mediciÃ³n individual
    const nuevasMediciones = await Medicion.create(
      [
        {
          ...identificacion,
          analisisId: analisis._id,
          tipoMedicion: "inicial",
          fecha: fechaNormalizada,
          valor,
          estado: "valida",
        },
      ],
      { session },
    );

    // Actualizar progreso con control de concurrencia
    const totalAnterior = medicionesExistentes.length;
    const totalRegistradas = totalAnterior + 1;

    const actualizacion = await Analisis.updateOne(
      {
        _id: analisis._id,
        estado: "en_recopilacion",
        totalMediciones: totalAnterior,
      },
      {
        $set: {
          totalMediciones: totalRegistradas,
          totalMedicionesValidas: totalRegistradas,
        },
      },
      { session },
    );

    if (actualizacion.modifiedCount !== 1) {
      const error = new Error(
        "El anÃ¡lisis fue modificado por otra solicitud. Intenta nuevamente.",
      );
      error.statusCode = 409;
      throw error;
    }

    // Recargar el anÃ¡lisis despuÃ©s de la actualizaciÃ³n
    // condicional para trabajar con su versiÃ³n actual.
    const analisisActualizado = await Analisis.findById(analisis._id).session(
      session,
    );

    if (!analisisActualizado) {
      throw new Error("No se encontrÃ³ el anÃ¡lisis despuÃ©s de actualizarlo.");
    }

    analisis = analisisActualizado;

    analisis.totalMediciones = totalRegistradas;
    analisis.totalMedicionesValidas = totalRegistradas;

    // Identificar si se completaron las 20 mediciones iniciales

    const esUltimaMedicion = totalRegistradas === 20;

    if (esUltimaMedicion) {
      // 1. Recuperar las 19 mediciones anteriores
      // y agregar la mediciÃ³n nÃºmero 20.
      const datosGrubbs = [
        ...medicionesExistentes.map((m) => ({
          fecha: m.fecha,
          valor: m.valor,
        })),
        {
          fecha: nuevasMediciones[0].fecha,
          valor: nuevasMediciones[0].valor,
        },
      ];

      // 2. Ordenar las mediciones cronolÃ³gicamente.
      datosGrubbs.sort((a, b) => a.fecha.getTime() - b.fecha.getTime());

      // 3. Verificar que existan exactamente 20 mediciones.
      if (datosGrubbs.length !== 20) {
        throw new Error(
          "Se requieren exactamente 20 mediciones para ejecutar Grubbs.",
        );
      }

      console.log("Mediciones preparadas para Grubbs:", datosGrubbs.length);

      // 4. Ejecutar la prueba de Grubbs.
      const resultadoGrubbs = pruebaGrubbsPrecisa(datosGrubbs);

      // 5. Validar el resultado.
      if (resultadoGrubbs.error) {
        throw new Error(
          `No fue posible calcular Grubbs: ${resultadoGrubbs.error}`,
        );
      }

      // 6. Validar G calculado y G crÃ­tico.
      const gCalculado = resultadoGrubbs.estadisticoG;
      const gCritico = resultadoGrubbs.valorCritico;

      if (
        typeof gCalculado !== "number" ||
        typeof gCritico !== "number" ||
        !Number.isFinite(gCalculado) ||
        !Number.isFinite(gCritico) ||
        gCalculado < 0 ||
        gCritico <= 0
      ) {
        throw new Error(
          "La prueba de Grubbs produjo valores estadÃ­sticos invÃ¡lidos.",
        );
      }

      // 7. Guardar los resultados de Grubbs.
      analisis.analisisGrubbs = resultadoGrubbs;

      console.log("Resultado de Grubbs:", {
        estadisticoG: gCalculado,
        valorCritico: gCritico,
        esAtipico: resultadoGrubbs.esAtipico,
        hayEmpate: resultadoGrubbs.hayEmpate,
      });

      // ==================================================
      // CASO 1: NO SE DETECTARON VALORES ATÃPICOS
      // ==================================================

      if (gCalculado <= gCritico) {
        // Calcular las estadÃ­sticas definitivas.
        const estadisticas = calcularEstadisticasPrecisas(
          datosGrubbs.map((m) => m.valor),
        );

        analisis.media = estadisticas.media;
        analisis.desviacionEstandar = estadisticas.desviacionEstandar;
        analisis.coeficienteVariacion = estadisticas.coeficienteVariacion;

        // Guardar las 20 mediciones ordenadas.
        analisis.mediciones = datosGrubbs.map((m) => ({
          fecha: m.fecha,
          valor: m.valor,
        }));

        analisis.totalMediciones = 20;
        analisis.totalMedicionesValidas = 20;

        analisis.estado = "completo";

        console.log(
          "AnÃ¡lisis diario completado sin valores atÃ­picos:",
          analisis._id,
        );
      }

      // ==================================================
      // CASO 2: SE DETECTÃ“ UN POSIBLE VALOR ATÃPICO
      // ==================================================
      else if (gCalculado > gCritico && resultadoGrubbs.hayEmpate === false) {
        const indice = resultadoGrubbs.indiceSospechoso;

        // Verificar que el Ã­ndice sea vÃ¡lido.
        if (
          !Number.isInteger(indice) ||
          indice < 0 ||
          indice >= datosGrubbs.length
        ) {
          throw new Error(
            "Grubbs detectÃ³ un atÃ­pico, pero no identificÃ³ su posiciÃ³n.",
          );
        }

        const medicionSospechosa = datosGrubbs[indice];

        // Marcar la mediciÃ³n como pendiente de revisiÃ³n.
        const medicionActualizada = await Medicion.findOneAndUpdate(
          {
            analisisId: analisis._id,
            tipoMedicion: "inicial",
            fecha: medicionSospechosa.fecha,
            valor: medicionSospechosa.valor,
          },
          {
            $set: {
              estado: "pendiente_revision",
            },
          },
          {
            returnDocument: 'after',
            session,
          },
        );

        if (!medicionActualizada) {
          throw new Error(
            "No se encontrÃ³ la mediciÃ³n sospechosa para revisiÃ³n.",
          );
        }

        analisis.estado = "pendiente_revision";

        analisis.totalMediciones = 20;
        analisis.totalMedicionesValidas = 19;

        // TodavÃ­a no existen estadÃ­sticas definitivas.
        analisis.media = null;
        analisis.desviacionEstandar = null;
        analisis.coeficienteVariacion = null;
        analisis.mediciones = [];

        console.log(
          "Posible valor atÃ­pico detectado:",
          medicionSospechosa.valor,
          medicionSospechosa.fecha,
        );
      }

      // ==================================================
      // CASO 3: EMPATE ESTADÃSTICAMENTE SIGNIFICATIVO
      // ==================================================
      else if (gCalculado > gCritico && resultadoGrubbs.hayEmpate === true) {
        // No seleccionar arbitrariamente una mediciÃ³n.
        analisis.estado = "requiere_revision_empate";

        analisis.totalMediciones = 20;
        analisis.totalMedicionesValidas = 20;

        // Mantener las estadÃ­sticas finales pendientes.
        analisis.media = null;
        analisis.desviacionEstandar = null;
        analisis.coeficienteVariacion = null;
        analisis.mediciones = [];

        console.warn(
          "Empate significativo en Grubbs. Requiere revisiÃ³n:",
          analisis._id,
        );
      }

      // ==================================================
      // CASO 4: RESULTADO INESPERADO
      // ==================================================
      else {
        throw new Error(
          "No fue posible determinar el estado del anÃ¡lisis con los resultados de Grubbs.",
        );
      }
    } // FIN DE if (esUltimaMedicion)

    if (!esUltimaMedicion) {
      analisis.media = null;
      analisis.desviacionEstandar = null;
      analisis.coeficienteVariacion = null;
    }

    // Guardar el anÃ¡lisis.
    await analisis.save({ session });

    // Confirmar la transacciÃ³n.
    await confirmarTransaccion(session);

    // Responder a Postman.
    return res.status(201).json({
      mensaje: "MediciÃ³n diaria registrada correctamente.",
      analisisId: analisis._id,
      estado: analisis.estado,
      medicion: nuevasMediciones[0],

      resumen: {
        totalRegistradas,
        medicionesRequeridas: 20,
        faltantes: Math.max(0, 20 - totalRegistradas),
        totalMedicionesValidas: analisis.totalMedicionesValidas,
        analisisCompleto: analisis.estado === "completo",
        requiereRevision: [
          "pendiente_revision",
          "requiere_revision_empate",
        ].includes(analisis.estado),
      },

      resultadoGrubbs: esUltimaMedicion ? analisis.analisisGrubbs : null,
    });
  } catch (error) {
    console.error("Error en registro diario:", error);

    const confirmacionDesconocida =
      typeof error.hasErrorLabel === "function" &&
      error.hasErrorLabel("UnknownTransactionCommitResult");

    if (!confirmacionDesconocida && session?.inTransaction()) {
      try {
        await session.abortTransaction();
      } catch (errorAbort) {
        console.error("Error al revertir transacciÃ³n:", errorAbort);
      }
    }

    if (confirmacionDesconocida) {
      return res.status(503).json({
        mensaje: "No se pudo confirmar si la mediciÃ³n quedÃ³ registrada.",
        accion: "Consulta MongoDB antes de repetir la peticiÃ³n.",
      });
    }

    const conflictoEscritura =
      typeof error.hasErrorLabel === "function" &&
      error.hasErrorLabel("TransientTransactionError");

    if (
      error.statusCode === 409 ||
      conflictoEscritura ||
      error.code === 11000
    ) {
      return res.status(409).json({
        mensaje:
          "El anÃ¡lisis fue modificado por otra solicitud " +
          "o ya existe un registro equivalente.",
        accion: "Consulta las mediciones guardadas antes de volver a intentar.",
      });
    }

    return res.status(500).json({
      mensaje: "Error al registrar la mediciÃ³n diaria.",
      error: error.message,
    });
  } finally {
    if (session) {
      await session.endSession();
    }
  }
}); // FIN DEL ENDPOINT registrar-diario

// iniciar el servidor solamente despues de verificar la conexion
const iniciarServidor = async () => {
  const baseEsperada = validarEntornoCCI_V2();
  // rechazar configuraciones ambiguas del entorno
  if (![undefined, "false", "true"].includes(process.env.ENTORNO_DEMO)) {
    throw new Error("ENTORNO_DEMO debe ser true o false.");
  }
  if (process.env.RENDER === "true" && !ENTORNO_DEMO && !esRenderReal()) {
    throw new Error("Render requiere ENTORNO_DEMO=true.");
  }
  if (ENTORNO_DEMO && process.env.MODO_PRUEBAS !== "true") {
    throw new Error("La demostracion requiere MODO_PRUEBAS=true.");
  }
  // validar las credenciales antes de conectar mongodb
  validarModalidadAcceso();
  if (esRenderReal()) {
    require("./config/preparacionCCIRealRender").verificarArchivosRender(__dirname);
  }

  // mantener las pruebas de autenticacion limitadas a la interfaz local
  if (ENTORNO_DEMO) {
    console.log("Proteccion de acceso demo configurada.");
  }

  if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
    throw new Error("Puerto invalido.");
  }

  await conectarDB();

  const baseDatos = mongoose.connection.name;
  if (mongoose.connection.readyState !== 1 || !baseDatos || baseDatos !== baseEsperada) {
    throw new Error("La conexion no corresponde al entorno configurado.");
  }

  await new Promise((resolve, reject) => {
    const servidor = app.listen(PORT, HOST);
    servidor.once("error", reject);
    servidor.once("listening", () => {
      servidor.removeListener("error", reject);
      console.log(`Servidor ejecutandose en http://${HOST}:${PORT}`);
      resolve();
    });
  });
};

async function obtenerConjuntoGrubbs({
  prueba,
  nivelControl,
  lote,
  equipo,
  session = null,
}) {
  const filtro = {
    prueba,
    nivelControl,
    lote,
    equipo,
    estado: "valida",
    tipoMedicion: "inicial",
    corridaId: { $ne: null },
    analisisId: null,
  };

  let consulta = Medicion.find(filtro).sort({ fecha: 1, ordenAnalitico: 1, _id: 1 }).limit(20);

  if (session) {
    consulta = consulta.session(session);
  }

  const mediciones = await consulta.lean();

  return {
    nivelControl,
    totalSeleccionadas: mediciones.length,
    conjuntoCompleto: mediciones.length === 20,
    mediciones,
  };
}

function prepararAnalisisGrubbs(mediciones) {
  if (!Array.isArray(mediciones) || mediciones.length !== 20) {
    throw new Error(
      "El anÃ¡lisis de Grubbs requiere exactamente 20 mediciones.",
    );
  }

  const datos = mediciones.map((medicion) => ({
    fecha: medicion.fecha,
    valor: medicion.valor,
  }));

  const resultado = pruebaGrubbsPrecisa(datos);

  if (!resultado || resultado.error) {
    throw new Error(
      resultado?.error || "No se pudo calcular la prueba de Grubbs.",
    );
  }

  let estado = "completo";

  if (resultado.requiereRevisionEmpate) {
    estado = "requiere_revision_empate";
  } else if (resultado.esAtipico) {
    estado = "pendiente_revision";

    const sospechosa = mediciones[resultado.indiceSospechoso];

    if (!sospechosa) {
      throw new Error("No se pudo identificar la mediciÃ³n sospechosa.");
    }

    resultado.medicionSospechosa = {
      id: sospechosa._id,
      fecha: sospechosa.fecha,
      valor: sospechosa.valor,
      nivelControl: sospechosa.nivelControl,
    };
  }

  return {
    estado,
    resultadoGrubbs: resultado,
  };
}

async function vincularMedicionesAnalisis({ mediciones, analisisId, session }) {
  // ==========================================
  // VALIDAR DATOS
  // ==========================================

  if (!Array.isArray(mediciones) || mediciones.length !== 20) {
    throw new Error(
      "Se requieren exactamente 20 mediciones para vincular el anÃ¡lisis.",
    );
  }

  if (!mongoose.isValidObjectId(analisisId)) {
    throw new Error("El identificador del anÃ¡lisis no es vÃ¡lido.");
  }

  if (!session || !session.inTransaction()) {
    throw new Error(
      "La vinculaciÃ³n debe realizarse dentro de una transacciÃ³n.",
    );
  }

  const ids = mediciones.map((medicion) => medicion._id);

  // comprobar que todas las mediciones tengan identificadores vÃ¡lidos
  if (!ids.every((id) => mongoose.isValidObjectId(id))) {
    throw new Error(
      "El conjunto contiene identificadores de mediciÃ³n invÃ¡lidos.",
    );
  }

  // Comprobar que no existan identificadores repetidos
  const idsUnicos = new Set(ids.map((id) => String(id)));

  if (idsUnicos.size !== 20) {
    throw new Error("El conjunto contiene mediciones duplicadas.");
  }

  // ==========================================
  // VINCULAR SOLO MEDICIONES DISPONIBLES
  // ==========================================

  const resultado = await Medicion.updateMany(
    {
      _id: { $in: ids },
      prueba: mediciones[0].prueba,
      nivelControl: mediciones[0].nivelControl,
      lote: mediciones[0].lote,
      equipo: mediciones[0].equipo,
      analisisId: null,
      estado: "valida",
      tipoMedicion: "inicial",
      corridaId: { $ne: null },
    },
    {
      $set: {
        analisisId,
      },
    },
    { session },
  );

  // ==========================================
  // COMPROBAR QUE SE VINCULARON LAS 20
  // ==========================================

  if (resultado.matchedCount !== 20) {
    throw new Error(
      "No fue posible vincular las 20 mediciones. " +
        "Alguna ya pertenece a otro anÃ¡lisis o cambiÃ³ de estado.",
    );
  }

  return {
    totalVinculadas: resultado.matchedCount,
    analisisId,
  };
}

async function crearAnalisisGrubbsAutomatico({
  prueba,
  nivelControl,
  lote,
  equipo,
  session,
}) {
  if (!session || !session.inTransaction()) {
    throw new Error("El anÃ¡lisis debe crearse dentro de una transacciÃ³n.");
  }

  // ==========================================
  // 1. COMPROBAR SI EXISTE UN ANÃLISIS ACTIVO
  // ==========================================

  // comprobar si ya existe un analisis para el conjunto de control

  const analisisExistente = await Analisis.findOne({
    prueba,
    nivelControl,
    lote,
    equipo,
    estado: {
      $in: [
        "en_recopilacion",
        "pendiente_revision",
        "requiere_reemplazo",
        "requiere_revision_empate",
        "completo",
      ],
    },
  })
    .sort({ createdAt: -1, _id: -1 })
    .session(session);

  if (analisisExistente) {
    return {
      creado: false,
      motivo: "Ya existe un analisis para este conjunto de control.",
      analisisId: analisisExistente._id,
      estado: analisisExistente.estado,
    };
  }

  // ==========================================
  // 2. OBTENER LAS MEDICIONES DISPONIBLES
  // ==========================================

  const conjunto = await obtenerConjuntoGrubbs({
    prueba,
    nivelControl,
    lote,
    equipo,
    session,
  });

  if (!conjunto.conjuntoCompleto) {
    return {
      creado: false,
      motivo: "Conjunto incompleto.",
      medicionesAcumuladas: conjunto.totalSeleccionadas,
      medicionesFaltantes: 20 - conjunto.totalSeleccionadas,
    };
  }

  // ==========================================
  // 3. CALCULAR GRUBBS
  // ==========================================

  const preparacion = prepararAnalisisGrubbs(conjunto.mediciones);

  const resultadoGrubbs = preparacion.resultadoGrubbs;
  const estado = preparacion.estado;

  // ==========================================
  // 4. PREPARAR ESTADÃSTICAS
  // ==========================================

  const valores = conjunto.mediciones.map((medicion) => medicion.valor);

  const estadisticas = calcularEstadisticasPrecisas(valores);

  // ==========================================
  // ESTADÃSTICAS PRELIMINARES Y DEFINITIVAS
  // ==========================================

  const estadisticasDefinitivas = estado === "completo";

  const mediaFinal = estadisticasDefinitivas ? estadisticas.media : null;

  const desviacionFinal = estadisticasDefinitivas
    ? estadisticas.desviacionEstandar
    : null;

  const coeficienteVariacionFinal = estadisticasDefinitivas
    ? estadisticas.coeficienteVariacion
    : null;

  // ==========================================
  // 5. CREAR EL DOCUMENTO DE ANÃLISIS
  // ==========================================

  const analisisId = new mongoose.Types.ObjectId();

  const [nuevoAnalisis] = await Analisis.create(
    [
      {
        _id: analisisId,
        prueba,
        nivelControl,
        lote,
        equipo,

        media: mediaFinal,
        desviacionEstandar: desviacionFinal,
        coeficienteVariacion: coeficienteVariacionFinal,

        totalMediciones: 20,
        medicionesRequeridas: 20,

        // Contar Ãºnicamente las mediciones que no
        // requieren investigaciÃ³n individual.

        // contar las mediciones aceptadas segÃºn el estado del anÃ¡lisis
        totalMedicionesValidas:
          estado === "pendiente_revision"
            ? 19
            : estado === "requiere_revision_empate"
              ? 0
              : 20,

        mediciones: conjunto.mediciones.map((medicion) => ({
          fecha: medicion.fecha,
          valor: medicion.valor,
        })),

        analisisGrubbs: resultadoGrubbs,
        estado,
      },
    ],
    { session },
  );

  // ==========================================
  // 6. VINCULAR LAS 20 MEDICIONES
  // ==========================================

  await vincularMedicionesAnalisis({
    mediciones: conjunto.mediciones,
    analisisId,
    session,
  });

  // ==========================================
  // 7. MARCAR EL ATÃPICO PARA INVESTIGACIÃ“N
  // ==========================================

  if (estado === "pendiente_revision") {
    const sospechosa = resultadoGrubbs.medicionSospechosa;

    if (!sospechosa?.id) {
      throw new Error("No se identificÃ³ la mediciÃ³n sospechosa.");
    }

    const actualizacion = await Medicion.updateOne(
      {
        _id: sospechosa.id,
        analisisId,
        estado: "valida",
      },
      {
        $set: {
          estado: "pendiente_revision",
        },
      },
      { session },
    );

    if (actualizacion.matchedCount !== 1) {
      throw new Error("No se pudo marcar la mediciÃ³n sospechosa.");
    }
  }

  // ==========================================
  // 8. DEVOLVER RESULTADO
  // ==========================================

  return {
    creado: true,
    analisisId: nuevoAnalisis._id,
    nivelControl,
    estado: nuevoAnalisis.estado,
    totalMediciones: 20,
    esAtipico: resultadoGrubbs.esAtipico,
    requiereRevisionEmpate: resultadoGrubbs.requiereRevisionEmpate,
  };
}

async function cancelarTransaccionSiActiva(session) {
  if (session && session.inTransaction()) {
    await session.abortTransaction();
  }
}

// exportar express sin iniciar el servidor al importar el modulo
module.exports = app;

// iniciar solamente cuando se ejecuta este archivo directamente
if (require.main === module) {
  iniciarServidor().catch(async (error) => {
    console.error("Error al iniciar el servidor:", error.message);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });
}
