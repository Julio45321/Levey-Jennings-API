const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Analisis = require('../models/analisis');
const Medicion = require('../models/medicion');
const { generarIdentidadEstadistica, ESQUEMA_POR_NIVEL } = require('../utils/identidadEstadisticaCCI_V2');
const { crearAnalisisGrubbsAutomatico } = require('../services/grubbs.service');
process.env.CCI_V2_ENABLED = 'true';
const identidad = { esquema: ESQUEMA_POR_NIVEL, departamentoId:'1'.repeat(24), analitoId:'2'.repeat(24), equipoId:'3'.repeat(24), cicloEstadisticoId:'4'.repeat(24), nivelControl:'Nivel 1', loteControl:'CONTROL-001', lote:'CONTROL-001', versionConfiguracion:1, prueba:'Glucosa', equipo:'Equipo' };
Object.assign(identidad,generarIdentidadEstadistica(identidad));
const session={inTransaction:()=>true};
const originales=[Analisis.findOne,Analisis.create,Medicion.find,Medicion.updateMany,Medicion.updateOne];
async function caso(dias,n,atipico=false,habilitar40=true,fallo=false){
    const mediciones=Array.from({length:dias*n},(_,i)=>({...identidad,_id:(i+1).toString(16).padStart(24,'0'),corridaId:(100+Math.floor(i/n)).toString(16).padStart(24,'0'),fecha:new Date(Date.UTC(2026,10,1+Math.floor(i/n),12)),numeroMedicion:i%n+1,valor:atipico&&i===dias*n-1?150:98+i%5,estado:'valida',tipoMedicion:'inicial',analisisId:null}));
    let doc, vinculadas=0, marcadas=0;
    function q(v){return {sort(){return this;},session(s){assert.equal(s,session);return this;},lean:async()=>v};}
    Analisis.findOne=f=>q(f._id?doc:null);
    Analisis.create=async ([d],o)=>{assert.equal(o.session,session);doc=d;await new Analisis(d).validate();return [d];};
    Medicion.find=()=>q(mediciones);
    Medicion.updateMany=async(f,u,o)=>{assert.equal(o.session,session);assert.equal(o.runValidators,true);vinculadas=f._id.$in.length;return {acknowledged:true,matchedCount:vinculadas,modifiedCount:vinculadas-(fallo?1:0)};};
    Medicion.updateOne=async(f,u,o)=>{assert.equal(o.session,session);assert.equal(String(f._id),mediciones.at(-1)._id);marcadas++;return {acknowledged:true,matchedCount:1,modifiedCount:1};};
    const ejecutar=()=>crearAnalisisGrubbsAutomatico({...identidad,cantidadPorDia:n,session},{habilitar40});
    if(fallo){await assert.rejects(ejecutar,e=>e.codigo==='VINCULACION_GRUBBS_INCOMPLETA');return;}
    const r=await ejecutar();
    if(dias<20||n===2&&!habilitar40){assert.equal(r.creado,false);assert.equal(doc,undefined);assert.equal(vinculadas,0);return;}
    assert.equal(r.creado,true);assert.equal(doc.totalMediciones,20*n);assert.equal(doc.medicionesRequeridas,20*n);assert.equal(doc.totalMedicionesValidas,20*n-(atipico?1:0));assert.equal(vinculadas,20*n);assert.equal(marcadas,atipico?1:0);assert.equal(doc.estado,atipico?'pendiente_revision':'completo');assert.equal(doc.media===null,atipico);
}
(async()=>{let ok=0;try{for(const [nombre,args] of [['19 dias dobles',[19,2]],['20 dias simples',[20,1]],['20 dias dobles',[20,2]],['atipico en 40',[20,2,true]],['bloqueo ordinario',[20,2,false,false]],['vinculacion incompleta',[20,2,false,true,true]]]){await caso(...args);ok++;console.log('CORRECTO:',nombre);}console.log({totalPruebas:6,pruebasExitosas:ok,pruebasFallidas:0,persistenciaRealizada:false});}finally{[Analisis.findOne,Analisis.create,Medicion.find,Medicion.updateMany,Medicion.updateOne]=originales;}})().catch(e=>{console.error(e);process.exitCode=1;});
