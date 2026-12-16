const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const archivo = path.resolve(__dirname,'../services/capturaRegistroDiario.service.js');
// simular dependencias y ejecutar el servicio publico sin conexion real
async function escenario(activos, fallo) {
    const ids = ['a','b','c','d','e','f'].map(x=>x.repeat(24));
    const [departamentoId,analitoId,equipoId,registroId,reactivoId] = ids;
    const niveles = ['Nivel 1','Nivel 2'];
    const controles = niveles.map((nivelControl,i)=>({nivelControl,loteControl:'CTRL-'+i,cantidadMediciones:1,parametrosDiana:{desviacionEstandarDiana:2}}));
    const fila = {analitoId,equipoId,estado:'pendiente',nombre:'Glucosa',equipo:{nombre:'Equipo'},versionConfiguracion:1,medicionesPorNivel:1,nivelesControl:niveles.map((nivelControl,i)=>({nivelControl,tipoNivel:i?'normal':'bajo'}))};
    const eventos = [], guardados = [], grubbs = [];
    let confirmados = [];
    let intentos = 0;
    const cliente = {};
    const session = {client:cliente,inTransaction:()=>true,withTransaction:async fn=>{eventos.push('inicio');intentos++;try{const r=await fn();if(fallo==='commit')throw Error('fallo commit');confirmados=guardados.slice();return r;}catch(e){eventos.push('error');guardados.length=0;fila.estado='pendiente';throw e;}},endSession:async()=>eventos.push('fin')};
    const registro = {_id:registroId,departamentoId,estado:'abierto',fechaRegistro:new Date('2026-12-11T00:00:00Z'),analitos:[fila],save:async o=>{assert.equal(o.session,session);eventos.push('jornada');if(fallo==='jornada')throw Error('fallo jornada');}};
    const query = v=>({session:s=>{assert.equal(s,session);return Object.assign(Promise.resolve(v),{lean:async()=>v});},limit:()=>query(v)});
    let secuencia=0;
    const modelo = tipo=>class {constructor(d){this.d=d;} async save(o){assert.equal(o.session,session);if(fallo==='medicion'&&tipo==='medicion'&&guardados.length===2)throw Error('fallo medicion');guardados.push({tipo,...this.d});}};
    const Medicion = modelo('medicion'); Medicion.countDocuments=()=>query(0);
    const Corrida = modelo('corrida');
    Corrida.find = filtro => {
        assert.ok(filtro.controles.$elemMatch.cicloEstadisticoId);
        assert.ok(filtro.controles.$elemMatch.claveEstadistica);
        assert.ok(niveles.includes(filtro.controles.$elemMatch.nivelControl));
        return query([]);
    };
    const Parametro = {exists:()=>query(null),find:()=>query([])};
    const dependencias = {
        '../models/cicloEstadistico':{updateOne:async (f,u,o)=>{assert.equal(o.session,session);assert.equal(f.activo,true);assert.equal(u.$inc.__v,1);assert.ok([1,2].includes(u.$set.cantidadMedicionesDiarias));return {matchedCount:1};}},
        '../utils/validarMaterialesCaptura':require('../utils/validarMaterialesCaptura'),
        './westgardInicialDiana.service':{evaluarCapturaWestgardInicial:async d=>{assert.equal(d.session,session);return null;}},
        mongoose:{connection:{readyState:1,name:'test',getClient:()=>cliente},startSession:async()=>session,Types:{ObjectId:class {constructor(){this.id=String(++secuencia).padStart(24,'0');}toString(){return this.id;}}}},
        '../models/registroDiario':{findById:()=>query(registro)},
        '../models/analito':{findById:()=>query({activo:true,departamentoId,equipoId,versionConfiguracion:1})},
        '../models/equipo':{findById:()=>query({activo:true,departamentoId})},
        '../models/departamento':{findById:()=>query({activo:true})},
        '../models/reactivo':{find:()=>query([{_id:reactivoId,nombre:'Reactivo',fechaCaducidad:new Date('2027-01-01')}])},
        '../config/entornoCCI_V2':{validarEntornoCCI_V2:()=> 'test'},
        '../utils/fechasLaboratorio':{obtenerFechaLaboratorio:()=> '2026-12-11'},
        '../models/corridaControl':Corrida, '../models/medicion':Medicion,
        '../models/analisis':{exists:()=>query(null),find:()=>query([])}, '../models/parametroControl':Parametro,
        './integracionDiana.service':{prepararCiclosDianaPorNivel:async d=>{assert.equal(d.session,session);return {niveles:controles.map((c,i)=>({...c,ciclo:{_id:String(i+1).repeat(24),loteControl:c.loteControl,claveEstadistica:String(i+1).repeat(64)}}))};}},
        './trazabilidadDiana.service':{prepararTrazabilidadDiana:async d=>{assert.equal(d.session,session);return {resumenDiana:{},evaluaciones:d.mediciones.map(m=>({medicionId:String(m._id),evaluacionDiana:{}}))};}},
        '../utils/integracionWestgard':{clasificarNivelesControl:async d=>{assert.equal(d.session,session);const ns=d.niveles.map(n=>({...n,tipoMedicion:activos.includes(n.nombre)?'seguimiento':'inicial'}));return {niveles:ns,nivelesIniciales:ns.filter(n=>n.tipoMedicion==='inicial'),aplicaWestgard:activos.length>0,tipoCorrida:activos.length===2?'seguimiento':activos.length?'mixta':'inicial',parametrosPorNivel:activos.map(nivelControl=>({nivelControl,parametroId:ids[5],version:1,media:100,desviacionEstandar:2}))};},ejecutarEvaluacionWestgard:async d=>{assert.equal(d.session,session);eventos.push('westgard');if(fallo==='westgard')throw Error('fallo westgard');return {estadoCorrida:'aceptada',evaluacionParaGuardar:{fechaEvaluacion:new Date(),versionEvaluacion:1}};}},
        '../utils/consultasEstadisticasCCI_V2':{construirConsultaEstadistica:d=>{assert.ok(d.nivelControl);return d;}},
        './grubbs.service':{crearAnalisisGrubbsAutomatico:async d=>{assert.equal(d.session,session);grubbs.push(d);if(fallo==='grubbs')throw Error('fallo grubbs');return null;}},
        './parametrosPropios.service':{}, '../utils/precisionEstadistica':{calcularZScoreDecimal:(v,m,de)=>({toNumber:()=> (v-m)/de})}
    };
    const modulo={exports:{}};
    vm.runInNewContext(fs.readFileSync(archivo,'utf8'),{module:modulo,require:n=>{assert.ok(n in dependencias,n);return dependencias[n];},Date},{filename:archivo});
    const datos={registroDiarioId:registroId,analitoId,reactivoIds:[reactivoId],controles,mediciones:niveles.map(nivelControl=>({nivelControl,numeroMedicion:1,valor:102}))};
    const ejecutar=()=>modulo.exports.registrarCapturaTransaccional({datos,uid:'usuario-test'});
    if(fallo==='duplicado') fila.estado='registrado';
    if(fallo){await assert.rejects(ejecutar,fallo==='duplicado'?/Analito no disponible/:new RegExp('fallo '+fallo));assert.equal(confirmados.length,0);assert.equal(guardados.length,0);assert.equal(eventos.at(-1),'fin');assert.equal(intentos,1);return;}
    await ejecutar();assert.equal(confirmados.length,3);assert.equal(fila.estado,'registrado');assert.equal(eventos.at(-1),'fin');assert.equal(intentos,1);
}
(async()=>{const casos=[['confirmacion completa',null],['error en segunda medicion','medicion'],['error en grubbs','grubbs'],['error al guardar jornada','jornada'],['error al confirmar transaccion','commit'],['captura duplicada','duplicado'],['error westgard','westgard']];for(const [nombre,fallo] of casos){await escenario(['Nivel 2'],fallo);console.log('CORRECTO: '+nombre);}console.log({totalPruebas:casos.length,pruebasExitosas:casos.length,persistenciaRealizada:false});})().catch(e=>{console.error(e);process.exitCode=1;});
