const { ESQUEMA_POR_NIVEL } = require('./identidadEstadisticaCCI_V2');
const { validarIdentidadEstadisticaCCI_V2, tieneIdentidadEstadisticaCCI_V2 } = require('./validarIdentidadEstadisticaCCI_V2');

// construir filtros exclusivos para un conjunto estadistico
function construirConsultaEstadistica(datos, { porNivel = true } = {}) {
    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
        throw Object.assign(new Error('La identificacion es obligatoria.'), { status: 400 });
    }
    const filtro = {};
    if (process.env.CCI_V2_ENABLED === 'true' || tieneIdentidadEstadisticaCCI_V2(datos)) {
        const identidad = validarIdentidadEstadisticaCCI_V2(datos);
        // impedir que una identidad individual se utilice como identidad global
        if (identidad.esquema === ESQUEMA_POR_NIVEL && !porNivel) {
            throw Object.assign(new Error('La consulta multinivel requiere identidades independientes.'), { status: 400 });
        }
        filtro.claveEstadistica = identidad.claveEstadistica;
        filtro.cicloEstadisticoId = identidad.cicloEstadisticoId;
        filtro.departamentoId = identidad.departamentoId;
        filtro.analitoId = identidad.analitoId;
        filtro.equipoId = identidad.equipoId;
        filtro.versionConfiguracion = identidad.versionConfiguracion;
    } else {
        for (const campo of ['prueba', 'lote', 'equipo']) {
            if (typeof datos[campo] !== 'string' || !datos[campo].trim()) {
                throw Object.assign(new Error(`El campo ${campo} es obligatorio.`), { status: 400 });
            }
            filtro[campo] = datos[campo].trim();
        }
        filtro.claveEstadistica = null;
    }
    if (porNivel) {
        if (typeof datos.nivelControl !== 'string' || !datos.nivelControl.trim()) {
            throw Object.assign(new Error('El nivel de control es obligatorio.'), { status: 400 });
        }
        filtro.nivelControl = datos.nivelControl.trim();
    }
    return filtro;
}

module.exports = { construirConsultaEstadistica };