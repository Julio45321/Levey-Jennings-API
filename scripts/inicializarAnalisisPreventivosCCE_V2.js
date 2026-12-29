'use strict';
// Diagnóstico predeterminado sin escrituras; --aplicar crea solo colección e índices nuevos.
const {cargarEntornoCCE_V2}=require('../config/entornoCCE_V2'),db=require('../config/databaseCCE_V2');
const {obtenerModeloAnalisisPreventivo,estadoEstructura,COLECCION}=require('../models/cceV2/analisisPreventivo');
(async()=>{
    const args=process.argv.slice(2);
    if(args.length&&args.join(' ')!=='--aplicar')throw Error('Usa sin argumentos o --aplicar.');
    cargarEntornoCCE_V2();const cn=await db.conectarDBCCE_V2();
    if(cn.name!=='cce_v2_integracion_test')throw Error('Destino inválido.');
    const m=obtenerModeloAnalisisPreventivo(),e=await estadoEstructura(cn,m);
    console.log('BASE CCE DE PRUEBAS CONFIRMADA:',cn.name);
    console.log('COLECCIÓN:',COLECCION,'·',e.existe?'existente':'pendiente de crear','· índices pendientes:',e.faltan.length);
    if(!args.length){console.log('DIAGNÓSTICO APROBADO. Sin escrituras.');return;}
    if(e.listo){console.log('ESTRUCTURA YA DISPONIBLE. Sin cambios.');return;}
    if(e.existe&&await m.collection.findOne({},{projection:{_id:1}}))throw Error('Colección con documentos y estructura incompleta. No se modifica.');
    if(!e.existe)await m.createCollection();
    await m.createIndexes();
    if(!(await estadoEstructura(cn,m)).listo)throw Error('Estructura no verificada.');
    console.log('ESTRUCTURA ANÁLISIS PREVENTIVOS APROBADA. Solo colección e índices CCE de pruebas; sin insertar documentos.');
})().catch(e=>{console.error('ESTRUCTURA DETENIDA:',e.name,e.esErrorCCE?e.message:'Verifica entorno y permisos de la base de pruebas.');process.exitCode=1;}).finally(()=>db.cerrarDBCCE_V2().catch(()=>{}));
