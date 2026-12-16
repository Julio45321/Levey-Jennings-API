const assert = require('node:assert/strict');
const { generarIdentidadEstadistica, ESQUEMA_POR_NIVEL } = require('../utils/identidadEstadisticaCCI_V2');
const { validarConjuntoGrubbs } = require('../utils/validarConjuntoGrubbs');
const identidad = { esquema: ESQUEMA_POR_NIVEL, departamentoId: '1'.repeat(24), analitoId: '2'.repeat(24), equipoId: '3'.repeat(24), cicloEstadisticoId: '4'.repeat(24), nivelControl: 'Nivel 1', loteControl: 'CONTROL-001', lote: 'CONTROL-001', versionConfiguracion: 1 };
Object.assign(identidad, generarIdentidadEstadistica(identidad));
function conjunto(n) {
    return Array.from({length:20*n}, (_,i) => ({...identidad, _id:(i+1).toString(16).padStart(24,'0'), corridaId:(100+Math.floor(i/n)).toString(16).padStart(24,'0'), fecha:new Date(Date.UTC(2026,10,1+Math.floor(i/n),12)), numeroMedicion:i%n+1, valor:100+i%3, estado:'valida', tipoMedicion:'inicial', analisisId:null}));
}
const validar = (mediciones, cantidadPorDia) => validarConjuntoGrubbs({...identidad, mediciones, cantidadPorDia});
let exitosas=0;
function prueba(nombre, fn) { fn(); exitosas++; console.log('CORRECTO: '+nombre); }
prueba('veinte dias con una medicion',()=>assert.equal(validar(conjunto(1),1).totalMediciones,20));
prueba('veinte dias con dos mediciones',()=>assert.equal(validar(conjunto(2),2).totalMediciones,40));
prueba('rechazar 39',()=>assert.throws(()=>validar(conjunto(2).slice(1),2)));
prueba('rechazar 41',()=>assert.throws(()=>validar([...conjunto(2),conjunto(2)[0]],2)));
prueba('rechazar 40 sin cantidad diaria',()=>assert.throws(()=>validar(conjunto(2))));
prueba('rechazar cantidad invalida',()=>assert.throws(()=>validar(conjunto(2),3)));
for (const [nombre,cambio] of [['dia incompleto',{fecha:new Date('2026-12-01T12:00:00Z')}],['numero repetido',{numeroMedicion:2}],['corrida diferente',{corridaId:'9'.repeat(24)}],['excluida',{estado:'excluida'}],['otro nivel',{nivelControl:'Nivel 2'}],['duplicado',{_id:conjunto(2)[1]._id}]]) {
    prueba(nombre,()=>{const m=conjunto(2);Object.assign(m[0],cambio);assert.throws(()=>validar(m,2));});
}
console.log({totalPruebas:exitosas,pruebasExitosas:exitosas,pruebasFallidas:0,persistenciaRealizada:false});
