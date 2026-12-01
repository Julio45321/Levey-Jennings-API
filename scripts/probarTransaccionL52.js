require('dotenv').config({quiet:true});
const assert = require('node:assert/strict');
const {randomBytes} = require('node:crypto');
const mongoose = require('mongoose');
const {obtenerFechaLaboratorio} = require('../utils/fechasLaboratorio');
const prueba = 'L52-FICTICIO-'+Date.now()+'-'+randomBytes(6).toString('hex');
const filtro = {prueba,lote:'LOTE-L52',equipo:'EQUIPO-L52'};
async function conteos(){
  const db=mongoose.connection.db;
  const r={};
  for(const nombre of ['corridasControl','mediciones','analisis','parametrocontrols']) r[nombre]=await db.collection(nombre).countDocuments(filtro);
  return r;
}
async function main(){
  assert.equal(process.env.MODO_PRUEBAS,'true');
  assert.equal(process.env.CONFIRMAR_SERVIDOR_PRUEBAS,'westgard_integracion_test');
  await mongoose.connect(process.env.MONGODB_URI,{dbName:'westgard_integracion_test',autoIndex:false,autoCreate:false});
  assert.equal(mongoose.connection.name,'westgard_integracion_test');
  const cero={corridasControl:0,mediciones:0,analisis:0,parametrocontrols:0};
  assert.deepEqual(await conteos(),cero);
  const inicio=new Date(obtenerFechaLaboratorio()+'T12:00:00Z');
  inicio.setUTCDate(inicio.getUTCDate()-20);
  const body={...filtro,niveles:[1,2].map(i=>({nombre:'Nivel '+i,tipo:i===1?'bajo':'normal',mediciones:Array.from({length:20},(_,j)=>{const d=new Date(inicio);d.setUTCDate(d.getUTCDate()+Math.floor(j/2));return {fecha:d.toISOString().slice(0,10),valor:i*100+(j%2?1:-1)};})}))};
  console.log('Base:',mongoose.connection.name,'Prueba:',prueba);
  const r=await fetch('http://127.0.0.1:3000/api/control/registrar-completo',{method:'POST',headers:{'Content-Type':'application/json','X-L52-Fallo':'antes-commit'},body:JSON.stringify(body)});
  const datos=await r.json();
  const despues=await conteos();
  console.log('Respuesta:',r.status,datos);
  console.table(despues);
  assert.equal(r.status,422,JSON.stringify(datos));
  assert.equal(datos.codigo,'L52_FALLO_CONTROLADO');
  assert.deepEqual(despues,cero);
  console.log('L5.2: fallo controlado y ausencia de documentos confirmados');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>mongoose.disconnect());