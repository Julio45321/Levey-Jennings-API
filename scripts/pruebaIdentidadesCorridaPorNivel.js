const assert = require('node:assert/strict');
const { generarIdentidadEstadistica, ESQUEMA_POR_NIVEL } = require('../utils/identidadEstadisticaCCI_V2');
const { validarIdentidadesPorNivel } = require('../utils/identidadesCorridaPorNivel');
const base = { departamentoId:'a'.repeat(24), analitoId:'b'.repeat(24), equipoId:'c'.repeat(24), versionConfiguracion:1 };
const niveles = ['Nivel 1','Nivel 2','Nivel 3'];
const controles = niveles.map((nivelControl,i) => {
    const identidad = generarIdentidadEstadistica({...base, esquema:ESQUEMA_POR_NIVEL,nivelControl,loteControl:'CONTROL00'+(i+1),cicloEstadisticoId:String(i+1).repeat(24)});
    return {nivelControl,loteControl:identidad.loteControl,cicloEstadisticoId:identidad.cicloEstadisticoId,claveEstadistica:identidad.claveEstadistica};
});
const datos = {...base,controles};
const pruebas = [
    ['tres niveles independientes',()=>assert.equal(validarIdentidadesPorNivel(datos,niveles).size,3)],
    ['nivel faltante',()=>assert.throws(()=>validarIdentidadesPorNivel({...datos,controles:controles.slice(1)},niveles))],
    ['nivel duplicado',()=>assert.throws(()=>validarIdentidadesPorNivel({...datos,controles:[controles[0],controles[0],controles[2]]},niveles))],
    ['lote alterado',()=>assert.throws(()=>validarIdentidadesPorNivel({...datos,controles:[{...controles[0],loteControl:'OTRO'},...controles.slice(1)]},niveles))],
    ['identidad global incompatible',()=>assert.throws(()=>validarIdentidadesPorNivel({...datos,lote:'GLOBAL'},niveles))],
    ['clave intercambiada',()=>assert.throws(()=>validarIdentidadesPorNivel({...datos,controles:[{...controles[0],claveEstadistica:controles[1].claveEstadistica},...controles.slice(1)]},niveles))]
];
for (const [nombre,prueba] of pruebas) { prueba(); console.log('CORRECTO: '+nombre); }
console.log({totalPruebas:pruebas.length,pruebasExitosas:pruebas.length,persistenciaRealizada:false});
