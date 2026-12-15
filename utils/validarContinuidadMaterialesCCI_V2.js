// validar la continuidad de materiales antes de abrir un ciclo
function validarContinuidadMateriales(actual, anterior, eventos = []) {
    if (!anterior) return;
    const finalizados = new Set(eventos.map(e => e.material));
    const exigir = (condicion, mensaje) => {
        if (!condicion) throw Object.assign(new Error(mensaje), { status: 409 });
    };
    for (const nombre of ['control', 'reactivo', 'calibrador']) {
        const previo = anterior[nombre];
        const nuevo = actual[nombre];
        if (!previo || !nuevo) throw Object.assign(new Error('Material historico incompleto.'), { status: 409 });
        const cambio = previo.lote !== nuevo.lote;
        exigir(finalizados.has(nombre) ? cambio : !cambio, finalizados.has(nombre)
            ? `Se requiere sustituir el lote finalizado de ${nombre}.`
            : `Se requiere finalizar el lote anterior de ${nombre}.`);
        if (!cambio) {
            const fecha = previo.fechaCaducidad instanceof Date ? previo.fechaCaducidad.toISOString().slice(0, 10) : previo.fechaCaducidad;
            exigir(fecha === nuevo.fechaCaducidad && previo.referencia === nuevo.referencia, `Datos vigentes de ${nombre} incompatibles.`);
            const campos = nombre === 'control' ? ['minimo','media','maximo'] : nombre === 'calibrador' ? ['valorAsignado'] : [];
            exigir(campos.every(k => previo[k] === nuevo[k]), `Parametros vigentes de ${nombre} incompatibles.`);
        }
    }
}
module.exports = { validarContinuidadMateriales };
