// validar los limites del fabricante sin inferir desviaciones estandar
function validarLimitesDiana(datos) {
    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) throw new Error('Parametros DIANA invalidos.');
    const { minimo, media, maximo } = datos;
    if (![minimo, media, maximo].every(Number.isFinite) || minimo >= maximo || media < minimo || media > maximo) throw new Error('Limites DIANA invalidos.');
    const de = datos.desviacionEstandarDiana;
    if (de !== undefined && (!Number.isFinite(de) || de <= 0)) throw new Error('Desviacion estandar DIANA invalida.');
    return { minimo, media, maximo, ...(de === undefined ? {} : { desviacionEstandarDiana: de }) };
}

// evaluar una medicion con limites inclusivos
function evaluarDiana(valor, parametros) {
    if (!Number.isFinite(valor)) throw new Error('Medicion DIANA invalida.');
    const limites = validarLimitesDiana(parametros);
    const estado = valor < limites.minimo ? 'debajo_rango' : valor > limites.maximo ? 'encima_rango' : 'dentro_rango';
    return { valor, ...limites, estado, dentroRango: estado === 'dentro_rango' };
}
module.exports = { validarLimitesDiana, evaluarDiana };
