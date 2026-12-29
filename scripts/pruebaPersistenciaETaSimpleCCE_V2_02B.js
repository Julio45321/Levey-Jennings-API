'use strict';
// Ejecuta el servicio real con un adaptador transaccional en memoria.
// La atomicidad e índices reales de MongoDB requieren prueba de integración posterior.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const pid='1'.repeat(24),uid='UID-FICTICIO',auth='Bearer ficticio';
const p={_id:pid,version:1,unidadMedida:'mg/dL'};
const state={docs:[],auditoria:[]};
let compatible=true,bloqueos=0,fallar=false,transacciones=0;
const copy=x=>structuredClone(x);
let enTx=null;
const wrap=x=>x?Object.assign(x,{save:async()=>{},toObject:()=>{const {save,toObject,...d}=x;return copy(d);}}):null;
const find=q=>enTx.docs.filter(x=>Object.entries(q).every(([k,v])=>x[k]===v));
const query=q=>({sort(){return this;},session:async()=>wrap(find(q).sort((a,b)=>b.version-a.version)[0]??null)});
const E={exists:q=>({session:async()=>Boolean(find(q).length)}),findOne:query,create:async(ds,opt)=>{
    assert.ok(opt.session);
    const d=ds[0];
    if(fallar)throw Object.assign(Error('conflicto ficticio'),{code:11000});
    assert.equal(enTx.docs.some(x=>x.estado==='autorizada'&&x.procedimientoId===d.procedimientoId),false);
    const row={...d,_id:String(enTx.docs.length+2).repeat(24)};enTx.docs.push(row);return [wrap(row)];
}};
const M={ProcedimientoCCE_V2:{findOneAndUpdate:async(f,u,o)=>{
    assert.equal(f._id,pid);assert.equal(f.activo,true);assert.ok(o.session);bloqueos++;return p;
}},AuditoriaCCE_V2:{create:async(ds,opt)=>{assert.ok(opt.session);enTx.auditoria.push(...ds);}}};
const db={obtenerConexionCCE_V2:()=>({startSession:async()=>({
    withTransaction:async fn=>{transacciones++;enTx=copy(state);try{await fn();state.docs=enTx.docs.map(({save,toObject,...d})=>d);state.auditoria=enTx.auditoria;}finally{enTx=null;}},
    endSession:async()=>{}
})})};
const deps={'../config/databaseCCE_V2':db,'../models/cceV2':{obtenerModelosCCE_V2:()=>M},'../models/cceV2/especificacionETa':{obtenerModeloETaCCE_V2:()=>E,tiposFuente:['otra']},
    './procedimientosCCI_CCE_V2.service':{procedimientos:{compatibilidad:async(id,h)=>{assert.equal(id,pid);assert.equal(h,auth);return {compatible};}}}};
const moduleObj={exports:{}};
const s=fs.readFileSync(path.join(__dirname,'../services/especificacionesETaCCE_V2.service.js'),'utf8');
vm.runInThisContext('(function(require,module){'+s+'\n})')(r=>{assert.ok(deps[r],r);return deps[r];},moduleObj);
const guardar=(b)=>moduleObj.exports.guardarVersionSimple(b,uid,auth);
const body={procedimientoId:pid,procedimientoVersion:1,vigenteId:null,ultimaId:null,porcentaje:10,fuente:{tipo:'otra',nombre:'Ficticia',version:'2026',referencia:'Referencia ficticia'},motivo:'Validación ficticia',confirmar:true};
const pausa=()=>new Promise(r=>setTimeout(r,5));
(async()=>{
    for(const b of [{confirmar:false},{porcentaje:0},{porcentaje:'10'},{produccion:true},{vigenteId:undefined}])await assert.rejects(guardar({...body,...b}),e=>e.status===400);
    assert.equal(transacciones,0);
    compatible=false;await assert.rejects(guardar(body),e=>e.status===409);assert.equal(transacciones,0);
    compatible=true;const v1=await guardar(body);assert.equal(v1.version,1);assert.equal(v1.estado,'autorizada');assert.equal(v1.autorizadoPor,uid);
    assert.equal(state.docs.length,1);assert.equal(state.auditoria.length,1);
    await assert.rejects(guardar(body),e=>e.status===409);assert.equal(state.docs.length,1);
    const b={...body,vigenteId:v1._id,ultimaId:v1._id,porcentaje:12};
    await pausa();fallar=true;await assert.rejects(guardar(b),e=>e.status===409);assert.equal(state.docs[0].estado,'autorizada');assert.equal(state.auditoria.length,1);
    fallar=false;const v2=await guardar(b);assert.equal(v2.version,2);assert.equal(v2.anteriorId,v1._id);assert.equal(state.docs[0].estado,'sustituida');assert.equal(state.docs[0].tramos[0].porcentaje,10);
    assert.equal(state.docs[0].fechaFinVigencia.getTime(),v2.fechaInicioVigencia.getTime());assert.equal(state.auditoria.length,3);
    const b2={...b,vigenteId:v2._id,ultimaId:v2._id,porcentaje:15};
    await assert.rejects(guardar(b),e=>e.status===409);
    state.docs[1].tramos=[{tipo:'absoluto',valorAbsoluto:3}];await pausa();await assert.rejects(guardar(b2),e=>e.status===409);
    state.docs[1].tramos=[{tipo:'porcentual',porcentaje:12}];
    state.docs.push({...copy(state.docs[1]),_id:'8'.repeat(24),estado:'propuesta',version:3});await assert.rejects(guardar({...b2,ultimaId:'8'.repeat(24)}),e=>e.status===409);
    assert.equal(state.docs.length,3);assert.equal(state.docs[1].estado,'autorizada');assert.ok(bloqueos>=6);
    const r=fs.readFileSync(path.join(__dirname,'../routes/especificacionesETaCCE_V2.routes.js'),'utf8');
    assert.match(r,/r\.post\('\/version-simple'.*req\.usuarioFirebase\.uid, req\.get\('Authorization'\)/);
    console.log('CORRECTO: confirmación, identidad CCI, versión esperada, auditoría, conservación anterior y rollback simulado ante conflicto; propuestas y tramos protegidos.');
    console.log('PRUEBA PERSISTENCIA ETa SIMPLE CCE V2 02B APROBADA. Transacciones simuladas; MongoDB real de pruebas pendiente.');
})().catch(e=>{console.error(e);process.exitCode=1;});
