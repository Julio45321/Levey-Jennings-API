const mongoose = require('mongoose');
const Ciclo = require('../models/cicloEstadistico');
const Medicion = require('../models/medicion');
const Corrida = require('../models/corridaControl');
const { validarEntornoCCI_V2 } = require('../config/entornoCCI_V2');
const { construirConsultaEstadistica } = require('../utils/consultasEstadisticasCCI_V2');
const { ESQUEMA_POR_NIVEL } = require('../utils/identidadEstadisticaCCI_V2');
const { generarGraficaLeveyJennings } = require('../utils/grafica');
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
    const valores=resultados.filter(m=>m.estado==='valida').map(m=>m.valor);
    let media=0, m2=0;
    valores.forEach((v,i)=>{const delta=v-media; media+=delta/(i+1); m2+=delta*(v-media);});
    const de=valores.length>1 ? Math.sqrt(m2/(valores.length-1)) : null;
    const sinLimites=!(Number.isFinite(media) && Number.isFinite(de) && de>0);
    const pendientes=resultados.length-valores.length;
    return {prueba:mediciones[0].prueba,equipo:mediciones[0].equipo,nivelControl:ciclo.nivelControl,lote:ciclo.loteControl,media:valores.length?media:null,desviacionEstandar:de,resultados,alertas:[],etapa:'preliminar',sinLimites,medicionesDestacadas:destacados,notaPreliminar:`${valores.length} validas / 20 requeridas | No usar para aceptacion | ${sinLimites?'Sin limites calculables':'Limites descriptivos'}${pendientes?' | Morado: pendiente de revision':''}`};
}
async function generarGraficaCiclo(cicloId, corridaId, etapa = 'seguimiento') {
    exigir(idValido(cicloId) && (corridaId === undefined || idValido(corridaId)), 'Identificador invalido.',400);
    exigir(['seguimiento','preliminar'].includes(etapa),'Etapa invalida.',400);
    const base = validarEntornoCCI_V2();
    exigir(mongoose.connection.readyState===1 && mongoose.connection.name===base,'Base no autorizada.',403);
    const ciclo = await Ciclo.findById(cicloId).lean();
    exigir(ciclo && ciclo.esquema===ESQUEMA_POR_NIVEL,'Ciclo independiente no encontrado.',404);
    const filtro = construirConsultaEstadistica({...ciclo,cicloEstadisticoId:ciclo._id,lote:ciclo.loteControl});
    const mediciones = await Medicion.find({...filtro,lote:ciclo.loteControl,tipoMedicion:etapa==='preliminar'?'inicial':'seguimiento',estado:etapa==='preliminar'?{$in:['valida','pendiente_revision']}:'valida'}).sort({fecha:1,ordenAnalitico:1,_id:1}).lean();
    const corridas = await Corrida.find({_id:{$in:mediciones.map(m=>m.corridaId)}}).lean();
    const datos = (etapa==='preliminar'?prepararPreliminar:prepararDatos)(ciclo,mediciones,corridas,corridaId);
    return {imagen:await generarGraficaLeveyJennings(datos),total:datos.resultados.length};
}
module.exports = {generarGraficaCiclo,prepararDatos,prepararPreliminar};
