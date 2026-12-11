const { validarIdentidadEstadisticaCCI_V2, tieneIdentidadEstadisticaCCI_V2 } = require('./validarIdentidadEstadisticaCCI_V2');
const { evaluarDiana } = require('./evaluacionDiana');
const campos = ['cicloEstadisticoId','claveEstadistica','departamentoId','analitoId','equipoId','versionConfiguracion','nivelControl','lote','prueba','equipo'];
function exigir(ok) { if (!ok) throw Object.assign(new Error('Identidad o trazabilidad de Grubbs incompatible.'), {codigo:'GRUBBS_IDENTIDAD_INCOMPATIBLE'}); }
function validarConjunto(analisis, mediciones) {
    const v2 = tieneIdentidadEstadisticaCCI_V2(analisis);
    if (v2) validarIdentidadEstadisticaCCI_V2(analisis);
    for (const m of mediciones) {
        exigir(String(m.analisisId) === String(analisis._id));
        exigir(tieneIdentidadEstadisticaCCI_V2(m) === v2);
        if (v2) {
            validarIdentidadEstadisticaCCI_V2(m);
            exigir(m.tipoMedicion === 'inicial' && campos.every(k => String(m[k]) === String(analisis[k])));
        }
    }
    return v2;
}
// conservar la corrida de origen como referencia historica, no como nueva corrida diaria
function datosReemplazo(analisis, original, valor, fecha) {
    if (!validarConjunto(analisis,[original])) return {};
    exigir(original.estado === 'excluida' && original.corridaId && original.evaluacionDiana);
    const d = original.evaluacionDiana.toObject ? original.evaluacionDiana.toObject() : original.evaluacionDiana;
    exigir(fecha instanceof Date && fecha <= d.fechaCaducidad);
    return {...Object.fromEntries(campos.map(k=>[k,analisis[k]])), corridaId:original.corridaId,
        evaluacionDiana:{...d,...evaluarDiana(valor,d),fechaEvaluacion:new Date()}};
}
function exigirV2(analisis, mediciones) {
    exigir(validarConjunto(analisis, mediciones));
}
module.exports = {validarConjunto,datosReemplazo,exigirV2};
