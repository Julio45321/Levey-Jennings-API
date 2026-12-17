require('dotenv').config();
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { randomBytes } = require('node:crypto');
const { validarEntornoCCI_V2 } = require('../config/entornoCCI_V2');

const Ubicacion = require('../models/ubicacion');
const Departamento = require('../models/departamento');
const Equipo = require('../models/equipo');
const Analito = require('../models/analito');
const Reactivo = require('../models/reactivo');
const Jornada = require('../models/registroDiario');
const Ciclo = require('../models/cicloEstadistico');
const Evento = require('../models/eventoMaterial');
const Diana = require('../models/parametroDiana');
const Corrida = require('../models/corridaControl');
const Medicion = require('../models/medicion');
const Analisis = require('../models/analisis');
const Parametro = require('../models/parametroControl');

const fechas = require('../utils/fechasLaboratorio');
const fechaOriginal = fechas.obtenerFechaLaboratorio;
const hoy = fechaOriginal();
let fechaSimulada = hoy;
fechas.obtenerFechaLaboratorio = fecha => fecha === undefined ? fechaSimulada : fechaOriginal(fecha);

const { finalizarMaterial } = require('../services/finalizacionMateriales.service');
const { abrirRegistroDiario, cerrarRegistroDiario } = require('../services/registrosDiarios.service');
const { registrarCapturaTransaccional: capturar } = require('../services/capturaRegistroDiario.service');

const ids = Object.fromEntries(['ubicacion','departamento','equipo','analito','reactivo'].map(k => [k,new mongoose.Types.ObjectId()]));
const marca = randomBytes(6).toString('hex').toUpperCase();
const uid = 'prueba-m34-' + marca;
const filtro = {departamentoId:ids.departamento,analitoId:ids.analito,equipoId:ids.equipo};
const nombres = ['Nivel 1','Nivel 2','Nivel 3'];
const cantidades = [2,1,1];
const cambios = ['control','calibrador','reactivo'];
const fechaDia = d => new Date(Date.parse(hoy+'T12:00:00Z')+(d-20)*86400000).toISOString().slice(0,10);
const caducidad = new Date(Date.now()+365*86400000).toISOString().slice(0,10);
const ref = {referencia:'REF-PRUEBA',fechaCaducidad:caducidad};
const materiales = nombres.map((nivelControl,i) => ({
    control:{...ref,lote:'CONTROL-'+(i+1),nivelControl,minimo:(i+1)*90,media:(i+1)*100,maximo:(i+1)*110},
    calibrador:{...ref,lote:'CAL-'+(i+1),valorAsignado:(i+1)*100},
    reactivo:{...ref,lote:'REACT-'+(i+1)}
}));
const historial = new Map();
const parametros = new Map();
const ciclosNuevos = new Map();
let jornada, total = 0, exitos = 0, fallos = 0, limpiar = false;
const errSeguro = e => String(e.message).replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]');

async function prueba(nombre, fn) {
    total++;
    try { await fn(); exitos++; console.log('CORRECTO:',nombre); }
    catch (e) { fallos++; console.error('ERROR:',nombre,e.name,errSeguro(e)); throw e; }
}

async function abrir(d) {
    fechaSimulada = fechaDia(d);
    jornada = await abrirRegistroDiario(String(ids.departamento),uid);
    assert.equal(jornada.analitos.length,1);
    assert.equal(jornada.totalRegistrados,0);
}

function etapas(d) {
    return nombres.map((_,i) => d<20 || (d>=24+i && d<44+i) ? 'inicial' : 'seguimiento');
}

function solicitud(d) {
    const tipos = etapas(d);
    const delta = [-1,0,1,0,1,-1,0,1,-1,0];
    return {
        registroDiarioId:String(jornada._id),
        analitoId:String(ids.analito),
        controles:nombres.map((nivelControl,i)=>({nivelControl,cantidadMediciones:cantidades[i],loteControl:materiales[i].control.lote})),
        materialesPorNivel:structuredClone(materiales),
        mediciones:nombres.flatMap((nivelControl,i)=>{
            let valores;
            if(tipos[i]==='seguimiento'){
                const p=parametros.get(nivelControl);
                assert.ok(p,'parametro faltante '+nivelControl);
                const v=p.media+1.5*p.desviacionEstandar;
                valores=Array(cantidades[i]).fill(v);
            } else {
                const nuevo=d>=24+i;
                const indice=nuevo?d-24-i:d;
                const centro=(i+1)*100+(nuevo?5:0)+delta[indice%10];
                valores=cantidades[i]===2?[centro-1,centro+1]:[centro];
            }
            return valores.map((valor,j)=>({nivelControl,numeroMedicion:j+1,valor}));
        })
    };
}

function combinada(c,regla){
    return (c.evaluacionWestgard?.alertas??[]).some(a=>a.origen==='combinado'&&a.regla===regla);
}
function sinWestgard(c){
    const w=c.evaluacionWestgard;
    assert.equal(w?.fechaEvaluacion??null,null);
    assert.equal(w?.medicionesEvaluadas?.length??0,0);
    assert.equal(w?.alertas?.length??0,0);
    assert.equal(c.evaluacionWestgardInicial??null,null);
}
async function estado(){
    const r={jornada:await Jornada.findById(jornada._id).lean()};
    for(const m of [Ciclo,Evento,Diana,Corrida,Medicion,Analisis,Parametro]){
        r[m.modelName]=await m.find(filtro).sort({_id:1}).lean();
    }
    return r;
}

async function capturarDia(d){
    const esperado=etapas(d);
    const datos=solicitud(d);
    const r=await capturar({datos,uid});
    const c=await Corrida.findById(r.corridaId).lean();
    assert.ok(c);
    assert.equal(c.N,4);
    assert.deepEqual(c.niveles.map(n=>n.cantidadMediciones),cantidades);
    assert.deepEqual(c.niveles.map(n=>n.tipoMedicion),esperado);
    const seguimientos=nombres.filter((_,i)=>esperado[i]==='seguimiento');
    assert.equal(c.tipoCorrida,seguimientos.length===0?'inicial':seguimientos.length===3?'seguimiento':'mixta');
    const ms=await Medicion.find({...filtro,corridaId:c._id}).lean();
    assert.equal(ms.length,4);
    for(const m of ms){
        const control=c.controles.find(n=>n.nivelControl===m.nivelControl);
        assert.equal(String(m.cicloEstadisticoId),String(control.cicloEstadisticoId));
        assert.equal(m.claveEstadistica,control.claveEstadistica);
        assert.equal(m.tipoMedicion,esperado[nombres.indexOf(m.nivelControl)]);
        if(m.tipoMedicion==='inicial'){
            assert.equal(m.parametrosUtilizados??null,null);
            assert.equal(m.zScore??null,null);
            assert.equal(m.fechaEvaluacion??null,null);
        } else {
            const p=parametros.get(m.nivelControl);
            assert.equal(String(m.parametrosUtilizados.parametroId),String(p._id));
            assert.equal(m.parametrosUtilizados.media,p.media);
            assert.equal(m.parametrosUtilizados.desviacionEstandar,p.desviacionEstandar);
            assert.equal(String(m.cicloEstadisticoId),String(p.cicloEstadisticoId));
            assert.ok(Math.abs(m.zScore-1.5)<1e-6);
        }
    }
    if(seguimientos.length){
        const w=c.evaluacionWestgard;
        assert.ok(w.fechaEvaluacion);
        assert.equal(c.evaluacionWestgardInicial??null,null);
        assert.deepEqual(w.parametrosUtilizados.map(p=>p.nivelControl).sort(),seguimientos);
        const evidencia=w.medicionesEvaluadas;
        const actuales=ms.filter(m=>m.tipoMedicion==='seguimiento').map(m=>String(m._id)).sort();
        assert.deepEqual(evidencia.filter(m=>m.esCorridaActual).map(m=>String(m.medicionId)).sort(),actuales);
        assert.equal(new Set(evidencia.map(m=>String(m.medicionId))).size,evidencia.length);
        const docs=await Medicion.find({...filtro,_id:{$in:evidencia.map(m=>m.medicionId)}}).lean();
        assert.equal(docs.length,evidencia.length);
        for(const m of docs){
            const p=parametros.get(m.nivelControl);
            assert.ok(seguimientos.includes(m.nivelControl));
            assert.equal(m.tipoMedicion,'seguimiento');
            assert.equal(String(m.cicloEstadisticoId),String(p.cicloEstadisticoId));
            assert.equal(String(m.parametrosUtilizados.parametroId),String(p._id));
            const e=evidencia.find(x=>String(x.medicionId)===String(m._id));
            assert.equal(String(e.parametroId),String(p._id));
        }
    } else sinWestgard(c);
    historial.set(d,c);
    await cerrarRegistroDiario(String(jornada._id),uid);
    return c;
}

async function parametroCompleto(nivel,ciclo,cantidad,mediaEsperada){
    const ps=await Parametro.find({...filtro,nivelControl:nivel,cicloEstadisticoId:ciclo._id,activo:true}).lean();
    assert.equal(ps.length,1);
    const p=ps[0];
    const a=await Analisis.findById(p.analisisOrigenId).lean();
    assert.ok(a);
    assert.equal(a.estado,'completo');
    assert.equal(a.medicionesRequeridas,cantidad);
    assert.equal(a.totalMedicionesValidas,cantidad);
    assert.equal(p.media,a.media);
    assert.equal(p.desviacionEstandar,a.desviacionEstandar);
    assert.ok(Math.abs(p.media-mediaEsperada)<0.001);
    assert.ok(p.desviacionEstandar>0);
    assert.equal(String(a.cicloEstadisticoId),String(ciclo._id));
    return p;
}

async function main(){
    assert.equal(process.argv.slice(2).join(' '),'--confirmar-m34','Se requiere confirmacion explicita.');
    const base=validarEntornoCCI_V2();
    assert.equal(base,'cci_v2_integracion_test');
    assert.ok(process.env.MONGODB_URI_CCI_V2);
    try{
        await mongoose.connect(process.env.MONGODB_URI_CCI_V2,{dbName:base,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000});
        assert.equal(mongoose.connection.name,base);
        limpiar=true;
        console.log('Identificador de prueba:',marca);
        await prueba('catalogos ficticios aislados de tres niveles',async()=>{
            await Ubicacion.create({_id:ids.ubicacion,nombre:'Prueba M34 '+marca,creadoPor:uid});
            await Departamento.create({_id:ids.departamento,ubicacionId:ids.ubicacion,nombre:'Quimica M34 '+marca,codigo:'M34-'+marca,creadoPor:uid});
            await Equipo.create({_id:ids.equipo,departamentoId:ids.departamento,nombre:'Analizador ficticio',codigo:'E-'+marca,numeroSerie:marca,modelo:'Prueba',marca:'Ficticia',ubicacion:'Pruebas',creadoPor:uid});
            await Analito.create({_id:ids.analito,departamentoId:ids.departamento,equipoId:ids.equipo,nombre:'Glucosa ficticia M34',codigo:'A-'+marca,unidadMedida:'mg/dL',nivelesControl:nombres.map((nivelControl,i)=>({nivelControl,tipoNivel:['bajo','normal','alto'][i]})),medicionesPorNivel:2,versionConfiguracion:1,creadoPor:uid});
            await Reactivo.create({_id:ids.reactivo,analitoId:ids.analito,nombre:'Reactivo ficticio',codigoReactivo:'R-'+marca,fechaCaducidad:new Date(caducidad+'T12:00:00Z'),activo:true,fechaActivacion:new Date(),creadoPor:uid});
        });
        await prueba('veinte dias iniciales con 40, 20 y 20 mediciones',async()=>{
            for(let d=0;d<20;d++){
                await abrir(d);await capturarDia(d);
                if(d%5===4) console.log('  dias iniciales:',d+1,'/ 20');
            }
            assert.equal(await Medicion.countDocuments(filtro),80);
            assert.equal(await Corrida.countDocuments(filtro),20);
            assert.equal(await Analisis.countDocuments(filtro),3);
        });
        const originales=await Ciclo.find({...filtro,activo:true}).sort({nivelControl:1}).lean();
        await prueba('parametros iniciales automaticos e independientes',async()=>{
            assert.equal(originales.length,3);
            for(let i=0;i<3;i++){
                assert.equal(originales[i].nivelControl,nombres[i]);
                parametros.set(nombres[i],await parametroCompleto(nombres[i],originales[i],20*cantidades[i],100*(i+1)));
            }
            assert.equal(await Parametro.countDocuments(filtro),3);
        });
        const parametrosOriginales=await Parametro.find(filtro).sort({_id:1}).lean();
        await prueba('primera corrida de seguimiento multinivel',async()=>{
            await abrir(20);const c=await capturarDia(20);
            assert.equal(c.evaluacionWestgard.medicionesEvaluadas.length,4);
            assert.ok(!combinada(c,'12x'));
        });
        for(let i=0;i<3;i++) await prueba('continuidad westgard tras vial de '+cambios[i],async()=>{
            const d=21+i;
            await abrir(d);
            const antes=await Ciclo.find({...filtro,activo:true}).sort({_id:1}).lean();
            const e=await finalizarMaterial({jornadaId:String(jornada._id),analitoId:String(ids.analito),nivelControl:nombres[i],material:cambios[i],tipo:'vial',uid});
            assert.equal(e.tipo,'vial');
            assert.deepEqual(await Ciclo.find({...filtro,activo:true}).sort({_id:1}).lean(),antes);
            const c=await capturarDia(d);
            const evidencia=c.evaluacionWestgard.medicionesEvaluadas;
            for(let j=0;j<3;j++){
                assert.ok(evidencia.some(m=>!m.esCorridaActual&&m.nivelControl===nombres[j]));
                assert.equal(String(c.controles.find(n=>n.nivelControl===nombres[j]).cicloEstadisticoId),String(originales[j]._id));
            }
            assert.deepEqual(await Parametro.find(filtro).sort({_id:1}).lean(),parametrosOriginales);
        });
        await prueba('ventana combinada 12x atraviesa los tres cambios de vial',async()=>{
            assert.ok(combinada(historial.get(23),'12x'));
        });
        const corridasOriginales=await Corrida.find(filtro).sort({_id:1}).lean();
        const medicionesOriginales=await Medicion.find(filtro).sort({_id:1}).lean();
        for(let i=0;i<3;i++) await prueba('reiniciar solo el nivel afectado por lote de '+cambios[i],async()=>{
            const d=24+i;
            await abrir(d);
            const otros=await Ciclo.find({...filtro,activo:true,nivelControl:{$ne:nombres[i]}}).sort({_id:1}).lean();
            const e=await finalizarMaterial({jornadaId:String(jornada._id),analitoId:String(ids.analito),nivelControl:nombres[i],material:cambios[i],tipo:'lote',uid});
            assert.equal(e.tipo,'lote');
            const cerrado=await Ciclo.findById(originales[i]._id).lean();
            assert.equal(cerrado.activo,false);
            assert.equal(cerrado.motivoCierre,cambios[i]==='control'?'finalizacion_lote':'finalizacion_lote_'+cambios[i]);
            assert.deepEqual(await Ciclo.find({...filtro,activo:true,nivelControl:{$ne:nombres[i]}}).sort({_id:1}).lean(),otros);
            const antes=await estado();
            await assert.rejects(()=>capturar({datos:solicitud(d),uid}),err=>err.status===409&&/sustituir el lote finalizado/i.test(err.message));
            assert.deepEqual(await estado(),antes);
            materiales[i][cambios[i]].lote+='-NUEVO';
            const c=await capturarDia(d);
            const nc=await Ciclo.findOne({...filtro,activo:true,nivelControl:nombres[i]}).lean();
            assert.ok(nc);
            assert.notEqual(String(nc._id),String(originales[i]._id));
            assert.notEqual(nc.claveEstadistica,originales[i].claveEstadistica);
            assert.equal(nc.loteControl,materiales[i].control.lote);
            assert.equal(await Parametro.countDocuments({...filtro,cicloEstadisticoId:nc._id}),0);
            assert.equal(await Analisis.countDocuments({...filtro,cicloEstadisticoId:nc._id}),0);
            ciclosNuevos.set(nombres[i],nc);
            assert.equal(c.niveles.find(n=>n.nombre===nombres[i]).tipoMedicion,'inicial');
            for(let j=i+1;j<3;j++){
                const ev=c.evaluacionWestgard.medicionesEvaluadas;
                assert.ok(ev.some(m=>!m.esCorridaActual&&m.nivelControl===nombres[j]));
                assert.equal(String(c.controles.find(n=>n.nivelControl===nombres[j]).cicloEstadisticoId),String(originales[j]._id));
            }
            if(i===0){assert.ok(!combinada(c,'10x'));assert.ok(!combinada(c,'12x'));}
            assert.deepEqual(await Parametro.find(filtro).sort({_id:1}).lean(),parametrosOriginales);
        });
        await prueba('nuevos ciclos sin evaluar westgard durante la recopilacion',async()=>{
            for(let d=27;d<=42;d++){
                await abrir(d);await capturarDia(d);
                if(d%5===2) console.log('  dias de recopilacion nueva, desde primer cambio:',d-23,'/ 20');
            }
            for(const [nivel,ciclo] of ciclosNuevos){
                assert.equal(await Analisis.countDocuments({...filtro,cicloEstadisticoId:ciclo._id}),0);
                assert.equal(await Parametro.countDocuments({...filtro,cicloEstadisticoId:ciclo._id}),0);
                assert.equal(await Medicion.countDocuments({...filtro,cicloEstadisticoId:ciclo._id}), (43-(24+nombres.indexOf(nivel)))*cantidades[nombres.indexOf(nivel)]);
            }
        });
        for(let i=0;i<3;i++) await prueba('activar nuevo ciclo al completar '+20*cantidades[i]+' mediciones de '+nombres[i],async()=>{
            const d=43+i;
            await abrir(d);await capturarDia(d);
            const ciclo=ciclosNuevos.get(nombres[i]);
            const p=await parametroCompleto(nombres[i],ciclo,20*cantidades[i],100*(i+1)+5);
            assert.notEqual(String(p._id),String(parametros.get(nombres[i])._id));
            parametros.set(nombres[i],p);
            for(let j=i+1;j<3;j++) assert.equal(await Parametro.countDocuments({...filtro,cicloEstadisticoId:ciclosNuevos.get(nombres[j])._id}),0);
        });
        await prueba('primera corrida completa nueva sin arrastrar ventana combinada anterior',async()=>{
            await abrir(46);
            const c=await capturarDia(46);
            assert.ok(!combinada(c,'12x'));
            assert.equal(c.evaluacionWestgard.medicionesEvaluadas.filter(m=>m.nivelControl==='Nivel 3'&&!m.esCorridaActual).length,0);
            assert.ok(c.evaluacionWestgard.medicionesEvaluadas.some(m=>m.nivelControl==='Nivel 1'&&!m.esCorridaActual));
        });
        await prueba('reconstruir ventana combinada solo con nuevas corridas completas',async()=>{
            await abrir(47);const c2=await capturarDia(47);assert.ok(!combinada(c2,'12x'));
            await abrir(48);await capturarDia(48);
            await abrir(49);const c4=await capturarDia(49);assert.ok(combinada(c4,'12x'));
        });
        await prueba('conservar corridas, parametros y mediciones de los ciclos originales',async()=>{
            assert.deepEqual(await Corrida.find({...filtro,_id:{$in:corridasOriginales.map(c=>c._id)}}).sort({_id:1}).lean(),corridasOriginales);
            assert.deepEqual(await Parametro.find({...filtro,_id:{$in:parametrosOriginales.map(p=>p._id)}}).sort({_id:1}).lean(),parametrosOriginales);
            assert.deepEqual(await Medicion.find({...filtro,_id:{$in:medicionesOriginales.map(m=>m._id)}}).sort({_id:1}).lean(),medicionesOriginales);
            for(const p of parametros.values()) assert.deepEqual(await Parametro.findById(p._id).lean(),p);
            assert.equal(await Ciclo.countDocuments({...filtro,activo:true}),3);
            assert.equal(await Ciclo.countDocuments({...filtro,activo:false}),3);
            assert.equal(await Parametro.countDocuments(filtro),6);
            assert.equal(await Evento.countDocuments({...filtro,tipo:'vial'}),3);
            assert.equal(await Evento.countDocuments({...filtro,tipo:'lote'}),3);
            assert.equal(await Corrida.countDocuments(filtro),50);
            assert.equal(await Medicion.countDocuments(filtro),200);
        });
    }finally{
        try{
            if(limpiar&&mongoose.connection.name===base){
                for(const m of [Evento,Medicion,Corrida,Analisis,Parametro,Diana,Ciclo]) await m.collection.deleteMany(filtro);
                await Jornada.deleteMany({departamentoId:ids.departamento,creadoPor:uid});
                await Reactivo.deleteOne({_id:ids.reactivo,creadoPor:uid});
                await Analito.deleteOne({_id:ids.analito,creadoPor:uid});
                await Equipo.deleteOne({_id:ids.equipo,creadoPor:uid});
                await Departamento.deleteOne({_id:ids.departamento,creadoPor:uid});
                await Ubicacion.deleteOne({_id:ids.ubicacion,creadoPor:uid});
                for(const m of [Evento,Medicion,Corrida,Analisis,Parametro,Diana,Ciclo]) assert.equal(await m.countDocuments(filtro),0);
                assert.equal(await Jornada.countDocuments({departamentoId:ids.departamento}),0);
                console.log('Limpieza de datos propios completada');
            }
        } finally {
            fechas.obtenerFechaLaboratorio=fechaOriginal;
            await mongoose.disconnect();
            console.log('Conexion cerrada:',mongoose.connection.readyState===0);
            console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});
        }
    }
}
main().catch(e=>{console.error('Prueba detenida:',e.name,e.code??'',errSeguro(e));process.exitCode=1;});
