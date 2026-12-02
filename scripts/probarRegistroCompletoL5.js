const { verificarServidor, solicitarSeguro } = require('./seguridadRegresionL987');
require('dotenv').config({quiet:true});
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Corrida = require('../models/corridaControl');
const Medicion = require('../models/medicion');
const Analisis = require('../models/analisis');
const { obtenerFechaLaboratorio } = require('../utils/fechasLaboratorio');
const prefijo = 'L5-FICTICIO-' + Date.now();
const resultados = [];
const api = 'http://127.0.0.1:3000/api/control/registrar-completo';
function crear(nombre, n, cantidad) {
  const inicio = new Date(obtenerFechaLaboratorio()+'T12:00:00Z');
  inicio.setUTCDate(inicio.getUTCDate()-25);
  return {prueba:prefijo+'-'+nombre,lote:'LOTE-L5',equipo:'EQUIPO-L5',niveles:Array.from({length:n},(_,i)=>({nombre:'Nivel '+(i+1),tipo:['bajo','normal','alto'][i],mediciones:Array.from({length:20},(_,j)=>{const d=new Date(inicio);d.setUTCDate(d.getUTCDate()+Math.floor(j/cantidad));return {fecha:d.toISOString().slice(0,10),valor:100*(i+1)+(j%2?1:-1)};})}))};
}
async function enviar(body) {
  const r=await solicitarSeguro(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  return {status:r.status,datos:await r.json()};
}
async function conteos(b) {
  const filtro={prueba:b.prueba,lote:b.lote,equipo:b.equipo};
  return Promise.all([Corrida.countDocuments(filtro),Medicion.countDocuments(filtro),Analisis.countDocuments(filtro)]);
}
async function prueba(nombre,fn) {
  try {await fn();resultados.push({nombre,estado:'correcto'});}
  catch(e){
    if (e?.interrupcionHTTP) throw e;
resultados.push({nombre,estado:'fallido',error:e.message});console.error(nombre,e.message);}
}
async function main(){
  await verificarServidor();
  assert.equal(process.env.MODO_PRUEBAS,'true');
  assert.equal(process.env.CONFIRMAR_SERVIDOR_PRUEBAS,'westgard_integracion_test');
  await mongoose.connect(process.env.MONGODB_URI,{dbName:'westgard_integracion_test',autoIndex:false,autoCreate:false});
  assert.equal(mongoose.connection.name,'westgard_integracion_test');
  // comprobar los seis conjuntos iniciales uniformes
  for(const [n,c] of [[1,1],[1,2],[2,1],[2,2],[3,1],[3,2]]){
    await prueba(`${n} niveles x ${c} mediciones diarias`,async()=>{
      const b=crear(`${n}-${c}`,n,c);
      const r=await enviar(b);
      assert.equal(r.status,201,JSON.stringify(r.datos));
      assert.equal(r.datos.totalCorridas,20/c);
      assert.equal(r.datos.totalMedicionesGuardadas,20*n);
      assert.deepEqual(await conteos(b),[20/c,20*n,n]);
      const filtro={prueba:b.prueba,lote:b.lote,equipo:b.equipo};
      const corridas=await Corrida.find(filtro).sort({fechaCorrida:1}).lean();
      for(const corrida of corridas){
        assert.equal(corrida.tipoCorrida,'inicial');assert.equal(corrida.N,n*c);
        const ms=await Medicion.find({corridaId:corrida._id}).sort({ordenAnalitico:1}).lean();
        assert.equal(ms.length,n*c);
        for(const [j,m] of ms.entries()){
          const nivel=b.niveles[Math.floor(j/c)];
          const fecha=new Date(m.fecha).toISOString().slice(0,10);
          const esperado=nivel.mediciones.filter(x=>x.fecha===fecha)[j%c];
          assert.ok(esperado);assert.equal(m.nivelControl,nivel.nombre);assert.equal(m.numeroMedicion,j%c+1);assert.equal(m.ordenAnalitico,j+1);assert.equal(m.valor,esperado.valor);
        }
      }
      const analisis=await Analisis.find(filtro).lean();
      for(const a of analisis){assert.equal(a.estado,'completo');assert.equal(a.totalMedicionesValidas,20);assert.equal(a.analisisGrubbs.esAtipico,false);}
      const repetida=await enviar(b);assert.equal(repetida.status,409,JSON.stringify(repetida.datos));assert.deepEqual(await conteos(b),[20/c,20*n,n]);
    });
  }
  // verificar que las solicitudes invalidas no escriban documentos
  for(const [nombre,modificar] of [
    ['19 mediciones',b=>b.niveles[0].mediciones.pop()],
    ['21 mediciones',b=>b.niveles[0].mediciones.push({...b.niveles[0].mediciones[0]})],
    ['fecha invalida',b=>b.niveles[0].mediciones[0].fecha='2026-02-30'],
    ['fecha futura',b=>b.niveles[0].mediciones[0].fecha='2099-01-01'],
    ['tres mediciones misma fecha',b=>b.niveles[0].mediciones[2].fecha=b.niveles[0].mediciones[0].fecha],
    ['valor no numerico',b=>b.niveles[0].mediciones[0].valor='abc'],
    ['nivel duplicado',b=>b.niveles[1].nombre=b.niveles[0].nombre],
    ['fecha sin todos los niveles',b=>b.niveles[1].mediciones[0].fecha='2026-01-01']
  ]){
    await prueba(nombre,async()=>{const b=crear(nombre,2,2);modificar(b);const r=await enviar(b);assert.equal(r.status,400,JSON.stringify(r.datos));assert.deepEqual(await conteos(b),[0,0,0]);});
  }
  console.table(resultados);const exitosas=resultados.filter(x=>x.estado==='correcto').length;
  console.log('RESUMEN FINAL L5.1',{totalPruebas:resultados.length,pruebasExitosas:exitosas,pruebasFallidas:resultados.length-exitosas,prefijo});
  if(exitosas!==resultados.length)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>mongoose.disconnect());
