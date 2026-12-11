const { validarIdentidadEstadisticaCCI_V2 } = require('./validarIdentidadEstadisticaCCI_V2');
const { ESQUEMA_POR_NIVEL } = require('./identidadEstadisticaCCI_V2');

// validar las identidades independientes de una corrida o fila
function validarIdentidadesPorNivel(datos, niveles) {
    const controles = datos.controles;
    if (!Array.isArray(controles) || !Array.isArray(niveles) || !niveles.length || controles.length !== niveles.length || new Set(niveles).size !== niveles.length) throw new Error('Controles por nivel incompletos.');
    if (datos.claveEstadistica != null || datos.cicloEstadisticoId != null || datos.loteControl != null || datos.lote != null) throw new Error('No se permite identidad global junto con controles independientes.');
    const mapa = new Map();
    for (const control of controles) {
        if (!control || !niveles.includes(control.nivelControl) || mapa.has(control.nivelControl)) throw new Error('Nivel incompatible o duplicado.');
        const identidad = validarIdentidadEstadisticaCCI_V2({
            departamentoId: datos.departamentoId, analitoId: datos.analitoId,
            equipoId: datos.equipoId, versionConfiguracion: datos.versionConfiguracion,
            nivelControl: control.nivelControl, loteControl: control.loteControl,
            cicloEstadisticoId: control.cicloEstadisticoId, claveEstadistica: control.claveEstadistica
        }, { esquemaRequerido: ESQUEMA_POR_NIVEL });
        if ([...mapa.values()].some(i => i.cicloEstadisticoId === identidad.cicloEstadisticoId)) throw new Error('Ciclo compartido entre niveles.');
        mapa.set(control.nivelControl, identidad);
    }
    return mapa;
}
module.exports = { validarIdentidadesPorNivel };
