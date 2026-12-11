const assert = require('node:assert/strict');
const { prepararPreliminar } = require('../services/graficasCCI_V2.service');
const { generarGraficaLeveyJennings } = require('../utils/grafica');
const id = n => n.toString(16).padStart(24,'0');
const ciclo = {_id:id(1),claveEstadistica:'a'.repeat(64),nivelControl:'Nivel 1',loteControl:'FICTICIO',departamentoId:id(2),analitoId:id(3),equipoId:id(4),versionConfiguracion:1};
const p = {parametroId:id(5),version:1,media:100,desviacionEstandar:2};
const comun = {departamentoId:ciclo.departamentoId,analitoId:ciclo.analitoId,equipoId:ciclo.equipoId,versionConfiguracion:1};
const control = {nivelControl:ciclo.nivelControl,loteControl:ciclo.loteControl,cicloEstadisticoId:ciclo._id,claveEstadistica:ciclo.claveEstadistica};
const m = {...comun,...control,_id:id(6),corridaId:id(7),lote:ciclo.loteControl,prueba:'Glucosa ficticia',equipo:'Equipo ficticio',fecha:new Date('2026-12-11'),valor:101,tipoMedicion:'inicial',estado:'valida',parametrosUtilizados:p};
const c = {...comun,_id:m.corridaId,controles:[control],evaluacionWestgard:{estado:'aceptado',versionEvaluacion:1,alertas:[],medicionesEvaluadas:[{medicionId:m._id,corridaId:m.corridaId,esCorridaActual:true,nivelControl:m.nivelControl,valor:m.valor,parametroId:p.parametroId,version:1,mediaObjetivo:100,desviacionEstandarObjetivo:2}]}};
(async()=>{
 let total=0;
 const prueba=(nombre,fn)=>{fn();total++;console.log('CORRECTO:',nombre);};
 const preparar=(ms,cs=[c],rid)=>prepararPreliminar(ciclo,ms,cs,rid);
 const segundo={...m,_id:id(10),valor:103};
 const uno=preparar([m]);
 prueba('una medicion sin limites',()=>assert.equal(uno.sinLimites,true));
 prueba('desviacion cero sin limites',()=>assert.equal(preparar([m,{...segundo,valor:101}]).sinLimites,true));
 const dos=preparar([m,segundo]);
 prueba('media y desviacion muestral',()=>{assert.equal(dos.media,102);assert.equal(dos.desviacionEstandar,Math.sqrt(2));});
 prueba('pendiente visible sin incluir en estadisticas',()=>{const d=preparar([m,{...segundo,estado:'pendiente_revision'}]);assert.equal(d.resultados.length,2);assert.equal(d.media,101);assert.equal(d.sinLimites,true);});
 prueba('exclusion rechazada',()=>assert.throws(()=>preparar([{...m,estado:'excluida'}]),{status:409}));
 prueba('ciclo ajeno rechazado',()=>assert.throws(()=>preparar([{...m,cicloEstadisticoId:id(9)}]),{status:409}));
 prueba('corrida ajena rechazada',()=>assert.throws(()=>preparar([m],[c],id(9)),{status:404}));
 prueba('sin mediciones',()=>assert.throws(()=>preparar([]),{status:404}));
 prueba('destacar corrida sin westgard',()=>{const d=preparar([m,segundo],[c],c._id);assert.equal(d.medicionesDestacadas.length,2);assert.deepEqual(d.alertas,[]);});
 for(const [nombre,d] of [['png sin limites',uno],['png con limites preliminares',dos]]) {const png=await generarGraficaLeveyJennings(d);prueba(nombre,()=>assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a'));}
 console.log({totalPruebas:total,pruebasExitosas:total,persistenciaRealizada:false});
})().catch(e=>{console.error(e);process.exitCode=1;});
