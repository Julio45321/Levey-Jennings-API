'use strict';
const assert=require('node:assert/strict');
const {POLITICA_CCE_V2:p,validarPeriodoCCI,verificarSuficiencia}=require('../config/criteriosEvaluacionCCE_V2');
const {calcularPrecisionObservada}=require('../utils/precisionObservadaCCE_V2');
const {calcularMetricasPEEC}=require('../utils/metricasPEEC_CCE_V2');
const {resolverETaPEEC}=require('../utils/seleccionETaCCE_V2');
const {calcularErrorTotalCCE}=require('../utils/errorTotalCCE_V2');
const {calcularSigmaCCE}=require('../utils/sigmaCCE_V2');
const id=n=>String(n).padStart(24,'0'),dia=s=>new Date(s+'T00:00:00.000Z');
const criterio={minMediciones:20,minJornadas:10,justificacion:'Comparabilidad ficticia del nivel CCI',escalaRazonConfirmada:true,comparabilidadConfirmada:true};
function fixture({reportado='102',asignado='100',meta=6,confirmarEscala=true,positivoCCI=true,conETa=true,cvFicticio=2}={}){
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
    const escala=cvFicticio/2;
    const valores=[100-6*escala,100+6*escala,100-escala,100+escala,100-escala,100+escala,...Array(14).fill(100)];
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
const et=(op={})=>calcularErrorTotalCCE(fixture(op));
const evaluar=op=>calcularSigmaCCE(et(op));
const cerca=(a,b)=>assert.ok(Math.abs(a-b)<1e-12, 'Diferencia numerica: '+a+' vs '+b);
const base=et(),antes=JSON.stringify(base),r=calcularSigmaCCE(base);
assert.equal(r.estado,'sigma_disponible');
assert.equal(r.metricas.sigmaMetrico,2);assert.equal(r.metricas.deltaEScrit,0.35);
assert.equal(r.metricasDecimales.sigmaMetrico,'2');assert.equal(r.metricasDecimales.deltaEScrit,'0.35');
cerca(r.metricas.opspecsXPorcentual,100*2/6);cerca(r.metricas.opspecsYPorcentual,100*2/6);
assert.equal(r.autorizaUsoClinico,false);assert.equal(r.aplicaReglasCCI,false);assert.equal(antes,JSON.stringify(base));
const ejemplo=evaluar({reportado:'102.61',meta:25,cvFicticio:4.5});
cerca(ejemplo.metricas.sigmaMetrico,22.39/4.5);cerca(ejemplo.metricas.deltaEScrit,22.39/4.5-1.65);
cerca(ejemplo.metricas.opspecsXPorcentual,18);cerca(ejemplo.metricas.opspecsYPorcentual,10.44);
const signo=evaluar({reportado:'98'});assert.deepEqual(signo.metricas,r.metricas);
console.log('CORRECTO: Sigma, delta EScrit, coordenadas OPSpecs, precision decimal y magnitud de la diferencia');
const igual=evaluar({meta:5.3});assert.equal(igual.metricas.sigmaMetrico,1.65);assert.equal(igual.metricas.deltaEScrit,0);
const agotado=evaluar({meta:2});assert.equal(agotado.metricas.sigmaMetrico,0);assert.equal(agotado.metricas.deltaEScrit,-1.65);
const negativo=evaluar({meta:1});assert.equal(negativo.metricas.sigmaMetrico,-0.5);assert.equal(negativo.metricas.deltaEScrit,-2.15);
assert.equal(negativo.metricas.opspecsXPorcentual,200);assert.equal(negativo.metricas.opspecsYPorcentual,200);
const sesgoCero=evaluar({reportado:'100'});assert.equal(sesgoCero.metricas.sigmaMetrico,3);assert.equal(sesgoCero.metricas.opspecsYPorcentual,0);
console.log('CORRECTO: igualdad, cero real, Sigma y delta negativos conservados, coordenadas superiores al 100 sin recorte');
for(const op of [{positivoCCI:false},{conETa:false},{confirmarEscala:false}]){
    const q=evaluar(op);assert.equal(q.estado,'no_evaluable_sigma');
    assert.ok(Object.values(q.metricas).every(x=>x===null));
    assert.ok(Object.values(q.metricasDecimales).every(x=>x===null));assert.ok(q.motivos.length>0);
}
const q=fixture();q.procedimiento.tipoResultado='cualitativo';q.procedimiento.unidadMedida=null;q.peec.estado='no_aplica_cualitativo';q.peec.peec.tipoResultado='cualitativo';q.peec.peec.unidadMedida=null;
const cual=calcularSigmaCCE(calcularErrorTotalCCE(q));assert.equal(cual.estado,'no_aplica_cualitativo');assert.ok(Object.values(cual.metricas).every(x=>x===null));
const extremo=evaluar({meta:1e-308});assert.equal(extremo.estado,'no_evaluable_sigma');
assert.ok(extremo.motivos.includes('rango_numerico_opspecsXPorcentual'));
assert.ok(Object.values(extremo.metricas).every(x=>x===null));
console.log('CORRECTO: ausencia de CV, ETa o diferencia relativa, rango numerico, y cualitativo sin indicadores numericos');
function no(cambiar,codigo){const y=et();cambiar(y);assert.throws(()=>calcularSigmaCCE(y),e=>e.esErrorCCE&&e.status===409&&e.codigo===codigo);}
no(y=>y.metricas.cvPorcentual=0.1,'decimal_sigma_incompatible_cvPorcentual');
no(y=>{y.metricas.cvPorcentual=0;y.metricasDecimales.cvPorcentual='0';},'cv_sigma_no_positivo');
no(y=>{y.metricas.factorErrorTotal=2;y.metricasDecimales.factorErrorTotal='2';},'factor_sigma_incompatible');
no(y=>{y.metricas.etaPorcentual=0;y.metricasDecimales.etaPorcentual='0';},'eta_sigma_no_positivo');
no(y=>{y.metricas.errorTotalEstimadoPorcentual=5.31;y.metricasDecimales.errorTotalEstimadoPorcentual='5.31';},'error_total_no_coincide_para_sigma');
no(y=>y.metricas.cumpleEta=false,'comparacion_et_incompatible');
no(y=>y.procedencia.informeId='otro','evidencia_et_incompatible');
no(y=>y.aplicaReglasCCI=true,'evidencia_et_incompatible');
console.log('CORRECTO: vinculo con ET, factor inmutable, denominadores, procedencia y coherencia de comparacion');
console.log('PRUEBAS DE SIGMA CCE V2 APROBADAS. Datos ficticios. Sin red ni MongoDB.');
