(() => {
'use strict';
const api=window.CCEApi,{el,construirTabla,estado}=window.CCEVistas,F=window.CCEFormularios;
const {abrir,boton,campo,grid,nota,detalle,fecha,validarId,valor,todo,nombreProc}=F;
const D=window.CCEDesempeno;
let filtros={};
const limpiar=()=>{filtros={};};
const col=(nombre,leer)=>({nombre,leer:typeof leer==='function'?leer:r=>r[leer]});
const dia=v=>typeof v==='string'?v.slice(0,10):'';
const hoy=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;};
const previo=(h,n)=>new Date(Date.parse(h+'T00:00:00Z')-n*86400000).toISOString().slice(0,10);
const metodos={sigma:'Sigma métrico',delta_escrit:'Error sistemático crítico',opspecs:'OPSpecs',revision_tecnica:'Revisión técnica'};
const niveles=['Nivel 1','Nivel 2','Nivel 3'];
const reglas=['1-3.5s','1-3s','1-2.5s','2-2s','R-4s','4-1s'];
const textoEstado=v=>({eficaz:'Eficaz',no_eficaz:'No eficaz',pendiente:'Pendiente'}[v]||v||'—');
const hash=v=>{if(typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v))throw new Error('Huella de evidencia incompatible.');return v;};
function check(parent,t,required=false){const l=el('label',undefined,'confirmacion'),i=el('input');i.type='checkbox';i.required=required;l.append(i,el('span',t));parent.append(l);return i;}
function confirmar(parent,t){return check(parent,t,true);}
function exigir(v,t){if(!v)throw new Error(t);}
function resumen(s,id,p){D.validar.resumenValido(s,id,p);exigir(Array.isArray(s.estrategias)&&Array.isArray(s.acciones),'Resumen incompatible.');return s;}
function elegible(x){return x.estadoResultado==='revisado'&&x.estadoEvaluacion==='evaluada'&&!!x.ultimaEvaluacion?._id&&niveles.includes(x.nivelControl);}
function abrirDisponible(x,acciones){return x.estadoResultado==='revisado'&&!!x.informe?._id&&x.estadoEvaluacion!=='evaluacion_desactualizada'&&!acciones.some(a=>a.resultadoId===x.resultadoId&&a.estado!=='cerrada');}
function universo(m,xs){const b=el('div',undefined,'plan-choices');m.campos.append(b);return xs.map(([v,t])=>({v,i:check(b,t)}));}
function elegidos(xs){return xs.filter(x=>x.i.checked).map(x=>x.v);}
function cuerpoApertura(x,d){exigir(d.confirmar&&x.estadoResultado==='revisado'&&x.informe&&Number.isSafeInteger(x.informe.version)&&x.informe.version>0&&x.estadoEvaluacion!=='evaluacion_desactualizada','Consulta un resultado revisado con informe vigente.');const uid=valor(d.responsableUid,128);exigir(!/\s/.test(uid),'UID de responsable inválido.');return {confirmar:true,motivo:valor(d.motivo,2000),responsableUid:uid,informeId:validarId(x.informe._id),informeVersion:x.informe.version,evaluacionId:x.ultimaEvaluacion?validarId(x.ultimaEvaluacion._id):null};}
function datosResultado(parent,x){detalle(parent,[['Ronda',x.ronda.codigo],['Muestra',x.muestra.codigo],['Fecha PEEC',fecha(x.fechaProcesamiento)],['Informe',x.informe?x.informe.codigo+' · v'+x.informe.version:'—'],['Clasificación del proveedor',x.datosProveedor?.clasificacionProveedor],['Evaluación',x.estadoEvaluacion.replaceAll('_',' ')]]);}
function errorModal(m,e){if(m.actual())m.mensaje(e.message,true);}
function tabla(parent,titulo,columnas,rows,acciones){parent.append(el('h3',titulo),construirTabla({titulo,columnas},{registros:rows},acciones));}
function filaAcciones(...bs){const n=el('div',undefined,'acciones-fila');n.append(...bs.filter(Boolean));return n;}
function verEval(ctx,x){return x.ultimaEvaluacion?boton('Ver evaluación',()=>void D.verEvaluacion(ctx,x.ultimaEvaluacion._id)):null;}
async function propuesta(ctx,s,xs){
    const m=abrir(ctx,'Previsualizar estrategia','Selecciona evidencia vigente por nivel. No se aplican reglas automáticamente.','Previsualizar');
    const id=s.procedimiento.procedimientoId;
    m.campos.append(el('h3','Evaluaciones completas'));
    const ev=universo(m,xs.map(x=>[x.ultimaEvaluacion._id,x.nivelControl+' · '+x.ronda.codigo+' · '+x.muestra.codigo+' · v'+x.ultimaEvaluacion.version]));
    m.campos.append(el('h3','Niveles de control'));
    const ns=universo(m,niveles.map(n=>[n,n]));
    const metodo=campo('Método',{opciones:[['','Seleccionar'],...Object.entries(metodos)],requerido:true}),jus=campo('Justificación técnica',{tipo:'textarea',max:4000,requerido:true,ancho:true});
    grid(m.campos,metodo,jus);
    const aqa=check(m.campos,'Considerar cartas con 50% AQA (requiere justificación)'),aqj=campo('Justificación AQA 50%',{max:2000,ancho:true});grid(m.campos,aqj);
    const ajuste=()=>{aqa.disabled=metodo.i.value!=='opspecs';if(aqa.disabled)aqa.checked=false;aqj.i.disabled=!aqa.checked;aqj.i.required=aqa.checked;aqj.l.hidden=!aqa.checked;};
    metodo.i.addEventListener('change',ajuste);aqa.addEventListener('change',ajuste);ajuste();m.listo();
    m.submit(async()=>{
        const ids=elegidos(ev),n=elegidos(ns);exigir(ids.length>0&&ids.length<=100&&[2,3].includes(n.length),'Selecciona evaluaciones y dos o tres niveles.');
        exigir(xs.filter(x=>ids.includes(x.ultimaEvaluacion._id)).every(x=>n.includes(x.nivelControl))&&n.every(z=>xs.some(x=>ids.includes(x.ultimaEvaluacion._id)&&x.nivelControl===z)),'Selecciona evidencia para cada nivel declarado, sin niveles ajenos.');
        const body={evaluacionesIds:ids,planificacion:{metodoSeleccion:metodo.i.value,nivelesControl:n,justificacionSeleccion:valor(jus.i.value,4000),considerarAQA50:aqa.checked,justificacionAQA50:aqa.checked?valor(aqj.i.value,2000):null}};
        const v=await m.enviar('estrategias/procedimiento/'+validarId(id)+'/previsualizar','POST',body);
        if(m.actual())seleccionar(ctx,id,body,v);
    });
}
function seleccionar(ctx,id,body,v){
    const m=abrir(ctx,'Resultado de previsualización','La elección es manual y el servidor verifica cada fuente al guardar.','Guardar propuesta');
    try{
        const plan=v.plan;exigir(plan?.procedimientoId===id&&v.autorizaUsoClinico===false&&v.seleccionAutomatica===false,'Previsualización incompatible.');hash(v.huellaPlan);
        detalle(m.campos,[['Método',metodos[body.planificacion.metodoSeleccion]],['Niveles',body.planificacion.nivelesControl.join(', ')],['Versión propuesta',v.versionActual+1],['Estado de evidencia',plan.estado.replaceAll('_',' ')]]);
        if(plan.estado!=='evidencia_para_revision_tecnica'){m.campos.append(nota('No se puede guardar una estrategia con esta evidencia. '+(plan.motivos??[]).join(' · '),'mensaje error'));return;}
        const ops=body.planificacion.metodoSeleccion==='opspecs',opts=ops?plan.cartasAConsultar:v.opcionesComunes;
        if(!Array.isArray(opts)||!opts.length){m.campos.append(nota('No hay opciones documentales comunes. Se requiere revisión técnica.'));return;}
        const select=campo(ops?'Carta consultada (N / AQA)':'Opción documental',{opciones:[['','Seleccionar'],...opts.map((o,i)=>[String(i),ops?'N '+o.numeroMediciones+' · AQA '+o.aqaObjetivo+'%':o.reglas.join(', ')+' · N '+o.numeroMediciones])],requerido:true,ancho:true});grid(m.campos,select);
        let rs=[],carta=null;if(ops){m.campos.append(el('h3','Reglas identificadas en la carta consultada'));rs=universo(m,reglas.map(r=>[r,r]));carta=confirmar(m.campos,'Confirmo que consulté la carta indicada, sin estimar probabilidades.');}
        const ref=campo('Referencia documental exacta',{max:2000,requerido:true,ancho:true}),jus=campo('Justificación de la selección',{tipo:'textarea',max:4000,requerido:true,ancho:true});grid(m.campos,ref,jus);
        const c=confirmar(m.campos,'Confirmo la propuesta documental; no autoriza el uso clínico ni modifica CCI.');
        m.listo();m.submit(async()=>{const o=opts[Number(select.i.value)];exigir(c.checked&&select.i.value!==''&&o,'Selecciona y confirma la opción.');const rr=ops?elegidos(rs):o.reglas;exigir(rr.length&&(!ops||carta.checked),'Selecciona reglas y confirma carta.');const seleccion={reglas:rr,numeroMediciones:o.numeroMediciones,referencia:valor(ref.i.value,2000),justificacion:valor(jus.i.value,4000),...(ops?{aqaObjetivo:o.aqaObjetivo,confirmarCartaConsultada:true}:{aqaObjetivo:null,confirmarCartaConsultada:null})};await m.enviar('estrategias/procedimiento/'+validarId(id),'POST',{...body,confirmar:true,huellaPlan:hash(v.huellaPlan),versionAnterior:v.versionActual,seleccion});m.exito('Propuesta documental registrada.');});
    }catch(e){errorModal(m,e);}
}
function decision(ctx,d,ruta,t,anterior){
    const m=abrir(ctx,t,'Confirma la versión y el alcance documental. No modifica CCI.','Confirmar');
    detalle(m.campos,[['Versión',d.version],['Estado',d.estado],...(ruta==='autorizar'?[['Estrategia a sustituir',anterior?'Versión '+anterior.version:'Ninguna']]:[])]);
    const motivo=campo('Motivo',{tipo:'textarea',max:1000,requerido:true,ancho:true});grid(m.campos,motivo);
    const c=confirmar(m.campos,'Confirmo esta decisión documental y su registro en auditoría.');
    m.listo();m.submit(async()=>{exigir(c.checked,'Debes confirmar.');await m.enviar('estrategias/'+validarId(d._id)+'/'+ruta,'POST',{confirmar:true,motivo:valor(motivo.i.value,1000),version:d.version,huellaPlanificacion:hash(d.huellaPlanificacion),...(ruta==='autorizar'?{sustituirId:anterior?validarId(anterior.estrategiaId):null}:{})});m.exito('Decisión registrada.');});
}
async function verEstrategia(ctx,e,s,permisos){
    const m=abrir(ctx,'Estrategia documental · v'+e.version,'Versión conservada; las reglas no se aplican al CCI.',null);
    try{const d=await m.leer('estrategias/'+validarId(e.estrategiaId));if(!m.actual())return;exigir(d._id===e.estrategiaId&&d.autorizaUsoClinico===false&&d.aplicaReglasCCI===false,'Estrategia incompatible.');
        detalle(m.campos,[['Estado',d.estado],['Método',metodos[d.metodoSeleccion]],['Reglas',d.reglasPropuestas.join(', ')],['Mediciones',d.numeroMediciones],['Referencia',d.referencia],['Justificación',d.justificacion],['Evidencia vigente',e.evidenciaVigente===null?'No verificada':e.evidenciaVigente?'Sí':'No'],['Motivo de revisión',d.motivoSolicitudRevision],['Motivo de autorización',d.motivoAutorizacion]]);
        const own=!ctx.soloLectura&&d.creadoPor===api.uidActual(),b=el('div',undefined,'plan-acciones'),last=s.estrategias.at(-1)?.estrategiaId===d._id;
        if(last&&own&&d.estado==='propuesta')b.append(boton('Enviar a revisión',()=>decision(ctx,d,'enviar-revision','Enviar a revisión',null),'primario'));
        if(!ctx.soloLectura&&!own&&permisos&&d.estado==='en_revision'){b.append(boton('Devolver',()=>decision(ctx,d,'devolver','Devolver propuesta',null)));if(last)b.append(boton('Autorizar documentalmente',()=>decision(ctx,d,'autorizar','Autorizar estrategia documental',s.estrategias.find(x=>x.estado==='autorizada')),'primario'));}
        m.campos.append(b,nota('La autorización requiere una persona autorizada distinta del autor.'));
    }catch(e){errorModal(m,e);}
}
async function nuevaAccion(ctx,x){
    const m=abrir(ctx,'Abrir acción correctiva','Registra una investigación documental. No implica un dictamen de desempeño.','Registrar acción');
    datosResultado(m.campos,x);
    const motivo=campo('Motivo de apertura',{tipo:'textarea',max:2000,requerido:true,ancho:true}),uid=campo('UID del responsable autorizado',{v:api.uidActual()??'',max:128,requerido:true,ancho:true});
    grid(m.campos,motivo,uid);m.campos.append(nota('Se propone tu usuario como responsable. Cambia el UID únicamente si conoces el de otra cuenta autorizada del laboratorio.'));
    const c=confirmar(m.campos,'Confirmo las fuentes y el responsable de esta investigación en el entorno de pruebas.');
    m.listo();m.submit(async()=>{await m.enviar('acciones-correctivas/resultado/'+validarId(x.resultadoId),'POST',cuerpoApertura(x,{confirmar:c.checked,motivo:motivo.i.value,responsableUid:uid.i.value}));m.exito('Acción correctiva registrada. Abre su detalle para documentar el plan.');});
}
function editarPlan(ctx,d){
    const m=abrir(ctx,'Documentar plan de acción','Guarda avances parciales y conserva las versiones anteriores.','Guardar plan');
    const inv=campo('Investigación',{tipo:'textarea',v:d.investigacion,max:8000,ancho:true}),causa=campo('Causa identificada',{tipo:'textarea',v:d.causa,max:4000,ancho:true}),accion=campo('Acción planificada',{tipo:'textarea',v:d.accion,max:8000,ancho:true}),f=campo('Fecha de seguimiento',{tipo:'date',v:dia(d.fechaSeguimiento)}),mot=campo('Motivo de esta versión',{max:1000,requerido:true,ancho:true});
    f.i.min=hoy();grid(m.campos,inv,causa,accion,f,mot);const c=confirmar(m.campos,'Confirmo que lo escrito corresponde al caso documentado.');
    m.listo();m.submit(async()=>{exigir(c.checked,'Confirma el plan.');const b={confirmar:true,versionPlan:d.versionPlan,huellaOrigen:hash(d.huellaOrigen),motivoEdicion:valor(mot.i.value,1000),investigacion:valor(inv.i.value,8000,true),causa:valor(causa.i.value,4000,true),accion:valor(accion.i.value,8000,true),fechaSeguimiento:f.i.value||null};exigir([b.investigacion,b.causa,b.accion,b.fechaSeguimiento].some(z=>z!==null),'Registra al menos un avance.');if(b.fechaSeguimiento){D.validar.calendario(b.fechaSeguimiento);exigir(b.fechaSeguimiento>=hoy(),'Fecha anterior a hoy.');}await m.enviar('acciones-correctivas/'+validarId(d._id)+'/plan','POST',b);m.exito('Plan guardado y versionado.');});
}
const transiciones={ 'iniciar-seguimiento':'Iniciar seguimiento','ejecucion':'Registrar ejecución','verificar-eficacia':'Verificar eficacia','replanificar':'Replanificar','cerrar':'Cerrar acción'};
function permitidas(d,uid,permiso){
    const z=d.seguimiento?.estadoDocumental;exigir(z?.estado===d.estado,'Estado de seguimiento incompatible.');
    const own=!!uid&&(uid===d.creadoPor||uid===d.responsableUid),ind=!!uid&&permiso===true&&!own&&uid!==z.ejecucion?.usuario,rs=[];
    if(own&&d.estado==='abierta'){rs.push('plan');if(d.versionPlan>z.ultimoPlanIniciado&&[d.investigacion,d.causa,d.accion,d.fechaSeguimiento].every(v=>typeof v==='string'&&v.trim()))rs.push('iniciar-seguimiento');}
    if(d.estado==='en_seguimiento'){
        if(own&&!z.ejecucion)rs.push('ejecucion');
        if(ind&&z.ejecucion&&!z.verificacion)rs.push('verificar-eficacia');
        if(own&&z.verificacion&&d.eficacia==='no_eficaz')rs.push('replanificar');
        if(ind&&z.verificacion&&d.eficacia==='eficaz')rs.push('cerrar');
    }
    return rs;
}
function transicion(ctx,d,ruta){
    const m=abrir(ctx,transiciones[ruta],'Registra la transición y conserva la evidencia de las versiones anteriores.','Confirmar');
    detalle(m.campos,[['Estado',d.estado],['Versión del plan',d.versionPlan],['Versión del seguimiento',d.versionSeguimiento]]);
    const motivo=campo('Motivo',{max:1000,requerido:true,ancho:true});grid(m.campos,motivo);
    let fec,evid,ref,efic,criterio;
    if(ruta==='ejecucion'){
        fec=campo('Fecha de ejecución',{tipo:'date',v:hoy(),requerido:true});fec.i.min=d.seguimiento.estadoDocumental.inicio.diaLocal;fec.i.max=hoy();
        evid=campo('Evidencia de ejecución',{tipo:'textarea',max:8000,requerido:true,ancho:true});ref=campo('Referencia de evidencia',{max:2000,requerido:true,ancho:true});grid(m.campos,fec,evid,ref);
    }
    if(ruta==='verificar-eficacia'){
        efic=campo('Resultado de verificación',{opciones:[['','Seleccionar'],['eficaz','Eficaz'],['no_eficaz','No eficaz']],requerido:true});
        criterio=campo('Criterio de eficacia',{tipo:'textarea',max:4000,requerido:true,ancho:true});evid=campo('Evidencia de eficacia',{tipo:'textarea',max:8000,requerido:true,ancho:true});ref=campo('Referencia de evidencia',{max:2000,requerido:true,ancho:true});grid(m.campos,efic,criterio,evid,ref);
    }
    if(ruta==='replanificar')m.campos.append(nota('La acción vuelve a abierta; deberá registrarse una nueva versión del plan antes de iniciar otro ciclo.'));
    const c=confirmar(m.campos,'Confirmo esta transición documentada en CCE de pruebas.');
    m.listo();m.submit(async()=>{exigir(c.checked,'Confirma la transición.');const b={confirmar:true,versionPlan:d.versionPlan,huellaPlan:hash(d.huellaPlan),versionSeguimiento:d.versionSeguimiento,huellaSeguimiento:hash(d.huellaSeguimiento),motivo:valor(motivo.i.value,1000)};
        if(ruta==='ejecucion'){D.validar.calendario(fec.i.value);exigir(fec.i.value>=fec.i.min&&fec.i.value<=hoy(),'Fecha de ejecución incompatible.');Object.assign(b,{fechaEjecucion:fec.i.value,evidenciaEjecucion:valor(evid.i.value,8000),referenciaEvidencia:valor(ref.i.value,2000)});}
        if(ruta==='verificar-eficacia'){exigir(['eficaz','no_eficaz'].includes(efic.i.value),'Selecciona el resultado.');Object.assign(b,{eficacia:efic.i.value,criterioEficacia:valor(criterio.i.value,4000),evidenciaEficacia:valor(evid.i.value,8000),referenciaEvidencia:valor(ref.i.value,2000)});}
        await m.enviar('acciones-correctivas/'+validarId(d._id)+'/'+ruta,'POST',b);m.exito('Seguimiento registrado correctamente.');});
}
async function verAccion(ctx,a,permiso){
    const m=abrir(ctx,'Detalle de acción correctiva','Evidencia de origen, plan y seguimiento versionados.',null);
    try{
        const d=await m.leer('acciones-correctivas/'+validarId(a.accionId));if(!m.actual())return;
        exigir(d._id===a.accionId&&d.origen?.formato==='CCE-V2-ACCION-1'&&d.autorizaUsoClinico===false&&d.aplicaReglasCCI===false,'Acción incompatible.');
        const o=d.origen,z=d.seguimiento.estadoDocumental,uid=api.uidActual();
        detalle(m.campos,[['Estado',d.estado.replaceAll('_',' ')],['Ronda',o.ronda.codigo],['Muestra',o.muestra.codigo],['Informe de origen',o.informe.codigo+' · v'+o.informe.version],['Evaluación de origen',o.evaluacion?'v'+o.evaluacion.version+' · '+o.evaluacion.estado:'Sin evaluación'],['Motivo',d.motivo],['Responsable',d.responsableUid===uid?'Mi usuario':d.responsableUid],['Apertura',fecha(d.fechaApertura)],['Eficacia',textoEstado(d.eficacia)]]);
        m.campos.append(el('h3','Plan actual · v'+d.versionPlan));
        detalle(m.campos,[['Investigación',d.investigacion],['Causa',d.causa],['Acción',d.accion],['Seguimiento',fecha(d.fechaSeguimiento)]]);
        m.campos.append(el('h3','Ejecución y verificación'));
        detalle(m.campos,[['Ejecución',fecha(z.ejecucion?.contenido.fechaEjecucion)],['Evidencia de ejecución',z.ejecucion?.contenido.evidenciaEjecucion],['Referencia',z.ejecucion?.contenido.referenciaEvidencia],['Criterio de eficacia',z.verificacion?.contenido.criterioEficacia],['Evidencia de eficacia',z.verificacion?.contenido.evidenciaEficacia],['Referencia de verificación',z.verificacion?.contenido.referenciaEvidencia],['Cierre',fecha(d.fechaCierre)]]);
        const b=el('div',undefined,'plan-acciones'),rs=ctx.soloLectura?[]:permitidas(d,uid,permiso);
        for(const r of rs)b.append(boton(r==='plan'?'Editar plan':transiciones[r],()=>r==='plan'?editarPlan(ctx,d):transicion(ctx,d,r),'primario compacto'));
        m.campos.append(b);
        if(d.estado!=='cerrada')m.campos.append(nota('La eficacia y el cierre requieren un revisor autorizado independiente del creador, responsable y ejecutor. No se habilitan por iniciar sesión como administrador.'));
        m.campos.append(el('h3','Historial del plan y seguimiento'));
        const hist=el('div',undefined,'plan-historial');
        for(const h of d.historial??[]){const art=el('article');art.append(el('strong','Plan v'+h.version+' · '+fecha(h.fecha)));detalle(art,[['Motivo',h.motivoEdicion],['Investigación',h.plan?.investigacion],['Causa',h.plan?.causa],['Acción',h.plan?.accion],['Fecha de seguimiento',fecha(h.plan?.fechaSeguimiento)]]);hist.append(art);}
        for(const h of d.seguimiento.historialSeguimiento??[]){const art=el('article');art.append(el('strong','Seguimiento v'+h.version+' · '+({inicio:'Inicio',ejecucion:'Ejecución',verificacion:'Verificación',replanificacion:'Replanificación',cierre:'Cierre'}[h.tipo]||h.tipo)+' · '+fecha(h.fecha)));detalle(art,Object.entries(h.contenido??{}).map(([k,v])=>[({motivo:'Motivo',evidenciaEjecucion:'Evidencia de ejecución',fechaEjecucion:'Fecha de ejecución',referenciaEvidencia:'Referencia de evidencia',eficacia:'Eficacia',criterioEficacia:'Criterio de eficacia',evidenciaEficacia:'Evidencia de eficacia'}[k]||k),k==='fechaEjecucion'?fecha(v):String(v??'—')]));hist.append(art);}
        if(!hist.childElementCount)hist.append(nota('Todavía no hay versiones de plan ni eventos de seguimiento.'));
        m.campos.append(hist);
    }catch(e){errorModal(m,e);}
}
function pintar(ctx,area,s,modo,permiso){
    const q=s.procedimiento;
    area.append(el('h3',q.analito+' · '+q.equipo),nota([q.laboratorio,q.matriz,'Versión '+q.procedimientoVersion].join(' · ')));
    if(modo==='estrategias'){
        const xs=s.resultados.filter(elegible),cubre=new Set(xs.map(x=>x.nivelControl)),p=el('section',undefined,'peec-subpanel');
        p.append(el('h3','Evidencia para planificación'),nota(xs.length+' evaluaciones completas vigentes · '+cubre.size+' niveles con evidencia.'));
        if(!q.activo||cubre.size<2)p.append(nota('No se puede crear una propuesta: se requiere procedimiento activo y evidencia numérica vigente de al menos dos niveles. No se sustituyen datos ausentes ni evaluaciones no evaluables.','mensaje'));
        else p.append(boton('Previsualizar nueva estrategia',()=>void propuesta(ctx,s,xs),'primario'));
        area.append(p);
        tabla(area,'Resultados PEEC',[col('Fecha',x=>fecha(x.fechaProcesamiento)),col('Muestra',x=>x.muestra.codigo),col('Evaluación',x=>estado(x.estadoEvaluacion)),col('Nivel',x=>x.nivelControl),col('Sigma',x=>x.metricas?.sigmaMetrico)],s.resultados,x=>filaAcciones(verEval(ctx,x)));
        tabla(area,'Estrategias guardadas · todas las versiones',[col('Versión','version'),col('Método',x=>metodos[x.metodoSeleccion]),col('Reglas',x=>x.reglas.join(', ')),col('Estado',x=>estado(x.estado)),col('Evidencia vigente',x=>x.evidenciaVigente==null?'—':x.evidenciaVigente?'Sí':'No')],s.estrategias,x=>filaAcciones(boton('Ver estrategia',()=>void verEstrategia(ctx,x,s,permiso))));
        area.append(nota(permiso?'Cuenta con permiso documental; sigue vigente la separación entre autor y revisor.':'Esta cuenta no tiene permiso de autorización documental.'));
    }else{
        tabla(area,'Resultados revisados',[col('Fecha',x=>fecha(x.fechaProcesamiento)),col('Ronda',x=>x.ronda.codigo),col('Muestra',x=>x.muestra.codigo),col('Clasificación',x=>x.datosProveedor?.clasificacionProveedor),col('Evaluación',x=>estado(x.estadoEvaluacion))],s.resultados.filter(x=>x.estadoResultado==='revisado'),x=>filaAcciones(abrirDisponible(x,s.acciones)?boton('Abrir acción',()=>void nuevaAccion(ctx,x),'primario compacto'):null,verEval(ctx,x)));
        tabla(area,'Acciones registradas en el periodo',[col('Muestra',x=>s.resultados.find(r=>r.resultadoId===x.resultadoId)?.muestra.codigo),col('Apertura',x=>fecha(x.fechaApertura)),col('Seguimiento',x=>fecha(x.fechaSeguimiento)+(x.seguimientoVencido?' · Vencida':'')),col('Estado',x=>estado(x.estado)),col('Eficacia',x=>textoEstado(x.eficacia)),col('Plan','versionPlan')],s.acciones,x=>filaAcciones(boton('Ver caso',()=>void verAccion(ctx,x,permiso))));
        area.append(nota('Puede documentarse una investigación aun sin evaluación numérica. La apertura no declara incumplimiento ni modifica un resultado del PEEC.'));
    }
}
async function montar(ctx,parent,modo){
    const ps=await todo({leer:(r,q)=>api.get(r,q,ctx.signal)},'cci/procedimientos',{incluirInactivos:'true'});if(!ctx.vigente())return;
    if(!ps.length){parent.append(nota('No hay procedimientos CCE. Registra uno en Configuración.'));return;}
    const old=filtros[modo],h=hoy(),sel=campo('Procedimiento analítico (versión)',{opciones:[['','Seleccionar'],...ps.map(p=>[validarId(p._id),nombreProc(p)+(p.activo?'':' · Retirado')])],v:old?.id??(ps.length===1?ps[0]._id:''),requerido:true,ancho:true}),desde=campo('Desde (fecha PEEC)',{tipo:'date',v:old?.desde??previo(h,45),requerido:true}),hasta=campo('Hasta (fecha PEEC)',{tipo:'date',v:old?.hasta??h,requerido:true});
    const f=el('form',undefined,'desempeno-filtros'),fc=el('div'),b=el('button','Consultar','primario'),area=el('section',undefined,'plan-area');b.type='submit';grid(fc,sel,desde,hasta);f.append(fc,b);parent.append(f,area);
    let rev=0,ac=null;
    const invalidar=()=>{ac?.abort();rev++;F.cerrar();area.replaceChildren(nota('Selecciona un procedimiento y periodo, luego consulta.'));};
    for(const i of [sel.i,desde.i,hasta.i])i.addEventListener('change',invalidar);
    async function consultar(){
        F.cerrar();ac?.abort();const n=++rev,c=new AbortController();ac=c;
        const signal=AbortSignal.any([c.signal,ctx.signal]),qc={...ctx,signal,vigente:()=>ctx.vigente()&&!signal.aborted&&rev===n};
        area.replaceChildren(nota('Consultando…'));
        try{const id=validarId(sel.i.value),p=D.validar.rango(desde.i.value,hasta.i.value);exigir(ps.some(x=>x._id===id),'Procedimiento no disponible.');filtros[modo]={id,...p};
            const [s,per]=await Promise.all([api.get('desempeno/procedimiento/'+id,p,signal),api.get('estrategias/permisos',{},signal)]);if(!qc.vigente())return;
            resumen(s,id,p);exigir(per.autorizaUsoClinico===false&&per.aplicaReglasCCI===false,'Permisos incompatibles.');
            area.replaceChildren();pintar(qc,area,s,modo,per.puedeAutorizarDocumental===true);
        }catch(e){if(qc.vigente())area.replaceChildren(nota(e.message,'mensaje error'));}
    }
    f.addEventListener('submit',e=>{e.preventDefault();void consultar();});if(sel.i.value)await consultar();else invalidar();
}
window.CCEPlanificacion=Object.freeze({montar,limpiar,verEstrategia,verAccion,validar:Object.freeze({elegible,abrirDisponible,cuerpoApertura,permitidas})});
})();
