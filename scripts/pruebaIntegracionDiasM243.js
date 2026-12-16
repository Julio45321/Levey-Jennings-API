const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const {contarDiasGrubbs} = require('../utils/conteoDiasGrubbsCCI_V2');
function cargar(archivo, deps) {
    const module = {exports:{}};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..',archivo),'utf8'),{module,require:n=>{assert.ok(n in deps,n);return deps[n];}});
    return module.exports;
}
async function probar(dias,cantidad) {
    const session={inTransaction:()=>true};
    const datos={prueba:'Glucosa',equipo:'Equipo',lote:'L1',nivelControl:'Nivel 1',cantidadPorDia:cantidad,session};
    const identidad={claveEstadistica:null,nivelControl:datos.nivelControl};
    const mediciones=Array.from({length:dias*cantidad},(_,i)=>({fecha:new Date(Date.UTC(2026,10,1+Math.floor(i/cantidad),12)),corridaId:String(Math.floor(i/cantidad)),numeroMedicion:i%cantidad+1,valor:100+i,estado:'valida',tipoMedicion:'inicial'}));
    const consulta={sort:()=>consulta,session:s=>{assert.equal(s,session);return consulta;},lean:async()=>mediciones,limit:()=>{throw Error('limite fijo inesperado');}};
    const conjunto=cargar('utils/conjuntoGrubbs.js',{'./conteoDiasGrubbsCCI_V2':{contarDiasGrubbs},'../models/medicion':{find:f=>{assert.equal(f.estado,'valida');assert.equal(f.tipoMedicion,'inicial');return consulta;}},'./consultasEstadisticasCCI_V2':{construirConsultaEstadistica:()=>identidad}});
    const q={sort:()=>q,session:s=>{assert.equal(s,session);return q;},lean:async()=>null};
    let validaciones=0;
    const marca=new Error('entrada al motor de veinte');
    const servicio=cargar('services/grubbs.service.js',{'mongoose':{},'../models/analisis':{findOne:()=>q},'../models/medicion':{},'../utils/grubbs':{},'../utils/estadisticas':{},'../utils/consultasEstadisticasCCI_V2':{construirConsultaEstadistica:()=>identidad},'../utils/validarIdentidadEstadisticaCCI_V2':{},'../utils/conjuntoGrubbs':conjunto,'../utils/validarConjuntoGrubbs':{validarConjuntoGrubbs:d=>{validaciones++;assert.equal(d.mediciones.length,20);throw marca;}},'../utils/vincularMedicionesGrubbs':{}});
    if(dias>=20 && cantidad===1){await assert.rejects(()=>servicio.crearAnalisisGrubbsAutomatico(datos),e=>e===marca);assert.equal(validaciones,1);return;}
    const r=await servicio.crearAnalisisGrubbsAutomatico(datos);
    assert.equal(validaciones,0);assert.equal(r.creado,false);assert.equal(r.medicionesAcumuladas,Math.min(dias,20)*cantidad);assert.equal(r.medicionesFaltantes,Math.max(0,20-dias)*cantidad);assert.equal(r.diasFaltantes,Math.max(0,20-dias));
    if(dias>=20){assert.equal(r.calculoPendiente,true);const c=await conjunto.obtenerConjuntoGrubbs(datos);assert.equal(c.mediciones.at(-1),mediciones[39]);}
}
(async()=>{const casos=[[19,1],[20,1],[10,2],[19,2],[20,2],[21,2]];for(const [d,c] of casos){await probar(d,c);console.log(`CORRECTO: ${d} dias con ${c} mediciones diarias`);}console.log({totalPruebas:casos.length,pruebasExitosas:casos.length,persistenciaRealizada:false});})().catch(e=>{console.error(e);process.exitCode=1;});
