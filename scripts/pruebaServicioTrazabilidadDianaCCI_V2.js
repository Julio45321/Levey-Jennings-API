const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { randomBytes } = require('node:crypto');
const { generarIdentidadEstadistica } = require('../utils/identidadEstadisticaCCI_V2');
const { validarIdentidadEstadisticaCCI_V2 } = require('../utils/validarIdentidadEstadisticaCCI_V2');
const { evaluarDiana } = require('../utils/evaluacionDiana');
const id = () => randomBytes(12).toString('hex');
const { esquema, loteControl, ...identidad } = generarIdentidadEstadistica({departamentoId:id(),analitoId:id(),equipoId:id(),cicloEstadisticoId:id(),loteControl:'LOTE-A',versionConfiguracion:1});
const session = {inTransaction:()=>true};
let llamadas = 0, fallo = null;
const evaluar = async ({valor,cicloId,nivelControl,session:s}) => {
    llamadas++;
    assert.equal(s,session); assert.equal(cicloId,identidad.cicloEstadisticoId);
    if(fallo) throw fallo;
    const media = Number(nivelControl.slice(-1))*100;
    return {...evaluarDiana(valor,{minimo:media-10,media,maximo:media+10}),...identidad,nivelControl,loteControl,parametroDianaId:id(),version:1,unidadMedida:'mg/dL',fechaCaducidad:new Date('2099-12-31')};
};
// cargar el servicio real con una dependencia de persistencia simulada
const archivo = path.join(__dirname,'../services/trazabilidadDiana.service.js');
const modulo = {exports:{}};
vm.runInThisContext('(function(require,module,exports){'+fs.readFileSync(archivo,'utf8')+'\n})',{filename:archivo})(nombre=>{
    if(nombre==='./parametrosDiana.service') return {evaluarMedicionDiana:evaluar};
    if(nombre==='../utils/identidadesCorridaPorNivel') return require('../utils/identidadesCorridaPorNivel');
    if(nombre==='../utils/validarIdentidadEstadisticaCCI_V2') return {validarIdentidadEstadisticaCCI_V2};
    throw new Error('Dependencia inesperada: '+nombre);
},modulo,modulo.exports);
const preparar = modulo.exports.prepararTrazabilidadDiana;
function datos(n=1){
    const fecha=new Date('2026-12-09T12:00:00Z');
    const corrida={...identidad,lote:loteControl,_id:id(),fechaCorrida:fecha,N:n*2,niveles:Array.from({length:n},(_,i)=>({nombre:`Nivel ${i+1}`,cantidadMediciones:2}))};
    const mediciones=corrida.niveles.flatMap((nivel,i)=>[1,2].map(numeroMedicion=>({...identidad,lote:loteControl,_id:id(),corridaId:corrida._id,fecha,nivelControl:nivel.nombre,numeroMedicion,valor:(i+1)*100})));
    return {corrida,mediciones,session};
}
let totalPruebas=0,pruebasExitosas=0,pruebasFallidas=0;
async function probar(nombre,fn){totalPruebas++; llamadas=0; fallo=null;try{await fn();pruebasExitosas++;console.log('CORRECTO:',nombre);}catch(e){pruebasFallidas++;console.error('ERROR:',nombre,e.message);}}
async function rechazar(nombre,cambiar,patron){await probar(nombre,async()=>{const d=datos();cambiar(d);await assert.rejects(()=>preparar(d),patron);assert.equal(llamadas,0);});}
async function main(){
    for(const [valor,estado,contador] of [[100,'dentro_rango','dentroRango'],[89,'debajo_rango','debajoRango'],[111,'encima_rango','encimaRango'],[90,'dentro_rango','dentroRango'],[110,'dentro_rango','dentroRango']]) await probar('valor '+valor,async()=>{const d=datos();d.mediciones[0].valor=valor;const r=await preparar(d);assert.equal(r.evaluaciones[0].evaluacionDiana.estado,estado);assert.equal(r.resumenDiana[contador],estado==='dentro_rango'?2:1);assert.equal(r.resumenDiana.estado,estado==='dentro_rango'?'dentro_rango':'fuera_rango');assert.equal(llamadas,2);});
    await probar('tres niveles',async()=>{const r=await preparar(datos(3));assert.equal(r.resumenDiana.totalMediciones,6);assert.equal(r.resumenDiana.dentroRango,6);assert.equal(r.evaluaciones.length,6);assert.equal(llamadas,6);});
    await rechazar('posicion duplicada',d=>d.mediciones[1].numeroMedicion=1,/duplicada/);
    await rechazar('id duplicado',d=>d.mediciones[1]._id=d.mediciones[0]._id,/duplicada/);
    await rechazar('corrida incompleta',d=>d.mediciones.pop(),/Cantidad/);
    await rechazar('identidad incompatible',d=>d.mediciones[0].claveEstadistica='a'.repeat(64),/identidad|clave/i);
    await rechazar('fecha incompatible',d=>d.mediciones[0].fecha=new Date('2026-12-08'),/incompatible/);
    await rechazar('medicion evaluada',d=>d.mediciones[0].evaluacionDiana={},/incompatible/);
    await rechazar('corrida evaluada',d=>d.corrida.resumenDiana={},/previamente/);
    await rechazar('sin transaccion',d=>d.session=null,/transaccion/);
    await probar('sin modificar originales',async()=>{const d=datos();const antes=JSON.stringify(d);await preparar(d);assert.equal(JSON.stringify(d),antes);});
    await probar('propagar error de parametros',async()=>{fallo=new Error('Fallo simulado');await assert.rejects(()=>preparar(datos()),e=>e===fallo);assert.equal(llamadas,1);});
    console.log({totalPruebas,pruebasExitosas,pruebasFallidas});process.exitCode=pruebasFallidas?1:0;
}
main().catch(e=>{console.error(e);process.exitCode=1;});
