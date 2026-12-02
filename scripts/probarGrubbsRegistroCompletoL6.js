const { verificarServidor, solicitarSeguro } = require('./seguridadRegresionL987');
require('dotenv').config({quiet:true});
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const {randomBytes} = require('node:crypto');
const Analisis = require('../models/analisis');
const Medicion = require('../models/medicion');
const {obtenerFechaLaboratorio} = require('../utils/fechasLaboratorio');
const base = 'westgard_integracion_test';
const api = 'http://127.0.0.1:3000/api/control';
const prefijo = 'L6-FICTICIO-'+Date.now()+'-'+randomBytes(4).toString('hex');
const resultados = [];
const fecha = obtenerFechaLaboratorio();
const dia = f => new Date(f).toISOString().slice(0,10);
async function solicitar(metodo,ruta,estado,cuerpo,headers={}) {
  const r=await solicitarSeguro(api+ruta,{method:metodo,headers:{'Content-Type':'application/json',...headers},...(cuerpo===undefined?{}:{body:JSON.stringify(cuerpo)})});
  const datos=await r.json();
  assert.equal(r.status,estado,JSON.stringify(datos));
  return datos;
}
async function probar(nombre,fn){
  try{await fn();resultados.push({nombre,estado:'correcto'});}
  catch(e){
    if (e?.interrupcionHTTP) throw e;
console.error(nombre,e);resultados.push({nombre,estado:'fallido',error:e.message});}
}
function crear(nombre,n,c,modo='normal'){
  const inicio=new Date(fecha+'T12:00:00Z');inicio.setUTCDate(inicio.getUTCDate()-25);
  const identidad={prueba:prefijo+'-'+nombre,lote:'LOTE-L6',equipo:'EQUIPO-L6'};
  const niveles=Array.from({length:n},(_,i)=>({nombre:'Nivel '+(i+1),tipo:['bajo','normal','alto'][i],mediciones:Array.from({length:20},(_,j)=>{
    const d=new Date(inicio);d.setUTCDate(d.getUTCDate()+Math.floor(j/c));
    let valor=100*(i+1)+(j%2?1:-1);
    if(i===0&&modo==='atipico'&&j===19)valor=150;
    if(i===0&&modo==='empate')valor=j===18?50:j===19?150:100;
    return {fecha:dia(d),valor};
  })}));
  return {identidad,niveles};
}
async function registrar(b){
  const r=await solicitar('POST','/registrar-completo',201,{...b.identidad,niveles:b.niveles});
  assert.equal(r.totalMedicionesGuardadas,b.niveles.length*20);
  const aa=await Analisis.find(b.identidad).sort({nivelControl:1}).lean();
  assert.equal(aa.length,b.niveles.length);
  for(const [i,a] of aa.entries()){
    assert.equal(a.nivelControl,b.niveles[i].nombre);
    const ms=await Medicion.find({analisisId:a._id}).sort({fecha:1,ordenAnalitico:1,_id:1}).lean();
    assert.equal(ms.length,20);
    assert.deepEqual(ms.map(m=>({fecha:dia(m.fecha),valor:m.valor})),b.niveles[i].mediciones);
    assert.ok(ms.every(m=>m.nivelControl===a.nivelControl));
  }
  return aa;
}
function estadisticas(a,vs){
  const media=vs.reduce((s,v)=>s+v,0)/vs.length;
  const de=Math.sqrt(vs.reduce((s,v)=>s+(v-media)**2,0)/(vs.length-1));
  assert.equal(a.estado,'completo');assert.equal(a.totalMedicionesValidas,20);
  assert.equal(a.media,Number(media.toFixed(4)));assert.equal(a.desviacionEstandar,Number(de.toFixed(4)));
  assert.equal(a.coeficienteVariacion,Number((de/Math.abs(media)*100).toFixed(4)));
  assert.equal(a.mediciones.length,20);
}
async function recuperar(b,a){
  const q=new URLSearchParams({...b.identidad,nivelControl:a.nivelControl});
  const r=await solicitar('GET','/mediciones-por-nivel?'+q,200);
  const encontrado=a.estado==='completo'?r.ultimoAnalisisCompleto:r.analisisActivo;
  assert.equal(encontrado.id,String(a._id));assert.equal(encontrado.estado,a.estado);
  assert.equal(encontrado.totalMedicionesValidas,a.totalMedicionesValidas);
}
async function sospechosa(a,b){
  assert.equal(a.estado,'pendiente_revision');assert.equal(a.totalMedicionesValidas,19);
  assert.equal(a.analisisGrubbs.esAtipico,true);
  const ms=await Medicion.find({analisisId:a._id,estado:'pendiente_revision'}).lean();
  assert.equal(ms.length,1);assert.equal(ms[0].valor,150);
  assert.equal(dia(ms[0].fecha),b.niveles[0].mediciones[19].fecha);
  assert.equal(String(a.analisisGrubbs.medicionSospechosa.id),String(ms[0]._id));
  return ms[0];
}
async function main(){
  await verificarServidor();
  assert.equal(process.env.MODO_PRUEBAS,'true');assert.equal(process.env.CONFIRMAR_SERVIDOR_PRUEBAS,base);
  await mongoose.connect(process.env.MONGODB_URI,{dbName:base,autoIndex:false,autoCreate:false});
  assert.equal(mongoose.connection.name,base);
  for(const [n,c] of [[1,1],[1,2],[2,1],[2,2],[3,1],[3,2]])await probar(`normal ${n} niveles x ${c}`,async()=>{
    const b=crear(`normal-${n}-${c}`,n,c);const aa=await registrar(b);
    for(const [i,a] of aa.entries()){estadisticas(a,b.niveles[i].mediciones.map(m=>m.valor));assert.equal(a.analisisGrubbs.esAtipico,false);await recuperar(b,a);}
  });
  await probar('atipico, exclusion, reemplazo e independencia de niveles',async()=>{
    const b=crear('exclusion',3,2,'atipico');const [a,...otros]=await registrar(b);const m=await sospechosa(a,b);await recuperar(b,a);
    for(const [i,x] of otros.entries())estadisticas(x,b.niveles[i+1].mediciones.map(m=>m.valor));
    const ruta='/revisar-medicion/'+m._id, rep='/agregar-reemplazo/'+a._id, ree='/reevaluar-grubbs/'+a._id;
    const cuerpo={decision:'excluir',observaciones:'Investigacion ficticia L6',motivo:'Error simulado',autorizadoPor:'Responsable ficticio L6'};
    await solicitar('PATCH',ruta,400,{...cuerpo,decision:'eliminar'});
    await solicitar('PATCH',ruta,400,{...cuerpo,observaciones:''});
    await solicitar('PATCH',ruta,400,{...cuerpo,autorizadoPor:''});
    await solicitar('PATCH',ruta,200,cuerpo);
    const excluida=await Medicion.findById(m._id).lean();assert.equal(excluida.estado,'excluida');assert.equal(excluida.valor,150);assert.equal(excluida.investigacion.observaciones,cuerpo.observaciones);assert.equal(excluida.exclusion.motivo,cuerpo.motivo);assert.equal(excluida.exclusion.autorizadoPor,cuerpo.autorizadoPor);
    await solicitar('PATCH',ruta,409,cuerpo);
    const pendiente=await Analisis.findById(a._id).lean();assert.equal(pendiente.estado,'requiere_reemplazo');assert.equal(pendiente.totalMedicionesValidas,19);assert.equal(pendiente.media,null);
    const r19=await solicitar('GET',ree,409);assert.equal(r19.totalCandidatas,19);
    const reemplazo={fecha,valor:101};const headers={'Idempotency-Key':prefijo+'-rep'};
    await solicitar('POST',rep,400,reemplazo);
    const r=await solicitar('POST',rep,201,reemplazo,headers);assert.equal(r.resumen.estado,'completo');assert.equal(r.resumen.totalRegistradas,21);assert.equal(r.resumen.totalValidas,20);
    const repetida=await solicitar('POST',rep,200,reemplazo,headers);assert.equal(repetida.codigo,'SOLICITUD_REPETIDA');assert.equal(repetida.medicion._id,r.medicion._id);
    await solicitar('POST',rep,409,{...reemplazo,valor:103},headers);
    const final=await solicitar('GET',ree,200);assert.equal(final.resultadoGrubbs.esAtipico,false);assert.equal(final.totalCandidatas,20);assert.equal(final.totalExcluidas,1);
    const ms=await Medicion.find({analisisId:a._id}).lean();assert.equal(ms.length,21);assert.equal(ms.filter(m=>m.estado==='excluida').length,1);
    const validas=ms.filter(m=>m.estado==='valida');assert.equal(validas.length,20);assert.ok(validas.every(m=>m.valor!==150));
    const completo=await Analisis.findById(a._id).lean();estadisticas(completo,validas.map(m=>m.valor));await recuperar(b,completo);
    for(const x of otros){const actual=await Analisis.findById(x._id).lean();assert.deepEqual(actual,x);await recuperar(b,actual);}
  });
  await probar('atipico conservado con investigacion',async()=>{
    const b=crear('conservar',1,1,'atipico');const [a]=await registrar(b);const m=await sospechosa(a,b);
    await solicitar('PATCH','/revisar-medicion/'+m._id,200,{decision:'conservar',observaciones:'Investigacion ficticia L6: conservar'});
    const actual=await Medicion.findById(m._id).lean();assert.equal(actual.estado,'valida');assert.equal(actual.decisionRevision,'conservar');assert.ok(actual.investigacion.fechaRevision);
    const completo=await Analisis.findById(a._id).lean();estadisticas(completo,b.niveles[0].mediciones.map(m=>m.valor));await recuperar(b,completo);
  });
  await probar('empate significativo e independencia de niveles',async()=>{
    const b=crear('empate',2,2,'empate');const [a,otro]=await registrar(b);
    assert.equal(a.estado,'requiere_revision_empate');assert.equal(a.totalMedicionesValidas,0);assert.equal(a.analisisGrubbs.requiereRevisionEmpate,true);
    estadisticas(otro,b.niveles[1].mediciones.map(m=>m.valor));await recuperar(b,a);await recuperar(b,otro);
  });
  console.table(resultados);const exitosas=resultados.filter(r=>r.estado==='correcto').length;
  console.log('RESUMEN FINAL L6',{totalPruebas:9,pruebasExitosas:exitosas,pruebasFallidas:resultados.length-exitosas,prefijo});
  if(exitosas!==9)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>mongoose.disconnect());
