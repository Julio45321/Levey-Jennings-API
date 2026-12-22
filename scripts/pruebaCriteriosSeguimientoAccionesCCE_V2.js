'use strict';
const assert=require('node:assert/strict'),p=require('../utils/accionesCorrectivasCCE_V2'),s=require('../utils/seguimientoAccionesCCE_V2');
const id=n=>String(n).padStart(24,'0'),hoy='2026-12-22',ahora=new Date(hoy+'T16:00:00Z');
const sol=p.validarApertura({confirmar:true,motivo:'Caso ficticio',responsableUid:'responsable',informeId:id(3),informeVersion:1,evaluacionId:null});
let d={...p.construirOrigen({procedimiento:{_id:id(1)},resultado:{_id:id(2),estado:'revisado'},muestra:{_id:id(4)},ronda:{_id:id(5)},informe:{_id:id(3),version:1},fila:{resultadoId:id(2)},evaluacion:null,sol,usuario:'autor',ahora}),estado:'abierta',eficacia:'pendiente',versionSeguimiento:0,historialSeguimiento:[]};
function plan(datos={}){
    const v=p.validarPlan({confirmar:true,versionPlan:d.versionPlan,huellaOrigen:d.huellaOrigen,motivoEdicion:'Ensayo plan',investigacion:'Investigacion ficticia',causa:'Causa ficticia',accion:'Accion ficticia',fechaSeguimiento:hoy,...datos},hoy);
    const {huellaPlan,...c}=p.agregarPlan(d,v,'responsable',ahora,hoy);d={...d,...c};
}
function req(extra={}){
    const v=s.verificarSeguimiento(d);return {confirmar:true,versionPlan:d.versionPlan,huellaPlan:v.huellaPlan,versionSeguimiento:d.versionSeguimiento,huellaSeguimiento:v.huellaSeguimiento,motivo:'Registro ficticio',...extra};
}
function evento(tipo,usuario,extra={}){
    const q=s.validarSolicitud(tipo,req(extra),hoy);
    const {huellaSeguimiento,...c}=s.agregarEvento(d,tipo,q,usuario,ahora,hoy);d={...d,...c};s.verificarSeguimiento(d);
}
plan({causa:null});assert.throws(()=>evento('inicio','responsable'),e=>e.status===409);
plan();evento('inicio','responsable');
assert.throws(()=>evento('cierre','revisor'),e=>e.status===409);
const ejecucion={fechaEjecucion:hoy,evidenciaEjecucion:'Constancia ficticia',referenciaEvidencia:'Folio ficticio'};
const verificacion={eficacia:'no_eficaz',criterioEficacia:'Criterio documentado ficticio',evidenciaEficacia:'No eficacia ficticia',referenciaEvidencia:'Folio ficticio'};
assert.throws(()=>evento('verificacion','revisor',verificacion),e=>e.status===409);
assert.throws(()=>evento('ejecucion','responsable',{...ejecucion,fechaEjecucion:'2026-12-23'}));
evento('ejecucion','responsable',ejecucion);
assert.throws(()=>evento('verificacion','responsable',verificacion),e=>e.status===403);
evento('verificacion','revisor',verificacion);
assert.throws(()=>evento('cierre','revisor'),e=>e.status===409);
evento('replanificacion','responsable');
assert.equal(d.estado,'abierta');assert.equal(d.eficacia,'pendiente');
assert.throws(()=>evento('inicio','responsable'),e=>e.status===409);
plan({accion:'Plan nuevo ficticio'});evento('inicio','responsable');evento('ejecucion','responsable',ejecucion);
evento('verificacion','revisor',{...verificacion,eficacia:'eficaz',evidenciaEficacia:'Eficacia ficticia'});
evento('cierre','revisor');
assert.equal(d.estado,'cerrada');assert.equal(d.eficacia,'eficaz');assert.equal(d.versionSeguimiento,8);
assert.equal(s.verificarSeguimiento(d).historialSeguimiento[2].contenido.eficacia,'no_eficaz');
assert.throws(()=>evento('inicio','responsable'),e=>e.status===409);
assert.throws(()=>s.verificarSeguimiento({...d,eficacia:'no_eficaz'}));
assert.throws(()=>s.verificarSeguimiento({...d,historialSeguimiento:d.historialSeguimiento.slice(1)}));
console.log('CORRECTO: plan completo, ejecucion documentada, fechas, verificacion independiente y cierre condicionado.');
console.log('CORRECTO: no eficaz, replanificacion con nueva version, evidencia historica y bloqueo de alteraciones.');
console.log('PRUEBAS DE CRITERIOS SEGUIMIENTO ACCIONES CCE V2 APROBADAS. Sin red ni MongoDB.');
