'use strict';
const { cargarEntornoCCE_V2, BASE_CCE_V2 } = require('../config/entornoCCE_V2');
const db = require('../config/databaseCCE_V2');
const { obtenerModeloETaCCE_V2 } = require('../models/cceV2/especificacionETa');
async function main() {
    try {
        if (process.argv.slice(2).join(' ') !== '--aplicar') throw new Error('Se requiere --aplicar.');
        cargarEntornoCCE_V2();
        const cn = await db.conectarDBCCE_V2();
        const m = obtenerModeloETaCCE_V2();
        if (cn.name !== BASE_CCE_V2 || m.collection.name !== 'cce_v2_especificaciones_eta') throw new Error('Base o coleccion invalida.');
        const lista = await cn.db.listCollections({ name: m.collection.name }, { nameOnly: true }).toArray();
        if (lista.length && (lista[0].type !== 'collection' || await m.exists({}))) throw new Error('Inicializacion solo para coleccion vacia.');
        if (!lista.length) await m.createCollection();
        await m.createIndexes();
        console.log('CORRECTO: cce_v2_especificaciones_eta, indices creados. Sin insertar documentos.');
    } catch (e) { console.error('INICIALIZACION ETa BLOQUEADA:', e.name, 'codigo:', typeof e.code === 'number' ? e.code : 'no disponible'); process.exitCode = 1; }
    finally { await db.cerrarDBCCE_V2().catch(() => {}); }
}
main();
