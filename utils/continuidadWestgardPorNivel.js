const { validarIdentidadesPorNivel } = require('./identidadesCorridaPorNivel');

// comparar corridas sin confundir el lote de un nivel con el de otro
function evaluarCompatibilidadCorridaPorNivel(actual, historica, nivelesSeguimiento) {
    const mapa = validarIdentidadesPorNivel(actual, actual.niveles.map(n => n.nombre));
    if (!Array.isArray(nivelesSeguimiento) || new Set(nivelesSeguimiento).size !== nivelesSeguimiento.length || nivelesSeguimiento.some(n => !mapa.has(n))) throw new Error('Niveles de seguimiento invalidos.');
    for (const campo of ['departamentoId', 'analitoId', 'equipoId']) {
        if (String(actual[campo]) !== String(historica[campo])) throw new Error('Corrida historica ajena al analito o equipo.');
    }
    if (!Array.isArray(historica.niveles)) throw new Error('Niveles historicos invalidos.');
    const nombres = historica.niveles.map(n => n.nombre);
    if (new Set(nombres).size !== nombres.length) throw new Error('Niveles historicos duplicados.');
    const anterior = historica.controles?.length ? validarIdentidadesPorNivel(historica, nombres) : null;
    const niveles = nivelesSeguimiento.map(nivelControl => {
        const nivel = historica.niveles.find(n => n.nombre === nivelControl);
        let motivo = null;
        if (!nivel) motivo = 'nivel_no_registrado';
        else if (!anterior) motivo = 'esquema_anterior';
        else if (anterior.get(nivelControl).claveEstadistica !== mapa.get(nivelControl).claveEstadistica) motivo = 'cambio_de_ciclo';
        else if (nivel.tipoMedicion !== 'seguimiento') motivo = 'medicion_de_etapa_inicial';
        return { nivelControl, compatible: motivo === null, motivo };
    });
    const combinada = niveles.length > 1 && historica.tipoCorrida === 'seguimiento' && nombres.length === niveles.length && niveles.every(n => n.compatible);
    return { niveles, combinada };
}
module.exports = { evaluarCompatibilidadCorridaPorNivel };
