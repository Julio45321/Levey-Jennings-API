const { validarIdentidadesPorNivel } = require('./identidadesCorridaPorNivel');
const { construirConsultaEstadistica } = require('./consultasEstadisticasCCI_V2');

// construir filtros de historial sin compartir ciclos entre niveles
function construirFiltrosWestgardPorNivel(corrida, nivelesSeguimiento) {
    if (!corrida || !Array.isArray(corrida.niveles) || !Array.isArray(nivelesSeguimiento)) throw new Error('Configuracion de corrida invalida.');
    const niveles = corrida.niveles.map(n => n.nombre);
    const identidades = validarIdentidadesPorNivel(corrida, niveles);
    if (new Set(nivelesSeguimiento).size !== nivelesSeguimiento.length || nivelesSeguimiento.some(n => !identidades.has(n))) throw new Error('Niveles de seguimiento incompatibles.');
    const filtros = nivelesSeguimiento.map(nivel => construirConsultaEstadistica(identidades.get(nivel)));
    return { filtros, filtroMediciones: filtros.length ? { $or: filtros } : null };
}
module.exports = { construirFiltrosWestgardPorNivel };
