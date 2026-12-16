const { obtenerFechaLaboratorio } = require('./fechasLaboratorio');

// contar jornadas completas de un conjunto previamente filtrado por identidad
function contarDiasGrubbs(mediciones, cantidadPorDia) {
    if (!Array.isArray(mediciones) || ![1, 2].includes(cantidadPorDia)) {
        throw new Error('Conjunto o cantidad diaria invalida.');
    }
    const dias = new Map();
    for (const m of mediciones) {
        if (m.estado !== 'valida' || m.tipoMedicion !== 'inicial') continue;
        const dia = obtenerFechaLaboratorio(m.fecha);
        if (!dias.has(dia)) dias.set(dia, []);
        dias.get(dia).push(m);
    }
    const completos = [...dias.entries()].sort(([a], [b]) => a.localeCompare(b)).filter(([, grupo]) =>
        grupo.length === cantidadPorDia &&
        grupo.every(m => m.corridaId != null && Number.isFinite(m.valor)) &&
        new Set(grupo.map(m => String(m.corridaId))).size === 1 &&
        new Set(grupo.map(m => m.numeroMedicion)).size === cantidadPorDia &&
        grupo.every(m => Number.isInteger(m.numeroMedicion) && m.numeroMedicion >= 1 && m.numeroMedicion <= cantidadPorDia)
    );
    const seleccionadas = completos.slice(0, 20).flatMap(([, grupo]) => [...grupo].sort((a,b) => a.numeroMedicion - b.numeroMedicion));
    return {
        diasRegistrados: dias.size,
        diasCompletos: completos.length,
        diasFaltantes: Math.max(0, 20 - completos.length),
        diasIncompletos: dias.size - completos.length,
        medicionesRequeridas: 20 * cantidadPorDia,
        totalSeleccionadas: seleccionadas.length,
        conjuntoCompleto: completos.length >= 20,
        mediciones: seleccionadas
    };
}
module.exports = { contarDiasGrubbs };
