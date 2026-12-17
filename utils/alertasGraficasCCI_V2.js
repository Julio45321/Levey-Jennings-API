// asociar exclusivamente alertas de la corrida a los puntos que aporta su evidencia
function alertaCorrespondeAMedicion(alerta, medicion, evidenciaActual) {
    const evidencia = alerta?.evidencia;
    if (!evidencia || !medicion || !evidenciaActual || evidenciaActual.esCorridaActual !== true ||
        String(evidenciaActual.medicionId) !== String(medicion._id) ||
        !['advertencia','rechazo'].includes(alerta.tipo)) return false;

    const puntos = Array.isArray(evidencia.mediciones) ? evidencia.mediciones : [evidencia];
    const dia = fecha => {
        const d = new Date(fecha);
        return Number.isFinite(d.getTime()) ? d.toISOString().slice(0,10) : null;
    };
    return puntos.some(punto => {
        if (!punto || typeof punto !== 'object') return false;
        // una referencia explicita a otra medicion nunca puede coincidir por valor
        if (punto.medicionId != null && String(punto.medicionId) !== String(medicion._id)) return false;
        if (punto.corridaId != null && String(punto.corridaId) !== String(medicion.corridaId)) return false;
        if (punto.esCorridaActual === false) return false;
        if (punto.nivelControl != null && punto.nivelControl !== medicion.nivelControl) return false;
        if (punto.valor != null && punto.valor !== medicion.valor) return false;
        if (punto.fecha != null && (!dia(punto.fecha) || dia(punto.fecha) !== dia(medicion.fecha))) return false;
        if (punto.zScore != null && (!Number.isFinite(punto.zScore) || punto.zScore !== evidenciaActual.zScore)) return false;
        if (punto.medicionId != null) return true;
        // las reglas intracorrida antiguas no siempre conservan el identificador del punto
        return alerta.origen === 'intracorrida' &&
            punto.nivelControl === medicion.nivelControl && Number.isFinite(punto.valor) &&
            punto.valor === medicion.valor;
    });
}

module.exports = { alertaCorrespondeAMedicion };
