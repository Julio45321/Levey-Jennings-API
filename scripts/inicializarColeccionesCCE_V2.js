'use strict';
// Sin parametros: diagnostico de solo lectura. --aplicar: crea exclusivamente colecciones e indices CCE V2.
const { BASE_CCE_V2, cargarEntornoCCE_V2 } = require('../config/entornoCCE_V2');
const esperadas = new Set([
    'cce_v2_procedimientos', 'cce_v2_proveedores', 'cce_v2_programas', 'cce_v2_rondas',
    'cce_v2_muestras', 'cce_v2_resultados', 'cce_v2_auditoria', 'cce_v2_informes',
    'cce_v2_evaluaciones', 'cce_v2_estrategias', 'cce_v2_acciones_correctivas'
]);
async function main() {
    let db;
    try {
        const args = process.argv.slice(2);
        if (args.length && (args.length !== 1 || args[0] !== '--aplicar')) throw new Error('Argumentos no permitidos.');
        const aplicar = args.length === 1;
        cargarEntornoCCE_V2();
        db = require('../config/databaseCCE_V2');
        const cn = await db.conectarDBCCE_V2();
        if (cn.name !== BASE_CCE_V2) throw new Error('Base no permitida.');
        const modelos = Object.values(require('../models/cceV2/registroCompleto').obtenerModelosCompletosCCE_V2());
        const nombres = new Set(modelos.map(m => m.collection.name));
        if (nombres.size !== esperadas.size || modelos.length !== esperadas.size || [...nombres].some(n => !esperadas.has(n))) throw new Error('Lista de colecciones incompatible.');
        const existentes = new Map((await cn.db.listCollections({}, { nameOnly: true }).toArray()).map(c => [c.name, c.type]));
        // Inicializacion exclusiva de una base de prueba nueva. No tocar colecciones con documentos ni vistas.
        for (const n of nombres) {
            if (existentes.has(n)) {
                if (existentes.get(n) !== 'collection') throw new Error('Coleccion incompatible.');
                if (await cn.db.collection(n).findOne({}, { projection: { _id: 1 } })) throw new Error('Existen documentos; inicializacion bloqueada.');
            }
        }
        console.log('BASE VERIFICADA:', cn.name);
        console.log('MODO:', aplicar ? 'CREACION EXPLICITA' : 'DIAGNOSTICO SOLO LECTURA');
        for (const m of modelos) {
            const n = m.collection.name;
            if (aplicar) {
                if (!existentes.has(n)) await m.createCollection();
                // No usar syncIndexes: nunca eliminar indices ni colecciones.
                await m.createIndexes();
                console.log('CORRECTO:', n, '- indices declarados:', m.schema.indexes().length);
            } else console.log('PREVISTA:', n, '-', existentes.has(n) ? 'existente y vacia' : 'pendiente de crear');
        }
        console.log(aplicar ? 'INICIALIZACION COMPLETADA. Sin insertar documentos.' : 'DIAGNOSTICO APROBADO. Sin cambios en MongoDB.');
    } catch (err) {
        console.error('INICIALIZACION NO COMPLETADA:', err.name, 'codigo:', typeof err.code === 'number' ? err.code : 'no disponible');
        process.exitCode = 1;
    } finally { if (db) await db.cerrarDBCCE_V2().catch(() => {}); }
}
main();
