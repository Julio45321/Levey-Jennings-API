const { construirFiltrosWestgardPorNivel } = require('./consultasWestgardPorNivel');
const { evaluarCompatibilidadCorridaPorNivel } = require('./continuidadWestgardPorNivel');

// recuperar cronologia sin ocultar corridas que interrumpen la continuidad
async function recuperarCronologiaPorNivel({ corrida, nivelesSeguimiento, session, modeloCorrida } = {}) {
    const { filtros } = construirFiltrosWestgardPorNivel(corrida, nivelesSeguimiento);
    if (!filtros.length) return [];
    if (!session || !session.inTransaction()) throw new Error('Se requiere una transaccion activa.');
    const fecha = new Date(corrida.fechaCorrida);
    if (!Number.isFinite(fecha.getTime())) throw new Error('Fecha de corrida invalida.');
    fecha.setUTCHours(0, 0, 0, 0);
    const Modelo = modeloCorrida || require('../models/corridaControl');
    const historicas = await Modelo.find({ departamentoId: corrida.departamentoId, analitoId: corrida.analitoId, equipoId: corrida.equipoId, fechaCorrida: { $lt: fecha } }).sort({ fechaCorrida: -1, _id: -1 }).limit(11).session(session).lean();
    let anterior = fecha.getTime();
    return historicas.map(historica => {
        const instante = new Date(historica.fechaCorrida);
        instante.setUTCHours(0, 0, 0, 0);
        if (!Number.isFinite(instante.getTime()) || instante.getTime() >= anterior) throw new Error('Cronologia historica indeterminada.');
        anterior = instante.getTime();
        return { corrida: historica, ...evaluarCompatibilidadCorridaPorNivel(corrida, historica, nivelesSeguimiento) };
    });
}
module.exports = { recuperarCronologiaPorNivel };
