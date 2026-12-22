'use strict';
const assert=require('node:assert/strict');
const {cargarEntornoCCE_V2,BASE_CCE_V2}=require('../config/entornoCCE_V2');
const db=require('../config/databaseCCE_V2');
const {obtenerModelosCompletosCCE_V2}=require('../models/cceV2/registroCompleto');
const nombre='evaluacion_resultado_version_unica', clave={resultadoId:1,version:1};
const coincide=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
async function main(){
    try{
        const args=process.argv.slice(2);assert.ok(args.length===0||(args.length===1&&args[0]==='--aplicar'),'Argumento no permitido.');
        cargarEntornoCCE_V2();
        const cn=await db.conectarDBCCE_V2(),E=obtenerModelosCompletosCCE_V2().EvaluacionCCE_V2;
        assert.equal(cn.name,BASE_CCE_V2);assert.equal(E.collection.name,'cce_v2_evaluaciones');
        assert.ok(E.schema.indexes().some(([k,o])=>coincide(k,clave)&&o.unique&&o.name===nombre));
        const lista=await cn.db.listCollections({name:E.collection.name}).toArray();
        assert.equal(lista.length,1);assert.equal(lista[0].type,'collection');
        const indices=await E.collection.indexes();
        for(const k of [{procedimientoId:1,createdAt:-1},{resultadoId:1,createdAt:-1}])assert.ok(indices.some(i=>coincide(i.key,k)),'Falta indice previo.');
        const documentos=await E.countDocuments({});
        console.log('BASE VERIFICADA:',cn.name,'| evaluaciones:',documentos);
        const encontrados=indices.filter(i=>i.name===nombre||coincide(i.key,clave));
        if(encontrados.length){
            assert.equal(encontrados.length,1);const i=encontrados[0];
            assert.ok(i.name===nombre&&coincide(i.key,clave)&&i.unique===true&&!i.sparse&&!i.partialFilterExpression,'Indice incompatible.');
            console.log('CORRECTO: indice unico de version existente. Sin cambios.');return;
        }
        assert.equal(documentos,0,'Hay documentos; no modificar el esquema automaticamente.');
        if(!args.length){console.log('DIAGNOSTICO APROBADO: indice pendiente. Sin escrituras.');return;}
        await E.collection.createIndex(clave,{unique:true,name:nombre});
        assert.ok((await E.collection.indexes()).some(i=>i.name===nombre&&i.unique===true&&coincide(i.key,clave)));
        console.log('CORRECTO: indice de versiones creado. Sin insertar ni eliminar documentos. CCI sin cambios.');
    }catch(e){console.error('INDICE DE EVALUACIONES BLOQUEADO:',e.name,e.code||'');process.exitCode=1;}
    finally{await db.cerrarDBCCE_V2().catch(()=>{});}
}
main();
