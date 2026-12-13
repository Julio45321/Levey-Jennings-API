const assert = require('node:assert/strict');
const { prepararDiana } = require('../services/graficasCCI_V2.service');
const { generarGraficaDiana } = require('../utils/grafica');
const id = n => n.toString(16).padStart(24,'0');
const ciclo = {_id:id(1),claveEstadistica:'a'.repeat(64),nivelControl:'Nivel 1',loteControl:'FICTICIO',departamentoId:id(2),analitoId:id(3),equipoId:id(4),versionConfiguracion:1};
const p = {parametroId:id(5),version:1,media:100,desviacionEstandar:2};
const comun = {departamentoId:ciclo.departamentoId,analitoId:ciclo.analitoId,equipoId:ciclo.equipoId,versionConfiguracion:1};
const control = {nivelControl:ciclo.nivelControl,loteControl:ciclo.loteControl,cicloEstadisticoId:ciclo._id,claveEstadistica:ciclo.claveEstadistica};
const m = {...comun,...control,_id:id(6),corridaId:id(7),lote:ciclo.loteControl,prueba:'Glucosa ficticia',equipo:'Equipo ficticio',fecha:new Date('2026-12-11'),valor:101,tipoMedicion:'inicial',estado:'valida',parametrosUtilizados:p};
const c = {...comun,_id:m.corridaId,controles:[control],evaluacionWestgard:{estado:'aceptado',versionEvaluacion:1,alertas:[],medicionesEvaluadas:[{medicionId:m._id,corridaId:m.corridaId,esCorridaActual:true,nivelControl:m.nivelControl,valor:m.valor,parametroId:p.parametroId,version:1,mediaObjetivo:100,desviacionEstandarObjetivo:2}]}};
const crear=(valor,extra={})=>({...m,valor,...extra,evaluacionDiana:{parametroDianaId:id(20),version:1,cicloEstadisticoId:ciclo._id,claveEstadistica:ciclo.claveEstadistica,nivelControl:ciclo.nivelControl,loteControl:ciclo.loteControl,unidadMedida:'mg/dL',minimo:90,media:100,maximo:110,valor,estado:valor<90?'debajo_rango':valor>110?'encima_rango':'dentro_rango',dentroRango:valor>=90&&valor<=110}});
(async()=>{
 let total=0;
 const prueba=(nombre,fn)=>{fn();total++;console.log('CORRECTO:',nombre);};
 const preparar=ms=>prepararDiana(ciclo,ms,[c]);
 const a=crear(90),b=crear(111,{_id:id(10),tipoMedicion:'seguimiento'});
 prueba('primer punto sin de',()=>assert.equal(preparar([a]).resultados.length,1));
 prueba('limites inclusivos',()=>assert.deepEqual(preparar([a,crear(110)]).resultados.map(r=>r.dentroRango),[true,true]));
 prueba('fuera de intervalo',()=>assert.deepEqual(preparar([crear(89),b]).resultados.map(r=>r.dentroRango),[false,false]));
 prueba('continuidad inicial y seguimiento',()=>assert.deepEqual(preparar([a,b]).resultados.map(r=>r.valor),[90,111]));
 prueba('referencia incompatible',()=>assert.throws(()=>preparar([a,{...b,evaluacionDiana:{...b.evaluacionDiana,maximo:112}}]),{status:409}));
 prueba('ciclo ajeno',()=>assert.throws(()=>preparar([{...a,cicloEstadisticoId:id(99)}]),{status:409}));
 prueba('evidencia inconsistente',()=>assert.throws(()=>preparar([{...a,evaluacionDiana:{...a.evaluacionDiana,dentroRango:false}}]),{status:409}));
 prueba('exclusion rechazada',()=>assert.throws(()=>preparar([{...a,estado:'excluida'}]),{status:409}));
 for(const [nombre,d] of [['png primer punto',preparar([a])],['png puntos conectados',preparar([a,b])]]){const png=await generarGraficaDiana(d);prueba(nombre,()=>assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a'));}
 console.log({totalPruebas:total,pruebasExitosas:total,persistenciaRealizada:false});
})().catch(e=>{console.error(e);process.exitCode=1;});
