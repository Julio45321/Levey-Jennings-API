const assert = require('node:assert/strict');
const { validarSolicitudCaptura } = require('../services/capturaRegistroDiario.service');
const id = '123456789012345678901234';
function datos(cantidad, posiciones) {
    return {registroDiarioId:id,analitoId:id,reactivoIds:[id],controles:[{nivelControl:'Nivel 1',loteControl:'PRUEBA',cantidadMediciones:cantidad}],mediciones:posiciones.map(numeroMedicion=>({nivelControl:'Nivel 1',numeroMedicion,valor:100}))};
}
const casos = [[1,[1],true],[2,[1,2],true],[2,[1],false],[1,[1,2],false],[2,[],false],[undefined,[1],false],[0,[1],false],['2',[1,2],false],[2,[2],false],[2,[1,1],false]];
let exitos=0;
for(const [cantidad,posiciones,aceptar] of casos){
    try {
        if(aceptar) assert.doesNotThrow(()=>validarSolicitudCaptura(datos(cantidad,posiciones)));
        else assert.throws(()=>validarSolicitudCaptura(datos(cantidad,posiciones)),e=>e.status===400);
        exitos++; console.log('CORRECTO:',cantidad,posiciones);
    } catch(e){console.error('ERROR:',cantidad,posiciones,e.message);}
}
console.log({totalPruebas:casos.length,pruebasExitosas:exitos,pruebasFallidas:casos.length-exitos});
if(exitos!==casos.length)process.exitCode=1;
