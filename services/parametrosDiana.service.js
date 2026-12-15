const mongoose = require('mongoose');
const ParametroDiana = require('../models/parametroDiana');
const Analito = require('../models/analito');
const Equipo = require('../models/equipo');
const Departamento = require('../models/departamento');
const Ciclo = require('../models/cicloEstadistico');
const { validarEntornoCCI_V2 } = require('../config/entornoCCI_V2');
const { validarIdentidadEstadisticaCCI_V2 } = require('../utils/validarIdentidadEstadisticaCCI_V2');
const { validarLimitesDiana, evaluarDiana } = require('../utils/evaluacionDiana');
const error = (status, mensaje) => Object.assign(new Error(mensaje), { status });
function verificarEntorno() {
    let base;
    try { base = validarEntornoCCI_V2(); } catch { throw error(503, 'Entorno CCI V2 no disponible.'); }
    if (mongoose.connection.readyState !== 1 || mongoose.connection.name !== base) throw error(503, 'Base CCI V2 no disponible.');
}
function validarId(id) {
    if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)) throw error(400, 'Identificador invalido.');
    return id.toLowerCase();
}
function validarNivel(nivel) {
    if (!['Nivel 1', 'Nivel 2', 'Nivel 3'].includes(nivel)) throw error(400, 'Nivel invalido.');
    return nivel;
}
function validarDatosDiana(datos) {
    const campos = ['nivelControl', 'minimo', 'media', 'maximo', 'fechaCaducidad'];
    if (!datos || typeof datos !== 'object' || Array.isArray(datos) || Object.keys(datos).some(c => ![...campos, 'desviacionEstandarDiana'].includes(c)) || campos.some(c => !Object.hasOwn(datos,c))) throw error(400, 'Campos DIANA invalidos.');
    const nivelControl = validarNivel(datos.nivelControl);
    let limites;
    try { limites = validarLimitesDiana(datos); } catch (e) { throw error(400,e.message); }
    const fecha = datos.fechaCaducidad;
    if (typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw error(400,'Fecha de caducidad invalida.');
    const fechaCaducidad = new Date(fecha + 'T00:00:00.000Z');
    if (!Number.isFinite(fechaCaducidad.getTime()) || fechaCaducidad.toISOString().slice(0,10) !== fecha) throw error(400,'Fecha de caducidad invalida.');
    return { nivelControl, ...limites, fechaCaducidad };
}
function fechaLaboratorio() {
    const partes = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const p = Object.fromEntries(partes.map(x=>[x.type,x.value]));
    return `${p.year}-${p.month}-${p.day}`;
}
function verificarSesion(session) {
    if (!session || typeof session.inTransaction !== 'function' || !session.inTransaction()) throw error(500,'Se requiere una transaccion activa.');
}
async function contexto(cicloId, session) {
    const ciclo = await Ciclo.findById(validarId(cicloId)).session(session).lean();
    if (!ciclo) throw error(404,'Ciclo no encontrado.');
    if (ciclo.activo !== true) throw error(409,'Ciclo inactivo.');
    const { esquema, ...identidad } = validarIdentidadEstadisticaCCI_V2({...ciclo,cicloEstadisticoId:ciclo._id});
    const analito = await Analito.findById(identidad.analitoId).session(session).lean();
    const equipo = await Equipo.findById(identidad.equipoId).session(session).lean();
    const departamento = await Departamento.findById(identidad.departamentoId).session(session).lean();
    if (!analito || !equipo || !departamento) throw error(404,'Catalogo no encontrado.');
    if ([analito,equipo,departamento].some(x=>x.activo !== true) || String(analito.equipoId)!==identidad.equipoId || String(analito.departamentoId)!==identidad.departamentoId || String(equipo.departamentoId)!==identidad.departamentoId || analito.versionConfiguracion!==identidad.versionConfiguracion) throw error(409,'Catalogo incompatible con el ciclo.');
    return { identidad, analito };
}
// registrar la primera version sin reemplazar parametros existentes
async function registrarParametrosDiana({cicloId, datos, uid, session, sinDeDiana = false} = {}) {
    verificarEntorno();
    if (typeof uid !== 'string' || !uid.trim() || uid.trim().length>128) throw error(401,'Usuario no autenticado.');
    verificarSesion(session);
    const campos = validarDatosDiana(datos);
    if (!sinDeDiana && (!Number.isFinite(campos.desviacionEstandarDiana) || campos.desviacionEstandarDiana <= 0)) throw error(400, 'La DE DIANA es obligatoria para nuevos ciclos y debe ser positiva y finita.');
    if (datos.fechaCaducidad < fechaLaboratorio()) throw error(409,'Material de control caducado.');
    const { identidad, analito } = await contexto(cicloId,session);
    if (identidad.nivelControl != null && identidad.nivelControl !== campos.nivelControl) throw error(409, "El nivel DIANA no corresponde al ciclo estadistico.");
    if (identidad.nivelControl == null && !analito.nivelesControl.some(n=>n.nivelControl===campos.nivelControl)) throw error(409,'Nivel no configurado.');
    const filtro = {claveEstadistica:identidad.claveEstadistica,nivelControl:campos.nivelControl};
    if (await ParametroDiana.findOne(filtro).session(session).lean()) throw error(409,'Ya existen parametros DIANA para este nivel y ciclo.');
    try {
        const documento = new ParametroDiana({...identidad,...campos,unidadMedida:analito.unidadMedida,version:1,activo:true,creadoPor:uid.trim()});
        await documento.save({session});
        return documento.toObject();
    } catch(e) { if(e.code===11000) throw error(409,'Parametros DIANA duplicados.'); throw e; }
}
async function obtenerParametrosDiana({cicloId,nivelControl,session} = {}) {
    verificarEntorno(); verificarSesion(session); validarNivel(nivelControl);
    const { identidad, analito } = await contexto(cicloId,session);
    if (identidad.nivelControl != null && identidad.nivelControl !== nivelControl) throw error(409, "El nivel solicitado no corresponde al ciclo estadistico.");
    if (identidad.nivelControl == null && !analito.nivelesControl.some(n=>n.nivelControl===nivelControl)) throw error(409,'Nivel no configurado.');
    const encontrados = await ParametroDiana.find({claveEstadistica:identidad.claveEstadistica,nivelControl,activo:true}).limit(2).session(session).lean();
    if (encontrados.length!==1) throw error(409,'Se requiere exactamente un parametro DIANA activo.');
    const p = encontrados[0];
    const i = validarIdentidadEstadisticaCCI_V2(p);
    if(i.claveEstadistica!==identidad.claveEstadistica || p.nivelControl!==nivelControl || p.unidadMedida!==analito.unidadMedida || p.activo!==true || !Number.isSafeInteger(p.version) || p.version<1) throw error(409,'Parametro DIANA incompatible.');
    validarLimitesDiana(p);
    if (!(p.fechaCaducidad instanceof Date) || !Number.isFinite(p.fechaCaducidad.getTime()) || p.fechaCaducidad.toISOString().slice(0,10)<fechaLaboratorio()) throw error(409,'Material de control caducado o invalido.');
    return p;
}
async function evaluarMedicionDiana({valor,...consulta} = {}) {
    if (!Number.isFinite(valor)) throw error(400,'Medicion invalida.');
    const p = await obtenerParametrosDiana(consulta);
    return {...evaluarDiana(valor,p),parametroDianaId:String(p._id),version:p.version,claveEstadistica:p.claveEstadistica,cicloEstadisticoId:String(p.cicloEstadisticoId),nivelControl:p.nivelControl,loteControl:p.loteControl,unidadMedida:p.unidadMedida,fechaCaducidad:p.fechaCaducidad};
}
module.exports = {validarDatosDiana,registrarParametrosDiana,obtenerParametrosDiana,evaluarMedicionDiana};
