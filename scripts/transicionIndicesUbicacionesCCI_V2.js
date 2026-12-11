require('dotenv').config();
const mongoose = require('mongoose');
const assert = require('node:assert/strict');
const { validarEntornoCCI_V2 } = require('../config/entornoCCI_V2');
const Ubicacion = require('../models/ubicacion');
const Departamento = require('../models/departamento');
async function main() {
    const aplicar = process.argv.slice(2).join(' ') === '--confirmar-indices-ubicaciones';
    assert.ok(aplicar || process.argv.length === 2, 'Argumentos invalidos');
    const base = validarEntornoCCI_V2();
    assert.equal(base, 'cci_v2_integracion_test');
    assert.ok(process.env.MONGODB_URI_CCI_V2);
    try {
        await mongoose.connect(process.env.MONGODB_URI_CCI_V2, { dbName: base, autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 15000 });
        assert.equal(mongoose.connection.name, base);
        const db = mongoose.connection.db;
        const cols = await db.listCollections({}, { nameOnly: true }).toArray();
        assert.ok(cols.some(c => c.name === 'departamentos'));
        for (const c of cols) {
            const n = await db.collection(c.name).countDocuments({});
            console.log(c.name, 'documentos:', n);
            assert.equal(n, 0, 'La base debe estar vacia para esta transicion');
        }
        const dep = db.collection('departamentos');
        const indices = await dep.indexes();
        console.log('Indices actuales:', indices.map(i => ({ name: i.name, key: i.key, unique: i.unique })));
        const anterior = indices.find(i => i.unique && Object.keys(i.key).length === 1 && i.key.nombre === 1);
        const nuevo = 'cci_v2_departamento_nombre_ubicacion_unico';
        if (!aplicar) { console.log('Solo lectura; sin cambios.'); return; }
        assert.ok(anterior || indices.some(i => i.name === nuevo), 'Indice anterior no identificado');
        if (!cols.some(c => c.name === 'ubicaciones')) await db.createCollection('ubicaciones');
        await Ubicacion.createIndexes();
        // crear primero el indice sustituto para mantener la restriccion de unicidad
        await dep.createIndex({ ubicacionId: 1, nombre: 1 }, { name: nuevo, unique: true, collation: { locale: 'es', strength: 2 } });
        if (anterior) await dep.dropIndex(anterior.name);
        const finales = await dep.indexes();
        assert.ok(finales.some(i => i.name === nuevo && i.unique && i.key.ubicacionId === 1 && i.key.nombre === 1));
        assert.ok(!finales.some(i => i.unique && Object.keys(i.key).length === 1 && i.key.nombre === 1));
        assert.ok(finales.some(i => i.unique && i.key.codigo === 1));
        assert.ok((await db.collection('ubicaciones').indexes()).some(i => i.name === 'cci_v2_ubicacion_nombre_unico' && i.unique));
        assert.ok(Departamento.schema.indexes().some(([k,o]) => k.ubicacionId === 1 && k.nombre === 1 && o.unique));
        console.log('CORRECTO: indices de ubicaciones y departamentos');
        console.log('Indices finales:', finales.map(i => i.name));
    } finally { await mongoose.disconnect(); console.log('Conexion cerrada:', mongoose.connection.readyState === 0); }
}
main().catch(e => { console.error('Transicion detenida:', e.name, e.message?.replace(/mongodb(?:\+srv)?:\/\/\S+/gi, '[uri oculta]')); process.exitCode = 1; });
