'use strict';
// Simula respuestas JSON de las rutas del diagnostico. No inicia Firebase, HTTP ni MongoDB.
const assert=require('node:assert/strict');
const {diagnostico,todas}=require('./pruebaLecturaFinalBloque5CCE_V2');
const id=n=>n.toString(16).padStart(24,'0');
const ronda={_id:id(1),codigo:'FICTICIO-UI-20261223-R',estado:'cerrada',programaId:id(2),nombrePrograma:'Programa ficticio UI',nombreProveedor:'Proveedor ficticio UI'};
const programa={_id:id(2),proveedorId:id(3),nombre:ronda.nombrePrograma};
const proveedor={_id:id(3),nombre:ronda.nombreProveedor};
const muestra={_id:id(4),codigo:'FICTICIO-UI-20261223-M1',rondaId:ronda._id,estado:'activa'};
const p={_id:id(5),version:1,identidadCCI:{analito:'GLUCOSA',equipo:'ILAB TAURUS'}};
const resultado={_id:id(6),muestraId:muestra._id,estado:'revisado',valorReportadoOriginal:'102',procedimientoId:p._id,procedimientoVersion:1,informeId:id(7),informeVersion:1};
const informe={_id:id(7),rondaId:ronda._id,codigo:'FICTICIO-UI-INFORME-01',version:1,filas:[{resultadoId:resultado._id,valorAsignadoOriginal:'100.00',desviacionEstandarPEECOriginal:'5.00',puntajeZProveedorOriginal:'0.40'}]};
const e={_id:id(8),version:1,resultadoId:resultado._id,informeId:informe._id,estado:'no_evaluable',metricas:null,huellaEvidencia:'a'.repeat(64),evidencia:{autorizaUsoClinico:false,aplicaReglasCCI:false,motores:{peec:{metricas:{diferenciaPorcentualFirmada:2}},eta:{etaPorcentualDecimal:'18'}}}};
const a={_id:id(9),resultadoId:resultado._id,procedimientoId:p._id,estado:'en_seguimiento',versionPlan:1,versionSeguimiento:2,eficacia:'pendiente',seguimiento:{estadoDocumental:{ejecucion:{contenido:{referenciaEvidencia:'FICTICIO-EVIDENCIA-01'}}}},autorizaUsoClinico:false,aplicaReglasCCI:false};
const pag=(...registros)=>({registros,total:registros.length,pagina:1,limite:100});
const map={
 'sistema/estado':{base:'cce_v2_integracion_test',conectado:true},'cci/estado':{base:'cci_v2_integracion_test',soloLectura:true},
 'estrategias/permisos':{autorizaUsoClinico:false,aplicaReglasCCI:false,puedeAutorizarDocumental:false},
 rondas:pag(ronda),['rondas/'+ronda._id]:ronda,['muestras/ronda/'+ronda._id]:pag(muestra),['muestras/'+muestra._id]:muestra,
 ['resultados/muestra/'+muestra._id]:{muestraId:muestra._id,registros:[{analito:'GLUCOSA',resultado}]},['resultados/'+resultado._id]:resultado,
 ['cci/procedimientos/'+p._id]:p,['catalogos/programas/'+programa._id]:programa,['catalogos/proveedores/'+proveedor._id]:proveedor,
 ['informes/ronda/'+ronda._id]:pag(informe),['informes/'+informe._id]:informe,
 ['seguimiento/ronda/'+ronda._id]:{ronda,estados:{revisado:1},inconsistencias:[]},
 ['seguimiento/ronda/'+ronda._id+'/auditoria']:pag({}),['envios/ronda/'+ronda._id]:{registros:[{}],total:1},
 evaluaciones:pag(e),['evaluaciones/'+e._id]:e,'especificaciones-eta':pag({version:1}),['graficas/evaluacion/'+e._id]:{total:1,evaluables:0,autorizaUsoClinico:false},
 'acciones-correctivas':pag(a),['acciones-correctivas/'+a._id]:a,estrategias:pag()
};
const get=async(r,q={})=>{assert.ok(Object.hasOwn(map,r),'Ruta inesperada: '+r);const x=map[r];if('pagina'in x){assert.equal(q.pagina,1);assert.equal(q.limite,100);}return structuredClone(x);};
async function main(){
 await diagnostico(get);
 await assert.rejects(diagnostico(async(r,q)=>r==='cci/estado'?{base:'produccion',soloLectura:true}:get(r,q)));
 await assert.rejects(diagnostico(async(r,q)=>r==='evaluaciones/'+e._id?{...e,metricas:{sigma:0}}:get(r,q)));
 let lecturas=0;await assert.rejects(diagnostico(async(r,q)=>{const x=await get(r,q);if(r==='rondas/'+ronda._id&&++lecturas===1)return {...x,estado:'abierta'};return x;}));
 await assert.rejects(todas(async()=>({...pag(),total:1001}),'rondas'));
 const datos=Array.from({length:101},(_,i)=>({n:i}));
 assert.equal((await todas(async(r,q)=>({registros:datos.slice((q.pagina-1)*100,q.pagina*100),total:101,pagina:q.pagina,limite:100}),'rondas')).length,101);
 console.log('PRUEBA CONTRATO DIAGNOSTICO FINAL APROBADA. Respuestas simuladas, sin red ni MongoDB.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
