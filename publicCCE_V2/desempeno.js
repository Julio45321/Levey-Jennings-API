(() => {
'use strict';
const api=window.CCEApi,{el,construirTabla,estado}=window.CCEVistas;
const {abrir,boton,campo,grid,nota,detalle,fecha,validarId,valor,todo,nombreProc}=window.CCEFormularios;
let filtro=null;
const limpiar=()=>{filtro=null;};
const dia=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}/.test(v)?v.slice(0,10):'';
const col=(nombre,leer)=>({nombre,leer:typeof leer==='function'?leer:r=>r[leer]});
const original=(x,k)=>x?.[k+'Original']??x?.[k]??null;
const informado=x=>x?.tipoResultado==='cuantitativo'?original(x,'valorReportado'):x?.resultadoReportado??null;
const valorVista=x=>x==null?'No disponible':typeof x==='number'?(Number.isFinite(x)?new Intl.NumberFormat('es-MX',{maximumSignificantDigits:6,useGrouping:false}).format(x):'No disponible'):String(x);
const formato=(x,u='')=>x==null?'No disponible':valorVista(x)+(u?' '+u:'');
const motivosTrad={
    diferencia_porcentual_peec_no_disponible:'Diferencia porcentual PEEC no disponible',cv_observado_no_disponible:'CV observado no disponible',eta_no_disponible:'ETa no disponible',
    error_total_no_evaluable:'Error total no evaluable',eta_no_disponible_para_sigma:'ETa no disponible para Sigma',sin_eta_autorizada_en_fecha:'No hay ETa autorizado al inicio del día PEEC',
    aplicabilidad_eta_no_confirmada:'Aplicabilidad del ETa no confirmada',escala_razon_no_confirmada:'Escala de razón no confirmada',de_evaluacion_no_confirmada:'DE del proveedor no confirmada',
    mediciones_insuficientes:'Mediciones CCI insuficientes',jornadas_insuficientes:'Jornadas CCI insuficientes',sin_mediciones_elegibles:'Sin mediciones CCI elegibles',
    calibracion_en_periodo:'Calibración en el periodo CCI',corrida_no_aceptada_en_periodo:'Corrida no aceptada en el periodo',numeracion_medicion_ausente:'Numeración de medición ausente',
    distintas_condiciones_analiticas:'Condiciones analíticas distintas',metricas_numericas_no_aplican:'Las métricas numéricas no aplican a un resultado cualitativo',
    error_total_numerico_no_aplica:'Error total numérico no aplica',sigma_numerico_no_aplica:'Sigma numérico no aplica',revisar_nueva_version_de_evidencia:'Evaluación con evidencia desactualizada'
};
function motivo(v){const s=String(v),p=s.replace(/^(cci|eta):/,'');return (s.startsWith('cci:')?'CCI: ':s.startsWith('eta:')?'ETa: ':'')+(motivosTrad[p]||p.replaceAll('_',' '));}
function calendario(v){
    if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))throw new Error('Selecciona fechas válidas.');
    const d=new Date(v+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==v)throw new Error('Fecha inválida.');return v;
}
function rango(desde,hasta,fechaPEEC=null){
    calendario(desde);calendario(hasta);const dias=(Date.parse(hasta)-Date.parse(desde))/86400000+1;
    if(dias<1||dias>366)throw new Error('Selecciona un periodo de 1 a 366 días.');
    if(fechaPEEC!==null&&hasta>=calendario(fechaPEEC))throw new Error('La precisión CCI debe terminar antes del día de procesamiento PEEC.');
    return {desde,hasta};
}
function restar(d,n){return new Date(Date.parse(calendario(d)+'T00:00:00Z')-n*86400000).toISOString().slice(0,10);}
function hoy(){const x=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(v=>[v.type,v.value]));return x.year+'-'+x.month+'-'+x.day;}
function entero(v,min,max){if(!/^\d+$/.test(String(v))||!Number.isSafeInteger(Number(v))||Number(v)<min||Number(v)>max)throw new Error('Indica un umbral entero entre '+min+' y '+max+'.');return Number(v);}
function cuerpoEvaluacion(x,h,d){
    if(d.confirmar!==true||x.estadoResultado!=='revisado'||!x.informe||!Number.isSafeInteger(x.informe.version)||x.informe.version<1||!Number.isSafeInteger(h.versionActual)||h.versionActual<0||h.versionActual>=500)throw new Error('Confirma un resultado revisado y consulta su versión vigente.');
    const b={confirmar:true,motivo:valor(d.motivo,1000),informeId:validarId(x.informe._id),informeVersion:x.informe.version,versionAnterior:h.versionActual};
    if(x.resultado.tipoResultado==='cualitativo')return b;
    if(x.resultado.tipoResultado!=='cuantitativo')throw new Error('Tipo incompatible.');
    b.precisionCCI=null;
    if(d.usarCCI===true){
        if(!['Nivel 1','Nivel 2','Nivel 3'].includes(d.nivelControl)||d.escalaCCI!==true||d.comparabilidadCCI!==true)throw new Error('Selecciona el nivel y confirma las condiciones técnicas del periodo CCI.');
        const p=rango(d.inicio,d.fin,x.fechaProcesamiento);
        const minMediciones=entero(d.minMediciones,20,2000),minJornadas=entero(d.minJornadas,10,366);
        b.precisionCCI={nivelControl:d.nivelControl,inicio:p.desde,fin:p.hasta,criterio:{minMediciones,minJornadas,justificacion:valor(d.justificacionCCI,4000),escalaRazonConfirmada:true,comparabilidadConfirmada:true}};
    }
    b.confirmacionesPEEC={escalaRazonConfirmada:d.escalaPEEC===true,deEvaluacionPEECConfirmada:d.dePEEC===true};
    if(d.escalaPEEC===true)b.confirmacionesPEEC.justificacionEscala=valor(d.justificacionEscala,2000);
    if(d.dePEEC===true)b.confirmacionesPEEC.justificacionDEPEEC=valor(d.justificacionDE,2000);
    b.criterioETa={aplicabilidadConfirmada:d.eta===true};
    if(d.eta===true)b.criterioETa.justificacionAplicabilidad=valor(d.justificacionETa,2000);
    return b;
}
function resumenValido(s,id,p){
    if(s?.formato!=='CCE-V2-RESUMEN-1'||s.procedimiento?.procedimientoId!==id||s.periodo?.desde!==p.desde||s.periodo?.hasta!==p.hasta||s.autorizaUsoClinico!==false||s.aplicaReglasCCI!==false||!Array.isArray(s.resultados)||s.resultados.length>120||s.resumen?.resultados!==s.resultados.length||s.resultados.some(r=>r.procedimientoId!==id||!rangoValido(r.fechaProcesamiento,p)))throw new Error('Resumen de desempeño incompatible.');
    return s;
}
function rangoValido(d,p){return typeof d==='string'&&d>=p.desde&&d<=p.hasta;}
function detalleValido(d,id){
    const e=d?.evidencia;if(d?._id!==id||e?.formato!=='CCE-V2-INSTANTANEA-1'||e.autorizaUsoClinico!==false||e.aplicaReglasCCI!==false||e.estado!==d.estado||e.metadatos?.version!==d.version||e.insumos?.resultado?._id!==d.resultadoId||e.insumos?.informeVigente?._id!==d.informeId||!e.motores?.peec||!e.motores?.errorTotal||!e.motores?.eta||!e.motores?.sigma)throw new Error('Evidencia de evaluación incompatible.');return d;
}
function aviso(parent,t,error=false){const p=el('p',t,error?'mensaje error':'nota');p.setAttribute('role','status');parent.append(p);return p;}
function tarjetas(parent,xs){const g=el('div',undefined,'flujo-resumen');for(const [t,v] of xs){const c=el('div',undefined,'tarjeta');c.append(el('span',t),el('strong',v,'numero'));g.append(c);}parent.append(g);}
function check(parent,texto){const l=el('label',undefined,'confirmacion'),i=el('input');i.type='checkbox';l.append(i,el('span',texto));parent.append(l);return i;}
function confirmacion(parent,texto,nombre,max=2000){
    const i=check(parent,texto),f=campo(nombre,{tipo:'textarea',max,ancho:true});grid(parent,f);
    function cambiar(){f.l.hidden=!i.checked;f.i.required=i.checked;f.i.disabled=!i.checked;}i.addEventListener('change',cambiar);cambiar();return {i,f};
}
function datosResultado(parent,x){
    detalle(parent,[['Ronda',x.ronda.codigo],['Muestra',x.muestra.codigo],['Fecha PEEC',fecha(x.fechaProcesamiento)],['Resultado informado',formato(informado(x.resultado),x.resultado.unidadMedida||'')],['Informe',x.informe?x.informe.codigo+' · v'+x.informe.version:'No recibido'],['Valor asignado',original(x.datosProveedor,'valorAsignado')],['Z del proveedor',original(x.datosProveedor,'puntajeZProveedor')],['Clasificación del proveedor',x.datosProveedor?.clasificacionProveedor]]);
}
async function nuevaEvaluacion(ctx,x){
    const m=abrir(ctx,'Nueva evaluación exploratoria','Los indicadores se calculan en el servidor con las fuentes originales, no a partir de valores manuales.','Guardar evaluación');
    try{
        const h=await m.leer('evaluaciones/resultado/'+validarId(x.resultadoId),{pagina:1,limite:15});if(!m.actual())return;
        if(!Number.isSafeInteger(h.versionActual)||h.versionActual<0)throw new Error('Historial de evaluación inválido.');
        if(x.estadoResultado!=='revisado'||!x.informe)throw new Error('Primero revisa documentalmente el informe vigente.');
        datosResultado(m.campos,x);
        m.campos.append(nota('Se creará la versión '+(h.versionActual+1)+'. Las versiones anteriores serán inmutables.'));
        const mot=campo('Motivo de evaluación',{tipo:'textarea',max:1000,requerido:true,ancho:true});grid(m.campos,mot);
        let precision,escala,de,eta,nivel,inicio,fin,minM,minJ,jus,escalaCCI,compCCI;
        if(x.resultado.tipoResultado==='cuantitativo'){
            m.campos.append(el('h3','Datos PEEC','separador'));
            escala=confirmacion(m.campos,'Confirmo que la escala de razón es apropiada para esta evaluación.','Justificación de escala');
            de=confirmacion(m.campos,'Confirmo que la DE externa corresponde a la evaluación PEEC.','Justificación de la DE del proveedor');
            m.campos.append(el('h3','Precisión del control interno','separador'),nota('El CV observado se obtiene únicamente del historial CCI de pruebas anterior al procesamiento PEEC. No se usa el CV objetivo.'));
            precision=check(m.campos,'Consultar evidencia de precisión del CCI');
            const panel=el('section',undefined,'informe-fila');m.campos.append(panel);
            nivel=campo('Nivel de material de control CCI',{opciones:[['','Seleccionar'],['Nivel 1','Nivel 1'],['Nivel 2','Nivel 2'],['Nivel 3','Nivel 3']],requerido:true,ancho:true});
            inicio=campo('Desde',{tipo:'date',v:restar(x.fechaProcesamiento,45),requerido:true});fin=campo('Hasta',{tipo:'date',v:restar(x.fechaProcesamiento,1),requerido:true});
            inicio.i.max=fin.i.max=restar(x.fechaProcesamiento,1);
            minM=campo('Mínimo de mediciones (política demo)',{tipo:'number',v:'20',requerido:true});minM.i.min='20';minM.i.max='2000';minM.i.step='1';
            minJ=campo('Mínimo de jornadas (política demo)',{tipo:'number',v:'10',requerido:true});minJ.i.min='10';minJ.i.max='366';minJ.i.step='1';
            jus=campo('Justificación de suficiencia y comparabilidad',{tipo:'textarea',max:4000,requerido:true,ancho:true});grid(panel,nivel,inicio,fin,minM,minJ,jus);
            escalaCCI=check(panel,'Confirmo escala de razón apropiada para los datos CCI.');compCCI=check(panel,'Confirmo la comparabilidad técnica de la evidencia elegida.');
            function toggle(){panel.hidden=!precision.checked;for(const i of panel.querySelectorAll('input,select,textarea'))i.disabled=!precision.checked;}precision.addEventListener('change',toggle);toggle();
            m.campos.append(el('h3','Especificación ETa','separador'),nota('El servidor selecciona el ETa autorizado vigente antes del inicio del día PEEC y aplicable a la concentración. No se puede introducir un límite manual aquí.'));
            eta=confirmacion(m.campos,'Confirmo que la especificación documentada es aplicable a este procedimiento de prueba.','Justificación de aplicabilidad');
        }else m.campos.append(nota('Resultado cualitativo: se registrará sin cálculos numéricos.'));
        const conf=check(m.campos,'Confirmo la evaluación exploratoria en la base de pruebas. No constituye aprobación clínica.');conf.required=true;m.listo();
        m.submit(async()=>{
            const body=cuerpoEvaluacion(x,h,{confirmar:conf.checked,motivo:mot.i.value,usarCCI:precision?.checked,nivelControl:nivel?.i.value,inicio:inicio?.i.value,fin:fin?.i.value,minMediciones:minM?.i.value,minJornadas:minJ?.i.value,justificacionCCI:jus?.i.value,escalaCCI:escalaCCI?.checked,comparabilidadCCI:compCCI?.checked,escalaPEEC:escala?.i.checked,justificacionEscala:escala?.f.i.value,dePEEC:de?.i.checked,justificacionDE:de?.f.i.value,eta:eta?.i.checked,justificacionETa:eta?.f.i.value});
            m.mensaje(body.precisionCCI?'Consultando el historial CCI y guardando la evaluación. Puede tardar…':'Guardando evaluación versionada…');
            const d=await m.enviar('evaluaciones/resultado/'+x.resultadoId,'POST',body);
            m.exito('Evaluación v'+d.version+' registrada: '+estado(d.estado).textContent+'.');
        });
    }catch(e){m.mensaje(e.message,true);}
}
function graficasValida(d,id,p,archivada){
    if(d?.formato!=='CCE-V2-GRAFICAS-1'||d.autorizaUsoClinico!==false||d.curvasDecisionOPSpecs!==false||d.unePuntos!==false||!Array.isArray(d.registros)||d.total!==d.registros.length||d.registros.length>120||d.modo!==(archivada?'evaluacion_archivada':'ultima_version_por_resultado'))throw new Error('Datos gráficos incompatibles.');
    if(archivada?(d.registros.length!==1||d.registros[0].evaluacionId!==id):(d.procedimiento?.procedimientoId!==id||d.periodo?.desde!==p.desde||d.periodo?.hasta!==p.hasta))throw new Error('La gráfica no corresponde a la selección.');
    return d;
}
async function panelGraficas(ctx,parent,id,p=null){
    const archivada=p===null,base='graficas/'+(archivada?'evaluacion/':'procedimiento/')+validarId(id),q=p||{};
    parent.replaceChildren(el('h3',archivada?'Gráficas de la versión archivada':'Gráficas del periodo'));
    const msg=aviso(parent,'Consultando puntos archivados…');let url=null,ctrl=null;
    const limpiarURL=()=>{if(url){URL.revokeObjectURL(url);url=null;}};
    ctx.signal.addEventListener('abort',()=>{ctrl?.abort();limpiarURL();},{once:true});
    try{
        const d=graficasValida(await api.get(base,q,ctx.signal),id,p,archivada);if(!ctx.vigente())return;msg.remove();
        tarjetas(parent,[['Evaluables',d.evaluables],['No evaluables',d.noEvaluables],['Cualitativos',d.cualitativos],['Sin evaluación',d.resultadosRevisadosSinEvaluacion]]);
        if(!d.evaluables)aviso(parent,'No hay puntos numéricos evaluables para esta selección. El servidor generará una gráfica informativa sin datos inventados.');
        const nav=el('div',undefined,'flujo-pestanas'),area=el('div',undefined,'grafica-resultado');parent.append(nav,area);
        const tipos=[['sigma','Sigma métrico'],['delta-escrit','Error sistemático crítico'],['opspecs','Puntos OPSpecs']];
        const botones=[];
        async function cargar(tipo,nombre){
            ctrl?.abort();const c=new AbortController();ctrl=c;limpiarURL();const signal=AbortSignal.any([c.signal,ctx.signal]);
            const vivo=()=>ctx.vigente()&&!signal.aborted&&ctrl===c;
            botones.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tipo===tipo)));
            area.replaceChildren();aviso(area,'Generando la gráfica en el servidor…');
            try{
                const blob=await api.png(base+'/png/'+tipo,q,signal);if(!vivo())return;
                url=URL.createObjectURL(blob);const img=el('img');img.src=url;img.alt=nombre+' · '+d.procedimiento.analito;img.className='grafica-peec';img.decoding='async';
                const a=el('a','Descargar PNG','secundario enlace-descarga');a.href=url;a.download='CCE-'+tipo+'.png';area.replaceChildren(img,a);
                area.append(nota(tipo==='opspecs'?'Puntos normalizados: sin curvas de decisión ni clasificación automática.':'Puntos de evaluaciones PEEC, sin interpolación. Los datos no evaluables no se representan como cero.'));
            }catch(e){if(vivo()){area.replaceChildren();aviso(area,e.message,true);}}
        }
        for(const [tipo,nombre] of tipos){const b=boton(nombre,()=>void cargar(tipo,nombre));b.dataset.tipo=tipo;nav.append(b);botones.push(b);}
        area.append(nota('Selecciona una gráfica.'));
        if(d.registros.length){
            const tabla=construirTabla({titulo:'Puntos de la gráfica',columnas:[col('Fecha PEEC',x=>fecha(x.fechaProcesamiento)),col('Versión','evaluacionVersion'),col('Nivel','nivelControl'),col('Estado',x=>estado(x.estado)),col('Sigma',x=>valorVista(x.sigmaMetrico)),col('ΔEScrit',x=>valorVista(x.deltaEScrit))]},d,archivada?null:x=>boton('Ver evaluación',()=>void verEvaluacion(ctx,x.evaluacionId)));
            parent.append(tabla);
        }
    }catch(e){if(ctx.vigente()){msg.remove();aviso(parent,e.message,true);}}
}
function listarMotivos(parent,ms){
    if(!Array.isArray(ms)||!ms.length)return;
    const l=el('ul',undefined,'motivos-evaluacion');for(const m of [...new Set(ms)])l.append(el('li',motivo(m)));parent.append(l);
}
function metricasDetalle(parent,e){
    const a=e.motores.peec,t=e.motores.errorTotal,s=e.motores.sigma,q=e.motores.eta,pc=e.insumos.precisionCCI;
    const u=e.insumos.resultado.unidadMedida||'';
    if(e.insumos.resultado.tipoResultado==='cualitativo'){
        parent.append(nota('Evaluación documental cualitativa; no aplica cálculo de sesgo relativo, CV, ETa, error total ni Sigma.'));
        detalle(parent,[['Resultado informado',a.peec.resultadoReportado],['Esperado',a.peec.resultadoEsperado],['Clasificación del proveedor',a.peec.clasificacionProveedor]]);return;
    }
    parent.append(el('h3','Indicadores archivados','separador'));
    tarjetas(parent,[['Sesgo relativo',formato(a.metricas.diferenciaPorcentualFirmada,'%')],['CV observado',formato(t.metricas.cvPorcentual,'%')],['ETa aplicable',formato(q.etaPorcentual,'%')],['Error total estimado',formato(t.metricas.errorTotalEstimadoPorcentual,'%')],['Sigma métrico',formato(s.metricas.sigmaMetrico)],['ΔEScrit',formato(s.metricas.deltaEScrit,'DE')]]);
    if(t.metricas.cumpleEta!==null)parent.append(nota(t.metricas.cumpleEta===true?'ET estimado dentro del ETa seleccionado (comparación exploratoria).':'ET estimado superior al ETa seleccionado (comparación exploratoria).'));
    else parent.append(nota('Sin comparación ET/ETa disponible; no se declara cumplimiento.'));
    parent.append(el('h3','Comparación externa','separador'));
    detalle(parent,[['Informado original',formato(a.peec.valorReportadoOriginal,u)],['Asignado original',formato(a.peec.valorAsignadoOriginal,u)],['Diferencia firmada',formato(a.metricasDecimales.diferenciaFirmada,u)],['Sesgo relativo (decimal de trabajo)',formato(a.metricasDecimales.diferenciaPorcentualFirmada,'%')],['DE del proveedor',formato(a.peec.desviacionEstandarPEECOriginal,u)],['Z calculado',formato(a.metricasDecimales.puntajeZCalculado)],['Z informado por el proveedor',formato(a.peec.puntajeZProveedorOriginal)],['Clasificación original',a.peec.clasificacionProveedor],['Criterio original',a.peec.criterioProveedor]]);
    listarMotivos(parent,a.motivos);
    parent.append(el('h3','Precisión observada CCI','separador'));
    if(!pc)parent.append(nota('No se seleccionó evidencia de precisión CCI.'));
    else{
        detalle(parent,[['Origen',pc.origen],['Estado',pc.estado],['Nivel de control',pc.nivelControl],['Periodo',fecha(pc.periodo.inicio)+' a '+fecha(pc.periodo.fin)],['Mediciones elegibles',pc.suficiencia?.mediciones??pc.mediciones?.length??null],['Jornadas elegibles',pc.suficiencia?.jornadas],['Media observada',pc.estadisticos?.mediaDecimal??pc.estadisticos?.media],['DE muestral',pc.estadisticos?.desviacionEstandarDecimal??pc.estadisticos?.desviacionEstandar],['CV observado (%)',pc.estadisticos?.cvPorcentualDecimal??pc.estadisticos?.cvPorcentual],['Criterio documentado',pc.criterio?.justificacion]]);
        listarMotivos(parent,pc.motivos);
        if(Array.isArray(pc.mediciones)&&pc.mediciones.length){
            const box=el('div');let i=0;
            function pintar(){box.replaceChildren();const xs=pc.mediciones.slice(i*20,i*20+20);box.append(construirTabla({titulo:'Mediciones CCI archivadas',columnas:[col('Fecha',x=>fecha(x.fecha)),col('Valor','valor'),col('Corrida','corridaId')]},{registros:xs}));const nav=el('div',undefined,'paginacion'),a=boton('Anterior',()=>{i--;pintar();}),b=boton('Siguiente',()=>{i++;pintar();});a.disabled=i===0;b.disabled=(i+1)*20>=pc.mediciones.length;nav.append(a,el('span',(i+1)+' / '+Math.ceil(pc.mediciones.length/20)),b);box.append(nav);}
            const b=boton('Consultar mediciones CCI archivadas',()=>{box.hidden=!box.hidden;if(!box.hidden)pintar();});box.hidden=true;parent.append(b,box);
        }
    }
    parent.append(el('h3','Especificación de calidad ETa','separador'));
    const esp=q.especificacion;
    detalle(parent,[['Estado',q.estado],['ETa equivalente',formato(q.etaPorcentualDecimal,'%')],['Fuente',esp?.fuente?.nombre],['Edición',esp?.fuente?.version],['Referencia',esp?.fuente?.referencia],['Versión ETa',esp?.version],['Inicio de vigencia',fecha(esp?.fechaInicioVigencia)],['Criterio de selección',esp?.criterio],['Corte de vigencia',q.instanteCorte],['Componente aplicado',q.componenteAplicado]]);
    listarMotivos(parent,q.motivos);
    parent.append(el('h3','Error total y planificación','separador'));
    detalle(parent,[['Factor de error total (política demo)',t.metricas.factorErrorTotal],['Error total estimado (%)',t.metricasDecimales.errorTotalEstimadoPorcentual],['Sigma métrico',s.metricasDecimales.sigmaMetrico],['ΔEScrit (DE)',s.metricasDecimales.deltaEScrit],['OPSpecs X (%)',s.metricasDecimales.opspecsXPorcentual],['OPSpecs Y (%)',s.metricasDecimales.opspecsYPorcentual]]);
    listarMotivos(parent,e.motivos);
}
async function verEvaluacion(ctx,id){
    const m=abrir(ctx,'Evaluación analítica archivada','La evidencia y los indicadores corresponden exactamente a esta versión.','');
    try{
        const d=detalleValido(await m.leer('evaluaciones/'+validarId(id)),id);if(!m.actual())return;
        const e=d.evidencia,q=e.insumos.procedimiento;
        detalle(m.campos,[['Analito',q.identidadCCI.analito],['Equipo',q.identidadCCI.equipo],['Versión del procedimiento',q.version],['Ronda',e.insumos.ronda.codigo],['Muestra',e.insumos.muestra.codigo],['Procesamiento PEEC',fecha(e.insumos.resultado.fechaProcesamiento)],['Versión de evaluación',d.version],['Versión de informe',d.informeVersion],['Estado',estado(d.estado).textContent],['Motivo',d.motivo],['Fecha de cálculo',d.fechaCalculo],['Política',d.versionCalculo]]);
        metricasDetalle(m.campos,e);
        const graf=el('section',undefined,'informe-fila'),b=boton('Ver gráficas de esta versión',()=>{b.disabled=true;void panelGraficas({signal:m.signal,vigente:m.actual},graf,id);});m.campos.append(b,graf);
        m.campos.append(nota('Huella de evidencia verificada por el servidor: '+d.huellaEvidencia));
    }catch(e){m.mensaje(e.message,true);}
}
async function historial(ctx,x){
    const m=abrir(ctx,'Historial de evaluaciones',x.ronda.codigo+' · '+x.muestra.codigo,'');let pagina=1,epoca=0;
    const zona=el('div');m.campos.append(zona);
    async function consultar(){
        const n=++epoca;zona.replaceChildren(nota('Consultando versiones…'));
        try{
            const h=await m.leer('evaluaciones/resultado/'+validarId(x.resultadoId),{pagina,limite:15});if(!m.actual()||n!==epoca)return;
            if(!Array.isArray(h.registros)||!Number.isSafeInteger(h.total)||!Number.isSafeInteger(h.versionActual))throw new Error('Historial inválido.');
            zona.replaceChildren(nota('Versión más reciente: '+h.versionActual+'. Las anteriores permanecen archivadas.'));
            zona.append(construirTabla({titulo:'Versiones de evaluación',columnas:[col('Versión','version'),col('Fecha',x=>fecha(x.fechaCalculo)),col('Estado',x=>estado(x.estado)),col('Informe v.','informeVersion')]},h,d=>boton('Consultar',()=>void verEvaluacion(ctx,d._id))));
            const nav=el('div',undefined,'paginacion'),a=boton('Anterior',()=>{pagina--;void consultar();}),b=boton('Siguiente',()=>{pagina++;void consultar();});a.disabled=pagina<=1;b.disabled=pagina>=Math.max(1,Math.ceil(h.total/15));nav.append(a,el('span','Página '+pagina),b);zona.append(nav);
        }catch(e){if(m.actual()&&n===epoca){zona.replaceChildren();aviso(zona,e.message,true);}}
    }
    void consultar();
}
async function montar(ctx,parent){
    parent.replaceChildren();
    const msg=aviso(parent,'Consultando procedimientos disponibles…');
    try{
        const ps=await todo({leer:(ruta,q)=>api.get(ruta,q,ctx.signal)},'cci/procedimientos',{incluirInactivos:'true'});if(!ctx.vigente())return;
        msg.remove();
        if(!ps.length){aviso(parent,'No hay procedimientos CCE. Registra primero un procedimiento en Configuración.');return;}
        const h=hoy();
        const sel=campo('Procedimiento analítico (versión)',{opciones:[['','Seleccionar'],...ps.map(p=>[validarId(p._id),nombreProc(p)+(p.activo?'':' · Retirado')])],v:filtro?.id??(ps.length===1?ps[0]._id:''),requerido:true,ancho:true});
        const desde=campo('Desde (procesamiento PEEC)',{tipo:'date',v:filtro?.desde??restar(h,45),requerido:true}),hasta=campo('Hasta (procesamiento PEEC)',{tipo:'date',v:filtro?.hasta??h,requerido:true});
        const form=el('form',undefined,'desempeno-filtros'),campos=el('div');grid(campos,sel,desde,hasta);const buscar=el('button','Consultar desempeño','primario');buscar.type='submit';form.append(campos,buscar);parent.append(form);
        const area=el('section',undefined,'desempeno-area');parent.append(area);
        let epoca=0,control=null;
        function invalidar(){control?.abort();control=null;epoca++;area.replaceChildren();aviso(area,'Selecciona el procedimiento y periodo, luego consulta.');}
        [sel.i,desde.i,hasta.i].forEach(i=>i.addEventListener('change',invalidar));
        async function consulta(){
            control?.abort();const n=++epoca,c=new AbortController();control=c;
            const signal=AbortSignal.any([ctx.signal,c.signal]),qc={...ctx,signal,vigente:()=>ctx.vigente()&&!signal.aborted&&n===epoca};
            area.replaceChildren(aviso(el('div'),'Consultando resultados y evaluaciones…'));
            try{
                const id=validarId(sel.i.value),p=rango(desde.i.value,hasta.i.value);
                if(!ps.some(x=>x._id===id))throw new Error('Procedimiento no disponible.');
                filtro={id,...p};
                const s=resumenValido(await api.get('desempeno/procedimiento/'+id,p,signal),id,p);if(!qc.vigente())return;
                area.replaceChildren();
                const q=s.procedimiento;area.append(el('h3',q.analito+' · '+q.equipo),nota([q.laboratorio,q.metodologia,q.matriz,'Versión '+q.procedimientoVersion,q.activo?'Activo':'Retirado',fecha(p.desde)+' a '+fecha(p.hasta)].filter(Boolean).join(' · ')));
                const e=s.resumen.evaluaciones,et=s.resumen.comparacionETa;
                tarjetas(area,[['Resultados PEEC',s.resumen.resultados],['Evaluados',e.evaluada],['No evaluables',e.no_evaluable],['Sin evaluación',e.sin_evaluacion],['Evidencia desactualizada',e.evaluacion_desactualizada],['Cualitativos',e.no_aplica_cualitativo]]);
                if(et?.base>0)area.append(nota('Comparación exploratoria ET/ETa: '+et.cumple+' dentro del límite, '+et.noCumple+' superiores, de '+et.base+' evaluaciones completas. No es un dictamen del proveedor.'));
                else area.append(nota('Sin comparaciones completas ET/ETa disponibles en el periodo.'));
                area.append(el('h3','Resultados y evaluaciones'));
                const d={registros:s.resultados};
                const tabla=construirTabla({titulo:'Desempeño por resultado PEEC',columnas:[col('Fecha PEEC',x=>fecha(x.fechaProcesamiento)),col('Ronda',x=>x.ronda.codigo),col('Muestra',x=>x.muestra.codigo),col('Informado',x=>informado(x.resultado)),col('Asignado',x=>original(x.datosProveedor,'valorAsignado')),col('Evaluación',x=>estado(x.estadoEvaluacion)),col('Sesgo %',x=>valorVista(x.metricas?.sesgoPorcentual)),col('CV %',x=>valorVista(x.metricas?.cvPorcentual)),col('ETa %',x=>valorVista(x.metricas?.etaPorcentual)),col('ET %',x=>valorVista(x.metricas?.errorTotalEstimadoPorcentual)),col('Sigma',x=>valorVista(x.metricas?.sigmaMetrico))]},d,x=>{
                    const b=el('div',undefined,'acciones-fila');
                    if(x.estadoResultado==='revisado'&&x.informe)b.append(boton(x.ultimaEvaluacion?'Nueva evaluación':'Evaluar',()=>void nuevaEvaluacion(qc,x),'primario compacto'));
                    if(x.ultimaEvaluacion)b.append(boton('Ver última',()=>void verEvaluacion(qc,x.ultimaEvaluacion._id)));
                    b.append(boton('Versiones',()=>void historial(qc,x)));return b;
                });
                area.append(tabla,nota('La tabla muestra indicadores completos de la última evaluación vigente. Consulta su detalle para ver cálculos parciales y motivos. Nunca se sustituye una evaluación no evaluable por una versión antigua.'));
                const graf=el('section',undefined,'peec-subpanel'),b=boton('Consultar gráficas del periodo',()=>{b.disabled=true;graf.hidden=false;void panelGraficas(qc,graf,id,p);},'primario');graf.hidden=true;area.append(b,graf);
            }catch(e){if(qc.vigente()){area.replaceChildren();aviso(area,e.message,true);}}
        }
        form.addEventListener('submit',e=>{e.preventDefault();void consulta();});
        if(sel.i.value)await consulta();else invalidar();
    }catch(e){if(ctx.vigente()){parent.replaceChildren();aviso(parent,e.message,true);}}
}
window.CCEDesempeno=Object.freeze({montar,limpiar,verEvaluacion,historial,validar:Object.freeze({calendario,rango,cuerpoEvaluacion,resumenValido,detalleValido,graficasValida,formato})});
})();
