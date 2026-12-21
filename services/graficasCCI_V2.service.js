const mongoose = require('mongoose');
const Ciclo = require('../models/cicloEstadistico');
const Medicion = require('../models/medicion');
const EventoMaterial = require('../models/eventoMaterial');
const { listarUsosCalibrador } = require('./usoCalibradores.service');
const Analisis = require('../models/analisis');
const Parametro = require('../models/parametroControl');
const Corrida = require('../models/corridaControl');
const { validarEntornoCCI_V2 } = require('../config/entornoCCI_V2');
const { construirConsultaEstadistica } = require('../utils/consultasEstadisticasCCI_V2');
const { ESQUEMA_POR_NIVEL } = require('../utils/identidadEstadisticaCCI_V2');
const { generarGraficaLeveyJennings, generarGraficaDiana } = require('../utils/grafica');
const { alertaCorrespondeAMedicion } = require('../utils/alertasGraficasCCI_V2');
const exigir = (ok, mensaje, status = 409) => { if (!ok) throw Object.assign(new Error(mensaje), {status}); };
const igual = (a,b) => a != null && b != null && String(a) === String(b);
const idValido = v => /^[a-f0-9]{24}$/i.test(String(v));

// preparar exclusivamente mediciones de seguimiento del ciclo solicitado
function prepararDatos(ciclo, mediciones, corridas, corridaId) {
    exigir(mediciones.length, 'El ciclo aun no tiene mediciones de seguimiento.', 404);
    const p = mediciones[0].parametrosUtilizados;
    exigir(p && idValido(p.parametroId) && Number.isSafeInteger(p.version) && p.version > 0 && Number.isFinite(p.media) && Number.isFinite(p.desviacionEstandar) && p.desviacionEstandar > 0, 'Parametros originales invalidos.');
    const resultados = [], alertas = [], destacados = [];
    const mapa = new Map(corridas.map(c => [String(c._id), c]));
    for (const m of mediciones) {
        exigir(igual(m.cicloEstadisticoId,ciclo._id) && m.claveEstadistica === ciclo.claveEstadistica && m.nivelControl === ciclo.nivelControl && m.lote === ciclo.loteControl && ['departamentoId','analitoId','equipoId','versionConfiguracion'].every(k=>igual(m[k],ciclo[k])) && m.tipoMedicion === 'seguimiento' && m.estado === 'valida', 'Medicion ajena al ciclo.');
        const q = m.parametrosUtilizados;
        exigir(q && igual(q.parametroId,p.parametroId) && ['version','media','desviacionEstandar'].every(k=>q[k]===p[k]) && Number.isFinite(m.valor) && m.fecha instanceof Date && Number.isFinite(m.fecha.getTime()), 'Medicion o parametros inconsistentes.');
        const c = mapa.get(String(m.corridaId));
        const control = c?.controles?.find(n=>n.nivelControl===ciclo.nivelControl);
        const e = c?.evaluacionWestgard;
        exigir(control && igual(control.cicloEstadisticoId,ciclo._id) && control.claveEstadistica===ciclo.claveEstadistica && control.loteControl===ciclo.loteControl && ['departamentoId','analitoId','equipoId','versionConfiguracion'].every(k=>igual(c[k],ciclo[k])) && e?.estado && e.versionEvaluacion && Array.isArray(e.alertas) && Array.isArray(e.medicionesEvaluadas), 'Corrida o evaluacion inconsistente.');
        const v = e.medicionesEvaluadas.find(n=>igual(n.medicionId,m._id) && n.esCorridaActual===true);
        exigir(v && igual(v.corridaId,m.corridaId) && v.nivelControl===m.nivelControl && v.valor===m.valor && igual(v.parametroId,p.parametroId) && v.version===p.version && v.mediaObjetivo===p.media && v.desviacionEstandarObjetivo===p.desviacionEstandar, 'Evidencia Westgard inconsistente.');
        resultados.push({medicionId:String(m._id),fecha:m.fecha,valor:m.valor});
        for (const a of e.alertas) {
            if (alertaCorrespondeAMedicion(a,m,v)) alertas.push({...a,medicionId:String(m._id)});
        }
        if (igual(m.corridaId,corridaId)) destacados.push(String(m._id));
    }
    if (corridaId) exigir(destacados.length, 'La corrida no pertenece al seguimiento solicitado.',404);
    else destacados.push(resultados.at(-1).medicionId);
    return {prueba:mediciones[0].prueba,equipo:mediciones[0].equipo,nivelControl:ciclo.nivelControl,lote:ciclo.loteControl,version:p.version,media:p.media,desviacionEstandar:p.desviacionEstandar,resultados,alertas,etapa:'seguimiento',medicionesDestacadas:destacados};
}
// preparar datos iniciales sin activar parametros ni reglas westgard
function prepararPreliminar(ciclo, mediciones, corridas, corridaId) {
    exigir(mediciones.length, 'El ciclo no tiene mediciones iniciales disponibles.',404);
    const mapa = new Map(corridas.map(c=>[String(c._id),c]));
    const resultados = [], destacados = [];
    for (const m of mediciones) {
        exigir(igual(m.cicloEstadisticoId,ciclo._id) && m.claveEstadistica===ciclo.claveEstadistica && m.nivelControl===ciclo.nivelControl && m.lote===ciclo.loteControl && ['departamentoId','analitoId','equipoId','versionConfiguracion'].every(k=>igual(m[k],ciclo[k])) && m.tipoMedicion==='inicial' && ['valida','pendiente_revision'].includes(m.estado) && Number.isFinite(m.valor) && m.fecha instanceof Date && Number.isFinite(m.fecha.getTime()), 'Medicion inicial inconsistente.');
        const c=mapa.get(String(m.corridaId));
        const control=c?.controles?.find(n=>n.nivelControl===ciclo.nivelControl);
        exigir(control && igual(control.cicloEstadisticoId,ciclo._id) && control.claveEstadistica===ciclo.claveEstadistica && control.loteControl===ciclo.loteControl && ['departamentoId','analitoId','equipoId','versionConfiguracion'].every(k=>igual(c[k],ciclo[k])), 'Corrida inicial inconsistente.');
        resultados.push({medicionId:String(m._id),fecha:m.fecha,valor:m.valor,estado:m.estado});
        if (igual(m.corridaId,corridaId)) destacados.push(String(m._id));
    }
    if (corridaId) exigir(destacados.length,'La corrida no pertenece al conjunto inicial.',404);
    else destacados.push(resultados.at(-1).medicionId);
    // usar exclusivamente la referencia original del ciclo cuando existe
    const referencias=mediciones.map(m=>m.evaluacionDiana);
    const referencia=referencias.find(r=>r && Number.isFinite(r.desviacionEstandarDiana) && r.desviacionEstandarDiana>0);
    if (referencia) {
        exigir(Number.isFinite(referencia.media) && referencias.every(r=>r && r.media===referencia.media && r.desviacionEstandarDiana===referencia.desviacionEstandarDiana && igual(r.parametroDianaId,referencia.parametroDianaId) && r.version===referencia.version),'Referencias DIANA incompatibles.');
        const alertas=[];
        for (const m of mediciones) {
            const e=mapa.get(String(m.corridaId))?.evaluacionWestgardInicial;
            for (const a of e?.alertas || []) {
                if (a.mediciones?.some(v=>igual(v.medicionId,m._id))) alertas.push({tipo:a.tipo,regla:a.regla,medicionId:String(m._id)});
            }
        }
        return {prueba:mediciones[0].prueba,equipo:mediciones[0].equipo,nivelControl:ciclo.nivelControl,lote:ciclo.loteControl,media:referencia.media,desviacionEstandar:referencia.desviacionEstandarDiana,resultados,alertas,etapa:'preliminar',referencia:'diana',sinLimites:false,medicionesDestacadas:destacados,notaPreliminar:`${resultados.filter(m=>m.estado==='valida').length} validas / 20 requeridas | Media y DE DIANA${resultados.some(m=>m.estado==='pendiente_revision')?' | Morado: pendiente de revision':''}`};
    }
    const valores=resultados.filter(m=>m.estado==='valida').map(m=>m.valor);
    let media=0, m2=0;
    valores.forEach((v,i)=>{const delta=v-media; media+=delta/(i+1); m2+=delta*(v-media);});
    const de=valores.length>1 ? Math.sqrt(m2/(valores.length-1)) : null;
    const sinLimites=!(Number.isFinite(media) && Number.isFinite(de) && de>0);
    const pendientes=resultados.length-valores.length;
    return {prueba:mediciones[0].prueba,equipo:mediciones[0].equipo,nivelControl:ciclo.nivelControl,lote:ciclo.loteControl,media:valores.length?media:null,desviacionEstandar:de,resultados,alertas:[],etapa:'preliminar',sinLimites,medicionesDestacadas:destacados,notaPreliminar:`${valores.length} validas / 20 requeridas | No usar para aceptacion | ${sinLimites?'Sin limites calculables':'Limites descriptivos'}${pendientes?' | Morado: pendiente de revision':''}`};
}
// recuperar los intervalos originales sin depender de la desviacion estandar
function prepararDiana(ciclo, mediciones, corridas, corridaId) {
    exigir(mediciones.length, 'No hay mediciones DIANA disponibles.',404);
    const mapa=new Map(corridas.map(c=>[String(c._id),c]));
    const ref=mediciones[0].evaluacionDiana;
    const { evaluarDiana }=require('../utils/evaluacionDiana');
    exigir(ref && idValido(ref.parametroDianaId) && Number.isSafeInteger(ref.version) && ref.version>0,'Referencia DIANA no disponible.',404);
    const resultados=[], medicionesDestacadas=[];
    for(const m of mediciones){
        const r=m.evaluacionDiana;
        const c=mapa.get(String(m.corridaId));
        const control=c?.controles?.find(n=>n.nivelControl===ciclo.nivelControl);
        exigir(igual(m.cicloEstadisticoId,ciclo._id) && m.claveEstadistica===ciclo.claveEstadistica && m.nivelControl===ciclo.nivelControl && m.lote===ciclo.loteControl && ['departamentoId','analitoId','equipoId','versionConfiguracion'].every(k=>igual(m[k],ciclo[k])) && ['inicial','seguimiento'].includes(m.tipoMedicion) && ['valida','pendiente_revision'].includes(m.estado) && Number.isFinite(m.valor) && m.fecha instanceof Date && Number.isFinite(m.fecha.getTime()),'Medicion DIANA inconsistente.');
        exigir(control && igual(control.cicloEstadisticoId,ciclo._id) && control.claveEstadistica===ciclo.claveEstadistica && control.loteControl===ciclo.loteControl && ['departamentoId','analitoId','equipoId','versionConfiguracion'].every(k=>igual(c[k],ciclo[k])),'Corrida DIANA inconsistente.');
        exigir(r && igual(r.parametroDianaId,ref.parametroDianaId) && ['version','minimo','media','maximo','unidadMedida'].every(k=>r[k]===ref[k]) && igual(r.cicloEstadisticoId,ciclo._id) && r.claveEstadistica===ciclo.claveEstadistica && r.nivelControl===ciclo.nivelControl && r.loteControl===ciclo.loteControl,'Referencias DIANA incompatibles.');
        const e=evaluarDiana(m.valor,{minimo:r.minimo,media:r.media,maximo:r.maximo});
        exigir(r.valor===m.valor && r.estado===e.estado && r.dentroRango===e.dentroRango,'Evidencia DIANA inconsistente.');
        resultados.push({medicionId:String(m._id),fecha:m.fecha,valor:m.valor,estado:m.estado,dentroRango:e.dentroRango});
        if(igual(m.corridaId,corridaId)) medicionesDestacadas.push(String(m._id));
    }
    if(corridaId) exigir(medicionesDestacadas.length,'Corrida ajena al ciclo.',404);
    else medicionesDestacadas.push(resultados.at(-1).medicionId);
    return {prueba:mediciones[0].prueba,equipo:mediciones[0].equipo,nivelControl:ciclo.nivelControl,lote:ciclo.loteControl,minimo:ref.minimo,media:ref.media,maximo:ref.maximo,unidadMedida:ref.unidadMedida,resultados,medicionesDestacadas};
}
// preparar historial diana con referencias originales por ciclo
function prepararDianaHistorica(ciclo, ciclos, mediciones, corridas, corridaId) {
    exigir(mediciones.length, 'No hay mediciones DIANA disponibles.',404);
    const campos=['departamentoId','analitoId','equipoId','versionConfiguracion','nivelControl'];
    const mapa=new Map(ciclos.map(c=>[String(c._id),c]));
    const grupos=new Map();
    for(const m of mediciones){
        const c=mapa.get(String(m.cicloEstadisticoId));
        exigir(c && campos.every(k=>igual(c[k],ciclo[k])),'Ciclo DIANA ajeno al historial.');
        const k=String(c._id);
        if(!grupos.has(k)) grupos.set(k,[]);
        grupos.get(k).push(m);
    }
    const puntos=new Map();
    let unidad;
    for(const [k,ms] of grupos){
        const d=prepararDiana(mapa.get(k),ms,corridas);
        exigir(unidad===undefined || unidad===d.unidadMedida,'Unidades DIANA incompatibles.');
        unidad=d.unidadMedida;
        for(const r of d.resultados) puntos.set(r.medicionId,{...r,minimo:d.minimo,media:d.media,maximo:d.maximo});
    }
    const resultados=mediciones.map(m=>puntos.get(String(m._id)));
    const destacados=mediciones.filter(m=>igual(m.corridaId,corridaId) && igual(m.cicloEstadisticoId,ciclo._id)).map(m=>String(m._id));
    if(corridaId) exigir(destacados.length,'Corrida ajena al ciclo.',404);
    else destacados.push(resultados.at(-1).medicionId);
    return {prueba:mediciones[0].prueba,equipo:mediciones[0].equipo,nivelControl:ciclo.nivelControl,unidadMedida:unidad,resultados,medicionesDestacadas:destacados,historica:true};
}

// ubicar eventos despues de la ultima medicion de su corrida de origen
function prepararEventosMateriales(ciclo, mediciones, eventos) {
    const posiciones = new Map();
    mediciones.forEach((m,i)=>posiciones.set(String(m.corridaId),i));
    return eventos.filter(e=>['departamentoId','analitoId','equipoId','nivelControl'].every(k=>igual(e[k],ciclo[k])) && posiciones.has(String(e.corridaOrigenId)) && ['control','calibrador','reactivo'].includes(e.material) && ['vial','lote'].includes(e.tipo))
        .sort((a,b)=>new Date(a.fechaEvento)-new Date(b.fechaEvento)||String(a._id).localeCompare(String(b._id)))
        .map(e=>({material:e.material,tipo:e.tipo,despuesDe:posiciones.get(String(e.corridaOrigenId)),eventoId:String(e._id)}));
}

// recuperar el conjunto definitivo sin recalcular los estadisticos
function prepararDefinitiva(ciclo, analisis, parametro, mediciones, corridas, corridaId) {
    const coincide = m => igual(m.cicloEstadisticoId,ciclo._id) && m.claveEstadistica===ciclo.claveEstadistica && m.nivelControl===ciclo.nivelControl && m.lote===ciclo.loteControl && ['departamentoId','analitoId','equipoId','versionConfiguracion'].every(k=>igual(m[k],ciclo[k]));
    const cantidad = 20*ciclo.cantidadMedicionesDiarias;
    exigir(analisis && analisis.estado==='completo' && coincide(analisis) && [20,40].includes(cantidad) && analisis.medicionesRequeridas===cantidad && analisis.totalMedicionesValidas===cantidad && Number.isFinite(analisis.media) && Number.isFinite(analisis.desviacionEstandar) && analisis.desviacionEstandar>0,'Analisis definitivo inconsistente.');
    if(parametro) exigir(coincide(parametro) && igual(parametro.analisisOrigenId,analisis._id) && parametro.estado==='validado' && parametro.media===analisis.media && parametro.desviacionEstandar===analisis.desviacionEstandar,'Parametros definitivos inconsistentes.');
    const iniciales=mediciones.filter(m=>m.tipoMedicion==='inicial');
    const seguimiento=mediciones.filter(m=>m.tipoMedicion==='seguimiento');
    exigir(iniciales.length===cantidad && iniciales.every(m=>igual(m.analisisId,analisis._id)) && iniciales.length+seguimiento.length===mediciones.length && new Set(mediciones.map(m=>String(m._id))).size===mediciones.length,'Conjunto definitivo incompleto o duplicado.');
    const mapa=new Map(corridas.map(c=>[String(c._id),c]));
    for(const m of iniciales){
        const c=mapa.get(String(m.corridaId));
        const n=c?.controles?.find(n=>n.nivelControl===ciclo.nivelControl);
        exigir(coincide(m) && m.estado==='valida' && Number.isFinite(m.valor) && m.fecha instanceof Date && Number.isFinite(m.fecha.getTime()) && n && igual(n.cicloEstadisticoId,ciclo._id) && n.claveEstadistica===ciclo.claveEstadistica && n.loteControl===ciclo.loteControl && ['departamentoId','analitoId','equipoId','versionConfiguracion'].every(k=>igual(c[k],ciclo[k])),'Medicion inicial definitiva inconsistente.');
    }
    let datos={prueba:analisis.prueba,equipo:analisis.equipo,nivelControl:ciclo.nivelControl,lote:ciclo.loteControl,media:analisis.media,desviacionEstandar:analisis.desviacionEstandar,version:parametro?.version,etapa:'seguimiento',alertas:[]};
    if(seguimiento.length){
        exigir(parametro && seguimiento.every(m=>igual(m.parametrosUtilizados?.parametroId,parametro._id) && m.parametrosUtilizados.version===parametro.version && m.parametrosUtilizados.media===parametro.media && m.parametrosUtilizados.desviacionEstandar===parametro.desviacionEstandar),'Seguimiento sin parametros definitivos compatibles.');
        datos=prepararDatos(ciclo,seguimiento,corridas);
    }
    datos.resultados=mediciones.map(m=>({medicionId:String(m._id),fecha:m.fecha,valor:m.valor}));
    datos.medicionesDestacadas=corridaId?mediciones.filter(m=>igual(m.corridaId,corridaId)).map(m=>String(m._id)):[datos.resultados.at(-1).medicionId];
    exigir(datos.medicionesDestacadas.length,'Corrida ajena al conjunto definitivo.',404);
    return datos;
}

// ubicar el uso por fecha de jornada, sin alterar mediciones o eventos de materiales
function prepararMarcasCalibrador(resultados, usos, analito) {
    if (!resultados.length) return [];
    const dias = resultados.map(r=>new Date(r.fecha).toISOString().slice(0,10));
    return usos.map(uso=>{
        const fecha= new Date(uso.fechaUso).toISOString().slice(0,10);
        const antesDe=dias.findIndex(d=>d>=fecha);
        if (fecha<dias[0] || antesDe<0) return null;
        return {eventoId:String(uso._id),antesDe,fecha,analito,
            calibradores:uso.calibradores.map(c=>c.nombre)};
    }).filter(Boolean);
}

async function adjuntarUsosCalibrador(ciclo, datos) {
    const fechas=datos.resultados.map(r=>new Date(r.fecha).toISOString().slice(0,10));
    const usos=await listarUsosCalibrador({
        departamentoId:String(ciclo.departamentoId),
        analitoId:String(ciclo.analitoId),
        equipoId:String(ciclo.equipoId),
        desde:fechas[0],hasta:fechas.at(-1)
    });
    datos.usosCalibrador=prepararMarcasCalibrador(datos.resultados,usos,datos.prueba);
    datos.marcasCalibrador=[];
}

// conservar el contrato de imagen y devolver las coordenadas aparte
async function renderizarConCalibradores(ciclo, datos, generar) {
    await adjuntarUsosCalibrador(ciclo,datos);
    const imagen=await generar(datos);
    return {imagen,total:datos.resultados.length,marcasCalibrador:datos.marcasCalibrador};
}

async function generarGraficaCiclo(cicloId, corridaId, etapa = 'seguimiento') {
    exigir(idValido(cicloId) && (corridaId === undefined || idValido(corridaId)), 'Identificador invalido.',400);
    exigir(['seguimiento','preliminar','diana'].includes(etapa),'Etapa invalida.',400);
    const base = validarEntornoCCI_V2();
    exigir(mongoose.connection.readyState===1 && mongoose.connection.name===base,'Base no autorizada.',403);
    const ciclo = await Ciclo.findById(cicloId).lean();
    exigir(ciclo && ciclo.esquema===ESQUEMA_POR_NIVEL,'Ciclo independiente no encontrado.',404);
    if(etapa==='diana'){
        const alcance={departamentoId:ciclo.departamentoId,analitoId:ciclo.analitoId,equipoId:ciclo.equipoId,versionConfiguracion:ciclo.versionConfiguracion,nivelControl:ciclo.nivelControl};
        const ciclos=await Ciclo.find({...alcance,esquema:ESQUEMA_POR_NIVEL}).lean();
        const mediciones=await Medicion.find({...alcance,cicloEstadisticoId:{$in:ciclos.map(c=>c._id)},tipoMedicion:{$in:['inicial','seguimiento']},estado:{$in:['valida','pendiente_revision']}}).sort({fecha:1,ordenAnalitico:1,_id:1}).lean();
        const corridas=await Corrida.find({_id:{$in:mediciones.map(m=>m.corridaId)}}).lean();
        const datos=prepararDianaHistorica(ciclo,ciclos,mediciones,corridas,corridaId);
        const eventos=await EventoMaterial.find({departamentoId:ciclo.departamentoId,analitoId:ciclo.analitoId,equipoId:ciclo.equipoId,nivelControl:ciclo.nivelControl,corridaOrigenId:{$in:corridas.map(c=>c._id)}}).lean();
        datos.eventos=prepararEventosMateriales(ciclo,mediciones,eventos);
        return renderizarConCalibradores(ciclo,datos,generarGraficaDiana);
    }
    const filtro = construirConsultaEstadistica({...ciclo,cicloEstadisticoId:ciclo._id,lote:ciclo.loteControl});
    let mediciones, datos;
    if(etapa==='seguimiento'){
        const analisisDisponibles=await Analisis.find({...filtro,lote:ciclo.loteControl,estado:'completo'}).limit(2).lean();
        exigir(analisisDisponibles.length,'Grubbs definitivo aun no disponible.',404);
        exigir(analisisDisponibles.length===1,'Multiples analisis definitivos para el ciclo.');
        const analisis=analisisDisponibles[0];
        const parametros=await Parametro.find({...filtro,lote:ciclo.loteControl,analisisOrigenId:analisis._id,estado:'validado'}).limit(2).lean();
        exigir(parametros.length<=1,'Multiples parametros definitivos para el analisis.');
        mediciones=await Medicion.find({...filtro,lote:ciclo.loteControl,estado:'valida',$or:[{tipoMedicion:'inicial',analisisId:analisis._id},{tipoMedicion:'seguimiento'}]}).sort({fecha:1,ordenAnalitico:1,_id:1}).lean();
        const corridas=await Corrida.find({_id:{$in:mediciones.map(m=>m.corridaId)}}).lean();
        datos=prepararDefinitiva(ciclo,analisis,parametros[0],mediciones,corridas,corridaId);
        const eventos=await EventoMaterial.find({departamentoId:ciclo.departamentoId,analitoId:ciclo.analitoId,equipoId:ciclo.equipoId,nivelControl:ciclo.nivelControl,corridaOrigenId:{$in:corridas.map(c=>c._id)}}).lean();
        datos.eventos=prepararEventosMateriales(ciclo,mediciones,eventos);
    }else{
        mediciones=await Medicion.find({...filtro,lote:ciclo.loteControl,tipoMedicion:'inicial',estado:{$in:['valida','pendiente_revision']}}).sort({fecha:1,ordenAnalitico:1,_id:1}).lean();
        const corridas=await Corrida.find({_id:{$in:mediciones.map(m=>m.corridaId)}}).lean();
        datos=prepararPreliminar(ciclo,mediciones,corridas,corridaId);
    }
    return renderizarConCalibradores(ciclo,datos,generarGraficaLeveyJennings);
}
module.exports = {prepararDefinitiva,generarGraficaCiclo,prepararDatos,prepararPreliminar,prepararDiana,prepararDianaHistorica,prepararEventosMateriales,prepararMarcasCalibrador};
