'use strict';
const assert=require('node:assert/strict');
const {POLITICA_CCE_V2:p,validarPeriodoCCI,verificarSuficiencia}=require('../config/criteriosEvaluacionCCE_V2');
const {calcularPrecisionObservada}=require('../utils/precisionObservadaCCE_V2');
const {calcularMetricasPEEC}=require('../utils/metricasPEEC_CCE_V2');
const {resolverETaPEEC}=require('../utils/seleccionETaCCE_V2');
const {calcularErrorTotalCCE}=require('../utils/errorTotalCCE_V2');
const id=n=>String(n).padStart(24,'0'),dia=s=>new Date(s+'T00:00:00.000Z');
const criterio={minMediciones:20,minJornadas:10,justificacion:'Comparabilidad ficticia del nivel CCI',escalaRazonConfirmada:true,comparabilidadConfirmada:true};
function fixture({reportado='102',asignado='100',meta=6,confirmarEscala=true,positivoCCI=true,conETa=true}={}){
    const identidad={ubicacionId:id(11),departamentoId:id(12),equipoId:id(13),analitoId:id(14),numeroSerie:'SERIE FICTICIA',metodoCCI:'Metodo ficticio',unidadCCI:'mg/dL',versionConfiguracionCCI:1};
    const proc={_id:id(1),familiaId:id(2),version:1,tipoResultado:'cuantitativo',unidadMedida:'mg/dL',identidadCCI:identidad};
    const fila={resultadoId:id(3),tipoResultado:'cuantitativo',unidadMedida:proc.unidadMedida,valorAsignado:Number(asignado),valorAsignadoOriginal:asignado,
        desviacionEstandarPEEC:null,desviacionEstandarPEECOriginal:null,puntajeZProveedor:null,puntajeZProveedorOriginal:null,
        resultadoEsperado:null,clasificacionProveedor:'Dictamen original ficticio',criterioProveedor:'Criterio ficticio'};
    const informe={_id:id(4),rondaId:id(5),version:1,fechaRecepcion:dia('2026-11-20'),resultadosIds:[id(3)],filas:[fila]};
    const r={_id:id(3),muestraId:id(6),procedimientoId:proc._id,familiaProcedimientoId:proc.familiaId,procedimientoVersion:1,
        tipoResultado:proc.tipoResultado,unidadMedida:proc.unidadMedida,estado:'revisado',
        revisadoPor:'usuario-ficticio',observacionesRevisionDocumental:'Solo ensayo',fechaRevision:new Date('2026-11-21T12:00:00.000Z'),
        fechaProcesamiento:dia('2026-11-11'),fechaEnvio:dia('2026-11-12'),fechaRecepcionInforme:dia('2026-11-20'),
        loteEnvioId:id(7),informeId:informe._id,informeVersion:1,valorReportado:Number(reportado),valorReportadoOriginal:reportado,
        resultadoReportado:null,valorAsignado:fila.valorAsignado,desviacionEstandarPEEC:null,puntajeZProveedor:null,
        clasificacionProveedor:fila.clasificacionProveedor,criterioProveedor:fila.criterioProveedor,resultadoEsperado:null};
    const peec=calcularMetricasPEEC(r,informe,proc,confirmarEscala?{escalaRazonConfirmada:true,justificacionEscala:'Escala ficticia'}:{});
    const s={_id:id(20),procedimientoId:proc._id,procedimientoVersion:1,version:1,anteriorId:null,unidadMedida:proc.unidadMedida,
        fuente:{tipo:'otra',nombre:'Fuente ficticia',version:'1',referencia:'Documento ficticio'},criterio:'Criterio ficticio',justificacion:'No usar como meta real',
        tramos:[{minimoIncluido:null,maximoExcluido:null,tipo:'porcentual',porcentaje:meta,valorAbsoluto:null,seleccion:null}],
        estado:'autorizada',autorizadoPor:'uid-ficticio',motivoAutorizacion:'Autorizacion ficticia',fechaInicioVigencia:new Date('2026-11-01T00:00:00.000Z'),
        fechaFinVigencia:null,fechaCierre:null,cerradoPor:null,motivoCierre:null};
    const eta=resolverETaPEEC(peec,conETa?[s]:[],{aplicabilidadConfirmada:true,justificacionAplicabilidad:'Se aplica al asignado en este ensayo'},'America/Mexico_City');
    // 20 observaciones: media=100, suma desviaciones cuadradas=76, DE=2, CV=2%.
    const valores=[94,106,99,101,99,101,...Array(14).fill(100)];
    const ms=valores.map((valor,k)=>({medicionId:id(100+k),corridaId:id(200+Math.floor(k/2)),registroDiarioId:id(300+Math.floor(k/2)),
        fecha:'2026-11-'+String(1+Math.floor(k/2)).padStart(2,'0')+'T12:00:00.000Z',valor,numeroMedicion:k%2+1,
        fechaEvaluacionWestgard:'2026-11-'+String(1+Math.floor(k/2)).padStart(2,'0')+'T12:00:00.000Z',
        cicloEstadisticoId:id(30),parametroId:id(31),parametroVersion:1}));
    const periodo=validarPeriodoCCI({inicio:'2026-11-01',fin:'2026-11-10',fechaProcesamientoPEEC:'2026-11-11'});
    const precisionCCI={estado:positivoCCI?'precision_observada_disponible':'no_evaluable_cci',versionPolitica:p.version,nivelControl:'Nivel 1',periodo,criterio,
        identidadCCI:{...identidad},unidadMedida:proc.unidadMedida,procedenciaProcedimiento:{procedimientoId:proc._id,familiaProcedimientoId:proc.familiaId,procedimientoVersion:1},
        motivos:positivoCCI?[]:['mediciones_insuficientes','jornadas_insuficientes'],exclusiones:[],calibraciones:[],
        mediciones:positivoCCI?ms:[],grupos:positivoCCI?[{cicloEstadisticoId:id(30),parametroId:id(31),parametroVersion:1,
            versionConfiguracionCCI:1,nivelControl:'Nivel 1',unidadMedida:proc.unidadMedida,mediciones:20,jornadas:10}]:[],
        estadisticos:positivoCCI?calcularPrecisionObservada(valores):null,suficiencia:verificarSuficiencia({mediciones:positivoCCI?20:0,jornadas:positivoCCI?10:0},criterio),
        alcance:'precision_observada_exploratoria',origen:'cci_v2_integracion_test',soloLectura:true};
    return {procedimiento:proc,peec,precisionCCI,eta};
}
const run=f=>calcularErrorTotalCCE(f);
const f=fixture(),antes=JSON.stringify(f),r=run(f);
assert.equal(r.estado,'et_comparado');assert.equal(r.metricas.diferenciaPorcentualFirmada,2);
assert.equal(r.metricas.cvPorcentual,2);assert.equal(r.metricas.factorErrorTotal,1.65);
assert.equal(r.metricas.componenteImprecisionPorcentual,3.3);assert.equal(r.metricas.errorTotalEstimadoPorcentual,5.3);
assert.equal(r.metricasDecimales.errorTotalEstimadoPorcentual,'5.3');assert.equal(r.metricas.etaPorcentual,6);assert.equal(r.metricas.cumpleEta,true);
assert.equal(r.autorizaUsoClinico,false);assert.equal(r.aplicaReglasCCI,false);assert.equal(JSON.stringify(f),antes);
assert.equal(f.peec.metricas.puntajeZCalculado,null);
const neg=run(fixture({reportado:'98'}));assert.equal(neg.metricas.diferenciaPorcentualFirmada,-2);assert.equal(neg.metricas.errorTotalEstimadoPorcentual,5.3);
const cero=run(fixture({reportado:'100'}));assert.equal(cero.metricas.errorTotalEstimadoPorcentual,3.3);
assert.equal(run(fixture({meta:5.3})).metricas.cumpleEta,true);
assert.equal(run(fixture({meta:5.2999999999})).metricas.cumpleEta,false);
assert.equal(run(fixture({meta:5})).metricas.cumpleEta,false);
console.log('CORRECTO: ET estimado, factor 1.65 fijo, CV observado, sesgo firmado y magnitud; comparacion sin redondeo visual');
const sinCV=run(fixture({positivoCCI:false}));
assert.equal(sinCV.estado,'no_evaluable_et');assert.equal(sinCV.metricas.errorTotalEstimadoPorcentual,null);assert.equal(sinCV.metricas.cumpleEta,null);assert.ok(sinCV.motivos.includes('cci:mediciones_insuficientes'));
const sinPor=run(fixture({confirmarEscala:false}));assert.equal(sinPor.metricas.errorTotalEstimadoPorcentual,null);assert.ok(sinPor.motivos.includes('diferencia_porcentual_peec_no_disponible'));
const sinMeta=run(fixture({conETa:false}));assert.equal(sinMeta.estado,'et_disponible_sin_eta');assert.equal(sinMeta.metricas.errorTotalEstimadoPorcentual,5.3);assert.equal(sinMeta.metricas.cumpleEta,null);
assert.equal(run({...fixture(),precisionCCI:null}).metricas.errorTotalEstimadoPorcentual,null);
assert.equal(run({...fixture(),eta:null}).estado,'et_disponible_sin_eta');
console.log('CORRECTO: sin CV o diferencia relativa no se calcula ET; sin ETa no se emite cumplimiento; Z no sustituye precision');
function no(cambiar,codigo){
    const t=fixture();cambiar(t);assert.throws(()=>run(t),e=>e.esErrorCCE&&e.status===409&&e.codigo===codigo);
}
no(t=>t.precisionCCI.procedenciaProcedimiento.procedimientoId=id(99),'procedencia_cci_incompatible');
no(t=>t.precisionCCI.identidadCCI.equipoId=id(99),'identidad_cci_incompatible');
no(t=>t.precisionCCI.periodo.fechaProcesamientoPEEC='2026-11-12','periodo_cci_peec_incompatible');
no(t=>t.precisionCCI.estadisticos.cvPorcentual=0.01,'estadisticos_cci_no_coinciden');
no(t=>t.precisionCCI.mediciones[0].valor=111,'estadisticos_cci_no_coinciden');
no(t=>t.precisionCCI.mediciones[0].medicionId=t.precisionCCI.mediciones[1].medicionId,'medicion_precision_incompatible');
no(t=>t.precisionCCI.mediciones[0].fecha='2026-10-31T12:00:00.000Z','medicion_precision_incompatible');
no(t=>t.precisionCCI.suficiencia.jornadas=11,'suficiencia_cci_incompatible');
no(t=>t.precisionCCI.calibraciones=[{}],'precision_cci_tiene_bloqueos');
no(t=>t.peec.metricas.magnitudDiferenciaPorcentual=0,'magnitud_peec_incompatible');
no(t=>{t.peec.metricas.diferenciaPorcentualFirmada=1;t.peec.metricas.magnitudDiferenciaPorcentual=1;t.peec.metricasDecimales.diferenciaPorcentualFirmada='1';t.peec.metricasDecimales.magnitudDiferenciaPorcentual='1';},'sesgo_peec_no_coincide');
no(t=>t.eta.informeVersion=2,'procedencia_eta_peec_incompatible');
no(t=>t.eta.unidadMedida='mmol/L','procedencia_eta_peec_incompatible');
no(t=>t.eta.etaPorcentualDecimal='7','eta_decimal_incompatible');
no(t=>t.eta.especificacion=null,'eta_sin_trazabilidad');
console.log('CORRECTO: identidad, periodo, recuentos, calculo desde mediciones originales, informe y ETa cruzados');
const q=fixture();q.procedimiento.tipoResultado='cualitativo';q.procedimiento.unidadMedida=null;q.peec.estado='no_aplica_cualitativo';q.peec.peec.tipoResultado='cualitativo';q.peec.peec.unidadMedida=null;
const cual=run(q);assert.equal(cual.estado,'no_aplica_cualitativo');assert.equal(cual.metricas.errorTotalEstimadoPorcentual,null);assert.equal(cual.metricas.cumpleEta,null);
console.log('CORRECTO: cualitativo sin calculo ni dictamen automatizado');
console.log('PRUEBAS DE ERROR TOTAL CCE V2 APROBADAS. Datos ficticios. Sin red ni MongoDB.');
