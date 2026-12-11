const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const archivo = path.resolve(__dirname,'../services/capturaRegistroDiario.service.js');
// simular dependencias y ejecutar el servicio publico sin conexion real
async function escenario(activos, fallar = false) {
    const ids = ['a','b','c','d','e','f'].map(x=>x.repeat(24));
    const [departamentoId,analitoId,equipoId,registroId,reactivoId] = ids;
    const niveles = ['Nivel 1','Nivel 2'];
    const controles = niveles.map((nivelControl,i)=>({nivelControl,cantidadMediciones:1,loteControl:'CTRL-'+i,parametrosDiana:[]}));
    const fila = {analitoId,equipoId,estado:'pendiente',nombre:'Glucosa',equipo:{nombre:'Equipo'},versionConfiguracion:1,medicionesPorNivel:1,nivelesControl:niveles.map((nivelControl,i)=>({nivelControl,tipoNivel:i?'normal':'bajo'}))};
    const eventos = [], guardados = [], grubbs = [];
    const cliente = {};
    const session = {client:cliente,inTransaction:()=>true,withTransaction:async fn=>{eventos.push('inicio');try{return await fn();}catch(e){eventos.push('error');throw e;}},endSession:async()=>eventos.push('fin')};
    const registro = {_id:registroId,departamentoId,estado:'abierto',fechaRegistro:new Date('2026-12-11T00:00:00Z'),analitos:[fila],save:async o=>{assert.equal(o.session,session);eventos.push('jornada');}};
    const query = v=>({session:s=>{assert.equal(s,session);return Object.assign(Promise.resolve(v),{lean:async()=>v});},limit:()=>query(v)});
    let secuencia=0;
    const modelo = tipo=>class {constructor(d){this.d=d;} async save(o){assert.equal(o.session,session);guardados.push({tipo,...this.d});}};
    const Medicion = modelo('medicion'); Medicion.countDocuments=()=>query(0);
    const Parametro = {exists:()=>query(null),find:()=>query([])};
    const dependencias = {
        mongoose:{connection:{readyState:1,name:'test',getClient:()=>cliente},startSession:async()=>session,Types:{ObjectId:class {constructor(){this.id=String(++secuencia).padStart(24,'0');}toString(){return this.id;}}}},
        '../models/registroDiario':{findById:()=>query(registro)},
        '../models/analito':{findById:()=>query({activo:true,departamentoId,equipoId,versionConfiguracion:1})},
        '../models/equipo':{findById:()=>query({activo:true,departamentoId})},
        '../models/departamento':{findById:()=>query({activo:true})},
        '../models/reactivo':{find:()=>query([{_id:reactivoId,nombre:'Reactivo',fechaCaducidad:new Date('2027-01-01')}])},
        '../config/entornoCCI_V2':{validarEntornoCCI_V2:()=> 'test'},
        '../utils/fechasLaboratorio':{obtenerFechaLaboratorio:()=> '2026-12-11'},
        '../models/corridaControl':modelo('corrida'), '../models/medicion':Medicion,
        '../models/analisis':{exists:()=>query(null),find:()=>query([])}, '../models/parametroControl':Parametro,
        './integracionDiana.service':{prepararCiclosDianaPorNivel:async d=>{assert.equal(d.session,session);return {niveles:controles.map((c,i)=>({...c,ciclo:{_id:String(i+1).repeat(24),loteControl:c.loteControl,claveEstadistica:String(i+1).repeat(64)}}))};}},
        './trazabilidadDiana.service':{prepararTrazabilidadDiana:async d=>{assert.equal(d.session,session);return {resumenDiana:{},evaluaciones:d.mediciones.map(m=>({medicionId:String(m._id),evaluacionDiana:{}}))};}},
        '../utils/integracionWestgard':{clasificarNivelesControl:async d=>{assert.equal(d.session,session);const ns=d.niveles.map(n=>({...n,tipoMedicion:activos.includes(n.nombre)?'seguimiento':'inicial'}));return {niveles:ns,nivelesIniciales:ns.filter(n=>n.tipoMedicion==='inicial'),aplicaWestgard:activos.length>0,tipoCorrida:activos.length===2?'seguimiento':activos.length?'mixta':'inicial',parametrosPorNivel:activos.map(nivelControl=>({nivelControl,parametroId:ids[5],version:1,media:100,desviacionEstandar:2}))};},ejecutarEvaluacionWestgard:async d=>{assert.equal(d.session,session);eventos.push('westgard');if(fallar)throw Error('fallo simulado');return {estadoCorrida:'aceptada',evaluacionParaGuardar:{fechaEvaluacion:new Date(),versionEvaluacion:1}};}},
        '../utils/consultasEstadisticasCCI_V2':{construirConsultaEstadistica:d=>{assert.ok(d.nivelControl);return d;}},
        './grubbs.service':{crearAnalisisGrubbsAutomatico:async d=>{assert.equal(d.session,session);grubbs.push(d);return null;}},
        './parametrosPropios.service':{}, '../utils/precisionEstadistica':{calcularZScoreDecimal:(v,m,de)=>({toNumber:()=> (v-m)/de})}
    };
    const modulo={exports:{}};
    vm.runInNewContext(fs.readFileSync(archivo,'utf8'),{module:modulo,require:n=>{assert.ok(n in dependencias,n);return dependencias[n];},Date},{filename:archivo});
    const datos={registroDiarioId:registroId,analitoId,reactivoIds:[reactivoId],controles,mediciones:niveles.map(nivelControl=>({nivelControl,numeroMedicion:1,valor:102}))};
    const ejecutar=()=>modulo.exports.registrarCapturaTransaccional({datos,uid:'usuario-test'});
    if(fallar){await assert.rejects(ejecutar,/fallo simulado/);assert.equal(guardados.length,0);assert.equal(fila.estado,'pendiente');assert.equal(eventos.at(-1),'fin');return;}
    const r=await ejecutar();
    assert.equal(r.tipoCorrida,activos.length===2?'seguimiento':activos.length?'mixta':'inicial');
    assert.equal(guardados.length,3);assert.equal(fila.estado,'registrado');assert.equal(grubbs.length,2-activos.length);
    assert.equal(eventos.includes('westgard'),activos.length>0);assert.equal(eventos.at(-1),'fin');
    for(const m of guardados.filter(m=>m.tipo==='medicion')){assert.equal(m.lote,controles.find(c=>c.nivelControl===m.nivelControl).loteControl);assert.equal(m.zScore,activos.includes(m.nivelControl)?1:undefined);}
}
(async()=>{for(const [nombre,activos,fallar] of [['inicial',[]],['mixta',['Nivel 2']],['seguimiento',['Nivel 1','Nivel 2']],['error westgard antes de guardar',['Nivel 1'],true]]){await escenario(activos,fallar);console.log('CORRECTO: '+nombre);}console.log({totalPruebas:4,pruebasExitosas:4,persistenciaRealizada:false});})().catch(e=>{console.error(e);process.exitCode=1;});
