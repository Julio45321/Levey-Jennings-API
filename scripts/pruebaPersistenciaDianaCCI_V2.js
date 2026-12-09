require('dotenv').config();
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { validarEntornoCCI_V2 } = require('../config/entornoCCI_V2');
const Departamento = require('../models/departamento');
const Equipo = require('../models/equipo');
const Analito = require('../models/analito');
const Ciclo = require('../models/cicloEstadistico');
const Diana = require('../models/parametroDiana');
const { prepararCicloDianaTransaccional } = require('../services/integracionDiana.service');
const { randomBytes } = require('node:crypto');
const ids = Object.fromEntries(['departamento','equipo','analito'].map(k=>[k,new mongoose.Types.ObjectId()]));
const marca = randomBytes(6).toString('hex').toUpperCase();
const uid = `prueba-diana-${marca}`;
let total=0, exitos=0, fallos=0, limpiar=false;
const filtro = {analitoId:ids.analito};
const fecha = new Date(Date.now()+365*86400000).toISOString().slice(0,10);
const valores = (b=0)=>[100,200].map((m,i)=>({nivelControl:`Nivel ${i+1}`,minimo:m-(i+1)*10+b*(i+1),media:m+b*(i+1),maximo:m+(i+1)*10+b*(i+1),fechaCaducidad:fecha}));
const ejecutar = (loteControl,parametrosDiana=[])=>prepararCicloDianaTransaccional({analitoId:String(ids.analito),loteControl,parametrosDiana,uid});
async function prueba(nombre,fn){total++;try{await fn();exitos++;console.log('CORRECTO:',nombre);}catch(e){fallos++;console.error('ERROR:',nombre,e.name,e.code??'',e.message?.replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));throw e;}}
async function estado(){return {ciclos:await Ciclo.find(filtro).sort({numeroCiclo:1}).lean(),parametros:await Diana.find(filtro).sort({_id:1}).lean()};}
async function comprobar(n){const e=await estado();assert.equal(e.ciclos.length,n);assert.equal(e.parametros.length,n*2);assert.equal(e.ciclos.filter(c=>c.activo).length,1);for(const c of e.ciclos){const p=e.parametros.filter(p=>String(p.cicloEstadisticoId)===String(c._id));assert.equal(p.length,2);assert.equal(new Set(p.map(x=>x.nivelControl)).size,2);assert.ok(p.every(x=>x.claveEstadistica===c.claveEstadistica&&x.loteControl===c.loteControl));}return e;}
async function main(){
    if(process.argv.slice(2).join(' ')!=='--confirmar-persistencia-diana') throw new Error('Se requiere confirmacion explicita.');
    const base=validarEntornoCCI_V2();assert.equal(base,'cci_v2_integracion_test');
    assert.ok(process.env.MONGODB_URI_CCI_V2);
    try{
        await mongoose.connect(process.env.MONGODB_URI_CCI_V2,{dbName:base,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000});
        assert.equal(mongoose.connection.name,base);
        const db=mongoose.connection.db;
        const cols=await db.listCollections({}, {nameOnly:true}).toArray();
        assert.equal(cols.length,11);
        let indices=0;for(const c of cols){assert.equal(await db.collection(c.name).countDocuments({}),0);indices+=(await db.collection(c.name).indexes()).length;}assert.equal(indices,49);
        limpiar=true;
        await prueba('catalogos ficticios',async()=>{
            await Departamento.create({_id:ids.departamento,nombre:`Quimica Clinica ${marca}`,codigo:`D-${marca}`,creadoPor:uid});
            await Equipo.create({_id:ids.equipo,departamentoId:ids.departamento,nombre:'Analizador de prueba DIANA',codigo:`E-${marca}`,numeroSerie:marca,modelo:'Prueba',marca:'Ficticia',ubicacion:'Pruebas',creadoPor:uid});
            await Analito.create({_id:ids.analito,departamentoId:ids.departamento,equipoId:ids.equipo,nombre:'Glucosa',codigo:`A-${marca}`,unidadMedida:'mg/dL',nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'},{nivelControl:'Nivel 2',tipoNivel:'alto'}],medicionesPorNivel:2,versionConfiguracion:1,creadoPor:uid});
        });
        let a,b;
        await prueba('primer lote A',async()=>{a=await ejecutar('A',valores());assert.equal(a.cicloCreado,true);await comprobar(1);});
        await prueba('continuidad sin duplicados',async()=>{const r=await ejecutar('A');assert.equal(r.cicloCreado,false);assert.equal(String(r.ciclo._id),String(a.ciclo._id));await comprobar(1);});
        await prueba('cambio al lote B',async()=>{b=await ejecutar('B',valores(5));assert.equal(b.cicloCreado,true);const e=await comprobar(2);assert.equal(e.ciclos[0].activo,false);assert.equal(String(e.ciclos[1].cicloAnteriorId),String(a.ciclo._id));});
        await prueba('regreso al lote A independiente',async()=>{const r=await ejecutar('A',valores());assert.notEqual(String(r.ciclo._id),String(a.ciclo._id));assert.notEqual(r.ciclo.claveEstadistica,a.ciclo.claveEstadistica);await comprobar(3);});
        await prueba('historial conserva valores originales',async()=>{const e=await comprobar(3);for(const [r,m] of [[a,100],[b,105]]){const p=e.parametros.find(p=>String(p.cicloEstadisticoId)===String(r.ciclo._id)&&p.nivelControl==='Nivel 1');assert.equal(p.media,m);}});
        await prueba('reversion por nivel faltante',async()=>{const antes=await estado();await assert.rejects(()=>ejecutar('C',valores().slice(0,1)),/todos los niveles/i);assert.deepEqual(await estado(),antes);});
        await prueba('reversion por segundo nivel caducado',async()=>{const antes=await estado();const p=valores();p[1].fechaCaducidad='2000-01-01';await assert.rejects(()=>ejecutar('C',p),/caducado/i);assert.deepEqual(await estado(),antes);});
        await prueba('concurrencia en nuevo lote',async()=>{const r=await Promise.allSettled([ejecutar('C',valores()),ejecutar('C',valores())]);assert.equal(r.filter(x=>x.status==='fulfilled').length,1);console.log('Resultado competidor:',r.find(x=>x.status==='rejected')?.reason?.name);await comprobar(4);});
    }finally{
        try{if(limpiar&&mongoose.connection.name===base){await Diana.deleteMany({...filtro,creadoPor:uid});await Ciclo.deleteMany({...filtro,creadoPor:uid});await Analito.deleteOne({_id:ids.analito,creadoPor:uid});await Equipo.deleteOne({_id:ids.equipo,creadoPor:uid});await Departamento.deleteOne({_id:ids.departamento,creadoPor:uid});const db=mongoose.connection.db;let n=0;for(const c of await db.listCollections({}, {nameOnly:true}).toArray())n+=await db.collection(c.name).countDocuments({});console.log('Documentos finales:',n);assert.equal(n,0);}}finally{await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}
    }
}
main().catch(e=>{console.error('Prueba detenida:',e.name,e.code??'');process.exitCode=1;});
