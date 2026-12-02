const { verificarServidor, solicitarSeguro } = require('./seguridadRegresionL987');
require('dotenv').config({quiet:true});
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Corrida = require('../models/corridaControl');
const Medicion = require('../models/medicion');
const Parametro = require('../models/parametroControl');
const Analisis = require('../models/analisis');
const {obtenerFechaLaboratorio} = require('../utils/fechasLaboratorio');
const prefijo = 'L86-FICTICIO-'+Date.now();
const hoy = obtenerFechaLaboratorio();
const fecha = d => new Date(Date.parse(hoy+'T12:00:00Z')+d*86400000).toISOString().slice(0,10);
const dia = f => new Date(f).toISOString().slice(0,10);
async function post(ruta,body){
 const r=await solicitarSeguro('http://127.0.0.1:3000/api/control/'+ruta,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const datos=await r.json();
 assert.equal(r.status,201,JSON.stringify(datos));
 return datos;
}
async function preparar(id,n){
 const activacion=new Date(fecha(-40)+'T12:00:00Z');
 await Parametro.collection.insertMany(Array.from({length:n},(_,i)=>({...id,nivelControl:'Nivel '+(i+1),media:100*(i+1),desviacionEstandar:2,version:1,estado:'validado',activo:true,fechaValidacion:activacion,validadoPor:'prueba automatizada',fechaActivacion:activacion,activadoPor:'prueba automatizada',fechaDesactivacion:null,desactivadoPor:null,createdAt:new Date(),updatedAt:new Date()})));
}
function resumen(co){
 const e=co.evaluacionWestgard;
 const lista=k=>[...e[k]].sort();
 const evidencia=m=>({fecha:dia(m.fecha),nivel:m.nivelControl,valor:m.valor,z:m.zScore,actual:m.esCorridaActual,numero:m.numeroMedicion});
 return {estado:co.estado,N:co.N,tipo:co.tipoCorrida,estadoEvaluacion:e.estado,completa:e.evaluacionCompleta,pendientes:e.totalEvaluacionesPendientes,configuradas:lista('reglasConfiguradas'),evaluadas:lista('reglasEvaluadas'),noEvaluadas:lista('reglasNoEvaluadas'),detectadas:lista('reglasDetectadas'),reglasPendientes:lista('reglasPendientes'),rechazos:e.totalRechazos,advertencias:e.totalAdvertencias,actuales:e.medicionesEvaluadas.map(evidencia),alertas:e.alertas.map(a=>({regla:a.regla,tipo:a.tipo,origen:a.origen,alcance:a.alcance,error:a.tipoError,evidencia:a.evidencia.mediciones?.map(evidencia),lado:a.evidencia.lado,valor:a.evidencia.valor,z:a.evidencia.zScore})).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))};
}
async function caso(nombre,n,c,z,regla){
 const id=s=>({prueba:prefijo+'-'+nombre+'-'+s,lote:'LOTE-L86',equipo:'EQUIPO-L86'});
 const a=id('completo'),b=id('diario');
 await preparar(a,n);await preparar(b,n);
 const dias=20/c;
 const valor=(i,d,k)=>100*(i+1)+2*z(i,d,k);
 const niveles=desplazamiento=>Array.from({length:n},(_,i)=>({nombre:'Nivel '+(i+1),tipo:['bajo','normal','alto'][i],mediciones:Array.from({length:20},(_,j)=>{const d=1-dias+Math.floor(j/c)+desplazamiento;return {fecha:fecha(d),valor:valor(i,d,j%c)};})}));
 // crear historiales equivalentes en la ventana compartida
 await post('registrar-completo',{...a,niveles:niveles(0)});
 await post('registrar-completo',{...b,niveles:niveles(-1)});
 const mediciones=Array.from({length:n},(_,i)=>Array.from({length:c},(_,k)=>({nivelControl:'Nivel '+(i+1),tipoNivel:['bajo','normal','alto'][i],numeroMedicion:k+1,fecha:hoy,valor:valor(i,0,k)}))).flat();
 assert.equal(obtenerFechaLaboratorio(),hoy,'cambio de fecha durante la prueba');
 await post('registrar-corrida',{...b,fechaCorrida:hoy,numeroNiveles:n,medicionesPorNivel:c,N:n*c,mediciones});
 const ca=await Corrida.find(a).sort({fechaCorrida:1}).lean();
 const cb=await Corrida.find(b).sort({fechaCorrida:1}).lean();
 assert.equal(ca.length,dias);assert.equal(cb.length,dias+1);
 assert.equal(await Medicion.countDocuments(a),20*n);assert.equal(await Medicion.countDocuments(b),20*n+n*c);
 const x=ca.at(-1),y=cb.at(-1);
 assert.equal(dia(x.fechaCorrida),hoy);assert.equal(dia(y.fechaCorrida),hoy);
 assert.deepEqual(resumen(x),resumen(y));
 if(regla)assert.ok(x.evaluacionWestgard.alertas.some(a=>a.regla===regla));
 else assert.equal(x.estado,'aceptada');
 console.log(nombre,'equivalencia verificada',x.estado);
}
async function main(){
  await verificarServidor();
 assert.equal(process.env.MODO_PRUEBAS,'true');assert.equal(process.env.CONFIRMAR_SERVIDOR_PRUEBAS,'westgard_integracion_test');
 await mongoose.connect(process.env.MONGODB_URI,{dbName:'westgard_integracion_test',autoIndex:false,autoCreate:false});
 assert.equal(mongoose.connection.name,'westgard_integracion_test');
 const resultados=[];
 for(const nombre of ['normal-3-1','normal-3-2']){
 const filtro={prueba:'L8-FICTICIO-1796062547383-'+nombre,lote:'LOTE-L8',equipo:'EQUIPO-L8'};
 const cantidades={corridas:await Corrida.countDocuments(filtro),mediciones:await Medicion.countDocuments(filtro),analisis:await Analisis.countDocuments(filtro),parametros:await Parametro.countDocuments(filtro)};
 console.log('transaccion anterior',nombre,cantidades);
 assert.equal(cantidades.corridas,0);assert.equal(cantidades.mediciones,0);assert.equal(cantidades.analisis,0);
 }
 const casos=[...[ [1,1],[1,2],[2,1],[2,2],[3,1],[3,2] ].map(([n,c])=>['normal-'+n+'-'+c,n,c,()=>0,null]),['10x',1,1,(_,d)=>d>=-9?0.5:0,'10x'],['4-1s',1,1,(_,d)=>d>=-3?1.5:0,'4-1s'],['2-2s',1,1,(_,d)=>d>=-1?2.5:0,'2-2s'],['combinada-10x',2,1,(_,d)=>d>=-4?0.5:0,'10x'],['1-3s',1,1,(_,d)=>d===0?4:0,'1-3s'],['1-2s',1,1,(_,d)=>d===0?2.5:0,'1-2s']];
 for(const args of casos){try{await caso(...args);resultados.push({caso:args[0],estado:'correcto'});}catch(e){
    if (e?.interrupcionHTTP) throw e;
console.error(args[0],e);resultados.push({caso:args[0],estado:'fallido'});}}
 console.table(resultados);const exitosas=resultados.filter(r=>r.estado==='correcto').length;
 console.log('RESUMEN L86',{totalPruebas:casos.length,pruebasExitosas:exitosas,pruebasFallidas:casos.length-exitosas,prefijo});if(exitosas!==casos.length)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>mongoose.disconnect());
