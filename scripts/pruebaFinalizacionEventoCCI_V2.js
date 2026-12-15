const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Evento = require('../models/eventoMaterial');
const base = { referencia: 'REF-001', lote: 'LOTE-001', fechaCaducidad: '2027-12-15' };
const materiales = { control: { ...base, nivelControl: 'Nivel 1', minimo: 90, media: 100, maximo: 110 }, calibrador: { ...base, valorAsignado: 100 }, reactivo: { ...base } };
function datos(material, tipo) {
    return { departamentoId: new mongoose.Types.ObjectId(), analitoId: new mongoose.Types.ObjectId(), equipoId: new mongoose.Types.ObjectId(), nivelControl: material === 'control' ? 'Nivel 1' : null, material, tipo, anterior: { [material]: { ...materiales[material] } }, fechaEvento: new Date(), registradoPor: 'prueba-evento' };
}
async function main() {
    let totalPruebas = 0, pruebasExitosas = 0;
    async function prueba(nombre, fn) {
        totalPruebas++;
        try { await fn(); pruebasExitosas++; console.log('CORRECTO:', nombre); }
        catch (e) { console.error('ERROR:', nombre, e.message); }
    }
    const validar = d => new Evento(d).validate();
    const rechazar = d => assert.rejects(() => validar(d), { name: 'ValidationError' });
    for (const m of Object.keys(materiales)) {
        await prueba(`finalizar lote sin sustitucion ${m}`, () => validar(datos(m, 'lote')));
        await prueba(`vial conserva datos ${m}`, () => validar({ ...datos(m, 'vial'), nuevo: { [m]: { ...materiales[m] } } }));
        await prueba(`vial sin nuevo ${m}`, () => rechazar(datos(m, 'vial')));
        await prueba(`vial con cambio de lote ${m}`, () => rechazar({ ...datos(m, 'vial'), nuevo: { [m]: { ...materiales[m], lote: 'LOTE-002' } } }));
        await prueba(`lote anterior repetido ${m}`, () => rechazar({ ...datos(m, 'lote'), nuevo: { [m]: { ...materiales[m] } } }));
        await prueba(`compatibilidad lote con sustitucion ${m}`, () => validar({ ...datos(m, 'lote'), nuevo: { [m]: { ...materiales[m], lote: 'LOTE-002' } } }));
    }
    await prueba('control sin nivel', () => rechazar({ ...datos('control', 'lote'), nivelControl: null }));
    await prueba('control con nivel inconsistente', () => rechazar({ ...datos('control', 'lote'), nivelControl: 'Nivel 2' }));
    await prueba('material anterior obligatorio', () => rechazar({ ...datos('reactivo', 'lote'), anterior: undefined }));
    await prueba('material anterior mezclado', () => rechazar({ ...datos('reactivo', 'lote'), anterior: { reactivo: base, calibrador: materiales.calibrador } }));
    await prueba('sin conexion mongodb', () => assert.equal(mongoose.connection.readyState, 0));
    console.log({ totalPruebas, pruebasExitosas, pruebasFallidas: totalPruebas - pruebasExitosas });
    if (totalPruebas !== pruebasExitosas) process.exitCode = 1;
}
main().catch(e => { console.error(e); process.exitCode = 1; });
