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
const Analisis = require('../models/analisis');
const Parametro = require('../models/parametroControl');
const {crearAnalisisGrubbsAutomatico} = require('../services/grubbs.service');
const {registrarParametrosDesdeGrubbs,validarParametrosControl,activarParametrosControl} = require('../services/parametrosPropios.service');
const {obtenerParametrosVigentes} = require('../utils/parametrosControl');
const Diana = require('../models/parametroDiana');
const { prepararCicloDianaTransaccional } = require('../services/integracionDiana.service');
const { randomBytes } = require('node:crypto');
const ids = Object.fromEntries(['departamento','equipo','analito'].map(k=>[k,new mongoose.Types.ObjectId()]));
const marca = randomBytes(6).toString('hex').toUpperCase();
const uid = `prueba-propios-${marca}`;
let total=0, exitos=0, fallos=0, limpiar=false;
const filtro = {analitoId:ids.analito};
const fecha = new Date(Date.now()+365*86400000).toISOString().slice(0,10);
const valores = (b=0)=>[100,200].map((m,i)=>({nivelControl:`Nivel ${i+1}`,minimo:m-(i+1)*10+b*(i+1),media:m+b*(i+1),maximo:m+(i+1)*10+b*(i+1),fechaCaducidad:fecha}));
const ejecutar = (loteControl,parametrosDiana=[])=>prepararCicloDianaTransaccional({analitoId:String(ids.analito),loteControl,parametrosDiana,uid});
async function prueba(nombre,fn){total++;try{await fn();exitos++;console.log('CORRECTO:',nombre);}catch(e){fallos++;console.error('ERROR:',nombre,e.name,e.code??'',e.message?.replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]'));throw e;}}
async function estado(){return {ciclos:await Ciclo.find(filtro).sort({numeroCiclo:1}).lean(),parametros:await Diana.find(filtro).sort({_id:1}).lean()};}
async function comprobar(n){const e=await estado();assert.equal(e.ciclos.length,n);assert.equal(e.parametros.length,n*2);assert.equal(e.ciclos.filter(c=>c.activo).length,1);for(const c of e.ciclos){const p=e.parametros.filter(p=>String(p.cicloEstadisticoId)===String(c._id));assert.equal(p.length,2);assert.equal(new Set(p.map(x=>x.nivelControl)).size,2);assert.ok(p.every(x=>x.claveEstadistica===c.claveEstadistica&&x.loteControl===c.loteControl));}return e;}
async function main(){
    if(process.argv.slice(2).join(' ')!=='--confirmar-parametros-propios') throw new Error('Se requiere confirmacion explicita.');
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
        async function transaccion(fn){const session=await mongoose.startSession();try{return await session.withTransaction(()=>fn(session));}finally{await session.endSession();}}
        const a=await ejecutar('A',valores());
        const identidad=c=>({departamentoId:ids.departamento,analitoId:ids.analito,equipoId:ids.equipo,cicloEstadisticoId:c._id,claveEstadistica:c.claveEstadistica,versionConfiguracion:1,lote:c.loteControl,prueba:'Glucosa',equipo:'Analizador de prueba DIANA'});
        const i=identidad(a.ciclo);
        const consulta={...i,nivelControl:'Nivel 1'};
        let analisisId,parametroId;
        const media=100.000005, de=0.000005129891760425771;
        await prueba('veinte mediciones por nivel y grubbs automatico',async()=>{
            await transaccion(async session=>{
                const hoy=new Date(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())+'T12:00:00Z');
                for(let j=0;j<10;j++){
                    const dia=new Date(+hoy-(9-j)*86400000);
                    const corrida={...i,_id:new mongoose.Types.ObjectId(),fechaCorrida:dia,N:4,tipoCorrida:'inicial',medicionesPorNivel:2,niveles:[{nombre:'Nivel 1',tipo:'bajo',cantidadMediciones:2,tipoMedicion:'inicial'},{nombre:'Nivel 2',tipo:'alto',cantidadMediciones:2,tipoMedicion:'inicial'}]};
                    const mediciones=[100,100.00001,200,200.00002].map((valor,k)=>({...i,_id:new mongoose.Types.ObjectId(),corridaId:corrida._id,fecha:dia,valor,nivelControl:`Nivel ${Math.floor(k/2)+1}`,numeroMedicion:k%2+1,ordenAnalitico:k+1,tipoMedicion:'inicial'}));
                    const r=await prepararTrazabilidadDiana({corrida,mediciones,session});
                    await new Corrida({...corrida,resumenDiana:r.resumenDiana}).save({session});
                    for(const m of mediciones)await new Medicion({...m,evaluacionDiana:r.evaluaciones.find(e=>e.medicionId===String(m._id)).evaluacionDiana}).save({session});
                }
                const r=await crearAnalisisGrubbsAutomatico({...consulta,session});assert.equal(r.creado,true);assert.equal(r.estado,'completo');analisisId=r.analisisId;
            });
            assert.equal(await Medicion.countDocuments({...filtro,analisisId,estado:'valida'}),20);
        });
        await prueba('estadisticos precisos persistidos',async()=>{const x=await Analisis.findById(analisisId).lean();assert.equal(x.media,media);assert.ok(Math.abs(x.desviacionEstandar-de)<1e-15);assert.ok(Math.abs(x.coeficienteVariacion-de/media*100)<1e-15);});
        await prueba('registro candidato y reversion',async()=>{await assert.rejects(()=>transaccion(async session=>{await registrarParametrosDesdeGrubbs({analisisId,session});throw new Error('reversion intencional');}),/reversion intencional/);assert.equal(await Parametro.countDocuments(filtro),0);const r=await transaccion(session=>registrarParametrosDesdeGrubbs({analisisId,session}));assert.equal(r.creado,true);assert.equal(r.version,1);parametroId=r.parametroId;});
        await prueba('registro idempotente',async()=>{const r=await transaccion(session=>registrarParametrosDesdeGrubbs({analisisId,session}));assert.equal(r.creado,false);assert.equal(String(r.parametroId),String(parametroId));});
        await prueba('validacion y activacion',async()=>{await transaccion(async session=>{const p=await validarParametrosControl({parametroId,responsable:uid,session});assert.equal(p.estado,'validado');const r=await activarParametrosControl({parametroId,responsable:uid,session});assert.equal(r.vinculacionRealizada,true);});});
        await prueba('recuperacion y trazabilidad',async()=>{const p=await obtenerParametrosVigentes(consulta);assert.equal(String(p.parametroId),String(parametroId));assert.equal(p.media,media);assert.ok(Math.abs(p.desviacionEstandar-de)<1e-15);const x=await Analisis.findById(analisisId).lean();assert.equal(String(x.parametrosUtilizados.parametroId),String(parametroId));assert.equal(x.parametrosUtilizados.activadoPor,uid);});
        await prueba('aislamiento nivel y cambio de lote',async()=>{await assert.rejects(()=>obtenerParametrosVigentes({...consulta,nivelControl:'Nivel 2'}),e=>e.codigo==='PARAMETROS_NO_ACTIVOS');const antes=await Parametro.findById(parametroId).lean();const diana=await Diana.find({cicloEstadisticoId:a.ciclo._id}).sort({_id:1}).lean();const b=await ejecutar('B',valores(5));await assert.rejects(()=>obtenerParametrosVigentes({...identidad(b.ciclo),nivelControl:'Nivel 1'}),e=>e.codigo==='PARAMETROS_NO_ACTIVOS');assert.deepEqual(await Parametro.findById(parametroId).lean(),antes);assert.deepEqual(await Diana.find({cicloEstadisticoId:a.ciclo._id}).sort({_id:1}).lean(),diana);});

    }finally{
        try{if(limpiar&&mongoose.connection.name===base){await Parametro.deleteMany(filtro);await Analisis.deleteMany(filtro);await Medicion.deleteMany(filtro);await Corrida.deleteMany(filtro);await Diana.deleteMany({...filtro,creadoPor:uid});await Ciclo.deleteMany({...filtro,creadoPor:uid});await Analito.deleteOne({_id:ids.analito,creadoPor:uid});await Equipo.deleteOne({_id:ids.equipo,creadoPor:uid});await Departamento.deleteOne({_id:ids.departamento,creadoPor:uid});const db=mongoose.connection.db;let n=0;for(const c of await db.listCollections({}, {nameOnly:true}).toArray())n+=await db.collection(c.name).countDocuments({});console.log('Documentos finales:',n);assert.equal(n,0);}}finally{await mongoose.disconnect();console.log('Conexion cerrada:',mongoose.connection.readyState===0);console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});}
    }
}
main().catch(e=>{console.error('Prueba detenida:',e.name,e.code??'');process.exitCode=1;});
