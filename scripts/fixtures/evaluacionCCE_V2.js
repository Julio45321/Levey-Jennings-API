'use strict';
const {POLITICA_CCE_V2:p,validarPeriodoCCI,verificarSuficiencia}=require('../../config/criteriosEvaluacionCCE_V2');
const {calcularPrecisionObservada}=require('../../utils/precisionObservadaCCE_V2');
const id=n=>String(n).padStart(24,'0'),dia=s=>new Date(s+'T00:00:00.000Z');
const criterio={minMediciones:20,minJornadas:10,justificacion:'Comparabilidad ficticia del nivel CCI',escalaRazonConfirmada:true,comparabilidadConfirmada:true};
function fixture({reportado='102',asignado='100',meta=6,confirmarEscala=true,positivoCCI=true,conETa=true,cvFicticio=2,cualitativo=false}={}){
    const identidad={ubicacionId:id(11),departamentoId:id(12),equipoId:id(13),analitoId:id(14),laboratorio:'Laboratorio ficticio',departamento:'Departamento ficticio',equipo:'Equipo ficticio',analito:'Analito ficticio',numeroSerie:'SERIE FICTICIA',metodoCCI:'Metodo ficticio',unidadCCI:'mg/dL',versionConfiguracionCCI:1};
    const proc={_id:id(1),familiaId:id(2),version:1,tipoResultado:'cuantitativo',unidadMedida:'mg/dL',identidadCCI:identidad,matriz:'Suero ficticio',metodologia:'Metodo ficticio',activo:true,fechaInicioVigencia:new Date('2026-10-01T12:00:00.000Z'),fechaFinVigencia:null,versionAnteriorId:null};
    const fila={resultadoId:id(3),tipoResultado:'cuantitativo',unidadMedida:proc.unidadMedida,valorAsignado:Number(asignado),valorAsignadoOriginal:asignado,
        desviacionEstandarPEEC:null,desviacionEstandarPEECOriginal:null,puntajeZProveedor:null,puntajeZProveedorOriginal:null,
        resultadoEsperado:null,clasificacionProveedor:'Dictamen original ficticio',criterioProveedor:'Criterio ficticio'};
    const informe={_id:id(4),rondaId:id(5),version:1,anteriorId:null,codigo:'INF-FICTICIO',origen:'captura_manual',referenciaDocumento:null,fechaRecepcion:dia('2026-11-20'),resultadosIds:[id(3)],filas:[fila]};
    const r={_id:id(3),muestraId:id(6),procedimientoId:proc._id,familiaProcedimientoId:proc.familiaId,procedimientoVersion:1,
        tipoResultado:proc.tipoResultado,unidadMedida:proc.unidadMedida,estado:'revisado',
        revisadoPor:'usuario-ficticio',observacionesRevisionDocumental:'Solo ensayo',fechaRevision:new Date('2026-11-21T12:00:00.000Z'),
        fechaProcesamiento:dia('2026-11-11'),fechaEnvio:dia('2026-11-12'),fechaRecepcionInforme:dia('2026-11-20'),
        loteEnvioId:id(7),informeId:informe._id,informeVersion:1,valorReportado:Number(reportado),valorReportadoOriginal:reportado,
        resultadoReportado:null,valorAsignado:fila.valorAsignado,desviacionEstandarPEEC:null,puntajeZProveedor:null,
        clasificacionProveedor:fila.clasificacionProveedor,criterioProveedor:fila.criterioProveedor,resultadoEsperado:null};
    const s={_id:id(20),procedimientoId:proc._id,procedimientoVersion:1,version:1,anteriorId:null,unidadMedida:proc.unidadMedida,
        fuente:{tipo:'otra',nombre:'Fuente ficticia',version:'1',referencia:'Documento ficticio'},criterio:'Criterio ficticio',justificacion:'No usar como meta real',
        tramos:[{minimoIncluido:null,maximoExcluido:null,tipo:'porcentual',porcentaje:meta,valorAbsoluto:null,seleccion:null}],
        estado:'autorizada',autorizadoPor:'uid-ficticio',motivoAutorizacion:'Autorizacion ficticia',fechaInicioVigencia:new Date('2026-11-01T00:00:00.000Z'),
        fechaFinVigencia:null,fechaCierre:null,cerradoPor:null,motivoCierre:null};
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
    const plan={procedimientoId:proc._id,familiaProcedimientoId:proc.familiaId,procedimientoVersion:1,analito:identidad.analito,equipo:identidad.equipo,
        metodologia:proc.metodologia,tipoResultado:proc.tipoResultado,unidadMedida:proc.unidadMedida};
    const muestra={_id:r.muestraId,rondaId:informe.rondaId,codigo:'MUESTRA-FICTICIA',matriz:proc.matriz,fechaRecepcion:dia('2026-11-05'),estado:'activa',procedimientosPrevistos:[plan]};
    const ronda={_id:informe.rondaId,programaId:id(50),ubicacionId:identidad.ubicacionId,codigo:'RONDA-FICTICIA',periodo:'FICTICIO',nombreProveedor:'Proveedor ficticio',nombrePrograma:'Programa ficticio',nombreLaboratorio:identidad.laboratorio,
        fechaApertura:dia('2026-11-01'),fechaLimiteEnvio:dia('2026-11-13'),estado:'cerrada',fechaCierre:new Date('2026-11-22T12:00:00.000Z'),cerradoPor:'uid-ficticio',motivoCierreDocumental:'Cierre ficticio'};
    if(cualitativo){
        for(const d of [proc,r,fila,plan]){d.tipoResultado='cualitativo';d.unidadMedida=null;}
        for(const k of ['valorReportado','valorReportadoOriginal','valorAsignado'])r[k]=null;
        fila.valorAsignado=null;fila.valorAsignadoOriginal=null;
        r.resultadoReportado='Reactivo';r.resultadoEsperado=fila.resultadoEsperado='Positivo';
    }
    return {procedimiento:proc,resultado:r,informeVigente:informe,muestra,ronda,precisionCCI:cualitativo?null:precisionCCI,especificaciones:cualitativo?[]:conETa?[s]:[],
        confirmacionesPEEC:confirmarEscala?{escalaRazonConfirmada:true,justificacionEscala:'Escala ficticia'}:{},criterioETa:{aplicabilidadConfirmada:true,justificacionAplicabilidad:'Aplicable al valor asignado ficticio'},zonaHoraria:'America/Mexico_City'};
}

const metadatos=(extra={})=>({version:1,anteriorId:null,creadoPor:'uid-ficticio',motivo:'Evaluacion ficticia',fechaCalculo:new Date('2026-11-23T12:00:00.000Z'),...extra});
module.exports={fixture,metadatos,id};
