'use strict';
// Diagnostico estructural de solo lectura. Acepta base no vacia; nunca ejecuta sembrado ni limpieza.
const assert=require('node:assert/strict'),mongoose=require('mongoose');
const {cargarEntornoCCE_V2,BASE_CCE_V2}=require('../config/entornoCCE_V2');
const db=require('../config/databaseCCE_V2');
const {obtenerModelosCompletosCCE_V2}=require('../models/cceV2/registroCompleto');
const {obtenerModeloETaCCE_V2}=require('../models/cceV2/especificacionETa');
const esperadas = [
    'cce_v2_procedimientos', 'cce_v2_proveedores', 'cce_v2_programas', 'cce_v2_rondas', 'cce_v2_muestras',
    'cce_v2_resultados', 'cce_v2_auditoria', 'cce_v2_informes', 'cce_v2_evaluaciones',
    'cce_v2_estrategias', 'cce_v2_acciones_correctivas', 'cce_v2_especificaciones_eta'
];
async function verificar(cn, modelos) {
    assert.equal(cn.name, BASE_CCE_V2);
    assert.equal(mongoose.connection.readyState, 0, 'La conexion predeterminada no debe estar abierta.');
    assert.equal(Object.keys(mongoose.connection.models).length, 0, 'Modelos globales inesperados.');
    const colecciones = new Map((await cn.db.listCollections({}, { nameOnly: true }).toArray()).map(x => [x.name, x.type]));
    const ms = Object.values(modelos);
    assert.equal(ms.length, 12);
    assert.deepEqual(ms.map(m => m.collection.name).sort(), [...esperadas].sort());
    let suma = 0, documentos = 0;
    for (const m of ms) {
        const n = m.collection.name;
        assert.equal(colecciones.get(n), 'collection', 'Falta coleccion: ' + n);
        assert.equal(m.schema.options.autoCreate, false);
        assert.equal(m.schema.options.autoIndex, false);
        assert.equal(m.schema.options.strict, 'throw');
        const indices = await m.collection.indexes();
        for (const [k, opt] of m.schema.indexes()) {
            assert.ok(indices.some(i => JSON.stringify(i.key) === JSON.stringify(k) &&
                !!i.unique === !!opt.unique && (!opt.name || i.name === opt.name) &&
                (!opt.partialFilterExpression || JSON.stringify(i.partialFilterExpression) === JSON.stringify(opt.partialFilterExpression)) &&
                (!opt.collation || (i.collation?.locale === opt.collation.locale && i.collation?.strength === opt.collation.strength))), 'Indice incompatible en ' + n + ': ' + JSON.stringify(k));
            suma++;
        }
        const cuenta = await m.countDocuments({});
        documentos += cuenta;
        console.log('VERIFICADA:', n, '| indices declarados:', m.schema.indexes().length, '| documentos:', cuenta);
    }
    assert.equal(suma,22,'Se esperan 22 indices declarados.');
    console.log('ESTRUCTURA APROBADA:', ms.length, 'colecciones,', suma, 'indices declarados,', documentos, 'documentos.');
    return documentos;
}

async function main(){
 assert.equal(process.argv.length,2,'No se admiten argumentos.');
 try{
   cargarEntornoCCE_V2();const cn=await db.conectarDBCCE_V2();
   await verificar(cn,{...obtenerModelosCompletosCCE_V2(),EspecificacionETaCCE_V2:obtenerModeloETaCCE_V2()});
   console.log('DIAGNOSTICO ESTRUCTURAL BLOQUE 5 APROBADO. Se conservaron los documentos existentes. Sin escrituras.');
 }finally{await db.cerrarDBCCE_V2().catch(()=>{});}
}
main().catch(e=>{console.error('DIAGNOSTICO ESTRUCTURAL B5 NO COMPLETADO:',e.name,e.name==='AssertionError'?e.message:e.code||'Error controlado');process.exitCode=1;});
