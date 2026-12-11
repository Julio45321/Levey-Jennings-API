const assert = require('node:assert/strict');
const { generarIdentidadEstadistica, ESQUEMA_POR_NIVEL } = require('../utils/identidadEstadisticaCCI_V2');
const { construirFiltrosWestgardPorNivel } = require('../utils/consultasWestgardPorNivel');
const comun = { departamentoId:'a'.repeat(24), analitoId:'b'.repeat(24), equipoId:'c'.repeat(24), versionConfiguracion:1 };
const niveles = ['Nivel 1','Nivel 2','Nivel 3'];
function corrida() {
    return {...comun,niveles:niveles.map(nombre=>({nombre})),controles:niveles.map((nivelControl,i)=>{
        const {claveEstadistica,cicloEstadisticoId,loteControl}=generarIdentidadEstadistica({...comun,esquema:ESQUEMA_POR_NIVEL,nivelControl,loteControl:`CTRL-${i+1}`,cicloEstadisticoId:String(i+1).repeat(24)});
        return {nivelControl,claveEstadistica,cicloEstadisticoId,loteControl};
    })};
}
let total=0;
function prueba(nombre,fn){fn();total++;console.log('CORRECTO:',nombre);}
prueba('tres filtros independientes',()=>{const r=construirFiltrosWestgardPorNivel(corrida(),niveles);assert.equal(r.filtros.length,3);assert.equal(new Set(r.filtros.map(f=>f.claveEstadistica)).size,3);assert.deepEqual(r.filtroMediciones,{$or:r.filtros});});
prueba('corrida mixta excluye nivel inicial',()=>{const r=construirFiltrosWestgardPorNivel(corrida(),['Nivel 2']);assert.equal(r.filtros.length,1);assert.equal(r.filtros[0].nivelControl,'Nivel 2');});
prueba('sin seguimiento no consulta global',()=>assert.equal(construirFiltrosWestgardPorNivel(corrida(),[]).filtroMediciones,null));
prueba('nivel desconocido rechazado',()=>assert.throws(()=>construirFiltrosWestgardPorNivel(corrida(),['Nivel 4'])));
prueba('nivel duplicado rechazado',()=>assert.throws(()=>construirFiltrosWestgardPorNivel(corrida(),['Nivel 1','Nivel 1'])));
prueba('clave intercambiada rechazada',()=>{const c=corrida();c.controles[0].claveEstadistica=c.controles[1].claveEstadistica;assert.throws(()=>construirFiltrosWestgardPorNivel(c,niveles));});
console.log({totalPruebas:total,pruebasExitosas:total,persistenciaRealizada:false});
