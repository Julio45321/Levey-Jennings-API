const mongoose = require('mongoose');
const Ciclo = require('../models/cicloEstadistico');
const Medicion = require('../models/medicion');
const Corrida = require('../models/corridaControl');
const { validarEntornoCCI_V2 } = require('../config/entornoCCI_V2');
const { construirConsultaEstadistica } = require('../utils/consultasEstadisticasCCI_V2');
const { ESQUEMA_POR_NIVEL } = require('../utils/identidadEstadisticaCCI_V2');
const { generarGraficaLeveyJennings, generarGraficaDiana } = require('../utils/grafica');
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
        for (const a of e.alertas) alertas.push({...a,medicionId:String(m._id)});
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
async function generarGraficaCiclo(cicloId, corridaId, etapa = 'seguimiento') {
    exigir(idValido(cicloId) && (corridaId === undefined || idValido(corridaId)), 'Identificador invalido.',400);
    exigir(['seguimiento','preliminar','diana'].includes(etapa),'Etapa invalida.',400);
    const base = validarEntornoCCI_V2();
    exigir(mongoose.connection.readyState===1 && mongoose.connection.name===base,'Base no autorizada.',403);
    const ciclo = await Ciclo.findById(cicloId).lean();
    exigir(ciclo && ciclo.esquema===ESQUEMA_POR_NIVEL,'Ciclo independiente no encontrado.',404);
    const filtro = construirConsultaEstadistica({...ciclo,cicloEstadisticoId:ciclo._id,lote:ciclo.loteControl});
    const mediciones = await Medicion.find({...filtro,lote:ciclo.loteControl,tipoMedicion:etapa==='diana'?{$in:['inicial','seguimiento']}:etapa==='preliminar'?'inicial':'seguimiento',estado:etapa!=='seguimiento'?{$in:['valida','pendiente_revision']}:'valida'}).sort({fecha:1,ordenAnalitico:1,_id:1}).lean();
    const corridas = await Corrida.find({_id:{$in:mediciones.map(m=>m.corridaId)}}).lean();
    const datos = (etapa==='diana'?prepararDiana:etapa==='preliminar'?prepararPreliminar:prepararDatos)(ciclo,mediciones,corridas,corridaId);
    return {imagen:await (etapa==='diana'?generarGraficaDiana:generarGraficaLeveyJennings)(datos),total:datos.resultados.length};
}
module.exports = {generarGraficaCiclo,prepararDatos,prepararPreliminar,prepararDiana};
