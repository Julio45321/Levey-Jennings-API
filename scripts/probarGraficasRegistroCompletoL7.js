const { verificarServidor, solicitarSeguro } = require('./seguridadRegresionL987');
require('dotenv').config({quiet:true});
const assert=require('node:assert/strict');
const mongoose=require('mongoose');
const fs=require('node:fs');
const path=require('node:path');
const Analisis=require('../models/analisis');
const Medicion=require('../models/medicion');
const Corrida=require('../models/corridaControl');
const {generarGraficaLeveyJennings}=require('../utils/grafica');
const prefijo=process.argv[2] || 'L6-FICTICIO-1796058601425-6ce98dad';
const base='westgard_integracion_test';
const carpeta=path.join(__dirname,'graficasL7',prefijo);
const resultados=[];
const orden={fecha:1,ordenAnalitico:1,_id:1};
const dia=f=>new Date(f).toISOString().slice(0,10);
async function probar(nombre,fn){
  try{await fn();resultados.push({nombre,estado:'correcto'});}
  catch(e){
    if (e?.interrupcionHTTP) throw e;
console.error(nombre,e.message);resultados.push({nombre,estado:'fallido',error:e.message});}
}
function png(b){
  assert.ok(b.length>24);assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(b.readUInt32BE(16),1200);assert.equal(b.readUInt32BE(20),650);
}
async function main(){
  await verificarServidor();
  assert.equal(process.env.MODO_PRUEBAS,'true');
  assert.equal(process.env.CONFIRMAR_SERVIDOR_PRUEBAS,base);
  assert.match(prefijo,/^L6-FICTICIO-\d+-[a-f0-9]{8}$/);
  await mongoose.connect(process.env.MONGODB_URI,{dbName:base,autoIndex:false,autoCreate:false});
  assert.equal(mongoose.connection.name,base);
  fs.mkdirSync(carpeta,{recursive:true});
  const casos=[['normal-1-1',1],['normal-1-2',1],['normal-2-1',2],['normal-2-2',2],['normal-3-1',3],['normal-3-2',3],['exclusion',3],['conservar',1],['empate',2]];
  for(const [nombre,n] of casos)for(let l=1;l<=n;l++)await probar(`${nombre} nivel ${l}`,async()=>{
    const identidad={prueba:prefijo+'-'+nombre,lote:'LOTE-L6',equipo:'EQUIPO-L6'};
    const aa=await Analisis.find({...identidad,nivelControl:'Nivel '+l}).lean();assert.equal(aa.length,1);
    const a=aa[0];
    const ms=await Medicion.find({analisisId:a._id}).sort(orden).lean();
    const corridas=await Corrida.find(identidad).sort({_id:1}).lean();
    const r=await solicitarSeguro('http://127.0.0.1:3000/api/control/analisis/'+a._id+'/grafica');
    if(nombre==='empate'&&l===1){
      assert.equal(a.estado,'requiere_revision_empate');assert.equal(r.status,409);assert.equal((await r.json()).estado,a.estado);
    }else{
      assert.equal(a.estado,'completo');assert.equal(r.status,200,r.status===200?'':await r.text());
      assert.match(r.headers.get('content-type')||'',/^image\/png/);assert.equal(r.headers.get('x-tipo-grafica'),'preliminar');assert.equal(r.headers.get('cache-control'),'no-store');
      const validas=ms.filter(m=>m.estado==='valida');assert.equal(validas.length,20);
      assert.ok(validas.every(m=>m.nivelControl===a.nivelControl));
      if(nombre==='exclusion'&&l===1){assert.equal(ms.length,21);assert.equal(ms.filter(m=>m.estado==='excluida'&&m.valor===150).length,1);assert.ok(validas.every(m=>m.valor!==150));}
      if(nombre==='conservar')assert.ok(validas.some(m=>m.valor===150));
      const media=validas.reduce((s,m)=>s+m.valor,0)/20;
      const de=Math.sqrt(validas.reduce((s,m)=>s+(m.valor-media)**2,0)/19);
      assert.ok(Math.abs(a.media-media)<0.000051);assert.ok(Math.abs(a.desviacionEstandar-de)<0.000051);
      const imagen=Buffer.from(await r.arrayBuffer());png(imagen);
      // comparar la imagen de la api con una grafica de referencia ordenada
      const referencia=await generarGraficaLeveyJennings({prueba:a.prueba+' - Preliminar',nivelControl:a.nivelControl,lote:a.lote,equipo:a.equipo,media:a.media,desviacionEstandar:a.desviacionEstandar,resultados:validas.map(m=>({medicionId:String(m._id),fecha:dia(m.fecha),valor:m.valor})),alertas:[],etapa:'inicial'});
      fs.writeFileSync(path.join(carpeta,`${nombre}-${l}.png`),imagen);
      assert.ok(imagen.equals(referencia),'La imagen difiere de la referencia con orden analitico; revisar orden o renderizado.');
    }
    assert.deepEqual(await Analisis.findById(a._id).lean(),a);
    assert.deepEqual(await Medicion.find({analisisId:a._id}).sort(orden).lean(),ms);
    assert.deepEqual(await Corrida.find(identidad).sort({_id:1}).lean(),corridas);
  });
  console.table(resultados);const exitosas=resultados.filter(r=>r.estado==='correcto').length;
  console.log('RESUMEN FINAL L7',{totalPruebas:resultados.length,pruebasExitosas:exitosas,pruebasFallidas:resultados.length-exitosas,carpeta});
  if(exitosas!==resultados.length)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>mongoose.disconnect());
