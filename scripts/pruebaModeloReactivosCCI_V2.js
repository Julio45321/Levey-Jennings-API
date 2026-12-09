const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Reactivo = require('../models/reactivo');

const base = {
    analitoId: new mongoose.Types.ObjectId(),
    nombre: 'Reactivo glucosa', codigoReactivo: 'GLU-001',
    fechaCaducidad: '2027-06-30T00:00:00.000Z',
    creadoPor: 'uid-prueba'
};
let totalPruebas = 0, pruebasExitosas = 0, pruebasFallidas = 0;
async function prueba(nombre, fn) {
    totalPruebas++;
    try { await fn(); pruebasExitosas++; console.log('Correcto:', nombre); }
    catch (error) { pruebasFallidas++; console.error('Error:', nombre, error.message); }
}
async function invalido(cambios, campo) {
    await assert.rejects(new Reactivo({ ...base, ...cambios }).validate(), e => Boolean(e.errors?.[campo]));
}
async function main() {
    await prueba('documento valido', async () => new Reactivo(base).validate());
    await prueba('inactivo por defecto', () => assert.equal(new Reactivo(base).activo, false));
    await prueba('fechas opcionales nulas', () => { const d = new Reactivo(base); for (const k of ['fechaApertura','fechaActivacion','fechaDesactivacion']) assert.equal(d[k], null); });
    await prueba('textos opcionales por defecto', () => { const d = new Reactivo(base); assert.equal(d.fabricante, ''); assert.equal(d.observaciones, ''); assert.equal(d.actualizadoPor, null); });
    await prueba('espacios eliminados', () => assert.equal(new Reactivo({...base,codigoReactivo:' GLU-001 '}).codigoReactivo,'GLU-001'));
    for (const campo of ['analitoId','nombre','codigoReactivo','fechaCaducidad','creadoPor']) {
        await prueba(campo + ' obligatorio', () => invalido({[campo]:undefined},campo));
    }
    await prueba('campo lote eliminado del esquema', () => assert.equal(Reactivo.schema.path('loteReactivo'), undefined));
    await prueba('analito invalido', () => invalido({analitoId:'incorrecto'},'analitoId'));
    await prueba('caducidad invalida', () => invalido({fechaCaducidad:'incorrecta'},'fechaCaducidad'));
    await prueba('codigo demasiado largo', () => invalido({codigoReactivo:'A'.repeat(101)},'codigoReactivo'));
    await prueba('lote de reactivo no permitido', () => assert.throws(() => new Reactivo({...base,loteReactivo:'L1'}), {name:'StrictModeError'}));
    await prueba('observaciones demasiado largas', () => invalido({observaciones:'A'.repeat(501)},'observaciones'));
    await prueba('apertura posterior a caducidad', () => invalido({fechaApertura:'2027-07-01'},'fechaApertura'));
    await prueba('apertura valida', () => new Reactivo({...base,fechaApertura:'2027-01-01'}).validate());
    await prueba('activo sin fecha de activacion', () => invalido({activo:true},'fechaActivacion'));
    await prueba('activo con fecha valida', () => new Reactivo({...base,activo:true,fechaActivacion:'2027-01-01'}).validate());
    await prueba('activo con desactivacion', () => invalido({activo:true,fechaActivacion:'2027-01-01',fechaDesactivacion:'2027-02-01'},'fechaDesactivacion'));
    await prueba('desactivacion sin activacion', () => invalido({fechaDesactivacion:'2027-02-01'},'fechaDesactivacion'));
    await prueba('desactivacion anterior a activacion', () => invalido({fechaActivacion:'2027-02-01',fechaDesactivacion:'2027-01-01'},'fechaDesactivacion'));
    await prueba('historial de reactivo inactivo valido', () => new Reactivo({...base,fechaActivacion:'2027-01-01',fechaDesactivacion:'2027-02-01'}).validate());
    await prueba('campo desconocido rechazado', () => assert.throws(() => new Reactivo({...base,desconocido:true}), {name:'StrictModeError'}));
    await prueba('indice compuesto unico declarado', () => assert.ok(Reactivo.schema.indexes().some(([keys,opts]) => keys.analitoId===1 && keys.codigoReactivo===1 && Object.keys(keys).length===2 && opts.unique===true)));
    await prueba('referencia correcta', () => assert.equal(Reactivo.schema.path('analitoId').options.ref,'Analito'));
    await prueba('coleccion correcta', () => assert.equal(Reactivo.collection.name,'reactivos'));
    await prueba('sin conexion a mongodb', () => assert.equal(mongoose.connection.readyState,0));
    console.log('RESUMEN FINAL MODELO REACTIVOS CCI V2');
    console.log({totalPruebas, pruebasExitosas, pruebasFallidas});
    if (pruebasFallidas) process.exitCode = 1;
}
main().catch(error => { console.error(error); process.exitCode = 1; });
