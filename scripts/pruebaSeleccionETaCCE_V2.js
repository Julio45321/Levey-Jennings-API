'use strict';
const assert=require('node:assert/strict');
const {calcularMetricasPEEC}=require('../utils/metricasPEEC_CCE_V2');
const {resolverETaPEEC,inicioDiaEnZona}=require('../utils/seleccionETaCCE_V2');
const id=n=>String(n).padStart(24,'0'),dia=s=>new Date(s+'T00:00:00.000Z');
const criterioPEEC={escalaRazonConfirmada:true,justificacionEscala:'Escala ficticia',deEvaluacionPEECConfirmada:true,justificacionDEPEEC:'DE ficticia'};
const criterioETa={aplicabilidadConfirmada:true,justificacionAplicabilidad:'Limite ficticio aplicable sobre concentracion asignada; solo ensayo.'};
function evidencia(asignado='100',c=criterioPEEC){
    const p={_id:id(1),familiaId:id(2),version:1,tipoResultado:'cuantitativo',unidadMedida:'mg/dL'};
    const f={resultadoId:id(3),tipoResultado:'cuantitativo',unidadMedida:p.unidadMedida,
        valorAsignado:asignado===null?null:Number(asignado),valorAsignadoOriginal:asignado,
        desviacionEstandarPEEC:null,desviacionEstandarPEECOriginal:null,
        puntajeZProveedor:null,puntajeZProveedorOriginal:null,resultadoEsperado:null,clasificacionProveedor:null,criterioProveedor:null};
    const i={_id:id(4),rondaId:id(5),version:1,fechaRecepcion:dia('2026-11-20'),resultadosIds:[id(3)],filas:[f]};
    const r={_id:id(3),muestraId:id(6),procedimientoId:p._id,familiaProcedimientoId:p.familiaId,
        procedimientoVersion:p.version,tipoResultado:p.tipoResultado,unidadMedida:p.unidadMedida,estado:'revisado',
        revisadoPor:'usuario-ficticio',observacionesRevisionDocumental:'Solo prueba',fechaRevision:new Date('2026-11-21T12:00:00.000Z'),
        fechaProcesamiento:dia('2026-11-11'),fechaEnvio:dia('2026-11-12'),fechaRecepcionInforme:dia('2026-11-20'),
        loteEnvioId:id(7),informeId:i._id,informeVersion:i.version,valorReportado:102,valorReportadoOriginal:'102.00',
        resultadoReportado:null,valorAsignado:f.valorAsignado,desviacionEstandarPEEC:null,puntajeZProveedor:null,
        clasificacionProveedor:null,criterioProveedor:null,resultadoEsperado:null};
    return calcularMetricasPEEC(r,i,p,c);
}
const por=(p,min=null,max=null)=>({tipo:'porcentual',porcentaje:p,valorAbsoluto:null,seleccion:null,minimoIncluido:min,maximoExcluido:max});
const abs=(a,min=null,max=null)=>({tipo:'absoluto',porcentaje:null,valorAbsoluto:a,seleccion:null,minimoIncluido:min,maximoExcluido:max});
const comb=(p,a,sel)=>({tipo:'combinado',porcentaje:p,valorAbsoluto:a,seleccion:sel,minimoIncluido:null,maximoExcluido:null});
function spec(tramos=[por(6)],extra={}){
    return {_id:id(10),procedimientoId:id(1),procedimientoVersion:1,version:1,anteriorId:null,unidadMedida:'mg/dL',
        fuente:{tipo:'otra',nombre:'Fuente exclusivamente ficticia',version:'1',referencia:'Documento ficticio'},
        criterio:'Criterio simulado',justificacion:'No usar como meta clinica',tramos,estado:'autorizada',autorizadoPor:'uid-ficticio',
        motivoAutorizacion:'Autorizacion ficticia',fechaInicioVigencia:new Date('2026-11-01T12:00:00Z'),
        fechaFinVigencia:null,fechaCierre:null,cerradoPor:null,motivoCierre:null,...extra};
}
function res(s=[spec()],v=evidencia(),c=criterioETa,z='America/Mexico_City'){return resolverETaPEEC(v,s,c,z);}
const a=spec(),antes=JSON.stringify(a),b=res([a]);
assert.equal(b.estado,'eta_disponible');assert.equal(b.etaPorcentual,6);assert.equal(b.etaPorcentualDecimal,'6');assert.equal(b.limiteAbsolutoEquivalente,6);
assert.equal(b.especificacion.version,1);assert.equal(b.especificacion.fuente.nombre,a.fuente.nombre);assert.equal(b.autorizaUsoClinico,false);assert.equal(JSON.stringify(a),antes);
const absoluto=res([spec([abs(2.5)])],evidencia('50'));
assert.equal(absoluto.etaPorcentual,5);assert.equal(absoluto.limiteAbsolutoEquivalente,2.5);assert.equal(absoluto.componenteAplicado,'absoluto');
const mayor=res([spec([comb(10,3,'mayor')])],evidencia('20'));assert.equal(mayor.etaPorcentual,15);assert.equal(mayor.limiteAbsolutoEquivalente,3);assert.equal(mayor.componenteAplicado,'absoluto');
const menor=res([spec([comb(10,3,'menor')])],evidencia('20'));assert.equal(menor.etaPorcentual,10);assert.equal(menor.limiteAbsolutoEquivalente,2);assert.equal(menor.componenteAplicado,'porcentual');
const empate=res([spec([comb(10,3,'mayor')])],evidencia('30'));assert.equal(empate.componenteAplicado,'ambos_iguales');assert.equal(empate.etaPorcentual,10);
assert.equal(res([spec([comb(10,3,'mayor')])],evidencia('50')).componenteAplicado,'porcentual');
assert.equal(res([spec([comb(10,3,'menor')])],evidencia('50')).componenteAplicado,'absoluto');
console.log('CORRECTO: ETa porcentual, absoluto, combinado mayor o menor, empate y equivalencia por concentracion asignada');
const ts=[abs(2,null,20),por(7,20,null)];
assert.equal(res([spec(ts)],evidencia('19.9')).tramo.indice,0);
const limite=res([spec(ts)],evidencia('20'));assert.equal(limite.tramo.indice,1);assert.equal(limite.etaPorcentual,7);
const hueco=res([spec([abs(2,null,19),por(7,20,null)])],evidencia('19.5'));
assert.equal(hueco.estado,'no_evaluable_eta');assert.ok(hueco.motivos.includes('eta_asignado_fuera_de_tramos'));
assert.throws(()=>res([spec([abs(2,null,21),por(7,20,null)])]),e=>e.codigo==='tramos_eta_solapados');
assert.throws(()=>res([spec([comb(10,3,null)])]),e=>e.codigo==='limites_eta_invalidos');
console.log('CORRECTO: limites de tramos minimo incluido, maximo excluido, huecos y solapamientos bloqueados');
assert.equal(inicioDiaEnZona('2026-11-11','America/Mexico_City'),'2026-11-11T06:00:00.000Z');
assert.equal(inicioDiaEnZona('2026-11-11','UTC'),'2026-11-11T00:00:00.000Z');
assert.throws(()=>inicioDiaEnZona('2026-02-30','UTC'),e=>e.codigo==='fecha_peec_invalida');
const anterior=spec([por(8)],{estado:'retirada',fechaFinVigencia:new Date('2026-11-11T15:00:00Z'),fechaCierre:new Date('2026-11-11T15:00:00Z'),cerradoPor:'uid-ficticio',motivoCierre:'Retiro ficticio'});
const actual=spec([por(12)],{_id:id(11),version:2,anteriorId:anterior._id,fechaInicioVigencia:new Date('2026-11-11T16:00:00Z')});
const hist=res([actual,anterior]);assert.equal(hist.estado,'eta_disponible');assert.equal(hist.especificacion.version,1);assert.equal(hist.etaPorcentual,8);assert.equal(hist.especificacion.estadoRegistrado,'retirada');
const futuro=res([spec([por(6)],{fechaInicioVigencia:new Date('2026-11-11T07:00:00Z')})]);assert.ok(futuro.motivos.includes('sin_eta_autorizada_en_fecha'));
const antesLocal=res([spec([por(6)],{fechaInicioVigencia:new Date('2026-11-11T03:00:00Z')})]);assert.equal(antesLocal.estado,'eta_disponible');
const exacto=res([spec([por(6)],{fechaInicioVigencia:new Date('2026-11-11T06:00:00Z')})]);assert.equal(exacto.estado,'no_evaluable_eta');
const retiroExacto={...anterior,fechaFinVigencia:new Date('2026-11-11T06:00:00Z'),fechaCierre:new Date('2026-11-11T06:00:00Z')};
assert.equal(res([retiroExacto]).estado,'no_evaluable_eta');
const solapa={...actual,fechaInicioVigencia:new Date('2026-11-10T12:00:00Z')};
assert.ok(res([anterior,solapa]).motivos.includes('eta_ambigua_en_fecha'));
const propuesta=spec([por(6)],{estado:'propuesta',fechaInicioVigencia:null,autorizadoPor:null,motivoAutorizacion:null});
assert.ok(res([propuesta]).motivos.includes('sin_eta_autorizada_en_fecha'));
assert.ok(res([]).motivos.includes('sin_eta_autorizada_en_fecha'));
console.log('CORRECTO: vigencia historica, zona del laboratorio, corte estricto, propuestas y versiones ambiguas');
const sinConf=res([spec()],evidencia(),{});assert.equal(sinConf.etaPorcentual,null);assert.ok(sinConf.motivos.includes('aplicabilidad_eta_no_confirmada'));
assert.ok(res([spec()],evidencia('100',{})).motivos.includes('escala_razon_no_confirmada'));
for(const x of [null,'0','-1'])assert.equal(res([spec()],evidencia(x)).etaPorcentual,null);
assert.equal(res([spec([abs(1e308)])],evidencia('1e-308')).etaPorcentual,null);
const mal=(s,codigo)=>assert.throws(()=>res(s),e=>e.esErrorCCE&&e.codigo===codigo);
mal([spec([por(7)],{unidadMedida:'mmol/L'})],'unidad_eta_incompatible');
mal([spec([por(7)],{procedimientoVersion:2})],'identidad_o_version_eta_incompatible');
mal([spec([por(7)],{autorizadoPor:null})],'autorizacion_eta_incompleta');
mal([spec([por(7)],{fuente:null})],'fuente_eta_incompleta');
mal([actual],'historial_eta_incompleto');
assert.throws(()=>res([spec()],evidencia(),{aplicabilidadConfirmada:true}),e=>e.status===400&&e.codigo==='justificacion_eta_requerida');
const cual={...evidencia(),estado:'no_aplica_cualitativo',peec:{tipoResultado:'cualitativo',unidadMedida:null}};
assert.equal(res([],cual,{}).estado,'no_aplica_cualitativo');
console.log('CORRECTO: autorizacion, procedencia, unidad, criterios tecnicos, datos ausentes, cualitativo y rango numerico');
console.log('PRUEBAS DE SELECCION ETa APROBADAS. Solo limites ficticios. Sin red ni MongoDB.');
