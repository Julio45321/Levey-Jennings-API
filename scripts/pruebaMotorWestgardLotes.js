const assert = require('node:assert/strict');
const { validarHistorialIntegradoWestgard, validarMedicionesIntracorridaIntegradasWestgard, evaluarWestgardAutomatico } = require('../utils/westgard');
const id = n => n.toString(16).padStart(24,'0');
function escenario() {
    const mediciones = [1,2].map(n => ({ medicionId:id(n), corridaId:id(10), prueba:'Glucosa', equipo:'Equipo 1', nivelControl:`Nivel ${n}`, lote:`Lote ${n}`, parametroId:id(n+20), versionParametros:id(n+20), version:1, mediaObjetivo:100*n, desviacionEstandarObjetivo:2, valor:100*n, zScore:0, fecha:'2026-12-10', tipoMedicion:'seguimiento', esCorridaActual:true, numeroMedicion:1 }));
    return { historialIntegrado:true, corridaIdActual:id(10), prueba:'Glucosa', equipo:'Equipo 1', fechaCorrida:'2026-12-10', totalNiveles:2, nivelesControl:['Nivel 1','Nivel 2'], lotesPorNivel:{'Nivel 1':'Lote 1','Nivel 2':'Lote 2'}, aplicaEvaluacionCombinada:true, medicionesIntracorrida:mediciones, medicionesIndividuales:mediciones, medicionesCombinadas:mediciones, totalMedicionesActuales:2,totalMedicionesIndividuales:2,totalMedicionesCombinadas:2,totalMedicionesHistoricasIndividuales:0,totalMedicionesHistoricasCombinadas:0 };
}
let exitosas=0;
function prueba(nombre, fn) { fn(); exitosas++; console.log('CORRECTO: '+nombre); }
prueba('estructura con lotes independientes',()=>assert.equal(validarHistorialIntegradoWestgard(escenario()).estructuraValidada,true));
prueba('rechaza lote global simultaneo',()=>{const e=escenario();e.lote='Lote 1';assert.throws(()=>validarHistorialIntegradoWestgard(e),/lotes independientes/);});
prueba('rechaza mapa incompleto',()=>{const e=escenario();delete e.lotesPorNivel['Nivel 2'];assert.throws(()=>validarHistorialIntegradoWestgard(e),/lotes independientes/);});
prueba('rechaza lote cruzado',()=>{const e=escenario();e.medicionesIntracorrida[1].lote='Lote 1';assert.throws(()=>validarMedicionesIntracorridaIntegradasWestgard(e),/incompatible para lote/);});
prueba('acepta mediciones con lote propio',()=>validarMedicionesIntracorridaIntegradasWestgard(escenario()));
prueba('motor evalua lotes independientes',()=>{const r=evaluarWestgardAutomatico({historialIntegrado:escenario()});assert.equal(r.totalRechazos,0);});
console.log({totalPruebas:6,pruebasExitosas:exitosas,persistenciaRealizada:false});
