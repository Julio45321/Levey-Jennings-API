require('dotenv').config({quiet:true});
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Analisis = require('../models/analisis');
const Medicion = require('../models/medicion');
const Corrida = require('../models/corridaControl');
const Parametro = require('../models/parametroControl');
const {clasificarNivelesControl} = require('../utils/integracionWestgard');
const identidad = {prueba:'Glucosa Prueba Web L975',lote:'LOTE-FICTICIO-L975',equipo:'Analizador Prueba L975'};
const responsable = 'Simulacion historica ficticia L975';
const validacion = new Date('2026-10-21T12:00:00Z');
const activacion = new Date('2026-10-22T12:00:00Z');
const niveles = Array.from({length:3},(_,i)=>({nombre:`Nivel ${i+1}`,tipo:['bajo','normal','alto'][i],mediciones:Array.from({length:20},(_,j)=>({fecha:`2026-10-${String(j+1).padStart(2,'0')}`,valor:100*(i+1)+[-2,-1,0,1,2][j%5]}))}));
async function main(){
  // impedir ejecucion fuera del entorno de pruebas
  assert.equal(process.env.MODO_PRUEBAS,'true');
  await mongoose.connect(process.env.MONGODB_URI,{dbName:'westgard_integracion_test',autoIndex:false,autoCreate:false,serverSelectionTimeoutMS:10000});
  assert.equal(mongoose.connection.name,'westgard_integracion_test');
  for(const Modelo of [Analisis,Medicion,Corrida,Parametro]) assert.equal(await Modelo.countDocuments(identidad),0,'El escenario ya existe; no repetir ni borrar datos.');
  // generar las mediciones iniciales mediante la api habitual
  const r=await fetch('http://127.0.0.1:3000/api/control/registrar-completo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...identidad,niveles}),signal:AbortSignal.timeout(180000)});
  const datos=await r.json();
  assert.equal(r.status,201,JSON.stringify(datos));
  assert.equal(datos.totalMedicionesGuardadas,60);
  assert.equal(await Corrida.countDocuments(identidad),20);
  assert.equal(await Medicion.countDocuments({...identidad,tipoMedicion:'inicial'}),60);
  const analisis=await Analisis.find(identidad).sort({nivelControl:1}).lean();
  assert.equal(analisis.length,3);
  // crear exclusivamente parametros sinteticos de vigencia historica
  const session=await mongoose.startSession();
  try {
    await session.withTransaction(async()=>{
      for(const a of analisis){
        assert.equal(a.estado,'completo');
        assert.equal(a.totalMedicionesValidas,20);
        assert.equal(a.analisisGrubbs.esAtipico,false);
        assert.equal(a.parametrosUtilizados,null);
        assert.ok(a.desviacionEstandar>0);
        assert.equal(await Medicion.countDocuments({analisisId:a._id,estado:'valida'}).session(session),20);
        const p=new Parametro({...identidad,nivelControl:a.nivelControl,analisisOrigenId:a._id,media:a.media,desviacionEstandar:a.desviacionEstandar,version:1,estado:'validado',activo:true,fechaValidacion:validacion,fechaActivacion:activacion,validadoPor:responsable,activadoPor:responsable});
        await p.save({session});
        const cambio=await Analisis.updateOne({_id:a._id,parametrosUtilizados:null},{$set:{parametrosUtilizados:{parametroId:p._id,version:1,media:p.media,desviacionEstandar:p.desviacionEstandar,fechaValidacion:validacion,fechaActivacion:activacion,validadoPor:responsable,activadoPor:responsable,fechaVinculacion:activacion}}},{session,runValidators:true});
        assert.equal(cambio.modifiedCount,1);
      }
    });
  } finally {await session.endSession();}
  const clasificacion=await clasificarNivelesControl({...identidad,fechaCorrida:'2026-11-01',niveles:niveles.map(({nombre,tipo})=>({nombre,tipo}))});
  assert.equal(clasificacion.tipoCorrida,'seguimiento');
  assert.equal(clasificacion.totalNivelesSeguimiento,3);
  const parametros=await Parametro.find(identidad).sort({nivelControl:1}).lean();
  assert.equal(parametros.length,3);
  console.table(parametros.map(p=>({nivel:p.nivelControl,media:p.media,DE:p.desviacionEstandar,activo:p.activo,version:p.version})));
  console.log('ESCENARIO L975 PREPARADO',{...identidad,baseDatos:mongoose.connection.name,medicionesIniciales:60,corridasIniciales:20,analisis:3,parametros:3,medicionesSeguimiento:0});
}
main().catch(e=>{console.error('Preparacion interrumpida:',e.message);process.exitCode=1;}).finally(()=>mongoose.disconnect());