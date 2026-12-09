const assert = require('node:assert/strict');
const mongoose = require('mongoose');
process.env.CCI_V2_ENABLED = 'true';
const Medicion = require('../models/medicion');
const Corrida = require('../models/corridaControl');
const { generarIdentidadEstadistica } = require('../utils/identidadEstadisticaCCI_V2');
const { evaluarDiana } = require('../utils/evaluacionDiana');
const id = () => new mongoose.Types.ObjectId().toString();
const identidad = generarIdentidadEstadistica({ departamentoId:id(), analitoId:id(), equipoId:id(), cicloEstadisticoId:id(), loteControl:'LOTE-A', versionConfiguracion:1 });
const { esquema, loteControl, ...campos } = identidad;
const fecha = new Date('2026-12-01T12:00:00Z');
const fechaEvaluacion = new Date();
const corridaId = id();
const parametroDianaId = id();
function medicion(valor=100) {
    return { ...campos, prueba:'Glucosa ficticia', equipo:'Equipo ficticio', lote:loteControl, nivelControl:'Nivel 1', valor, fecha, corridaId, tipoMedicion:'inicial', evaluacionDiana:{ ...evaluarDiana(valor,{minimo:90,media:100,maximo:110}), parametroDianaId, version:1, claveEstadistica:campos.claveEstadistica, cicloEstadisticoId:campos.cicloEstadisticoId, nivelControl:'Nivel 1', loteControl, unidadMedida:'mg/dL', fechaCaducidad:new Date('2099-12-31T00:00:00Z'), fechaEvaluacion } };
}
function corrida() {
    return {...campos, _id:corridaId, prueba:'Glucosa ficticia', equipo:'Equipo ficticio', lote:loteControl, fechaCorrida:fecha, niveles:[{nombre:'Nivel 1',tipo:'bajo',cantidadMediciones:2,tipoMedicion:'inicial'}], tipoCorrida:'inicial', N:2, estado:'registrada', resumenDiana:{totalMediciones:2,dentroRango:1,debajoRango:0,encimaRango:1,estado:'fuera_rango',fechaEvaluacion}};
}
let totalPruebas=0, pruebasExitosas=0, pruebasFallidas=0;
async function probar(nombre, fn) {
    totalPruebas++;
    try { await fn(); pruebasExitosas++; console.log('CORRECTO:',nombre); }
    catch(e) { pruebasFallidas++; console.error('ERROR:',nombre,e.message); }
}
async function invalido(Modelo, datos, ruta) {
    await assert.rejects(async()=>new Modelo(datos).validate(), e=>e.name==='ValidationError' && Object.keys(e.errors).some(k=>k===ruta || k.startsWith(ruta+'.')));
}
async function main() {
    for (const valor of [89,90,100,110,111]) await probar('medicion '+valor,async()=>{const m=new Medicion(medicion(valor)); await m.validate(); assert.equal(m.estado,'valida');});
    for (const [campo,valor] of [['valor',101],['estado','encima_rango'],['dentroRango',false],['minimo',120],['media',120],['maximo',80],['loteControl','LOTE-B'],['nivelControl','Nivel 2'],['cicloEstadisticoId',id()],['claveEstadistica','a'.repeat(64)],['fechaCaducidad',new Date('2026-11-30')],['fechaEvaluacion',new Date(Date.now()+86400000)],['version',0],['parametroDianaId',null],['unidadMedida','']]) {
        await probar('rechazar diana '+campo,async()=>{const d=medicion();d.evaluacionDiana[campo]=valor;await invalido(Medicion,d,'evaluacionDiana');});
    }
    await probar('caducidad inclusiva',async()=>{const d=medicion();d.evaluacionDiana.fechaCaducidad=new Date('2026-12-01');await new Medicion(d).validate();});
    await probar('compatibilidad medicion sin diana',async()=>{const d=medicion();delete d.evaluacionDiana;await new Medicion(d).validate();});
    await probar('resumen mixto independiente',async()=>{const c=new Corrida(corrida());await c.validate();assert.equal(c.estado,'registrada');assert.equal(c.evaluacionWestgard.estado,null);});
    await probar('resumen dentro de rango',async()=>{const d=corrida();Object.assign(d.resumenDiana,{dentroRango:2,encimaRango:0,estado:'dentro_rango'});await new Corrida(d).validate();});
    for (const [campo,valor] of [['totalMediciones',3],['dentroRango',2],['debajoRango',-1],['encimaRango',0.5],['estado','dentro_rango'],['fechaEvaluacion',new Date(Date.now()+86400000)]]) await probar('rechazar resumen '+campo,async()=>{const d=corrida();d.resumenDiana[campo]=valor;await invalido(Corrida,d,'resumenDiana');});
    await probar('compatibilidad corrida sin diana',async()=>{const d=corrida();delete d.resumenDiana;await new Corrida(d).validate();});
    await probar('sin conexion mongodb',()=>assert.equal(mongoose.connection.readyState,0));
    console.log({totalPruebas,pruebasExitosas,pruebasFallidas});
    process.exitCode=pruebasFallidas?1:0;
}
main().catch(e=>{console.error(e);process.exitCode=1;});
