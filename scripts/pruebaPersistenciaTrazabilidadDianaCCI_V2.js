require('dotenv').config();
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { validarEntornoCCI_V2 } = require('../config/entornoCCI_V2');
const Departamento = require('../models/departamento');
const Equipo = require('../models/equipo');
const Analito = require('../models/analito');
const Ciclo = require('../models/cicloEstadistico');
const Medicion = require('../models/medicion');
const Corrida = require('../models/corridaControl');
const { prepararTrazabilidadDiana } = require('../services/trazabilidadDiana.service');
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
    if(process.argv.slice(2).join(' ')!=='--confirmar-trazabilidad-diana') throw new Error('Se requiere confirmacion explicita.');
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
        let a,b,guardado;
        async function registrar(ciclo, fallar=false){
            const session=await mongoose.startSession();
            try{return await session.withTransaction(async()=>{
                const c=ciclo.ciclo;
                const identidad={departamentoId:ids.departamento,analitoId:ids.analito,equipoId:ids.equipo,cicloEstadisticoId:c._id,claveEstadistica:c.claveEstadistica,versionConfiguracion:1,lote:c.loteControl,prueba:'Glucosa',equipo:'Analizador de prueba DIANA'};
                const dia=new Date(new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())+"T12:00:00Z");
                const corrida={...identidad,_id:new mongoose.Types.ObjectId(),fechaCorrida:dia,N:4,tipoCorrida:'inicial',medicionesPorNivel:2,niveles:[{nombre:'Nivel 1',tipo:'bajo',cantidadMediciones:2,tipoMedicion:'inicial'},{nombre:'Nivel 2',tipo:'alto',cantidadMediciones:2,tipoMedicion:'inicial'}]};
                const mediciones=[89,112,200,220].map((valor,i)=>({...identidad,_id:new mongoose.Types.ObjectId(),corridaId:corrida._id,fecha:dia,valor,nivelControl:`Nivel ${Math.floor(i/2)+1}`,numeroMedicion:i%2+1,ordenAnalitico:i+1,tipoMedicion:'inicial'}));
                const r=await prepararTrazabilidadDiana({corrida,mediciones,session});
                await new Corrida({...corrida,resumenDiana:r.resumenDiana}).save({session});
                for(const m of mediciones){const e=r.evaluaciones.find(e=>e.medicionId===String(m._id));assert.ok(e);await new Medicion({...m,evaluacionDiana:e.evaluacionDiana}).save({session});}
                if(fallar)throw new Error('reversion intencional');
                return corrida._id;
            });}finally{await session.endSession();}
        }
        async function recuperar(id){return {corrida:await Corrida.findById(id).lean(),mediciones:await Medicion.find({corridaId:id}).sort({ordenAnalitico:1}).lean()};}
        await prueba('crear ciclo A',async()=>{a=await ejecutar('A',valores());assert.equal(a.cicloCreado,true);});
        await prueba('persistencia atomica de corrida y mediciones',async()=>{guardado=await registrar(a);assert.equal(await Corrida.countDocuments(filtro),1);assert.equal(await Medicion.countDocuments(filtro),4);});
        let original;
        await prueba('recuperacion y coherencia de resumen',async()=>{original=await recuperar(guardado);const r=original.corrida.resumenDiana;assert.equal(r.totalMediciones,4);assert.equal(r.dentroRango,2);assert.equal(r.debajoRango,1);assert.equal(r.encimaRango,1);assert.equal(r.estado,'fuera_rango');assert.deepEqual(original.mediciones.map(m=>m.evaluacionDiana.estado),['debajo_rango','encima_rango','dentro_rango','dentro_rango']);assert.ok(original.mediciones.every(m=>m.estado==='valida'&&m.evaluacionDiana.valor===m.valor));});
        await prueba('parametros originales y version',async()=>{for(const m of original.mediciones){const d=m.evaluacionDiana;const p=await Diana.findById(d.parametroDianaId).lean();assert.ok(p);for(const k of ['minimo','media','maximo','version','claveEstadistica','nivelControl','loteControl','unidadMedida'])assert.equal(d[k],p[k]);assert.equal(String(d.cicloEstadisticoId),String(p.cicloEstadisticoId));assert.equal(+d.fechaCaducidad,+p.fechaCaducidad);}});
        await prueba('cambio de lote conserva historial',async()=>{b=await ejecutar('B',valores(5));assert.equal(b.cicloCreado,true);assert.deepEqual(await recuperar(guardado),original);});
        await prueba('reversion de corrida y mediciones',async()=>{await assert.rejects(()=>registrar(b,true),/reversion intencional/);assert.equal(await Corrida.countDocuments(filtro),1);assert.equal(await Medicion.countDocuments(filtro),4);assert.deepEqual(await recuperar(guardado),original);});

    }finally{
        try{if(limpiar&&mongoose.connection.name===base){await Medicion.deleteMany(filtro);await Corrida.deleteMany(filtro);await Diana.deleteMany({...filtro,creadoPor:uid});await Ciclo.deleteMany({...filtro,creadoPor:uid});await Analito.deleteOne({_id:ids.analito,creadoPor:uid});await Equipo.deleteOne({_id:ids.equipo,creadoPor:uid});await Departamento.deleteOne({_id:ids.departamento,creadoPor:uid});const db=mongoose.connection.db;let n=0;for(const c of await db.listCollections({}, {nameOnly:true}).toArray())n+=await db.collection(c.name).countDocuments({});console.log('Documentos finales:',n);assert.equal(n,0);}}finally{await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}
    }
}
main().catch(e=>{console.error('Prueba detenida:',e.name,e.code??'');process.exitCode=1;});
