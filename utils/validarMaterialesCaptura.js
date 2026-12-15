const niveles = ['Nivel 1', 'Nivel 2', 'Nivel 3'];
function exigir(condicion, mensaje) {
    if (!condicion) throw Object.assign(new Error(mensaje), { status: 400 });
}
function campos(obj, claves) {
    exigir(obj && typeof obj === 'object' && !Array.isArray(obj) && Object.keys(obj).length === claves.length && claves.every(k => Object.hasOwn(obj, k)), 'Campos de material invalidos.');
}
function material(obj, extras) {
    campos(obj, ['referencia', 'lote', 'fechaCaducidad', ...extras]);
    for (const k of ['referencia', 'lote']) exigir(typeof obj[k] === 'string' && obj[k].trim().length > 0 && obj[k].trim().length <= 100, 'Referencia o lote invalido.');
    const f = obj.fechaCaducidad;
    exigir(typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f) && Number.isFinite(Date.parse(f)) && new Date(f).toISOString().slice(0, 10) === f, 'Caducidad invalida.');
    return { ...obj, referencia: obj.referencia.trim(), lote: obj.lote.trim() };
}
function validarMaterialesCaptura(datos, controles) {
    exigir(Array.isArray(controles) && controles.length >= 1 && controles.length <= 3, 'Controles invalidos.');
    exigir(Array.isArray(datos) && datos.length === controles.length, 'Materiales incompletos por nivel.');
    const vistos = new Set();
    return datos.map(fila => {
        campos(fila, ['control', 'calibrador', 'reactivo']);
        const control = material(fila.control, ['nivelControl', 'minimo', 'media', 'maximo']);
        exigir(niveles.includes(control.nivelControl) && !vistos.has(control.nivelControl), 'Nivel invalido o duplicado.');
        exigir(controles.filter(c => c.nivelControl === control.nivelControl && c.loteControl === control.lote).length === 1, 'Material de control incompatible con la captura.');
        exigir([control.minimo, control.media, control.maximo].every(Number.isFinite) && control.minimo <= control.media && control.media <= control.maximo, 'Limites DIANA invalidos.');
        const calibrador = material(fila.calibrador, ['valorAsignado']);
        exigir(Number.isFinite(calibrador.valorAsignado), 'Valor asignado invalido.');
        const reactivo = material(fila.reactivo, []);
        vistos.add(control.nivelControl);
        return { control, calibrador, reactivo };
    });
}
module.exports = { validarMaterialesCaptura };
