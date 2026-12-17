require('dotenv').config();
const assert=require('node:assert/strict');
const mongoose=require('mongoose');
const {randomBytes}=require('node:crypto');
const fs=require('node:fs/promises');
const path=require('node:path');
const {validarEntornoCCI_V2}=require('../config/entornoCCI_V2');
const Ubicacion=require('../models/ubicacion');
const Departamento=require('../models/departamento');
const Equipo=require('../models/equipo');
const Analito=require('../models/analito');
const Reactivo=require('../models/reactivo');
const Jornada=require('../models/registroDiario');
const Ciclo=require('../models/cicloEstadistico');
const Evento=require('../models/eventoMaterial');
const Diana=require('../models/parametroDiana');
const Corrida=require('../models/corridaControl');
const Medicion=require('../models/medicion');
const Analisis=require('../models/analisis');
const Parametro=require('../models/parametroControl');
const fechas=require('../utils/fechasLaboratorio');
const original=fechas.obtenerFechaLaboratorio;
const hoy=original();
let fecha=hoy;
fechas.obtenerFechaLaboratorio=f=>f===undefined?fecha:original(f);
const {abrirRegistroDiario,cerrarRegistroDiario}=require('../services/registrosDiarios.service');
const {registrarCapturaTransaccional:capturar}=require('../services/capturaRegistroDiario.service');
const {finalizarMaterial}=require('../services/finalizacionMateriales.service');
const {generarGraficaCiclo,prepararDefinitiva,prepararDianaHistorica,prepararEventosMateriales}=require('../services/graficasCCI_V2.service');
const ids=Object.fromEntries(['ubicacion','departamento','equipo','analito','reactivo'].map(k=>[k,new mongoose.Types.ObjectId()]));
const marca=randomBytes(6).toString('hex').toUpperCase();
const uid='prueba-m35-'+marca;
const filtro={departamentoId:ids.departamento,analitoId:ids.analito,equipoId:ids.equipo};
const niveles=['Nivel 1','Nivel 3'];
const cantidad=[2,1];
const caducidad=new Date(Date.now()+365*86400000).toISOString().slice(0,10);
const ref={referencia:'REF-PRUEBA',fechaCaducidad:caducidad};
const materiales=niveles.map((nivelControl,i)=>({
  control:{...ref,lote:'CONTROL-'+(i+1),nivelControl,minimo:(i+1)*90,media:(i+1)*100,maximo:(i+1)*110},
  calibrador:{...ref,lote:'CAL-'+(i+1),valorAsignado:(i+1)*100},
  reactivo:{...ref,lote:'REACT-'+(i+1)}
}));
const salida=path.resolve(__dirname,'..','archivosDesarrollo','M35_graficas_'+marca);
const errSeguro=e=>String(e.message).replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]');
let limpiar=false,total=0,exitos=0,fallos=0,jornada,cs,ps;
async function prueba(nombre,fn){
  total++;
  try{await fn();exitos++;console.log('CORRECTO:',nombre);}
  catch(e){fallos++;console.error('ERROR:',nombre,e.name,errSeguro(e));throw e;}
}
async function abrir(d){
  fecha=new Date(Date.parse(hoy+'T12:00:00Z')+(d-20)*86400000).toISOString().slice(0,10);
  jornada=await abrirRegistroDiario(String(ids.departamento),uid);
  assert.equal(jornada.totalRegistrados,0);
}
function solicitud(valores){
  return {
    registroDiarioId:String(jornada._id),analitoId:String(ids.analito),
    controles:niveles.map((nivelControl,i)=>({nivelControl,loteControl:materiales[i].control.lote,cantidadMediciones:cantidad[i]})),
    materialesPorNivel:structuredClone(materiales),
    mediciones:niveles.flatMap((nivelControl,i)=>valores[i].map((valor,j)=>({nivelControl,numeroMedicion:j+1,valor})))
  };
}
async function captura(valores,tipo){
  const r=await capturar({datos:solicitud(valores),uid});
  assert.equal(r.tipoCorrida,tipo);
  const c=await Corrida.findById(r.corridaId).lean();
  assert.equal(c.N,3);
  await cerrarRegistroDiario(String(jornada._id),uid);
  return c;
}
const iniciales=i=>{const d=[-1,0,1,0,1,-1,0,1,-1,0][i%10];return [[99+d,101+d],[200+d]];};
const z=(i,v)=>ps[i].media+v*ps[i].desviacionEstandar;
async function png(ciclo, etapa, numero, corridaId, nombre){
  const g=await generarGraficaCiclo(String(ciclo._id),corridaId?String(corridaId):undefined,etapa);
  assert.equal(g.total,numero);
  assert.ok(Buffer.isBuffer(g.imagen));
  assert.equal(g.imagen.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  if(nombre){await fs.mkdir(salida,{recursive:true});await fs.writeFile(path.join(salida,nombre+'.png'),g.imagen);}
  return g;
}
async function datos(ciclo,corridaId){
  const f={...filtro,cicloEstadisticoId:ciclo._id};
  const a=await Analisis.findOne({...f,estado:'completo'}).lean();
  const p=await Parametro.findOne({...f,analisisOrigenId:a._id}).lean();
  const ms=await Medicion.find({...f,estado:'valida',$or:[{tipoMedicion:'inicial',analisisId:a._id},{tipoMedicion:'seguimiento'}]}).sort({fecha:1,ordenAnalitico:1,_id:1}).lean();
  const corridas=await Corrida.find({_id:{$in:ms.map(m=>m.corridaId)}}).lean();
  return prepararDefinitiva(ciclo,a,p,ms,corridas,corridaId?String(corridaId):undefined);
}
async function diana(ciclo,corridaId){
  const ccs=await Ciclo.find({...filtro,nivelControl:ciclo.nivelControl}).lean();
  const ms=await Medicion.find({...filtro,nivelControl:ciclo.nivelControl,cicloEstadisticoId:{$in:ccs.map(c=>c._id)},estado:{$in:['valida','pendiente_revision']}}).sort({fecha:1,ordenAnalitico:1,_id:1}).lean();
  const corridas=await Corrida.find({_id:{$in:ms.map(m=>m.corridaId)}}).lean();
  const eventos=await Evento.find({...filtro,nivelControl:ciclo.nivelControl}).lean();
  return {...prepararDianaHistorica(ciclo,ccs,ms,corridas,corridaId?String(corridaId):undefined),eventos:prepararEventosMateriales(ciclo,ms,eventos)};
}
async function estado(){
  const r={};
  for(const m of [Ciclo,Evento,Diana,Corrida,Medicion,Analisis,Parametro])r[m.modelName]=await m.find(filtro).sort({_id:1}).lean();
  r.jornadas=await Jornada.find({departamentoId:ids.departamento}).sort({_id:1}).lean();
  return r;
}
async function main(){
  assert.equal(process.argv.slice(2).join(' '),'--confirmar-m35','Se requiere confirmacion explicita.');
  const base=validarEntornoCCI_V2();assert.equal(base,'cci_v2_integracion_test');assert.ok(process.env.MONGODB_URI_CCI_V2);
  try{
    await mongoose.connect(process.env.MONGODB_URI_CCI_V2,{dbName:base,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000});
    assert.equal(mongoose.connection.name,base);limpiar=true;
    console.log('Identificador de prueba:',marca);
    await prueba('catalogos ficticios y dos niveles independientes',async()=>{
      await Ubicacion.create({_id:ids.ubicacion,nombre:'Prueba M35 '+marca,creadoPor:uid});
      await Departamento.create({_id:ids.departamento,ubicacionId:ids.ubicacion,nombre:'Quimica M35 '+marca,codigo:'M35-'+marca,creadoPor:uid});
      await Equipo.create({_id:ids.equipo,departamentoId:ids.departamento,nombre:'Analizador ficticio',codigo:'E-'+marca,numeroSerie:marca,modelo:'Prueba',marca:'Ficticia',ubicacion:'Pruebas',creadoPor:uid});
      await Analito.create({_id:ids.analito,departamentoId:ids.departamento,equipoId:ids.equipo,nombre:'Glucosa ficticia M35',codigo:'A-'+marca,unidadMedida:'mg/dL',nivelesControl:niveles.map((nivelControl,i)=>({nivelControl,tipoNivel:i?'alto':'bajo'})),medicionesPorNivel:2,versionConfiguracion:1,creadoPor:uid});
      await Reactivo.create({_id:ids.reactivo,analitoId:ids.analito,nombre:'Reactivo ficticio',codigoReactivo:'R-'+marca,fechaCaducidad:new Date(caducidad+'T12:00:00Z'),activo:true,fechaActivacion:new Date(),creadoPor:uid});
    });
    await prueba('diana desde primera jornada y definitiva pendiente',async()=>{
      await abrir(0);await captura(iniciales(0),'inicial');
      cs=await Ciclo.find({...filtro,activo:true}).sort({nivelControl:1}).lean();assert.equal(cs.length,2);
      for(let i=0;i<2;i++){
        await png(cs[i],'diana',cantidad[i]);
        await assert.rejects(()=>generarGraficaCiclo(String(cs[i]._id),undefined,'seguimiento'),{status:404});
      }
    });
    await prueba('ambas graficas al completar 40 y 20 sin westgard inicial',async()=>{
      for(let i=1;i<20;i++){await abrir(i);const c=await captura(iniciales(i),'inicial');assert.equal(c.evaluacionWestgard?.fechaEvaluacion??null,null);if(i%5===4)console.log('  dias iniciales:',i+1,'/ 20');}
      ps=await Parametro.find({...filtro,activo:true}).sort({nivelControl:1}).lean();
      cs=await Ciclo.find({...filtro,activo:true}).sort({nivelControl:1}).lean();
      assert.equal(ps.length,2);
      for(let i=0;i<2;i++){
        await png(cs[i],'diana',20*cantidad[i]);
        await png(cs[i],'seguimiento',20*cantidad[i]);
        const d=await datos(cs[i]);assert.equal(d.alertas.length,0);
        assert.equal(d.media,ps[i].media);assert.equal(d.desviacionEstandar,ps[i].desviacionEstandar);
      }
    });
    const fijos=await Parametro.find(filtro).sort({_id:1}).lean();
    let primera;
    await prueba('seguimiento mixto 2+1 con alerta individual y dos graficas por nivel',async()=>{
      await abrir(20);primera=await captura([[z(0,3.5),z(0,0)],[z(1,0)]],'seguimiento');
      assert.ok(primera.evaluacionWestgard.reglasDetectadas.includes('1-3s'));
      const ms=await Medicion.find({...filtro,corridaId:primera._id}).lean();
      const objetivo=ms.find(m=>m.nivelControl===niveles[0]&&m.numeroMedicion===1);
      const otro=ms.find(m=>m.nivelControl===niveles[0]&&m.numeroMedicion===2);
      const l1=await datos(cs[0],primera._id),l3=await datos(cs[1],primera._id);
      assert.ok(l1.alertas.some(a=>a.regla==='1-3s'&&a.medicionId===String(objetivo._id)));
      assert.ok(!l1.alertas.some(a=>a.medicionId===String(otro._id)));
      assert.equal(l3.alertas.length,0);
      for(let i=0;i<2;i++){
        await png(cs[i],'diana',21*cantidad[i],primera._id,'NIVEL_'+(i?'3':'1')+'_DIANA');
        await png(cs[i],'seguimiento',21*cantidad[i],primera._id,'NIVEL_'+(i?'3':'1')+'_LEVEY_JENNINGS');
      }
    });
    let segunda;
    await prueba('r-4s colorea solo los puntos implicados y diana conserva sus intervalos',async()=>{
      await abrir(21);segunda=await captura([[z(0,2.5),z(0,-2.5)],[z(1,0)]],'seguimiento');
      assert.ok(segunda.evaluacionWestgard.reglasDetectadas.includes('R-4s'));
      const ms=await Medicion.find({...filtro,corridaId:segunda._id,nivelControl:niveles[0]}).lean();
      const l1=await datos(cs[0],segunda._id),l3=await datos(cs[1],segunda._id);
      const rojos=[...new Set(l1.alertas.filter(a=>a.regla==='R-4s').map(a=>a.medicionId))].sort();
      assert.deepEqual(rojos,ms.map(m=>String(m._id)).sort());
      assert.equal(l3.alertas.length,0);
      for(let i=0;i<2;i++){
        const d=await diana(cs[i],segunda._id);
        assert.ok(d.resultados.every(m=>m.minimo===materiales[i].control.minimo&&m.media===materiales[i].control.media&&m.maximo===materiales[i].control.maximo));
        await png(cs[i],'diana',22*cantidad[i],segunda._id);
        await png(cs[i],'seguimiento',22*cantidad[i],segunda._id);
      }
    });
    await prueba('continuidad de las dos graficas al cambiar vial de calibrador',async()=>{
      await abrir(22);
      const e=await finalizarMaterial({jornadaId:String(jornada._id),analitoId:String(ids.analito),nivelControl:niveles[0],material:'calibrador',tipo:'vial',uid});
      assert.equal(e.tipo,'vial');
      const c=await captura([[z(0,0),z(0,0)],[z(1,0)]],'seguimiento');
      assert.equal(String(c.controles[0].cicloEstadisticoId),String(cs[0]._id));
      const d=await diana(cs[0],c._id);
      assert.ok(d.eventos.some(e=>e.tipo==='vial'&&e.material==='calibrador'&&e.despuesDe===43));
      for(let i=0;i<2;i++){
        await png(cs[i],'diana',23*cantidad[i],c._id);
        await png(cs[i],'seguimiento',23*cantidad[i],c._id);
      }
      assert.deepEqual(await Parametro.find(filtro).sort({_id:1}).lean(),fijos);
    });
    let nuevo,ultima;
    await prueba('lote nuevo reinicia levey-jennings solo en nivel 1 y conserva diana',async()=>{
      await abrir(23);
      await finalizarMaterial({jornadaId:String(jornada._id),analitoId:String(ids.analito),nivelControl:niveles[0],material:'control',tipo:'lote',uid});
      materiales[0].control.lote='CONTROL-NUEVO';
      materiales[0].control.minimo=95;materiales[0].control.media=105;materiales[0].control.maximo=115;
      ultima=await captura([[104,106],[z(1,0)]],'mixta');
      nuevo=await Ciclo.findOne({...filtro,nivelControl:niveles[0],activo:true}).lean();
      assert.notEqual(String(nuevo._id),String(cs[0]._id));
      assert.equal(ultima.evaluacionWestgard.parametrosUtilizados.length,1);
      assert.equal(ultima.evaluacionWestgard.parametrosUtilizados[0].nivelControl,niveles[1]);
      await assert.rejects(()=>generarGraficaCiclo(String(nuevo._id),undefined,'seguimiento'),{status:404});
      await png(nuevo,'diana',48,ultima._id,'NIVEL_1_DIANA_NUEVO_LOTE');
      await png(cs[0],'seguimiento',46,segunda._id,'NIVEL_1_LEVEY_JENNINGS_LOTE_ANTERIOR');
      await png(cs[1],'seguimiento',24,ultima._id,'NIVEL_3_LEVEY_JENNINGS_CONTINUIDAD');
      await png(cs[1],'diana',24,ultima._id);
      const d=await diana(nuevo,ultima._id);
      assert.equal(d.resultados.length,48);
      assert.ok(d.resultados.slice(0,46).every(m=>m.media===100));
      assert.ok(d.resultados.slice(46).every(m=>m.media===105));
      assert.ok(d.eventos.some(e=>e.tipo==='lote'&&e.material==='control'&&e.despuesDe===45));
    });
    await prueba('consultas de las dos graficas no modifican estados ni parametros',async()=>{
      const antes=await estado();
      await png(cs[0],'seguimiento',46);
      await png(nuevo,'diana',48,ultima._id);
      await png(cs[1],'seguimiento',24);
      await png(cs[1],'diana',24);
      await assert.rejects(()=>generarGraficaCiclo(String(cs[0]._id),String(ultima._id),'seguimiento'),{status:404});
      assert.deepEqual(await estado(),antes);
      assert.deepEqual(await Parametro.find(filtro).sort({_id:1}).lean(),fijos);
    });
    console.log('Graficas de prueba:',salida);
  }finally{
    try{if(limpiar&&mongoose.connection.name===base){
      for(const m of [Evento,Medicion,Corrida,Analisis,Parametro,Diana,Ciclo])await m.collection.deleteMany(filtro);
      await Jornada.deleteMany({departamentoId:ids.departamento,creadoPor:uid});
      await Reactivo.deleteOne({_id:ids.reactivo,creadoPor:uid});
      await Analito.deleteOne({_id:ids.analito,creadoPor:uid});
      await Equipo.deleteOne({_id:ids.equipo,creadoPor:uid});
      await Departamento.deleteOne({_id:ids.departamento,creadoPor:uid});
      await Ubicacion.deleteOne({_id:ids.ubicacion,creadoPor:uid});
      for(const m of [Evento,Medicion,Corrida,Analisis,Parametro,Diana,Ciclo])assert.equal(await m.countDocuments(filtro),0);
      assert.equal(await Jornada.countDocuments({departamentoId:ids.departamento}),0);
      console.log('Limpieza de datos propios completada');
    }}finally{
      fechas.obtenerFechaLaboratorio=original;await mongoose.disconnect();
      console.log('Conexion cerrada:',mongoose.connection.readyState===0);
      console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});
    }
  }
}
main().catch(e=>{console.error('Prueba detenida:',e.name,e.code??'',errSeguro(e));process.exitCode=1;});
