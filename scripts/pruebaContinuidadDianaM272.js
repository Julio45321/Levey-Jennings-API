const assert = require('node:assert/strict');
const { prepararDianaHistorica } = require('../services/graficasCCI_V2.service');
const { generarGraficaDiana } = require('../utils/grafica');
const id = n => n.toString(16).padStart(24,'0');
const comun = {departamentoId:id(1),analitoId:id(2),equipoId:id(3),versionConfiguracion:1,nivelControl:'Nivel 1'};
const a = {...comun,_id:id(4),claveEstadistica:'a'.repeat(64),loteControl:'A'};
const b = {...comun,_id:id(5),claveEstadistica:'b'.repeat(64),loteControl:'B'};
function crear(c,n,valor,minimo,media,maximo,tipoMedicion='inicial') {
 const control={nivelControl:c.nivelControl,cicloEstadisticoId:c._id,claveEstadistica:c.claveEstadistica,loteControl:c.loteControl};
 const corrida={...comun,_id:id(n+100),controles:[control]};
 const dentroRango=valor>=minimo&&valor<=maximo;
 const medicion={...comun,...control,_id:id(n),corridaId:corrida._id,lote:c.loteControl,prueba:'Glucosa ficticia',equipo:'Equipo ficticio',fecha:new Date(Date.UTC(2026,11,n)),valor,tipoMedicion,estado:'valida',evaluacionDiana:{...control,parametroDianaId:c===a?id(200):id(201),version:1,unidadMedida:'mg/dL',minimo,media,maximo,valor,dentroRango,estado:valor<minimo?'debajo_rango':valor>maximo?'encima_rango':'dentro_rango'}};
 return {medicion,corrida};
}
const filas=[crear(a,10,92,90,100,110),crear(a,11,111,90,100,110,'seguimiento'),crear(b,12,92,95,105,115),crear(b,13,112,95,105,115)];
const ms=filas.map(f=>f.medicion),cs=filas.map(f=>f.corrida);
const preparar=(mediciones=ms,ciclos=[a,b],corridaId)=>prepararDianaHistorica(b,ciclos,mediciones,cs,corridaId);
(async()=>{
 let total=0;
 const prueba=(nombre,fn)=>{fn();total++;console.log('CORRECTO:',nombre);};
 const d=preparar();
 prueba('continuidad entre dos ciclos',()=>assert.deepEqual(d.resultados.map(r=>r.valor),[92,111,92,112]));
 prueba('limites originales por punto',()=>assert.deepEqual(d.resultados.map(r=>[r.minimo,r.media,r.maximo]),[[90,100,110],[90,100,110],[95,105,115],[95,105,115]]));
 prueba('clasificacion por intervalo original',()=>assert.deepEqual(d.resultados.map(r=>r.dentroRango),[true,false,false,true]));
 prueba('destacar ultima medicion',()=>assert.deepEqual(d.medicionesDestacadas,[ms[3]._id]));
 prueba('destacar corrida solicitada',()=>assert.deepEqual(preparar(ms,[a,b],ms[2].corridaId).medicionesDestacadas,[ms[2]._id]));
 prueba('rechazar corrida de otro ciclo',()=>assert.throws(()=>preparar(ms,[a,b],ms[0].corridaId),{status:404}));
 prueba('rechazar ciclo de otro nivel',()=>assert.throws(()=>preparar(ms,[{...a,nivelControl:'Nivel 2'},b]),{status:409}));
 prueba('rechazar evidencia alterada',()=>assert.throws(()=>preparar([{...ms[0],evaluacionDiana:{...ms[0].evaluacionDiana,dentroRango:false}},...ms.slice(1)]),{status:409}));
 prueba('rechazar unidad incompatible',()=>assert.throws(()=>preparar(ms.map((m,i)=>i<2?m:{...m,evaluacionDiana:{...m.evaluacionDiana,unidadMedida:'mmol/L'}})),{status:409}));
 for(const [nombre,datos] of [['png historico',d],['png historico primer punto',preparar([ms[2]])]]){
  const png=await generarGraficaDiana(datos);
  prueba(nombre,()=>assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a'));
 }
 console.log({totalPruebas:total,pruebasExitosas:total,persistenciaRealizada:false});
})().catch(e=>{console.error(e);process.exitCode=1;});
