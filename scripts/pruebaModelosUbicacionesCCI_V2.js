require('dotenv').config();
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { randomBytes } = require('node:crypto');
const { validarEntornoCCI_V2 } = require('../config/entornoCCI_V2');
const Ubicacion = require('../models/ubicacion');
const Departamento = require('../models/departamento');
const marca = randomBytes(8).toString('hex');
const uid = `prueba-ubicaciones-${marca}`;
const ids = Array.from({length: 6}, () => new mongoose.Types.ObjectId());
let total=0, exitos=0, fallos=0, limpiar=false;
async function prueba(nombre, fn) {
    total++;
    try { await fn(); exitos++; console.log('CORRECTO:', nombre); }
    catch (e) { fallos++; console.error('ERROR:', nombre, e.name, e.code || '', Object.entries(e.errors || {}).map(([campo, error])=>({campo,nombre:error.name,tipo:error.kind}))); throw e; }
}
async function main() {
    assert.equal(process.argv.slice(2).join(' '), '--confirmar-prueba-ubicaciones');
    const base = validarEntornoCCI_V2();
    assert.equal(base, 'cci_v2_integracion_test');
    assert.ok(process.env.MONGODB_URI_CCI_V2);
    try {
        await mongoose.connect(process.env.MONGODB_URI_CCI_V2, {dbName:base, autoCreate:false, autoIndex:false, serverSelectionTimeoutMS:15000});
        assert.equal(mongoose.connection.name, base);
        const db = mongoose.connection.db;
        const cols = await db.listCollections({}, {nameOnly:true}).toArray();
        assert.equal(cols.length,12);
        for (const c of cols) assert.equal(await db.collection(c.name).countDocuments({}),0);
        limpiar=true;
        const u = (i,nombre) => Ubicacion.create({_id:ids[i],nombre,creadoPor:uid});
        const d = (i,ubicacionId,nombre,codigo) => Departamento.create({_id:ids[i],ubicacionId,nombre,codigo,creadoPor:uid});
        await prueba('indices fisicos correctos',async()=>{
            const ui=await Ubicacion.collection.indexes();
            const di=await Departamento.collection.indexes();
            assert.ok(ui.some(i=>i.name==='cci_v2_ubicacion_nombre_unico' && i.unique && i.collation?.strength===2));
            const ix=di.find(i=>i.name==='cci_v2_departamento_nombre_ubicacion_unico');
            assert.deepEqual(ix.key,{ubicacionId:1,nombre:1}); assert.equal(ix.unique,true); assert.equal(ix.collation.strength,2);
            assert.ok(!di.some(i=>i.name==='nombre_1'));
        });
        await prueba('dos ubicaciones persistidas',async()=>{await u(0,'Laboratorio A'); await u(1,'Laboratorio B'); assert.equal(await Ubicacion.countDocuments({creadoPor:uid}),2);});
        await prueba('ubicacion duplicada rechazada sin distinguir mayusculas',async()=>{await assert.rejects(()=>u(4,'laboratorio a'),e=>e.code===11000);});
        await prueba('mismo departamento en ubicaciones distintas',async()=>{await d(2,ids[0],'Quimica Clinica',`A-${marca}`); await d(3,ids[1],'Quimica Clinica',`B-${marca}`); assert.equal(await Departamento.countDocuments({creadoPor:uid}),2);});
        await prueba('departamento duplicado en misma ubicacion rechazado',async()=>{await assert.rejects(()=>d(4,ids[0],'quimica clinica',`C-${marca}`),e=>e.code===11000);});
        await prueba('codigo global duplicado rechazado',async()=>{await assert.rejects(()=>d(5,ids[1],'Hematologia',`A-${marca}`),e=>e.code===11000);});
        await prueba('relacion inmutable y recuperable',async()=>{const doc=await Departamento.findById(ids[2]); await assert.rejects(async()=>{doc.ubicacionId=ids[1]; await doc.save();}, e=>e.name==='ValidationError' && e.errors?.ubicacionId?.name==='StrictModeError' && e.errors.ubicacionId.path==='ubicacionId'); const actual=await Departamento.findById(ids[2]).populate('ubicacionId'); assert.equal(String(actual.ubicacionId._id),String(ids[0])); assert.equal(actual.ubicacionId.nombre,'Laboratorio A');});
    } finally {
        try {
            if(limpiar && mongoose.connection.name===base){
                await Departamento.deleteMany({_id:{$in:ids},creadoPor:uid});
                await Ubicacion.deleteMany({_id:{$in:ids},creadoPor:uid});
                let n=0; for(const c of await mongoose.connection.db.listCollections({}, {nameOnly:true}).toArray()) n+=await mongoose.connection.db.collection(c.name).countDocuments({});
                console.log('Documentos finales:',n); assert.equal(n,0);
            }
        } finally {await mongoose.disconnect(); console.log('Conexion cerrada:',mongoose.connection.readyState===0); console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}
    }
}
main().catch(e=>{console.error('Prueba detenida:',e.name,e.code||'');process.exitCode=1;});
