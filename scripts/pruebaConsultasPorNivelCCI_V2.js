const assert = require('node:assert/strict');
const { generarIdentidadEstadistica, ESQUEMA_POR_NIVEL } = require('../utils/identidadEstadisticaCCI_V2');
const { construirConsultaEstadistica } = require('../utils/consultasEstadisticasCCI_V2');
const base = { departamentoId:'a'.repeat(24), analitoId:'b'.repeat(24), equipoId:'c'.repeat(24), cicloEstadisticoId:'d'.repeat(24), versionConfiguracion:1, loteControl:'CTRL-001', nivelControl:'Nivel 1' };
const a = generarIdentidadEstadistica({...base, esquema:ESQUEMA_POR_NIVEL});
const b = generarIdentidadEstadistica({...base, esquema:ESQUEMA_POR_NIVEL, nivelControl:'Nivel 2', loteControl:'CTRL-002'});
const anterior = {...generarIdentidadEstadistica(base), nivelControl:'Nivel 1'};
const pruebas = [
 ['consulta individual',()=>assert.equal(construirConsultaEstadistica(a).nivelControl,'Nivel 1')],
 ['claves independientes',()=>assert.notEqual(construirConsultaEstadistica(a).claveEstadistica,construirConsultaEstadistica(b).claveEstadistica)],
 ['nivel alterado',()=>assert.throws(()=>construirConsultaEstadistica({...a,nivelControl:'Nivel 2'}))],
 ['lote alterado',()=>assert.throws(()=>construirConsultaEstadistica({...a,loteControl:'CTRL-002'}))],
 ['ciclo alterado',()=>assert.throws(()=>construirConsultaEstadistica({...a,cicloEstadisticoId:'e'.repeat(24)}))],
 ['consulta global nueva rechazada',()=>assert.throws(()=>construirConsultaEstadistica(a,{porNivel:false}))],
 ['consulta global anterior conservada',()=>assert.equal(construirConsultaEstadistica(anterior,{porNivel:false}).claveEstadistica,anterior.claveEstadistica)],
 ['consulta anterior individual conservada',()=>assert.equal(construirConsultaEstadistica(anterior).nivelControl,'Nivel 1')]
];
for(const [nombre, prueba] of pruebas){prueba();console.log('CORRECTO:',nombre);}
console.log({totalPruebas:pruebas.length,pruebasExitosas:pruebas.length,persistenciaRealizada:false});
