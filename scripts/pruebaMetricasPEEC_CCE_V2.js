'use strict';
const assert=require('node:assert/strict');
const {calcularMetricasPEEC}=require('../utils/metricasPEEC_CCE_V2');
const id=n=>String(n).padStart(24,'0');
const dia=s=>new Date(s+'T00:00:00.000Z');
const criterio={escalaRazonConfirmada:true,justificacionEscala:'Escala de razon ficticia documentada.',
    deEvaluacionPEECConfirmada:true,justificacionDEPEEC:'DE de evaluacion PEEC ficticia documentada.'};
function fixture({informado='102.00',asignado='100.0',de='2.00',z='1.1'}={}){
    const p={_id:id(1),familiaId:id(2),version:1,tipoResultado:'cuantitativo',unidadMedida:'mg/dL'};
    const f={resultadoId:id(3),tipoResultado:p.tipoResultado,unidadMedida:p.unidadMedida,
        valorAsignado:asignado==null?null:Number(asignado),valorAsignadoOriginal:asignado,
        desviacionEstandarPEEC:de==null?null:Number(de),desviacionEstandarPEECOriginal:de,
        puntajeZProveedor:z==null?null:Number(z),puntajeZProveedorOriginal:z,resultadoEsperado:null,
        clasificacionProveedor:'Clasificacion ficticia recibida',criterioProveedor:'Criterio ficticio recibido'};
    const i={_id:id(4),rondaId:id(5),version:2,fechaRecepcion:dia('2026-11-20'),resultadosIds:[id(3)],filas:[f]};
    const r={_id:id(3),muestraId:id(6),procedimientoId:p._id,familiaProcedimientoId:p.familiaId,
        procedimientoVersion:p.version,tipoResultado:p.tipoResultado,unidadMedida:p.unidadMedida,estado:'revisado',
        revisadoPor:'uid-ficticio',observacionesRevisionDocumental:'Revision ficticia.',fechaRevision:new Date('2026-11-21T12:00:00.000Z'),
        fechaProcesamiento:dia('2026-11-11'),fechaEnvio:dia('2026-11-12'),fechaRecepcionInforme:dia('2026-11-20'),
        loteEnvioId:id(7),informeId:i._id,informeVersion:i.version,valorReportado:informado==null?null:Number(informado),valorReportadoOriginal:informado,
        resultadoReportado:null,valorAsignado:f.valorAsignado,desviacionEstandarPEEC:f.desviacionEstandarPEEC,puntajeZProveedor:f.puntajeZProveedor,
        clasificacionProveedor:f.clasificacionProveedor,criterioProveedor:f.criterioProveedor,resultadoEsperado:f.resultadoEsperado};
    return {r,i,p,f,ejecutar:(c=criterio)=>calcularMetricasPEEC(r,i,p,c)};
}
const x=fixture(),antes=JSON.stringify(x.r),y=x.ejecutar();
assert.equal(y.estado,'metricas_peec_disponibles');
assert.deepEqual(y.metricas,{diferenciaFirmada:2,diferenciaPorcentualFirmada:2,magnitudDiferenciaPorcentual:2,puntajeZCalculado:1});
assert.equal(y.peec.valorReportadoOriginal,'102.00');assert.equal(y.peec.valorAsignadoOriginal,'100.0');
assert.equal(y.peec.puntajeZProveedor,1.1);assert.equal(y.peec.clasificacionProveedor,x.f.clasificacionProveedor);
assert.equal(y.procedencia.informeVersion,2);assert.equal(y.procedencia.fechaProcesamiento,'2026-11-11');
assert.equal(y.autorizaUsoClinico,false);assert.equal(JSON.stringify(x.r),antes);
assert.equal(y.metricasDecimales.diferenciaPorcentualFirmada,'2');
const neg=fixture({informado:'98'}).ejecutar();assert.equal(neg.metricas.diferenciaFirmada,-2);
assert.equal(neg.metricas.diferenciaPorcentualFirmada,-2);assert.equal(neg.metricas.magnitudDiferenciaPorcentual,2);assert.equal(neg.metricas.puntajeZCalculado,-1);
const decimal=fixture({informado:'0.3',asignado:'0.1',de:'0.2'}).ejecutar();
assert.equal(decimal.metricasDecimales.diferenciaFirmada,'0.2');assert.equal(decimal.metricas.diferenciaPorcentualFirmada,200);assert.equal(decimal.metricas.puntajeZCalculado,1);
const igual=fixture({informado:'100'}).ejecutar();assert.equal(igual.metricas.diferenciaPorcentualFirmada,0);assert.equal(igual.metricas.puntajeZCalculado,0);
console.log('CORRECTO: diferencia firmada, porcentaje, magnitud, decimales, Z calculado y Z del proveedor separados');
for(const asignado of ['0','-100']){
    const q=fixture({asignado}).ejecutar();assert.equal(q.estado,'metricas_peec_parciales');
    assert.equal(q.metricas.diferenciaPorcentualFirmada,null);assert.equal(q.metricas.magnitudDiferenciaPorcentual,null);
    assert.ok(q.motivos.includes('valor_asignado_no_positivo'));assert.ok(Number.isFinite(q.metricas.puntajeZCalculado));
}
for(const de of [null,'0','-2']){
    const q=fixture({de}).ejecutar();assert.equal(q.estado,'metricas_peec_parciales');assert.equal(q.metricas.puntajeZCalculado,null);assert.equal(q.peec.puntajeZProveedor,1.1);
}
const no=fixture().ejecutar({});assert.equal(no.metricas.diferenciaFirmada,2);assert.equal(no.metricas.diferenciaPorcentualFirmada,null);assert.equal(no.metricas.puntajeZCalculado,null);
const sinAsignado=fixture({asignado:null}).ejecutar();assert.equal(sinAsignado.estado,'no_evaluable_peec');assert.ok(Object.values(sinAsignado.metricas).every(v=>v===null));
const sinOriginal=fixture();sinOriginal.r.valorReportadoOriginal=null;assert.equal(sinOriginal.ejecutar().estado,'no_evaluable_peec');
const zNoConfirmado=fixture().ejecutar({escalaRazonConfirmada:true,justificacionEscala:'Ficticia'});
assert.equal(zNoConfirmado.metricas.diferenciaPorcentualFirmada,2);assert.equal(zNoConfirmado.metricas.puntajeZCalculado,null);
const extremo=fixture({informado:'1e+308',asignado:'-1e+308',de:'1e+308'}).ejecutar();
assert.equal(extremo.metricas.diferenciaFirmada,null);assert.ok(extremo.motivos.includes('rango_numerico_diferenciaFirmada'));assert.equal(extremo.metricas.puntajeZCalculado,2);
console.log('CORRECTO: datos ausentes, denominadores, confirmaciones, cero valido y limites numericos sin inventar valores');
function rechazar(cambiar,codigo){
    const t=fixture();cambiar(t);assert.throws(()=>t.ejecutar(),e=>e.esErrorCCE&&e.status===409&&e.codigo===codigo);
}
rechazar(t=>t.r.estado='informe_recibido','revision_documental_requerida');
rechazar(t=>t.r.observacionesRevisionDocumental=null,'revision_documental_requerida');
rechazar(t=>t.i.version=3,'informe_no_coincide_con_revision');
rechazar(t=>t.p.version=2,'procedimiento_version_incompatible');
rechazar(t=>t.f.unidadMedida='mmol/L','unidad_peec_incompatible');
rechazar(t=>t.f.valorAsignado=999,'resultado_no_coincide_con_informe_valorAsignado');
rechazar(t=>t.f.valorAsignadoOriginal='100.001','original_no_coincide_valorAsignado');
rechazar(t=>t.r.valorReportadoOriginal='NaN','original_invalido_valorReportado');
rechazar(t=>t.r.fechaEnvio=dia('2026-11-10'),'fechas_documentales_incompatibles');
rechazar(t=>t.i.resultadosIds.push(t.r._id),'filas_informe_invalidas');
assert.throws(()=>fixture().ejecutar({escalaRazonConfirmada:true}),e=>e.status===400&&e.codigo==='justificacion_tecnica_requerida');
assert.throws(()=>fixture().ejecutar({cvPorcentual:2}),e=>e.status===400&&e.codigo==='confirmaciones_invalidas');
console.log('CORRECTO: revision documental, informe versionado, procedimiento, unidades, originales y fechas protegidos');
const cual=fixture({informado:null,asignado:null,de:null,z:null});
for(const d of [cual.r,cual.p,cual.f]){d.tipoResultado='cualitativo';d.unidadMedida=null;}
cual.r.resultadoReportado='Reactivo';cual.r.resultadoEsperado=cual.f.resultadoEsperado='Positivo';
const cq=cual.ejecutar({});assert.equal(cq.estado,'no_aplica_cualitativo');assert.equal(cq.peec.resultadoReportado,'Reactivo');assert.equal(cq.peec.resultadoEsperado,'Positivo');assert.ok(Object.values(cq.metricas).every(v=>v===null));
console.log('CORRECTO: cualitativo separado, sin equivalencias ni clasificacion automatica');
console.log('PRUEBAS DE METRICAS PEEC APROBADAS. Datos ficticios. Sin red ni MongoDB.');
