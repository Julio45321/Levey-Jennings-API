const assert = require('node:assert/strict');
const {
  evaluarWestgardAutomatico, obtenerConfiguracionDiariaWestgard,
  prepararVentanasCombinadasWestgard, evaluarCorridaWestgard,
} = require('../utils/westgard');
const {
  prepararHistorialCombinadoWestgard, integrarHistorialesWestgard,
} = require('../utils/historialWestgard');
const id = n => n.toString(16).padStart(24, '0');
let total = 0, exitosas = 0;
function prueba(nombre, fn) {
  total++;
  try { fn(); exitosas++; console.log('CORRECTO:', nombre); }
  catch (e) { console.error('ERROR:', nombre, e.message); process.exitCode = 1; }
}
function escenario(cantidades, dias = 1, obtenerZ = () => 0) {
  const niveles = cantidades.map((_,i)=>`Nivel ${i+1}`);
  const lotesPorNivel = Object.fromEntries(niveles.map(n=>[n,'Lote '+n]));
  const fecha = d => '2026-11-'+String(d).padStart(2,'0');
  const mediciones = [];
  for (let d=1; d<=dias; d++) {
    let orden = 0;
    cantidades.forEach((cantidad,i)=>{
      for (let numero=1;numero<=cantidad;numero++) {
        const z=obtenerZ(d,i,numero);
        mediciones.push({
          medicionId:id(1000+10*d+(++orden)), corridaId:id(100+d),
          nivelControl:niveles[i], prueba:'Glucosa', equipo:'Equipo',
          lote:lotesPorNivel[niveles[i]], parametroId:id(20+i), versionParametros:id(20+i),
          version:1, mediaObjetivo:100*(i+1), desviacionEstandarObjetivo:1,
          valor:100*(i+1)+z, zScore:z,
          fecha:fecha(d), tipoMedicion:'seguimiento', esCorridaActual:d===dias,
          numeroMedicion:numero, ordenAnalitico:orden,
        });
      }
    });
  }
  const actuales=mediciones.filter(m=>m.esCorridaActual);
  const combinadas=niveles.length>1?mediciones:[];
  return {historialIntegrado:true,corridaIdActual:id(100+dias),prueba:'Glucosa',
    equipo:'Equipo',fechaCorrida:fecha(dias),totalNiveles:niveles.length,
    nivelesControl:niveles,lotesPorNivel,aplicaEvaluacionCombinada:niveles.length>1,
    medicionesIntracorrida:actuales,medicionesIndividuales:mediciones,medicionesCombinadas:combinadas,
    totalMedicionesActuales:actuales.length,totalMedicionesIndividuales:mediciones.length,
    totalMedicionesCombinadas:combinadas.length,totalMedicionesHistoricasIndividuales:mediciones.length-actuales.length,
    totalMedicionesHistoricasCombinadas:niveles.length>1?mediciones.length-actuales.length:0};
}
const evaluar = e=>evaluarWestgardAutomatico({historialIntegrado:e});
for (let n=1;n<=3;n++) for(let mask=0;mask<(1<<n);mask++) {
  const cantidades=Array.from({length:n},(_,i)=>1+((mask>>i)&1));
  prueba('distribucion '+cantidades.join('+'),()=>{
    const e=escenario(cantidades), antes=structuredClone(e);
    const r=evaluar(e);
    assert.equal(r.medicionesEvaluadas.length,cantidades.reduce((a,b)=>a+b,0));
    assert.equal(r.totalRechazos,0);
    assert.equal(new Set(r.medicionesEvaluadas.map(m=>m.medicionId)).size,e.totalMedicionesActuales);
    assert.ok(r.reglasConfiguradas.includes(n===3?'2de3-2s':'2-2s'));
    assert.equal(r.reglasConfiguradas.includes('R-4s'),e.totalMedicionesActuales>=2);
    assert.deepEqual(e,antes);
  });
}
prueba('r-4s con dos mediciones reales del mismo nivel',()=>{
  const e=escenario([2,1],1,(_,i,n)=>i===0?(n===1?2.3:-2.2):0);
  assert.ok(evaluar(e).reglasDetectadas.includes('R-4s'));
});
prueba('4-1s y 10x con ventanas de 4 y 10 mediciones reales',()=>{
  const e=escenario([2,1],4,()=>1.5);
  const r=evaluar(e);
  assert.ok(r.reglasDetectadas.includes('4-1s'));assert.ok(r.reglasDetectadas.includes('10x'));
  for(const a of r.evaluacionCombinada.alertas){
    assert.equal(a.mediciones.length,a.regla==='4-1s'?4:10);
    assert.equal(new Set(a.mediciones.map(m=>m.medicionId)).size,a.mediciones.length);
    assert.equal(a.mediciones.at(-1).esCorridaActual,true);
  }
});
prueba('3-1s y 12x con tres niveles de cantidades distintas',()=>{
  const r=evaluar(escenario([1,2,1],4,()=>1.5));
  assert.ok(r.reglasDetectadas.includes('3-1s'));assert.ok(r.reglasDetectadas.includes('12x'));
});
prueba('2de3-2s en distribucion de cinco mediciones',()=>{
  const r=evaluar(escenario([2,1,2],1,(_,i)=>i===0?2.5:0));
  assert.ok(r.reglasDetectadas.includes('2de3-2s'));
});
prueba('no fabricar ventanas si falta historial',()=>{
  const r=evaluar(escenario([2,1],1,()=>1.5));
  assert.ok(!r.reglasDetectadas.includes('4-1s'));assert.ok(!r.reglasDetectadas.includes('10x'));
  assert.ok(r.reglasPendientes.length>0);
});
prueba('rechazar tres mediciones en un solo nivel',()=>assert.throws(()=>evaluar(escenario([3,1]))));
prueba('rechazar numero duplicado',()=>{
  const e=escenario([2,1]);e.medicionesIntracorrida[1].numeroMedicion=1;
  assert.throws(()=>evaluar(e),/numero.*duplicado/i);
});
prueba('rechazar identificador duplicado',()=>{
  const e=escenario([2,1]);e.medicionesIntracorrida[1].medicionId=e.medicionesIntracorrida[0].medicionId;
  assert.throws(()=>evaluar(e),/duplicadas/i);
});
prueba('rechazar lote cruzado',()=>{
  const e=escenario([2,1]);e.medicionesIntracorrida[1].lote=e.lotesPorNivel['Nivel 2'];
  assert.throws(()=>evaluar(e),/lote/i);
});
prueba('motor directo rechaza tres mediciones en un nivel',()=>{
  const e=escenario([2,1]);
  const mediciones=e.medicionesIntracorrida.map(m=>({...m,nivelControl:'Nivel 1'}));
  assert.throws(()=>evaluarCorridaWestgard({corridaId:e.corridaIdActual,totalNiveles:2,totalMediciones:3,mediciones}),/Distribucion/);
});
prueba('ventanas combinadas rechazan cambio de distribucion con el mismo total',()=>{
  const e=escenario([2,1],2,()=>1.5);
  const ms=e.medicionesIndividuales;
  // cambiar las cantidades historicas sin alterar la cantidad total
  const h=ms.filter(m=>!m.esCorridaActual);
  Object.assign(h[1],{nivelControl:'Nivel 2',numeroMedicion:1,lote:h[2].lote,parametroId:h[2].parametroId,
    versionParametros:h[2].versionParametros,mediaObjetivo:h[2].mediaObjetivo,valor:h[2].valor});
  h[2].numeroMedicion=2;
  const r=prepararVentanasCombinadasWestgard({totalNiveles:2,totalMediciones:3,mediciones:ms,corridaIdActual:e.corridaIdActual});
  assert.ok(r.ventanasNoDisponibles.some(v=>v.estado==='configuracion_incompatible'));
  assert.ok(!r.ventanasDisponibles.some(v=>v.alcance==='historico_combinado'));
});
prueba('rechazar cantidad total invalida',()=>assert.throws(()=>obtenerConfiguracionDiariaWestgard(2,5)));
function preparar(e, incompatible=false) {
  const actuales={medicionesActualesPreparadas:true,corridaId:e.corridaIdActual,
    prueba:e.prueba,equipo:e.equipo,lotesPorNivel:e.lotesPorNivel,fechaCorrida:e.fechaCorrida,totalNiveles:e.totalNiveles,
    totalMediciones:e.totalMedicionesActuales,mediciones:e.medicionesIntracorrida};
  const historicas=e.medicionesIndividuales.filter(m=>!m.esCorridaActual);
  const continuidad={continuidadVerificada:true,prueba:e.prueba,equipo:e.equipo,lotesPorNivel:e.lotesPorNivel,
    fechaCorrida:e.fechaCorrida,totalNiveles:e.totalNiveles,nivelesControl:e.nivelesControl,mediciones:historicas};
  const corridas=[...new Set(historicas.map(m=>m.corridaId))].map(cid=>{
    const ms=historicas.filter(m=>m.corridaId===cid);
    return {_id:cid,fechaCorrida:new Date(ms[0].fecha+'T12:00:00Z'),tipoCorrida:'seguimiento',N:ms.length,
      niveles:e.nivelesControl.map(n=>({nombre:n,tipoMedicion:'seguimiento',cantidadMediciones:ms.filter(m=>m.nivelControl===n).length}))};
  });
  if(incompatible) {
    const ultima=corridas.at(-1);
    ultima.niveles[0].cantidadMediciones=1;ultima.niveles[1].cantidadMediciones=2;
  }
  const cronologia={cronologiaRecuperada:true,ordenEntreCorridasDeterminado:true,prueba:e.prueba,equipo:e.equipo,
    fechaCorridaActual:e.fechaCorrida,corridas,compatibilidadPorCorrida:new Map(corridas.map(c=>[c._id,{combinada:true}]))};
  const h=prepararHistorialCombinadoWestgard({medicionesActualesPreparadas:actuales,continuidadMultinivel:continuidad,cronologia});
  const integrado=integrarHistorialesWestgard({medicionesActualesPreparadas:actuales,continuidadMultinivel:continuidad,historialCombinado:h});
  return {h,integrado};
}
prueba('preparar historial combinado con tres dias previos 2+1',()=>{
  const {h,integrado}=preparar(escenario([2,1],4,()=>1.5));
  assert.equal(h.totalCorridasCompatibles,3);assert.equal(h.totalMedicionesHistoricas,9);
  assert.ok(evaluar(integrado).reglasDetectadas.includes('10x'));
});
prueba('interrumpir historial combinado si cambia la cantidad por nivel',()=>{
  const {h,integrado}=preparar(escenario([2,1],4,()=>1.5),true);
  assert.equal(h.totalCorridasCompatibles,0);assert.equal(h.interrupcion.motivo,'composicion_de_niveles_incompatible');
  assert.ok(!evaluar(integrado).evaluacionCombinada.alertas.some(a=>a.regla==='10x'));
});
console.log({totalPruebas:total,pruebasExitosas:exitosas,pruebasFallidas:total-exitosas,persistenciaRealizada:false});
