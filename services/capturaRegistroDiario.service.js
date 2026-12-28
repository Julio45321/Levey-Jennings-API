const mongoose = require('mongoose');
const { validarMaterialesCaptura } = require('../utils/validarMaterialesCaptura');
const RegistroDiario = require('../models/registroDiario');
const Analito = require('../models/analito');
const Equipo = require('../models/equipo');
const Departamento = require('../models/departamento');
const Reactivo = require('../models/reactivo');
const { validarEntornoCCI_V2 } = require('../config/entornoCCI_V2');
const { obtenerFechaLaboratorio } = require('../utils/fechasLaboratorio');

function exigir(condicion, mensaje, status = 400) {
    if (!condicion) throw Object.assign(new Error(mensaje), { status });
}
const idValido = v => typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v);
const igual = (a,b) => String(a) === String(b);
function campos(obj, permitidos) {
    exigir(obj && typeof obj === 'object' && !Array.isArray(obj) && Object.keys(obj).every(k => permitidos.includes(k)), 'Campos de captura invalidos.');
}
function validarSolicitudCaptura(datos) {
    campos(datos, ['registroDiarioId','analitoId','reactivoIds','codigoReactivo','loteControl','parametrosDiana','controles','mediciones','confirmacionSeguimiento','materialesPorNivel','preparacionRevision']);
    exigir(datos.confirmacionSeguimiento === undefined || Array.isArray(datos.confirmacionSeguimiento), 'Confirmacion de seguimiento invalida.');
    exigir(idValido(datos.registroDiarioId) && idValido(datos.analitoId), 'Identificador invalido.');
    const nuevo = Object.hasOwn(datos, 'materialesPorNivel');
    if(Object.hasOwn(datos,'preparacionRevision')){
        exigir(nuevo&&(datos.preparacionRevision===null||(typeof datos.preparacionRevision==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(datos.preparacionRevision))), 'Revision de materiales invalida.');
    }
    if (nuevo) exigir(datos.controles !== undefined && datos.codigoReactivo === undefined && datos.reactivoIds === undefined, 'No mezclar formatos de materiales.');
    const directo = datos.codigoReactivo !== undefined;
    exigir(!directo || (datos.reactivoIds === undefined && typeof datos.codigoReactivo === 'string' && datos.codigoReactivo.trim().length > 0 && datos.codigoReactivo.trim().length <= 100), 'Codigo de reactivo invalido.');
    exigir(nuevo || directo || (Array.isArray(datos.reactivoIds) && datos.reactivoIds.length > 0 && datos.reactivoIds.every(idValido)), 'Reactivos invalidos.');
    const reactivoIds = nuevo || directo ? [] : datos.reactivoIds.map(v => v.toLowerCase());
    exigir(new Set(reactivoIds).size === reactivoIds.length, 'Reactivos duplicados.');
    if (datos.controles !== undefined) {
        exigir(datos.loteControl === undefined && datos.parametrosDiana === undefined, 'No mezclar formatos de captura.');
        exigir(Array.isArray(datos.controles) && datos.controles.length >= 1 && datos.controles.length <= 3, 'Controles invalidos.');
        const vistos = new Set();
        for (const control of datos.controles) {
            campos(control, ['nivelControl','loteControl','parametrosDiana','cantidadMediciones']);
            exigir([1,2].includes(control.cantidadMediciones), 'Cantidad seleccionada por nivel invalida.');
            exigir(['Nivel 1','Nivel 2','Nivel 3'].includes(control.nivelControl) && !vistos.has(control.nivelControl), 'Nivel invalido o duplicado.');
            exigir(typeof control.loteControl === 'string' && control.loteControl.trim().length > 0 && control.loteControl.trim().length <= 100, 'Lote invalido.');
            if (nuevo) exigir(control.parametrosDiana === undefined, 'Los parametros DIANA deben estar en el material de control.');
            if (control.parametrosDiana !== undefined) exigir(Number.isFinite(control.parametrosDiana?.desviacionEstandarDiana) && control.parametrosDiana.desviacionEstandarDiana > 0, "La DE DIANA es obligatoria y debe ser positiva y finita.");
            vistos.add(control.nivelControl);
        }
    } else exigir(typeof datos.loteControl === 'string' && datos.loteControl.trim().length > 0 && datos.loteControl.trim().length <= 100, 'Lote invalido.');
    exigir(datos.parametrosDiana === undefined || Array.isArray(datos.parametrosDiana), 'Parametros DIANA invalidos.');
    for (const p of datos.parametrosDiana || []) exigir(Number.isFinite(p?.desviacionEstandarDiana) && p.desviacionEstandarDiana > 0, 'La DE DIANA es obligatoria y debe ser positiva y finita.');
    exigir(Array.isArray(datos.mediciones) && datos.mediciones.length >= 1 && datos.mediciones.length <= 6, 'Cantidad de mediciones invalida.');
    const posiciones = new Set();
    for (const m of datos.mediciones) {
        campos(m, ['nivelControl','numeroMedicion','valor']);
        exigir(['Nivel 1','Nivel 2','Nivel 3'].includes(m.nivelControl) && [1,2].includes(m.numeroMedicion) && Number.isFinite(m.valor), 'Medicion invalida.');
        const clave = `${m.nivelControl}:${m.numeroMedicion}`;
        exigir(!posiciones.has(clave), 'Medicion duplicada.');
        posiciones.add(clave);
    }
    if (datos.controles !== undefined) construirNivelesFlexibles(datos);
    const materialesPorNivel = nuevo ? validarMaterialesCaptura(datos.materialesPorNivel, datos.controles.map(c => ({...c, loteControl:c.loteControl.trim()}))) : undefined;
    return { ...datos, ...(nuevo ? {materialesPorNivel, controles:datos.controles.map(c=>({...c,loteControl:c.loteControl.trim()}))} : {}), registroDiarioId: datos.registroDiarioId.toLowerCase(), analitoId: datos.analitoId.toLowerCase(), reactivoIds, ...(directo ? {codigoReactivo:datos.codigoReactivo.trim()} : {}), ...(datos.controles === undefined ? {loteControl: datos.loteControl.trim(), parametrosDiana: datos.parametrosDiana || []} : {}) };
}
// validar niveles seleccionados y posiciones consecutivas
function construirNivelesFlexibles(solicitud) {
    const tipos = {'Nivel 1':'bajo','Nivel 2':'normal','Nivel 3':'alto'};
    const niveles = solicitud.controles.map(c => {
        const posiciones = solicitud.mediciones.filter(m => m.nivelControl === c.nivelControl).map(m => m.numeroMedicion).sort();
        exigir(posiciones.length === c.cantidadMediciones && posiciones.every((n,i) => n === i+1), 'Mediciones incompletas por nivel.');
        return {nombre:c.nivelControl,tipo:tipos[c.nivelControl],cantidadMediciones:posiciones.length};
    });
    exigir(niveles.reduce((s,n)=>s+n.cantidadMediciones,0) === solicitud.mediciones.length, 'Medicion sin control asociado.');
    return niveles;
}
async function prepararCapturaRegistroDiario({ datos, uid, session } = {}) {
    const base = validarEntornoCCI_V2();
    exigir(mongoose.connection.readyState === 1 && mongoose.connection.name === base, 'Base CCI V2 no disponible.', 503);
    exigir(session && typeof session.inTransaction === 'function' && session.inTransaction() && session.client === mongoose.connection.getClient(), 'Transaccion requerida.');
    exigir(typeof uid === 'string' && uid.trim() && uid.trim().length <= 128, 'Usuario no autenticado.', 401);
    const solicitud = validarSolicitudCaptura(datos);
    const registro = await RegistroDiario.findById(solicitud.registroDiarioId).session(session);
    exigir(registro, 'Jornada no encontrada.', 404);
    const hoy = obtenerFechaLaboratorio();
    exigir(registro.estado === 'abierto' && registro.fechaRegistro.toISOString().slice(0,10) === hoy, 'Jornada cerrada o fuera de fecha.', 409);
    const fila = registro.analitos.find(f => igual(f.analitoId, solicitud.analitoId));
    exigir(fila && fila.estado === 'pendiente', 'Analito no disponible para captura.', 409);
    if(Object.hasOwn(solicitud,'preparacionRevision')){
        exigir((fila.preparacionMateriales?.revision??null)===solicitud.preparacionRevision,'Los materiales cambiaron. Recupera la jornada.',409);
        if(fila.preparacionMateriales){
            const p=require('./preparacionMateriales.service').serializarPreparacion(fila.preparacionMateriales);
            const canon=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
            const ordenar=(arr,fn)=>[...arr].sort((a,b)=>fn(a).localeCompare(fn(b)));
            exigir(canon(ordenar(p.controles,c=>c.nivelControl))===canon(ordenar(solicitud.controles,c=>c.nivelControl))&&
                canon(ordenar(p.materialesPorNivel,m=>m.control.nivelControl))===canon(ordenar(solicitud.materialesPorNivel,m=>m.control.nivelControl)),
                'Los materiales no coinciden con la preparacion guardada.',409);
        }
        exigir(solicitud.controles.length===fila.nivelesControl.length&&solicitud.controles.every(c=>fila.nivelesControl.some(n=>n.nivelControl===c.nivelControl)),
            'Completa las mediciones de todos los niveles configurados.');
    }
    const analito = await Analito.findById(fila.analitoId).session(session).lean();
    exigir(analito?.activo && igual(analito.departamentoId, registro.departamentoId) && igual(analito.equipoId, fila.equipoId) && analito.versionConfiguracion === fila.versionConfiguracion, 'Configuracion del analito incompatible.', 409);
    const departamento = await Departamento.findById(registro.departamentoId).session(session).lean();
    const equipo = await Equipo.findById(fila.equipoId).session(session).lean();
    exigir(departamento?.activo && equipo?.activo && igual(equipo.departamentoId, registro.departamentoId), 'Departamento o equipo no disponible.', 409);
    let niveles;
    if (solicitud.controles !== undefined) {
        niveles = construirNivelesFlexibles(solicitud);
    } else {
        niveles = fila.nivelesControl.map(n => ({ nombre: n.nivelControl, tipo: n.tipoNivel, cantidadMediciones: fila.medicionesPorNivel }));
        exigir([1,2].includes(fila.medicionesPorNivel) && niveles.length >= 1 && niveles.length <= 3 && solicitud.mediciones.length === niveles.length * fila.medicionesPorNivel, 'Cantidad incompatible con la jornada.');
        exigir(niveles.every(n => Array.from({length:n.cantidadMediciones}, (_,i) => i+1).every(numero => solicitud.mediciones.some(m => m.nivelControl === n.nombre && m.numeroMedicion === numero))), 'Faltan mediciones configuradas.');
    }
    if (solicitud.materialesPorNivel) {
        for (const filaMaterial of solicitud.materialesPorNivel) {
            for (const material of Object.values(filaMaterial)) exigir(material.fechaCaducidad >= hoy, 'Material caducado.', 409);
            const nivelControl = filaMaterial.control.nivelControl;
            const identidad = {departamentoId:registro.departamentoId,analitoId:fila.analitoId,equipoId:fila.equipoId};
            const previa = await Corrida.findOne({...identidad,versionConfiguracion:fila.versionConfiguracion,fechaCorrida:{$lt:registro.fechaRegistro},'controles.nivelControl':nivelControl}).sort({fechaCorrida:-1,createdAt:-1,_id:-1}).session(session).lean();
            const anterior = previa?.materialesPorNivel?.find(m=>m.control.nivelControl===nivelControl);
            if (anterior) {
                const eventos = await require('../models/eventoMaterial').find({...identidad,nivelControl,corridaOrigenId:previa._id,tipo:'lote'}).session(session).lean();
                require('../utils/validarContinuidadMaterialesCCI_V2').validarContinuidadMateriales(filaMaterial, anterior, eventos);
            }
        }
    }
    const reactivos = solicitud.codigoReactivo || solicitud.materialesPorNivel ? [] : await Reactivo.find({ _id: { $in: solicitud.reactivoIds }, analitoId: fila.analitoId, activo: true }).session(session).lean();
    exigir(reactivos.length === solicitud.reactivoIds.length && reactivos.every(r => r.fechaCaducidad instanceof Date && r.fechaCaducidad.toISOString().slice(0,10) > hoy), 'Reactivo inactivo, incompatible o caducado.', 409);
    return { registro, fila, analito, equipo, reactivos, niveles, solicitud, uid: uid.trim(), fechaCorrida: hoy };
}
module.exports = { validarSolicitudCaptura, prepararCapturaRegistroDiario };

const Corrida = require('../models/corridaControl');
const CicloEstadistico = require('../models/cicloEstadistico');
const Medicion = require('../models/medicion');
const Analisis = require('../models/analisis');
const Parametro = require('../models/parametroControl');
const { prepararCicloDiana, prepararCiclosDianaPorNivel } = require('./integracionDiana.service');
const { prepararTrazabilidadDiana } = require('./trazabilidadDiana.service');
const { clasificarNivelesControl, ejecutarEvaluacionWestgard } = require('../utils/integracionWestgard');
const { construirConsultaEstadistica } = require('../utils/consultasEstadisticasCCI_V2');
const { crearAnalisisGrubbsAutomatico } = require('./grubbs.service');

const { activarDesdeGrubbsCompleto } = require('./parametrosPropios.service');
const { calcularZScoreDecimal } = require('../utils/precisionEstadistica');
function errorSeguimiento(status, mensaje, codigo) { return Object.assign(new Error(mensaje), {status, codigo}); }
async function prepararInicioSeguimiento({ identificacion, clasificacion, session, responsable, confirmacion, identidades = null }) {
  validarEntornoCCI_V2();
  const autorizado = mongoose.connection.readyState === 1 && mongoose.connection.name === validarEntornoCCI_V2() && typeof responsable === "string" && !!responsable.trim();
  if (!autorizado) {
    if (confirmacion === undefined) return [];
    throw errorSeguimiento(403, "Inicio automatico no autorizado.", "SEGUIMIENTO_NO_AUTORIZADO");
  }
  const candidatos = [];
  for (const nivel of clasificacion.nivelesIniciales) {
    const identidad = construirConsultaEstadistica({ ...(identidades ? identidades.get(nivel.nombre) : identificacion), nivelControl: nivel.nombre });
    const pendiente = await Analisis.exists({ ...identidad, estado: { $in: ["en_recopilacion", "pendiente_revision", "requiere_reemplazo", "requiere_revision_empate"] } }).session(session);
    if (pendiente) continue;
    const completos = await Analisis.find({ ...identidad, estado: "completo" }).limit(2).session(session).lean();
    if (!completos.length) continue;
    if (completos.length !== 1) throw errorSeguimiento(409, "Existen varios analisis completos para el mismo nivel.", "SEGUIMIENTO_AMBIGUO");
    const a = completos[0];
    const cantidadRequerida = identidades && nivel.cantidadMediciones === 2 ? 40 : 20;
    if (a.parametrosUtilizados != null || a.medicionesRequeridas !== cantidadRequerida || a.totalMedicionesValidas !== cantidadRequerida || !Number.isFinite(a.media) || !Number.isFinite(a.desviacionEstandar) || a.desviacionEstandar <= 0) {
      throw errorSeguimiento(409, "El analisis no permite iniciar el seguimiento automaticamente.", "SEGUIMIENTO_NO_DISPONIBLE");
    }
    // impedir la sustitucion automatica de versiones anteriores o ajenas
    const versiones = await Parametro.find(identidad).limit(2).session(session).lean();
    if (versiones.length > 1 || versiones.some(p => String(p.analisisOrigenId) !== String(a._id) || p.activo !== false || p.version !== 1 || p.fechaActivacion != null || p.fechaDesactivacion != null || p.activadoPor != null || p.desactivadoPor != null || p.media !== a.media || p.desviacionEstandar !== a.desviacionEstandar || !["pendiente_validacion", "validado"].includes(p.estado))) {
      throw errorSeguimiento(409, "Existen versiones que requieren revision manual.", "PARAMETROS_PENDIENTES");
    }
    candidatos.push({ analisisId: String(a._id), nivelControl: nivel.nombre, media: a.media, desviacionEstandar: a.desviacionEstandar, totalMedicionesValidas: cantidadRequerida });
  }
  // la confirmacion antigua es opcional y nunca sustituye las validaciones del servidor
  if (confirmacion !== undefined && (!Array.isArray(confirmacion) || !candidatos.length || confirmacion.length !== candidatos.length || !candidatos.every(c => confirmacion.filter(v => v && v.analisisId === c.analisisId && v.nivelControl === c.nivelControl && v.media === c.media && v.desviacionEstandar === c.desviacionEstandar).length === 1))) {
    throw errorSeguimiento(409, 'Confirmacion obsoleta o incompatible.', 'CONFIRMACION_SEGUIMIENTO_INVALIDA');
  }
  const resultados = [];
  for (const candidato of candidatos) resultados.push(await activarDesdeGrubbsCompleto({ analisisId: candidato.analisisId, responsable, session }));
  return resultados;
}
// registrar una corrida dentro de la transaccion activa
async function registrarCapturaInicial({datos, uid, session, permitirSeguimiento = false} = {}) {
    const c = await prepararCapturaRegistroDiario({datos, uid, session});
    const {registro, fila, solicitud, niveles, fechaCorrida, reactivos} = c;
    if (solicitud.controles !== undefined) return registrarPorNivelInicial(c, session, permitirSeguimiento);
    const ciclo = (await prepararCicloDiana({analitoId: solicitud.analitoId, loteControl: solicitud.loteControl, parametrosDiana: solicitud.parametrosDiana, uid: c.uid, session})).ciclo;
    const identidad = {departamentoId: registro.departamentoId, analitoId: fila.analitoId, equipoId: fila.equipoId, cicloEstadisticoId: ciclo._id, claveEstadistica: ciclo.claveEstadistica, versionConfiguracion: fila.versionConfiguracion, lote: solicitud.loteControl, prueba: fila.nombre, equipo: fila.equipo.nombre};
    let clasificacion = await clasificarNivelesControl({...identidad, niveles, fechaCorrida, session});
    let seguimientoIniciado = [];
    if (permitirSeguimiento) {
        seguimientoIniciado = await prepararInicioSeguimiento({identificacion: identidad, clasificacion, session, responsable: c.uid, confirmacion: solicitud.confirmacionSeguimiento});
        if (seguimientoIniciado.length) clasificacion = await clasificarNivelesControl({...identidad, niveles, fechaCorrida, session});
    } else exigir(clasificacion.tipoCorrida === 'inicial', 'Seguimiento pendiente de integracion.', 409);
    for (const nivel of clasificacion.nivelesIniciales) {
        const filtro = construirConsultaEstadistica({...identidad, nivelControl: nivel.nombre});
        exigir(!(await Parametro.exists(filtro).session(session)), 'Existen parametros pendientes o historicos.', 409);
        exigir(!(await Analisis.exists({...filtro, estado: {$in: ['en_recopilacion','pendiente_revision','requiere_reemplazo','requiere_revision_empate','completo']}}).session(session)), 'Existe un analisis que requiere resolucion.', 409);
        const cantidad = await Medicion.countDocuments({...filtro, tipoMedicion:'inicial', estado:'valida', analisisId:null, corridaId:{$ne:null}}).session(session);
        exigir(cantidad + nivel.cantidadMediciones <= 20, 'El conjunto excederia veinte mediciones.', 409);
    }
    const fecha = new Date(fechaCorrida + 'T12:00:00Z');
    const corrida = {...identidad, ...(solicitud.codigoReactivo ? {codigoReactivo:solicitud.codigoReactivo} : {}), registroDiarioId: registro._id, _id:new mongoose.Types.ObjectId(), fechaCorrida:fecha, N:solicitud.mediciones.length, tipoCorrida:clasificacion.tipoCorrida, medicionesPorNivel:fila.medicionesPorNivel, niveles:clasificacion.niveles};
    const ordenadas = [...solicitud.mediciones].sort((a,b)=>a.nivelControl.localeCompare(b.nivelControl)||a.numeroMedicion-b.numeroMedicion);
    const mediciones = ordenadas.map((m,i)=>({...identidad, ...m, registroDiarioId:registro._id, _id:new mongoose.Types.ObjectId(), corridaId:corrida._id, fecha, estado:'valida', ordenAnalitico:i+1, tipoMedicion:clasificacion.niveles.find(n=>n.nombre===m.nivelControl).tipoMedicion}));
    if (clasificacion.aplicaWestgard) {
        const westgard = await ejecutarEvaluacionWestgard({corridaId:corrida._id, fechaCorrida, clasificacion, medicionesActuales:mediciones, session});
        corrida.estado = westgard.estadoCorrida;
        corrida.evaluacionWestgard = westgard.evaluacionParaGuardar;
        for (const m of mediciones.filter(m=>m.tipoMedicion==='seguimiento')) {
            const p = clasificacion.parametrosPorNivel.find(p=>p.nivelControl===m.nivelControl);
            m.parametrosUtilizados = {parametroId:p.parametroId, version:p.version, media:p.media, desviacionEstandar:p.desviacionEstandar};
            m.zScore = calcularZScoreDecimal(m.valor,p.media,p.desviacionEstandar).toNumber();
            m.fechaEvaluacion = westgard.evaluacionParaGuardar.fechaEvaluacion;
            m.versionEvaluacion = westgard.evaluacionParaGuardar.versionEvaluacion;
        }
    }
    const diana = await prepararTrazabilidadDiana({corrida, mediciones, session});
    corrida.evaluacionWestgardInicial = null;
    await new Corrida({...corrida, resumenDiana:diana.resumenDiana}).save({session});
    for (const m of mediciones) {
        const evaluacion = diana.evaluaciones.find(e=>e.medicionId===String(m._id));
        exigir(evaluacion, 'Evaluacion DIANA faltante.', 500);
        await new Medicion({...m, evaluacionDiana:evaluacion.evaluacionDiana}).save({session});
    }
    const analisis = [];
    for (const nivel of clasificacion.nivelesIniciales) analisis.push(await crearAnalisisGrubbsAutomatico({...identidad, nivelControl:nivel.nombre, session}));
    // activar solo despues de guardar las mediciones iniciales y completar grubbs
    if (permitirSeguimiento) for (const a of analisis) {
        if (a.creado && a.estado === 'completo') seguimientoIniciado.push(await activarDesdeGrubbsCompleto({analisisId:a.analisisId,responsable:c.uid,session}));
    }
    Object.assign(fila,{estado:'registrado', cicloEstadisticoId:ciclo._id, claveEstadistica:ciclo.claveEstadistica, loteControl:solicitud.loteControl, corridaId:corrida._id, registradoPor:c.uid, fechaCaptura:new Date(), ...(solicitud.codigoReactivo ? {codigoReactivo:solicitud.codigoReactivo} : {}), reactivos:reactivos.map(r=>({reactivoId:r._id,nombre:r.nombre,codigoReactivo:r.codigoReactivo,fechaCaducidad:r.fechaCaducidad,fechaApertura:r.fechaApertura??null}))});
    registro.actualizadoPor=c.uid;
    await registro.save({session});
    return {corridaId:String(corrida._id), resumenDiana:diana.resumenDiana, tipoCorrida:clasificacion.tipoCorrida, evaluacionWestgardInicial:corrida.evaluacionWestgardInicial, evaluacionWestgard:corrida.evaluacionWestgard || null, seguimientoIniciado, analisis, totalRegistrados:registro.totalRegistrados};
}

// registrar corridas con ciclos independientes por nivel
async function registrarPorNivelInicial(c, session, permitirSeguimiento = false) {
    const {registro, fila, solicitud, niveles, fechaCorrida, reactivos} = c;
    exigir(permitirSeguimiento || solicitud.confirmacionSeguimiento === undefined, 'Seguimiento no permitido en captura inicial.', 409);
    const materiales = solicitud.materialesPorNivel;
    const entradas = solicitud.controles.map(({cantidadMediciones, ...control}) => {
        if (!materiales) return control;
        const {nivelControl, minimo, media, maximo, fechaCaducidad} = materiales.find(m => m.control.nivelControl === control.nivelControl).control;
        return {...control, parametrosDiana:{nivelControl, minimo, media, maximo, fechaCaducidad}};
    });
    const resultado = await prepararCiclosDianaPorNivel({analitoId: solicitud.analitoId, controles: entradas, uid:c.uid, session, sinDeDiana: Boolean(materiales)});
    const comun = {departamentoId:registro.departamentoId, analitoId:fila.analitoId, equipoId:fila.equipoId, versionConfiguracion:fila.versionConfiguracion, prueba:fila.nombre, equipo:fila.equipo.nombre};
    const controles = resultado.niveles.map(n=>({nivelControl:n.nivelControl,loteControl:n.ciclo.loteControl,cicloEstadisticoId:n.ciclo._id,claveEstadistica:n.ciclo.claveEstadistica}));
    const identidades = new Map(controles.map(n=>[n.nivelControl,{...comun,nivelControl:n.nivelControl,lote:n.loteControl,cicloEstadisticoId:n.cicloEstadisticoId,claveEstadistica:n.claveEstadistica}]));
    // conservar la cantidad diaria de cada ciclo a partir de sus corridas persistidas
    for (const nivel of niveles) {
        const identidad = identidades.get(nivel.nombre);
        const anteriores = await Corrida.find({controles: {$elemMatch: {nivelControl: nivel.nombre, cicloEstadisticoId: identidad.cicloEstadisticoId, claveEstadistica: identidad.claveEstadistica}}}).session(session).lean();
        for (const anterior of anteriores) {
            const cantidad = anterior.niveles.find(n => n.nombre === nivel.nombre)?.cantidadMediciones ?? anterior.medicionesPorNivel;
            exigir(cantidad === nivel.cantidadMediciones, 'La cantidad diaria no puede cambiar durante el ciclo estadistico.', 409);
        }
        // escribir el ciclo dentro de la transaccion para serializar capturas y cierres
        const bloqueo = await CicloEstadistico.updateOne({
            _id: identidad.cicloEstadisticoId,
            claveEstadistica: identidad.claveEstadistica,
            nivelControl: nivel.nombre,
            activo: true,
            $or: [{cantidadMedicionesDiarias: null}, {cantidadMedicionesDiarias: nivel.cantidadMediciones}]
        }, {
            $set: {cantidadMedicionesDiarias: nivel.cantidadMediciones},
            $inc: {__v: 1}
        }, {session, runValidators: true});
        exigir(bloqueo.matchedCount === 1, 'El ciclo no esta activo o la cantidad diaria no coincide.', 409);
    }
    const datosClasificacion = {...comun, controles, niveles, fechaCorrida, session};
    let clasificacion = await clasificarNivelesControl(datosClasificacion);
    let seguimientoIniciado = [];
    if (permitirSeguimiento) {
        seguimientoIniciado = await prepararInicioSeguimiento({identificacion:comun, identidades, clasificacion, session, responsable:c.uid, confirmacion:solicitud.confirmacionSeguimiento});
        if (seguimientoIniciado.length) clasificacion = await clasificarNivelesControl(datosClasificacion);
    } else exigir(clasificacion.tipoCorrida === 'inicial', 'Seguimiento no permitido en captura inicial.', 409);
    for (const nivel of clasificacion.nivelesIniciales) {
        const filtro = construirConsultaEstadistica(identidades.get(nivel.nombre));
        exigir(!(await Parametro.exists(filtro).session(session)), 'Existen parametros pendientes o historicos.', 409);
        exigir(!(await Analisis.exists({...filtro,estado:{$in:['en_recopilacion','pendiente_revision','requiere_reemplazo','requiere_revision_empate','completo']}}).session(session)), 'Existe un analisis que requiere resolucion.', 409);

    }
    const fecha = new Date(fechaCorrida+'T12:00:00Z');
    const corrida = {...comun,controles,...(materiales ? {materialesPorNivel:materiales} : {}),...(solicitud.codigoReactivo ? {codigoReactivo:solicitud.codigoReactivo} : {}),registroDiarioId:registro._id,_id:new mongoose.Types.ObjectId(),fechaCorrida:fecha,N:solicitud.mediciones.length,tipoCorrida:clasificacion.tipoCorrida,medicionesPorNivel:null,niveles:clasificacion.niveles};
    const mediciones = [...solicitud.mediciones].sort((a,b)=>a.nivelControl.localeCompare(b.nivelControl)||a.numeroMedicion-b.numeroMedicion).map((m,i)=>({...identidades.get(m.nivelControl),...m,registroDiarioId:registro._id,_id:new mongoose.Types.ObjectId(),corridaId:corrida._id,fecha,estado:'valida',ordenAnalitico:i+1,tipoMedicion:clasificacion.niveles.find(n=>n.nombre===m.nivelControl).tipoMedicion}));
    if (clasificacion.aplicaWestgard) {
        const westgard = await ejecutarEvaluacionWestgard({corridaId:corrida._id, fechaCorrida, clasificacion, medicionesActuales:mediciones, session});
        corrida.estado = westgard.estadoCorrida;
        corrida.evaluacionWestgard = westgard.evaluacionParaGuardar;
        for (const m of mediciones.filter(m=>m.tipoMedicion==='seguimiento')) {
            const p = clasificacion.parametrosPorNivel.find(p=>p.nivelControl===m.nivelControl);
            m.parametrosUtilizados = {parametroId:p.parametroId, version:p.version, media:p.media, desviacionEstandar:p.desviacionEstandar};
            m.zScore = calcularZScoreDecimal(m.valor,p.media,p.desviacionEstandar).toNumber();
            m.fechaEvaluacion = westgard.evaluacionParaGuardar.fechaEvaluacion;
            m.versionEvaluacion = westgard.evaluacionParaGuardar.versionEvaluacion;
        }
    }
    const diana = await prepararTrazabilidadDiana({corrida,mediciones,session});
    corrida.evaluacionWestgardInicial = null;
    await new Corrida({...corrida,resumenDiana:diana.resumenDiana}).save({session});
    for (const m of mediciones) {
        const evaluacion = diana.evaluaciones.find(e=>e.medicionId===String(m._id));
        exigir(evaluacion,'Evaluacion DIANA faltante.',500);
        await new Medicion({...m,evaluacionDiana:evaluacion.evaluacionDiana}).save({session});
    }
    const analisis=[];
    for (const nivel of clasificacion.nivelesIniciales) analisis.push(await crearAnalisisGrubbsAutomatico({...identidades.get(nivel.nombre),cantidadPorDia:nivel.cantidadMediciones,session},{habilitar40:true}));
    // activar solo despues de guardar las mediciones iniciales y completar grubbs
    if (permitirSeguimiento) for (const a of analisis) {
        if (a.creado && a.estado === 'completo') seguimientoIniciado.push(await activarDesdeGrubbsCompleto({analisisId:a.analisisId,responsable:c.uid,session}));
    }
    Object.assign(fila,{estado:'registrado',controles,...(materiales ? {materialesPorNivel:materiales} : {}),nivelesCapturados:niveles.map(n=>({nivelControl:n.nombre,tipoNivel:n.tipo,cantidadMediciones:n.cantidadMediciones})),corridaId:corrida._id,registradoPor:c.uid,fechaCaptura:new Date(),...(solicitud.codigoReactivo ? {codigoReactivo:solicitud.codigoReactivo} : {}),reactivos:reactivos.map(r=>({reactivoId:r._id,nombre:r.nombre,codigoReactivo:r.codigoReactivo,fechaCaducidad:r.fechaCaducidad,fechaApertura:r.fechaApertura??null}))});
    registro.actualizadoPor=c.uid;
    await registro.save({session});
    return {corridaId:String(corrida._id),resumenDiana:diana.resumenDiana,tipoCorrida:clasificacion.tipoCorrida,evaluacionWestgardInicial:corrida.evaluacionWestgardInicial, evaluacionWestgard:corrida.evaluacionWestgard || null,seguimientoIniciado,analisis,totalRegistrados:registro.totalRegistrados};
}

async function registrarCapturaInicialTransaccional({datos, uid} = {}) {
    const base=validarEntornoCCI_V2();
    exigir(mongoose.connection.readyState===1 && mongoose.connection.name===base,'Base CCI V2 no disponible.',503);
    const session=await mongoose.startSession();
    try { return await session.withTransaction(()=>registrarCapturaInicial({datos,uid,session})); }
    finally { await session.endSession(); }
}
module.exports.registrarCapturaInicialTransaccional=registrarCapturaInicialTransaccional;

// registrar cualquier etapa de control sin alterar la funcion inicial de pruebas
async function registrarCapturaTransaccional({datos, uid} = {}) {
    const base=validarEntornoCCI_V2();
    exigir(mongoose.connection.readyState===1 && mongoose.connection.name===base,'Base CCI V2 no disponible.',503);
    const session=await mongoose.startSession();
    try { return await session.withTransaction(()=>registrarCapturaInicial({datos,uid,session,permitirSeguimiento:true})); }
    finally { await session.endSession(); }
}
module.exports.registrarCapturaTransaccional=registrarCapturaTransaccional;