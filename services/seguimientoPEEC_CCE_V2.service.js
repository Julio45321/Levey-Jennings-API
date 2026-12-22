'use strict';
const { obtenerModelosCompletosCCE_V2 } = require('../models/cceV2/registroCompleto');
const c = require('./comunesFlujoCCE_V2');
const estados = ['pendiente','capturado','enviado','informe_recibido','revisado'];
const campos = ['tipoResultado','unidadMedida','valorAsignado','desviacionEstandarPEEC','resultadoEsperado','clasificacionProveedor','criterioProveedor','puntajeZProveedor'];
const key = v => String(v);
const fechaIgual = (a,b) => a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
function planCompatible(p,r) {
    return p && key(p.procedimientoId) === key(r.procedimientoId) &&
        key(p.familiaProcedimientoId) === key(r.familiaProcedimientoId) &&
        p.procedimientoVersion === r.procedimientoVersion && p.tipoResultado === r.tipoResultado && p.unidadMedida === r.unidadMedida;
}
function informeCompatible(r,i,sustituidos) {
    if (!i || !r.loteEnvioId || !r.fechaEnvio ||
        key(r.informeId) !== key(i._id) || r.informeVersion !== i.version ||
        sustituidos.has(key(i._id)) || !fechaIgual(r.fechaRecepcionInforme,i.fechaRecepcion) ||
        i.fechaRecepcion < r.fechaEnvio || !i.resultadosIds.some(id => key(id) === key(r._id))) return false;
    const f = i.filas.find(x => key(x.resultadoId) === key(r._id));
    return Boolean(f && campos.every(k => r[k] === f[k]));
}
function faltantes(r) {
    // Son datos no informados, no un dictamen ni un requisito clinico universal.
    if (!r || !['informe_recibido','revisado'].includes(r.estado)) return [];
    const k = r.tipoResultado === 'cuantitativo' ? ['valorAsignado','desviacionEstandarPEEC','puntajeZProveedor'] : ['resultadoEsperado'];
    return [...k,'clasificacionProveedor','criterioProveedor'].filter(x => r[x] == null);
}
async function detalle(M,ses,ronda) {
    const ms = await M.MuestraCCE_V2.find({rondaId:ronda._id}).sort({_id:1}).session(ses).lean();
    const rs = await M.ResultadoCCE_V2.find({muestraId:{$in:ms.map(m=>m._id)}}).session(ses).lean();
    const is = await obtenerModelosCompletosCCE_V2().InformeCCE_V2.find({rondaId:ronda._id}).session(ses).lean();
    const informes = new Map(is.map(i=>[key(i._id),i]));
    const sustituidos = new Set(is.filter(i=>i.anteriorId).map(i=>key(i.anteriorId)));
    const porPlan = new Map(rs.map(r=>[key(r.muestraId)+':'+key(r.procedimientoId),r]));
    const usados = new Set(), registros = [], inconsistencias = [];
    const activas = ms.filter(m=>m.estado==='activa');
    const totales = Object.fromEntries(estados.map(e=>[e,0]));
    let faltanDocumentos = 0;
    for (const m of activas) {
        if (!m.procedimientosPrevistos?.length) inconsistencias.push({muestraId:m._id,codigo:'muestra_sin_plan'});
        for (const p of m.procedimientosPrevistos || []) {
            const r = porPlan.get(key(m._id)+':'+key(p.procedimientoId)) || null;
            const estado = r?.estado || 'pendiente';
            let i = null, compatible = true;
            if (r) {
                usados.add(key(r._id));
                if (!planCompatible(p,r) || !estados.slice(1).includes(estado)) compatible=false;
                if (estado !== 'capturado' && (!r.loteEnvioId || !r.fechaEnvio)) compatible=false;
                if (['informe_recibido','revisado'].includes(estado)) {
                    i = informes.get(key(r.informeId));
                    if (!informeCompatible(r,i,sustituidos)) compatible=false;
                }
                if (estado === 'revisado' && (!r.revisadoPor || !r.fechaRevision || !r.observacionesRevisionDocumental ||
                    r.fechaRevision < r.fechaRecepcionInforme)) compatible=false;
                if (!compatible) inconsistencias.push({resultadoId:r._id,muestraId:m._id,codigo:'trazabilidad_incompatible'});
            }
            if (Object.hasOwn(totales,estado)) totales[estado]++;
            const datosNoInformados = faltantes(r);
            if (datosNoInformados.length) faltanDocumentos++;
            registros.push({muestraId:m._id,codigoMuestra:m.codigo,matriz:m.matriz,procedimiento:p,estado,resultado:r,
                informe:i?{_id:i._id,codigo:i.codigo,version:i.version,fechaRecepcion:i.fechaRecepcion,origen:i.origen,referenciaDocumento:i.referenciaDocumento}:null,
                datosNoInformados,compatible});
        }
    }
    for (const r of rs) if (!usados.has(key(r._id))) inconsistencias.push({resultadoId:r._id,muestraId:r.muestraId,codigo:'resultado_fuera_plan'});
    const motivosBloqueo = [];
    if (ronda.estado !== 'abierta') motivosBloqueo.push('La ronda no esta abierta.');
    if (!registros.length) motivosBloqueo.push('No hay procedimientos previstos en muestras activas.');
    if (totales.revisado !== registros.length) motivosBloqueo.push('Hay resultados pendientes de revision documental.');
    if (inconsistencias.length) motivosBloqueo.push('Hay inconsistencias de trazabilidad.');
    return { ronda, ms, rs, is, registros,inconsistencias,totales, motivosBloqueo,
        muestrasActivas:activas.length,muestrasAnuladas:ms.filter(m=>m.estado==='anulada').length,
        resultadosConDatosProveedorNoInformados:faltanDocumentos, puedeCerrar:motivosBloqueo.length===0 };
}
async function leer(rondaId,fn) {
    c.id(rondaId);
    // Lectura consistente sin escribir ni adquirir el bloqueo de escritura de la ronda.
    return c.transaccion(async (M,ses)=>{
        const ronda=await M.RondaCCE_V2.findById(rondaId).session(ses).lean();
        if (!ronda) throw c.error(404,'Ronda no encontrada.');
        return fn(await detalle(M,ses,ronda),M,ses);
    });
}
async function resumen(rondaId) {
    return leer(rondaId,d=>({ronda:d.ronda,muestrasActivas:d.muestrasActivas,muestrasAnuladas:d.muestrasAnuladas,
        procedimientosPrevistos:d.registros.length,estados:d.totales,inconsistencias:d.inconsistencias,
        totalVersionesInformes:d.is.length,resultadosConDatosProveedorNoInformados:d.resultadosConDatosProveedorNoInformados,
        puedeCerrar:d.puedeCerrar,motivosBloqueo:d.motivosBloqueo,alcance:'documental_no_clinico'}));
}
async function resultados(rondaId,query={}) {
    const {pagina,limite}=c.paginacion(query,['estado','muestraId']);
    if (query.estado !== undefined && !estados.includes(query.estado)) throw c.error(400,'Estado invalido.');
    const muestraId=query.muestraId===undefined?null:c.id(query.muestraId);
    return leer(rondaId,d=>{
        if (muestraId && !d.ms.some(m=>key(m._id)===muestraId)) throw c.error(404,'Muestra no encontrada en esta ronda.');
        const xs=d.registros.filter(x=>(!muestraId || key(x.muestraId)===muestraId) && (!query.estado || x.estado===query.estado));
        return {registros:xs.slice((pagina-1)*limite,pagina*limite),total:xs.length,pagina,limite};
    });
}
async function auditoria(rondaId,query={}) {
    const {pagina,limite}=c.paginacion(query,['entidad']);
    const permitidas=['ronda','muestra','resultado','informe'];
    if (query.entidad!==undefined && !permitidas.includes(query.entidad)) throw c.error(400,'Entidad invalida.');
    return leer(rondaId,async(d,M,ses)=>{
        const grupos={ronda:[d.ronda._id],muestra:d.ms.map(m=>m._id),resultado:d.rs.map(r=>r._id),informe:d.is.map(i=>i._id)};
        const filtro={$or:permitidas.filter(e=>!query.entidad || e===query.entidad).map(e=>({entidad:e,entidadId:{$in:grupos[e]}}))};
        const registros=await M.AuditoriaCCE_V2.find(filtro).sort({fecha:-1,_id:-1}).skip((pagina-1)*limite).limit(limite).session(ses).lean();
        const total=await M.AuditoriaCCE_V2.countDocuments(filtro).session(ses);
        return {registros,total,pagina,limite};
    });
}
async function revisar(rondaId,resultadoId,body,usuario) {
    c.id(rondaId); resultadoId=c.id(resultadoId); c.uid(usuario);
    c.claves(body,['confirmar','informeId','informeVersion','observaciones']);
    if (body.confirmar!==true) throw c.error(400,'Confirme la revision documental.');
    const informeId=c.id(body.informeId), version=body.informeVersion;
    if (!Number.isSafeInteger(version)||version<1) throw c.error(400,'Version invalida.');
    const observaciones=c.texto(body.observaciones,1000);
    return c.transaccion(async(M,ses)=>{
        const ronda=await c.bloquearRondaAbierta(M,ses,rondaId);
        const d=await detalle(M,ses,ronda);
        const x=d.registros.find(x=>key(x.resultado?._id)===resultadoId);
        if (!x || !x.compatible || x.estado!=='informe_recibido' || key(x.informe?._id)!==informeId || x.informe.version!==version)
            throw c.error(409,'Seleccione el informe vigente de un resultado recibido y pendiente de revision.');
        const r=await M.ResultadoCCE_V2.findById(resultadoId).session(ses);
        r.estado='revisado'; r.revisadoPor=usuario; r.fechaRevision=new Date(); r.observacionesRevisionDocumental=observaciones;
        await r.save({session:ses});
        await c.auditar(M,ses,'resultado',r,'revision_documental',usuario,
            JSON.stringify({informeId,version,observaciones,datosNoInformados:x.datosNoInformados,alcance:'documental_no_clinico'}));
        return r.toObject();
    });
}
async function cerrar(rondaId,body,usuario) {
    c.id(rondaId); c.uid(usuario); const motivo=c.decision(body);
    return c.transaccion(async(M,ses)=>{
        const r=await c.bloquearRondaAbierta(M,ses,rondaId);
        const d=await detalle(M,ses,r);
        if (!d.puedeCerrar) throw c.error(409,d.motivosBloqueo.join(' '));
        const ahora=new Date();
        if (d.registros.some(x=>x.resultado.fechaRevision>ahora)) throw c.error(409,'Fecha de revision posterior al cierre.');
        r.estado='cerrada'; r.fechaCierre=ahora; r.cerradoPor=usuario; r.motivoCierreDocumental=motivo;
        await r.save({session:ses});
        await c.auditar(M,ses,'ronda',r,'cierre_documental',usuario,JSON.stringify({motivo,totalRevisados:d.totales.revisado,
            resultadosConDatosProveedorNoInformados:d.resultadosConDatosProveedorNoInformados,alcance:'documental_no_clinico'}));
        return r.toObject();
    });
}
module.exports={resumen,resultados,auditoria,revisar,cerrar};
