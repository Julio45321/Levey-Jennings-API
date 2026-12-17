const mongoose = require('mongoose');
const Analisis = require('../models/analisis');
const Medicion = require('../models/medicion');
const ParametroControl = require('../models/parametroControl');
const Ciclo = require('../models/cicloEstadistico');
const { validarIdentidadEstadisticaCCI_V2 } = require('../utils/validarIdentidadEstadisticaCCI_V2');
const { ESQUEMA_POR_NIVEL } = require('../utils/identidadEstadisticaCCI_V2');
const { validarEntornoCCI_V2 } = require('../config/entornoCCI_V2');
const { construirConsultaEstadistica } = require('../utils/consultasEstadisticasCCI_V2');
function errorRegistroL4(status, mensaje, codigo = null) { return Object.assign(new Error(mensaje), {status, codigo}); }
function identidad(doc) {
  const base = construirConsultaEstadistica(doc);
  for (const campo of ['prueba','nivelControl','lote','equipo']) {
    if (typeof doc[campo] !== 'string' || !doc[campo].trim()) throw errorRegistroL4(409,'Identificacion incompleta.');
    base[campo] = doc[campo].trim();
  }
  return base;
}
function coincide(doc, esperado) {
  const actual = identidad(doc);
  return Object.entries(esperado).every(([k,v]) => actual[k] === v);
}
function comprobarEntorno() {
  const base = validarEntornoCCI_V2();
  if (base !== 'cci_v2_integracion_test' || mongoose.connection.readyState !== 1 || mongoose.connection.name !== base) {
    throw errorRegistroL4(403, 'Base no autorizada.', 'BASE_NO_AUTORIZADA');
  }
}
async function comprobarCiclo(doc, session) {
  comprobarEntorno();
  const i = identidad(doc);
  const identidadValidada = validarIdentidadEstadisticaCCI_V2(doc);
  const filtroNivel = identidadValidada.esquema === ESQUEMA_POR_NIVEL ? {nivelControl: i.nivelControl} : {};
  const ciclo = await Ciclo.findOne({...filtroNivel,_id:i.cicloEstadisticoId, claveEstadistica:i.claveEstadistica, activo:true, departamentoId:i.departamentoId, analitoId:i.analitoId, equipoId:i.equipoId, versionConfiguracion:i.versionConfiguracion, loteControl:i.lote}).session(session || null).lean();
  if (!ciclo) throw errorRegistroL4(409,'Ciclo estadistico no vigente.');
  return ciclo;
}
function cantidadAnalisisCompleto(analisis, ciclo) {
  const porNivel = validarIdentidadEstadisticaCCI_V2(analisis).esquema === ESQUEMA_POR_NIVEL;
  const cantidad = porNivel && ciclo.cantidadMedicionesDiarias === 2 ? 40 : 20;
  if (analisis.estado !== 'completo' || analisis.medicionesRequeridas !== cantidad || analisis.totalMedicionesValidas !== cantidad || (porNivel && cantidad === 40 && ciclo.cantidadMedicionesDiarias !== 2)) {
    throw errorRegistroL4(409, 'Cantidad de mediciones validas incompatible con el ciclo.');
  }
  return cantidad;
}
async function validarParametrosControl({
  parametroId,
  responsable,
  session = null,
}) {
  // validar el identificador del parametro

  if (!mongoose.isValidObjectId(parametroId)) {
    throw errorRegistroL4(
      400,
      "El ID del parametro no es valido.",
    );
  }

  // validar el responsable de la validacion

  if (
    typeof responsable !== "string" ||
    responsable.trim() === ""
  ) {
    throw errorRegistroL4(
      400,
      "El responsable de la validacion es obligatorio.",
    );
  }

  // recuperar los parametros registrados

  comprobarEntorno();

  const consulta = ParametroControl.findById(parametroId);

  if (session) {
    consulta.session(session);
  }

  const parametro = await consulta;

  if (!parametro) {
    throw errorRegistroL4(
      404,
      "No se encontraron los parametros de control.",
    );
  }

  const conjuntoControl = identidad(parametro);
  await comprobarCiclo(parametro, session);
  // impedir una segunda validacion

  if (parametro.estado === "validado") {
    throw errorRegistroL4(
      409,
      "Estos parametros ya estan validados.",
    );
  }

  // comprobar el estado de los parametros

  if (parametro.estado !== "pendiente_validacion") {
    throw errorRegistroL4(
      409,
      "Los parametros no estan pendientes de validacion.",
    );
  }

  // comprobar que la version no este activa

  if (parametro.activo !== false) {
    throw errorRegistroL4(
      409,
      "No se puede validar una version que se encuentra activa.",
    );
  }

  // comprobar los estadisticos

  if (
    !Number.isFinite(parametro.media) ||
    !Number.isFinite(parametro.desviacionEstandar) ||
    parametro.desviacionEstandar <= 0
  ) {
    throw errorRegistroL4(
      400,
      "La media o desviacion estandar no son validas.",
    );
  }

  // comprobar el numero de version

  if (
    !Number.isSafeInteger(parametro.version) ||
    parametro.version < 1
  ) {
    throw errorRegistroL4(
      409,
      "La version de los parametros no es valida.",
    );
  }

  // establecer las opciones de actualizacion

  const opciones = {
    returnDocument: 'after',
    runValidators: true,
  };

  if (session) {
    opciones.session = session;
  }

  // actualizar los parametros de forma condicional

  const parametroValidado =
    await ParametroControl.findOneAndUpdate(
      {
        _id: parametroId,
        ...conjuntoControl,
        estado: "pendiente_validacion",
        activo: false,
        version: parametro.version,
        prueba: parametro.prueba,
        nivelControl: parametro.nivelControl,
        lote: parametro.lote,
        equipo: parametro.equipo,
        media: parametro.media,
        desviacionEstandar:
          parametro.desviacionEstandar,
      },
      {
        $set: {
          estado: "validado",
          fechaValidacion: new Date(),
          validadoPor: responsable.trim(),
        },
      },
      opciones,
    );

  // comprobar que la actualizacion se realizo

  if (!parametroValidado) {
    throw errorRegistroL4(
      409,
      "Los parametros cambiaron durante la validacion.",
    );
  }

  // devolver los parametros validados

  return parametroValidado;
}

async function activarParametrosControl({ parametroId, responsable, session }) {
  if (!session || !session.inTransaction()) {
    throw new Error("La activacion debe realizarse dentro de una transaccion.");
  }
  if (!mongoose.isValidObjectId(parametroId)) {
    throw errorRegistroL4(400, "El ID del parametro no es valido.");
  }
  if (typeof responsable !== "string" || responsable.trim() === "") {
    throw errorRegistroL4(400, "El responsable de la activacion es obligatorio.");
  }
  const id = parametroId;
  const responsableActivacion = responsable.trim();

  // buscar la version que se desea activar

  comprobarEntorno();

  const parametro = await ParametroControl.findById(id).session(session);

  if (!parametro) {
    const error = new Error("No se encontraron los parametros de control.");

    error.status = 404;

    throw error;
  }

  // comprobar que los parametros esten validados

  if (parametro.estado !== "validado") {
    const error = new Error(
      "Los parametros deben estar validados antes de activarse.",
    );

    error.status = 409;

    throw error;
  }

  // comprobar la trazabilidad de la validacion

  if (
    typeof parametro.validadoPor !== "string" ||
    parametro.validadoPor.trim() === "" ||
    !(parametro.fechaValidacion instanceof Date) ||
    !Number.isFinite(parametro.fechaValidacion.getTime())
  ) {
    const error = new Error(
      "Los parametros no cuentan con una validacion documentada.",
    );

    error.status = 409;

    throw error;
  }

  // comprobar que los parametros estadisticos sean validos

  if (
    !Number.isFinite(parametro.media) ||
    !Number.isFinite(parametro.desviacionEstandar) ||
    parametro.desviacionEstandar <= 0
  ) {
    const error = new Error("Los parametros estadisticos no son validos.");

    error.status = 400;

    throw error;
  }

  // comprobar el numero de version

  if (!Number.isSafeInteger(parametro.version) || parametro.version < 1) {
    const error = new Error("El numero de version no es valido.");

    error.status = 409;

    throw error;
  }

  // evitar activar nuevamente la misma version

  if (parametro.activo === true) {
    const error = new Error("Esta version ya se encuentra activa.");

    error.status = 409;

    throw error;
  }

  // identificar el conjunto de control

  const conjuntoControl = identidad(parametro);
  await comprobarCiclo(parametro, session);

  // buscar la version actualmente activa

  const versionActiva = await ParametroControl.findOne({
    ...construirConsultaEstadistica(parametro),
    activo: true,
  }).session(session);

  // evitar regresar a una version anterior a la vigente

  if (versionActiva && versionActiva.version >= parametro.version) {
    const error = new Error(
      "No se puede activar una version anterior a la vigente.",
    );

    error.status = 409;

    throw error;
  }

  // establecer la fecha del cambio de version

  const fechaCambioVersion = new Date();

  // verificar la coherencia de la fecha de validacion

  if (parametro.fechaValidacion.getTime() > fechaCambioVersion.getTime()) {
    const error = new Error(
      "La fecha de validacion no puede ser posterior a la fecha de activacion.",
    );

    error.status = 409;

    throw error;
  }

  // impedir la reactivacion de versiones previamente utilizadas

  if (
    parametro.fechaActivacion != null ||
    parametro.activadoPor != null ||
    parametro.fechaDesactivacion != null ||
    parametro.desactivadoPor != null
  ) {
    const error = new Error(
      "Esta version cuenta con un historial de activacion previo.",
    );

    error.status = 409;

    throw error;
  }

  // desactivar la version anterior

  if (versionActiva) {
    const resultadoDesactivacion = await ParametroControl.updateOne(
      {
        _id: versionActiva._id,
        ...construirConsultaEstadistica(parametro),
        activo: true,
      },
      {
        $set: {
          activo: false,
          fechaDesactivacion: fechaCambioVersion,
          desactivadoPor: responsableActivacion,
        },
      },
      {
        session,
        runValidators: true,
      },
    );

    if (resultadoDesactivacion.modifiedCount !== 1) {
      const error = new Error(
        "No fue posible desactivar la version anterior.",
      );

      error.status = 409;

      throw error;
    }
  }

  // activar la nueva version

  const parametroActivado = await ParametroControl.findOneAndUpdate(
    {
      _id: parametro._id,
      ...conjuntoControl,
      estado: "validado",
      activo: false,
    },
    {
      $set: {
        activo: true,
        fechaActivacion: fechaCambioVersion,
        activadoPor: responsableActivacion,
        fechaDesactivacion: null,
        desactivadoPor: null,
      },
    },
    {
      returnDocument: 'after',
      runValidators: true,
      session,
    },
  );

  if (!parametroActivado) {
    const error = new Error("No fue posible activar la nueva version.");

    error.status = 409;

    throw error;
  }

  // preparar el resultado de la vinculacion

  let analisisVinculado = null;

  // comprobar si los parametros provienen de grubbs

  if (parametroActivado.analisisOrigenId != null) {
    // validar el identificador del analisis de origen

    if (!mongoose.isValidObjectId(parametroActivado.analisisOrigenId)) {
      const error = new Error(
        "El identificador del analisis de origen no es valido.",
      );

      error.status = 409;

      throw error;
    }

    // recuperar el analisis de origen

    const analisisOrigen = await Analisis.findById(
      parametroActivado.analisisOrigenId,
    ).session(session);

    // comprobar que exista el analisis

    if (!analisisOrigen) {
      const error = new Error(
        "No se encontro el analisis de origen de los parametros.",
      );

      error.status = 409;

      throw error;
    }

    // comprobar que el analisis este completo

    const cicloOrigen = await comprobarCiclo(analisisOrigen, session);
    const cantidadOrigen = cantidadAnalisisCompleto(analisisOrigen, cicloOrigen);

    // verificar la identidad del conjunto de control

    const identidadCompatible = coincide(analisisOrigen, conjuntoControl);

    if (!identidadCompatible) {
      const error = new Error(
        "El analisis de origen pertenece a otro conjunto de control.",
      );

      error.status = 409;

      throw error;
    }

    // verificar la coincidencia de los estadisticos

    if (
      analisisOrigen.media !== parametroActivado.media ||
      analisisOrigen.desviacionEstandar !==
        parametroActivado.desviacionEstandar
    ) {
      const error = new Error(
        "Los parametros no coinciden con los estadisticos del analisis de origen.",
      );

      error.status = 409;

      throw error;
    }

    // comprobar las mediciones validas almacenadas

    const medicionesOrigen = await Medicion.find({
      analisisId: analisisOrigen._id,
      tipoMedicion: "inicial",
      estado: "valida",
    }).session(session);

    if (medicionesOrigen.length !== cantidadOrigen) {
      const error = new Error(
        "No se encontraron todas las mediciones validas del analisis de origen.",
      );

      error.status = 409;

      throw error;
    }

    // verificar la identidad y los valores de las mediciones

    const medicionesIncompatibles = medicionesOrigen.some(
      (medicion) =>
        !Number.isFinite(medicion.valor) ||
        !(medicion.fecha instanceof Date) ||
        !Number.isFinite(medicion.fecha.getTime()) ||
        !coincide(medicion, conjuntoControl),
    );

    if (medicionesIncompatibles) {
      const error = new Error(
        "El analisis de origen contiene mediciones incompatibles.",
      );

      error.status = 409;

      throw error;
    }

    // impedir sobrescribir parametros previamente vinculados

    if (analisisOrigen.parametrosUtilizados != null) {
      const error = new Error(
        "El analisis de origen ya cuenta con parametros vinculados.",
      );

      error.status = 409;

      throw error;
    }

    // preparar la copia de los parametros utilizados

    const parametrosUtilizados = {
      parametroId: parametroActivado._id,

      version: parametroActivado.version,

      media: parametroActivado.media,

      desviacionEstandar: parametroActivado.desviacionEstandar,

      fechaValidacion: parametroActivado.fechaValidacion,

      validadoPor: parametroActivado.validadoPor,

      fechaActivacion: parametroActivado.fechaActivacion,

      activadoPor: parametroActivado.activadoPor,

      fechaVinculacion: fechaCambioVersion,
    };

    // vincular los parametros al analisis de origen

    analisisVinculado = await Analisis.findOneAndUpdate(
      {
        _id: analisisOrigen._id,
        ...conjuntoControl,
        estado: "completo",
        medicionesRequeridas: cantidadOrigen,
        totalMedicionesValidas: cantidadOrigen,
        media: parametroActivado.media,
        desviacionEstandar: parametroActivado.desviacionEstandar,
        parametrosUtilizados: null,
      },
      {
        $set: {
          parametrosUtilizados,
        },
      },
      {
        returnDocument: 'after',
        runValidators: true,
        session,
      },
    );

    // comprobar que la vinculacion se realizo correctamente

    if (!analisisVinculado) {
      const error = new Error(
        "No fue posible vincular los parametros al analisis de origen.",
      );

      error.status = 409;

      throw error;
    }
  }

  // verificar que exista una sola version activa

  const totalVersionesActivas = await ParametroControl.countDocuments({
    ...construirConsultaEstadistica(parametro),
    activo: true,
  }).session(session);

  if (totalVersionesActivas !== 1) {
    const error = new Error(
      "No se pudo garantizar una unica version activa.",
    );

    error.status = 409;

    throw error;
  }

  // preparar el resultado de la activacion

  // preparar el resultado de la activacion

  return {
    mensaje: "Version de parametros activada correctamente.",

    versionActivada: parametroActivado.version,

    versionDesactivada: versionActiva ? versionActiva.version : null,

    versionDesactivadaId: versionActiva ? versionActiva._id : null,

    fechaActivacion: fechaCambioVersion,

    activadoPor: responsableActivacion,

    fechaDesactivacionAnterior: versionActiva ? fechaCambioVersion : null,

    desactivadoPorAnterior: versionActiva ? responsableActivacion : null,
    totalVersionesActivas,

    vinculacionRealizada: analisisVinculado !== null,

    analisisOrigenId: parametroActivado.analisisOrigenId ?? null,

    analisisVinculadoId: analisisVinculado ? analisisVinculado._id : null,

    parametrosVinculados: analisisVinculado
      ? analisisVinculado.parametrosUtilizados
      : null,

    parametro: parametroActivado,
  };
}

async function registrarParametrosDesdeGrubbs({ analisisId, session }) {
  // verificar que exista una transaccion activa

  if (!session || !session.inTransaction()) {
    throw new Error(
      "El registro de parametros debe realizarse dentro de una transaccion.",
    );
  }

  // validar el identificador del analisis

  if (!mongoose.isValidObjectId(analisisId)) {
    throw new Error("El ID del analisis no es valido.");
  }

  // recuperar el analisis de grubbs

  comprobarEntorno();

  const analisis = await Analisis.findById(analisisId).session(session);

  if (!analisis) {
    throw new Error("No se encontro el analisis de Grubbs.");
  }

  // verificar que el analisis este completo

  if (analisis.estado !== "completo") {
    throw new Error("El analisis de Grubbs debe estar completo.");
  }

  // verificar el numero de mediciones validas

  const cicloOrigen = await comprobarCiclo(analisis, session);
  const cantidadOrigen = cantidadAnalisisCompleto(analisis, cicloOrigen);

  // comprobar las mediciones almacenadas

  const medicionesValidas = await Medicion.find({
    analisisId: analisis._id,
    tipoMedicion: "inicial",
    estado: "valida",
  }).session(session);

  if (medicionesValidas.length !== cantidadOrigen) {
    throw new Error(
      "No se encontraron todas las mediciones validas del analisis.",
    );
  }

  // validar los estadisticos definitivos

  if (
    !Number.isFinite(analisis.media) ||
    !Number.isFinite(analisis.desviacionEstandar) ||
    analisis.desviacionEstandar <= 0
  ) {
    throw new Error(
      "Los estadisticos definitivos del analisis no son validos.",
    );
  }

  // identificar el conjunto de control

  const conjuntoControl = identidad(analisis);

  // comprobar la identidad de las mediciones

  const medicionesInvalidas = medicionesValidas.some(
    (medicion) =>
      !Number.isFinite(medicion.valor) ||
      !coincide(medicion, conjuntoControl),
  );

  if (medicionesInvalidas) {
    throw new Error(
      "Existen mediciones incompatibles con el conjunto de control.",
    );
  }

  // comprobar si el analisis ya genero parametros

  const parametrosExistentes = await ParametroControl.find({
    analisisOrigenId: analisis._id,
  })
    .limit(2)
    .session(session);

  if (parametrosExistentes.length > 1) {
    throw new Error(
      "Existen multiples parametros provenientes del mismo analisis.",
    );
  }

  if (parametrosExistentes.length === 1) {
    const parametroExistente = parametrosExistentes[0];

    const identidadCompatible = coincide(parametroExistente, conjuntoControl);

    if (
      !identidadCompatible ||
      parametroExistente.media !== analisis.media ||
      parametroExistente.desviacionEstandar !== analisis.desviacionEstandar
    ) {
      throw new Error(
        "Los parametros existentes no coinciden con el analisis de origen.",
      );
    }

    return {
      creado: false,
      motivo: "El analisis ya cuenta con parametros registrados.",
      parametroId: parametroExistente._id,
      version: parametroExistente.version,
      estado: parametroExistente.estado,
      activo: parametroExistente.activo,
    };
  }

  // recuperar la ultima version del conjunto de control

  const ultimaVersion = await ParametroControl.findOne(construirConsultaEstadistica(analisis))
    .sort({
      version: -1,
    })
    .session(session);

  // validar la version anterior

  if (
    ultimaVersion &&
    (!Number.isSafeInteger(ultimaVersion.version) || ultimaVersion.version < 1)
  ) {
    throw new Error("La ultima version de parametros no es valida.");
  }

  // calcular la nueva version

  const nuevaVersion = ultimaVersion ? ultimaVersion.version + 1 : 1;

  if (!Number.isSafeInteger(nuevaVersion)) {
    throw new Error("No fue posible generar una nueva version valida.");
  }

  // registrar los nuevos parametros candidatos

  const [nuevoParametro] = await ParametroControl.create(
    [
      {
        ...conjuntoControl,

        media: analisis.media,
        desviacionEstandar: analisis.desviacionEstandar,

        version: nuevaVersion,
        activo: false,
        estado: "pendiente_validacion",

        fechaValidacion: null,
        validadoPor: null,

        fechaActivacion: null,
        activadoPor: null,

        fechaDesactivacion: null,
        desactivadoPor: null,

        analisisOrigenId: analisis._id,

        versionAnteriorId: ultimaVersion ? ultimaVersion._id : null,
      },
    ],
    { session },
  );

  // devolver el resultado del registro

  return {
    creado: true,
    parametroId: nuevoParametro._id,
    analisisOrigenId: analisis._id,
    version: nuevoParametro.version,
    media: nuevoParametro.media,
    desviacionEstandar: nuevoParametro.desviacionEstandar,
    estado: nuevoParametro.estado,
    activo: nuevoParametro.activo,
    requiereValidacion: true,
  };
}
// activar los parametros del analisis completo dentro de la transaccion de origen
async function activarDesdeGrubbsCompleto({ analisisId, responsable, session }) {
  if (!session?.inTransaction()) throw errorRegistroL4(409, 'Transaccion requerida.');
  if (typeof responsable !== 'string' || !responsable.trim() || responsable.length > 128) throw errorRegistroL4(400, 'Responsable invalido.');
  const registro = await registrarParametrosDesdeGrubbs({ analisisId, session });
  const analisis = await Analisis.findById(analisisId).session(session).lean();
  const versiones = await ParametroControl.find(construirConsultaEstadistica(analisis)).limit(2).session(session).lean();
  if (versiones.length !== 1 || registro.version !== 1) throw errorRegistroL4(409, 'Versiones incompatibles con activacion automatica.');
  const p = versiones[0];
  if (registro.activo) {
    if (p.estado !== 'validado' || String(analisis.parametrosUtilizados?.parametroId) !== String(p._id)) throw errorRegistroL4(409, 'Vinculacion de parametros incompatible.');
    return { analisisId: String(analisisId), nivelControl: analisis.nivelControl, parametroId: p._id, version: p.version };
  }
  if (analisis.parametrosUtilizados != null || p.fechaActivacion != null || p.fechaDesactivacion != null || p.activadoPor != null || p.desactivadoPor != null) throw errorRegistroL4(409, 'Historial de parametros incompatible.');
  if (registro.estado === 'pendiente_validacion') await validarParametrosControl({ parametroId: registro.parametroId, responsable, session });
  else if (registro.estado !== 'validado') throw errorRegistroL4(409, 'Estado de parametros incompatible.');
  const activacion = await activarParametrosControl({ parametroId: registro.parametroId, responsable, session });
  return { analisisId: String(analisisId), nivelControl: analisis.nivelControl, parametroId: registro.parametroId, version: activacion.versionActivada };
}
module.exports = {validarParametrosControl, activarParametrosControl, registrarParametrosDesdeGrubbs, activarDesdeGrubbsCompleto};
