(() => {
'use strict';
const api=window.CCEApi,{el,construirTabla,estado}=window.CCEVistas;
const F=window.CCEFormularios,{abrir,boton,campo,llenar,opciones,checkbox,grid,nota,detalle,fecha,todo,validarId,valor}=F;
let rondaId=null,muestraId=null,pagina=1,panel=null,controlRonda=null,controlMuestra=null;
const dia=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}/.test(v)?v.slice(0,10):'';
function fechaCalendario(v){
    if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))throw new Error('Selecciona una fecha válida.');
    const d=new Date(v+'T00:00:00.000Z');
    if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==v)throw new Error('Fecha de calendario no válida.');
    return v;
}
function cuerpoRonda(x){
    const fechaApertura=fechaCalendario(x.fechaApertura),fechaLimiteEnvio=fechaCalendario(x.fechaLimiteEnvio);
    if(fechaLimiteEnvio<fechaApertura)throw new Error('La fecha límite debe ser igual o posterior a la apertura.');
    return {programaId:validarId(x.programaId),ubicacionId:validarId(x.ubicacionId),codigo:valor(x.codigo,100),periodo:valor(x.periodo,100),fechaApertura,fechaLimiteEnvio};
}
const comparar=new Intl.Collator('es',{sensitivity:'accent'});
function elegibles(ps,r,matriz){
    return ps.filter(p=>p.activo===true&&p.identidadCCI?.ubicacionId===r.ubicacionId&&comparar.compare(String(p.matriz),matriz)===0);
}
function cuerpoMuestra(r,ps,x,editar=false){
    const codigo=valor(x.codigo,100),matriz=valor(x.matriz,150),fechaRecepcion=fechaCalendario(x.fechaRecepcion);
    if(fechaRecepcion<dia(r.fechaApertura))throw new Error('La recepción no puede ser anterior a la apertura.');
    const ids=x.procedimientosIds;
    if(!Array.isArray(ids)||!ids.length||ids.length>200||new Set(ids).size!==ids.length)throw new Error('Selecciona entre 1 y 200 procedimientos diferentes.');
    const mapa=new Map(elegibles(ps,r,matriz).map(p=>[p._id,p]));
    const seleccion=ids.map(id=>mapa.get(validarId(id)));
    if(seleccion.some(p=>!p)||new Set(seleccion.map(p=>p.familiaId)).size!==ids.length)throw new Error('Los procedimientos deben ser activos, de la misma matriz y del laboratorio de la ronda, sin familias repetidas.');
    return {codigo,matriz,fechaRecepcion,observaciones:valor(x.observaciones,2000,true),procedimientosIds:ids,...(editar?{motivo:valor(x.motivo,1000)}:{})};
}
function cuerpoResultado(m,p,x,editar=false){
    const fechaProcesamiento=fechaCalendario(x.fechaProcesamiento);
    if(fechaProcesamiento<dia(m.fechaRecepcion))throw new Error('El procesamiento no puede ser anterior a la recepción.');
    const d={fechaProcesamiento,observaciones:valor(x.observaciones,2000,true),...(editar?{motivo:valor(x.motivo,1000)}:{procedimientoId:validarId(p.procedimientoId)})};
    if(p.tipoResultado==='cuantitativo'){
        const s=String(x.valorReportado??'').trim();
        if(!s||s.length>80||!/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(s)||!Number.isFinite(Number(s)))throw new Error('Escribe el valor original con punto decimal y sin separadores de miles.');
        d.valorReportado=s; // preservar ceros y notacion; la API valida representabilidad exacta.
    }else if(p.tipoResultado==='cualitativo')d.resultadoReportado=valor(x.resultadoReportado,200);
    else throw new Error('Tipo de resultado incompatible.');
    return d;
}
function cancelarMuestra(){controlMuestra?.abort();controlMuestra=null;}
function cancelarConsulta(){controlRonda?.abort();controlRonda=null;cancelarMuestra();panel=null;}
function limpiar(){cancelarConsulta();rondaId=null;muestraId=null;pagina=1;}
function bloque(parent,pares){const g=el('div',undefined,'contexto-peec');for(const [k,v] of pares){const d=el('div');d.append(el('span',k),el('strong',v??'—'));g.append(d);}parent.append(g);}
function mensaje(parent,t,error=false){const x=el('p',t,error?'mensaje error':'mensaje');x.setAttribute('role','status');parent.append(x);return x;}
function encabezado(parent,titulo,sub,botones=[]){const top=el('div',undefined,'encabezado-vista'),info=el('div');info.append(el('h3',titulo));if(sub)info.append(nota(sub));top.append(info);const b=el('div',undefined,'peec-botones');b.append(...botones);top.append(b);parent.append(top);}
function contexto(ctx,signal,vigente){return {...ctx,signal,vigente:()=>ctx.vigente()&&vigente()&&!signal.aborted};}
async function nuevaRonda(ctx){
    const m=abrir(ctx,'Nueva ronda PEEC','Selecciona el programa del proveedor y el laboratorio que participará.','Abrir ronda');
    const prov=campo('Proveedor PEEC',{opciones:[['','Seleccionar']],requerido:true}),prog=campo('Programa PEEC',{opciones:[['','Seleccionar']],requerido:true}),lab=campo('Laboratorio',{opciones:[['','Seleccionar']],requerido:true,ancho:true});
    const codigo=campo('Código de la ronda',{requerido:true,max:100}),periodo=campo('Periodo',{requerido:true,max:100}),apertura=campo('Fecha de apertura',{tipo:'date',requerido:true}),plazo=campo('Fecha límite de envío',{tipo:'date',requerido:true});
    grid(m.campos,prov,prog,lab,codigo,periodo,apertura,plazo);
    prog.i.disabled=true;let epoca=0,padres=[],laboratorios=[],programas=[];
    async function cargarProgramas(){
        const g=++epoca;programas=[];llenar(prog.i,[['','Seleccionar']]);prog.i.disabled=true;m.listo(false);
        if(!prov.i.value)return;
        m.mensaje('Consultando programas activos…');
        try{const encontrados=await todo(m,'catalogos/programas',{proveedorId:validarId(prov.i.value)});if(!m.actual()||g!==epoca)return;programas=encontrados.filter(p=>p.activo);llenar(prog.i,opciones(programas,x=>x.codigo+' · '+x.nombre));prog.i.disabled=false;m.mensaje(programas.length?'':'No existen programas activos para este proveedor.');}
        catch(e){if(m.actual()&&g===epoca)m.mensaje(e.message,true);}
    }
    prov.i.addEventListener('change',()=>void cargarProgramas());
    function listo(){m.listo(Boolean(programas.some(p=>p._id===prog.i.value&&p.proveedorId===prov.i.value&&p.activo)&&laboratorios.some(l=>l._id===lab.i.value&&l.activo)));}
    prog.i.addEventListener('change',listo);lab.i.addEventListener('change',listo);
    m.submit(async()=>{
        if(!padres.some(p=>p._id===prov.i.value&&p.activo)||!programas.some(p=>p._id===prog.i.value&&p.proveedorId===prov.i.value&&p.activo)||!laboratorios.some(l=>l._id===lab.i.value&&l.activo))throw new Error('Selecciona un programa y laboratorio activos.');
        const d=await m.enviar('rondas','POST',cuerpoRonda({programaId:prog.i.value,ubicacionId:lab.i.value,codigo:codigo.i.value,periodo:periodo.i.value,fechaApertura:apertura.i.value,fechaLimiteEnvio:plazo.i.value}));
        if(!m.actual())return;rondaId=validarId(d._id);muestraId=null;pagina=1;m.exito('Ronda abierta correctamente.');
    });
    try{
        m.mensaje('Consultando proveedores y laboratorios de pruebas…');
        const [p,l]=await Promise.all([todo(m,'catalogos/proveedores'),m.leer('cci/ubicaciones')]);if(!m.actual())return;
        if(!Array.isArray(l.registros))throw new Error('Catálogo CCI no válido.');
        padres=p.filter(x=>x.activo);laboratorios=l.registros.filter(x=>x.activo);
        llenar(prov.i,opciones(padres,x=>x.codigo+' · '+x.nombre));llenar(lab.i,opciones(laboratorios,x=>x.nombre));
        m.mensaje(!padres.length?'Registra primero un proveedor activo.':!laboratorios.length?'No hay laboratorios CCI activos.':'Selecciona proveedor, programa y laboratorio.');
    }catch(e){m.mensaje(e.message,true);}
}
async function muestraForm(ctx,r,previa=null){
    const editar=Boolean(previa),m=abrir(ctx,editar?'Editar muestra PEEC':'Nueva muestra PEEC',r.nombreLaboratorio+' · Ronda '+r.codigo,editar?'Guardar cambios':'Registrar muestra');
    m.mensaje('Consultando procedimientos activos para el laboratorio…');
    try{
        const ps=(await todo(m,'cci/procedimientos')).filter(p=>p.activo&&p.identidadCCI?.ubicacionId===r.ubicacionId);
        if(!m.actual())return;if(!ps.length){m.mensaje('Registra primero un procedimiento activo en Configuración para este laboratorio.',true);return;}
        const actual=editar?await m.leer('muestras/'+validarId(previa._id)):{};if(!m.actual())return;
        if(editar&&(actual.estado!=='activa'||actual.rondaId!==r._id))throw new Error('La muestra no está disponible para edición.');
        const matrices=[...new Set(ps.map(p=>p.matriz))].sort(comparar.compare);
        const codigo=campo('Código de muestra',{v:actual.codigo,requerido:true,max:100}),matriz=campo('Matriz',{opciones:[['','Seleccionar'],...matrices.map(x=>[x,x])],v:actual.matriz,requerido:true}),recepcion=campo('Fecha de recepción',{tipo:'date',v:dia(actual.fechaRecepcion),requerido:true,ancho:true});
        recepcion.i.min=dia(r.fechaApertura);
        grid(m.campos,codigo,matriz,recepcion);
        const obs=campo('Observaciones (opcional)',{tipo:'textarea',v:actual.observaciones,max:2000,ancho:true});grid(m.campos,obs);
        const motivo=editar?campo('Motivo de edición',{tipo:'textarea',requerido:true,max:1000,ancho:true}):null;if(motivo)grid(m.campos,motivo);
        m.campos.append(el('h3','Procedimientos previstos','separador'),nota('Selecciona los analitos que procesarás para esta muestra. Solo se muestran procedimientos activos del laboratorio con la misma matriz.'));
        const lista=el('div',undefined,'plan-procedimientos');m.campos.append(lista);
        const idsIniciales=new Set((actual.procedimientosPrevistos||[]).map(p=>p.procedimientoId));
        let checks=[];
        function dibujar(preseleccion=new Set()){
            lista.replaceChildren();checks=[];const disponibles=matriz.i.value?elegibles(ps,r,matriz.i.value):[];
            for(const p of disponibles){
                const l=el('label'),i=el('input'),d=el('span');i.type='checkbox';i.value=p._id;i.checked=preseleccion.has(p._id);d.append(el('strong',p.identidadCCI.analito),el('span',[p.identidadCCI.equipo,p.metodologia,p.unidadMedida||'Cualitativo','v'+p.version].join(' · '),'plan-meta'));l.append(i,d);lista.append(l);checks.push(i);i.addEventListener('change',()=>m.listo(checks.some(x=>x.checked)));
            }
            if(!disponibles.length)lista.append(nota('Selecciona una matriz con procedimientos disponibles.'));
            m.listo(checks.some(x=>x.checked));
            if(editar&&preseleccion.size&&checks.filter(x=>x.checked).length!==preseleccion.size)m.mensaje('Hay procedimientos retirados o incompatibles; revisa el plan.',true);
        }
        matriz.i.addEventListener('change',()=>{m.mensaje('');dibujar();});m.mensaje('');dibujar(idsIniciales);
        m.submit(async()=>{
            const body=cuerpoMuestra(r,ps,{codigo:codigo.i.value,matriz:matriz.i.value,fechaRecepcion:recepcion.i.value,observaciones:obs.i.value,procedimientosIds:checks.filter(i=>i.checked).map(i=>i.value),motivo:motivo?.i.value},editar);
            const x=await m.enviar(editar?'muestras/'+validarId(actual._id):'muestras/ronda/'+validarId(r._id),editar?'PATCH':'POST',body);
            if(!m.actual())return;muestraId=validarId(x._id);m.exito(editar?'Plan de muestra actualizado.':'Muestra registrada correctamente.');
        });
    }catch(e){m.mensaje(e.message,true);}
}
async function decision(ctx,ruta,registro,titulo,sub,estadoEsperado,operacion){
    const m=abrir(ctx,titulo,sub,titulo);
    try{
        const previo=await m.leer(ruta+'/'+validarId(registro._id));if(!m.actual())return;
        if(previo.estado!==estadoEsperado||previo.updatedAt!==registro.updatedAt)throw new Error('El registro cambió. Actualiza antes de continuar.');
        detalle(m.campos,[['Código',previo.codigo],['Estado',previo.estado]]);
        const motivo=campo('Motivo',{requerido:true,max:1000,ancho:true});
        const plazo=operacion==='plazo'?campo('Nueva fecha límite',{tipo:'date',v:dia(previo.fechaLimiteEnvio),requerido:true}):null;
        if(plazo){plazo.i.min=dia(previo.fechaApertura);grid(m.campos,plazo);}
        grid(m.campos,motivo);const confirm=checkbox('Confirmo este cambio en el entorno de pruebas.');m.campos.append(confirm);
        m.listo();
        m.submit(async()=>{
            if(!confirm.querySelector('input').checked)throw new Error('Confirma la operación.');
            const d={motivo:valor(motivo.i.value,1000)};
            if(plazo){d.fechaLimiteEnvio=fechaCalendario(plazo.i.value);if(d.fechaLimiteEnvio<dia(previo.fechaApertura))throw new Error('Fecha límite anterior a la apertura.');}else d.confirmar=true;
            await m.enviar(ruta+'/'+previo._id+'/'+operacion,plazo?'PATCH':'POST',d);
            m.exito('Cambio registrado y auditado.');
        });
    }catch(e){m.mensaje(e.message,true);}
}
const valorOriginal=r=>r.tipoResultado==='cuantitativo'?(r.valorReportadoOriginal??r.valorReportado):r.resultadoReportado;
async function captura(ctx,r,muestra,p){
    const editar=Boolean(p.resultado),m=abrir(ctx,editar?'Corregir resultado':'Capturar resultado',r.codigo+' · '+muestra.codigo+' · '+p.analito,editar?'Guardar corrección':'Guardar resultado');
    try{
        const previo=editar?await m.leer('resultados/'+validarId(p.resultado._id)):null;
        if(!m.actual())return;
        if(editar&&(previo.estado!=='capturado'||previo.muestraId!==muestra._id||previo.procedimientoId!==p.procedimientoId||previo.updatedAt!==p.resultado.updatedAt))throw new Error('El resultado cambió o ya fue enviado. Actualiza.');
        bloque(m.campos,[['Analito',p.analito],['Equipo',p.equipo],['Método',p.metodologia],['Unidad',p.unidadMedida||'Cualitativo'],['Versión del procedimiento',p.procedimientoVersion]]);
        const v=campo(p.tipoResultado==='cuantitativo'?'Resultado informado ('+p.unidadMedida+')':'Resultado cualitativo informado',{v:previo?valorOriginal(previo):'',requerido:true,max:p.tipoResultado==='cuantitativo'?80:200});
        if(p.tipoResultado==='cuantitativo'){v.i.inputMode='decimal';m.campos.append(nota('Transcribe exactamente el valor informado. Usa punto decimal; conserva los ceros escritos. El valor asignado y el dictamen del proveedor se capturarán al recibir su informe.'));}
        const f=campo('Fecha de procesamiento',{tipo:'date',v:dia(previo?.fechaProcesamiento),requerido:true});f.i.min=dia(muestra.fechaRecepcion);
        const obs=campo('Observaciones (opcional)',{v:previo?.observaciones,max:2000,ancho:true});grid(m.campos,v,f,obs);
        const motivo=editar?campo('Motivo de la corrección',{requerido:true,max:1000,ancho:true}):null;if(motivo)grid(m.campos,motivo);
        m.listo();m.submit(async()=>{
            const body=cuerpoResultado(muestra,p,{fechaProcesamiento:f.i.value,valorReportado:v.i.value,resultadoReportado:v.i.value,observaciones:obs.i.value,motivo:motivo?.i.value},editar);
            await m.enviar(editar?'resultados/'+previo._id:'resultados/muestra/'+validarId(muestra._id),editar?'PATCH':'POST',body);
            m.exito(editar?'Corrección auditada.':'Resultado capturado correctamente.');
        });
    }catch(e){m.mensaje(e.message,true);}
}
async function verResultado(ctx,p){
    const m=abrir(ctx,'Detalle del resultado',p.analito+' · '+p.equipo,'');
    try{
        const r=await m.leer('resultados/'+validarId(p.resultado._id));if(!m.actual())return;
        detalle(m.campos,[['Analito',p.analito],['Método',p.metodologia],['Unidad',r.unidadMedida],['Versión',r.procedimientoVersion],['Resultado informado',valorOriginal(r)],['Procesamiento',fecha(r.fechaProcesamiento)],['Estado',r.estado],['Observaciones',r.observaciones]]);
        if(r.tipoResultado==='cuantitativo'&&r.valorReportadoOriginal==null)m.campos.append(nota('Registro anterior sin representación textual original.'));
    }catch(e){m.mensaje(e.message,true);}
}
const col=(nombre,leer)=>({nombre,leer:typeof leer==='function'?leer:r=>r[leer]});
function barra(ctx){const b=el('div',undefined,'peec-botones peec-barra');b.append(boton('Nueva ronda PEEC',()=>void nuevaRonda(ctx),'primario'));return b;}
function acciones(ctx,r){return boton('Ver ronda',()=>{rondaId=validarId(r._id);muestraId=null;pagina=1;void cargarRonda(ctx,true);});}
function montar(ctx,cuerpo){panel=el('section',undefined,'panel-peec');panel.hidden=true;cuerpo.append(panel);if(rondaId)void cargarRonda(ctx);}
async function cargarRonda(ctx,scroll=false){
    if(!panel||!ctx.vigente()||!rondaId)return;
    controlRonda?.abort();cancelarMuestra();
    const p=panel,c=new AbortController(),id=rondaId;controlRonda=c;
    const rc=contexto(ctx,AbortSignal.any([ctx.signal,c.signal]),()=>panel===p&&controlRonda===c&&rondaId===id);
    p.hidden=false;p.replaceChildren();mensaje(p,'Consultando ronda y muestras…');
    try{
        const [r,d]=await Promise.all([api.get('rondas/'+id,{},rc.signal),api.get('muestras/ronda/'+id,{pagina,limite:15},rc.signal)]);
        if(!rc.vigente())return;if(r._id!==id||!Array.isArray(d.registros)||!Number.isSafeInteger(d.total)||d.total<0)throw new Error('Respuesta de ronda no válida.');
        p.replaceChildren();
        const botones=[boton('Cerrar detalle',()=>{controlRonda?.abort();cancelarMuestra();rondaId=null;muestraId=null;pagina=1;p.hidden=true;})];
        if(r.estado==='abierta'&&!ctx.soloSeguimiento&&!ctx.soloLectura){
            botones.unshift(boton('Nueva muestra',()=>void muestraForm(rc,r),'primario'),boton('Cambiar plazo',()=>void decision(rc,'rondas',r,'Cambiar plazo','Disponible únicamente antes de capturar resultados.','abierta','plazo')));
            if(d.total===0)botones.push(boton('Cancelar ronda',()=>void decision(rc,'rondas',r,'Cancelar ronda','La ronda se conservará como cancelada.','abierta','cancelar'),'peligro compacto'));
        }
        encabezado(p,'Ronda '+r.codigo,r.nombreLaboratorio+' · '+r.nombrePrograma,botones);
        bloque(p,[['Proveedor',r.nombreProveedor],['Periodo',r.periodo],['Apertura',fecha(r.fechaApertura)],['Fecha límite',fecha(r.fechaLimiteEnvio)],['Estado',estado(r.estado).textContent],['Muestras',d.total]]);
        const flujo=el('section',undefined,'peec-subpanel');
        if(ctx.soloSeguimiento){p.append(flujo);void window.CCEFlujoPEEC.montar(rc,r,flujo);if(scroll)p.scrollIntoView({block:'start',behavior:'smooth'});return;}
        const sub=el('section',undefined,'peec-subpanel');sub.hidden=true;
        p.append(el('h3','Muestras registradas'));
        p.append(construirTabla({titulo:'Muestras de la ronda',columnas:[col('Muestra','codigo'),col('Matriz','matriz'),col('Recepción',x=>fecha(x.fechaRecepcion)),col('Analitos previstos',x=>x.procedimientosPrevistos?.length??0),col('Estado',x=>estado(x.estado))]},d,x=>boton('Ver muestra',()=>{muestraId=validarId(x._id);void cargarMuestra(rc,r,sub,true);})));
        const nav=el('div',undefined,'paginacion'),anterior=boton('Anterior',()=>{pagina--;muestraId=null;void cargarRonda(ctx);}),siguiente=boton('Siguiente',()=>{pagina++;muestraId=null;void cargarRonda(ctx);});
        const paginas=Math.max(1,Math.ceil(d.total/15));anterior.disabled=pagina<=1;siguiente.disabled=pagina>=paginas;nav.append(anterior,el('span','Página '+pagina+' de '+paginas),siguiente);p.append(nav,sub,flujo);void window.CCEFlujoPEEC.montar(rc,r,flujo);
        if(muestraId)void cargarMuestra(rc,r,sub);
        if(scroll)p.scrollIntoView({block:'start',behavior:'smooth'});
    }catch(e){if(rc.vigente()){p.replaceChildren();mensaje(p,e.message,true);p.append(boton('Cerrar detalle',()=>{rondaId=null;muestraId=null;p.hidden=true;}));}}
}
async function cargarMuestra(ctx,r,sub,scroll=false){
    cancelarMuestra();const c=new AbortController(),id=muestraId;controlMuestra=c;
    const mc=contexto(ctx,AbortSignal.any([ctx.signal,c.signal]),()=>controlMuestra===c&&muestraId===id);
    sub.hidden=false;sub.replaceChildren();mensaje(sub,'Consultando plan y captura…');
    try{
        const [m,d]=await Promise.all([api.get('muestras/'+id,{},mc.signal),api.get('resultados/muestra/'+id,{},mc.signal)]);
        if(!mc.vigente())return;if(m._id!==id||m.rondaId!==r._id||d.muestraId!==id||!Array.isArray(d.registros)||!Array.isArray(d.resultadosFueraPlan)||!Number.isSafeInteger(d.previstos)||d.previstos!==d.registros.length||d.capturados!==d.registros.filter(x=>x.resultado).length||d.pendientes!==d.previstos-d.capturados)throw new Error('Plan de muestra inconsistente.');
        const revision=d.requiereRevision||d.resultadosFueraPlan.length>0,editable=!ctx.soloLectura&&r.estado==='abierta'&&m.estado==='activa'&&!revision;
        sub.replaceChildren();
        const botones=[boton('Cerrar muestra',()=>{cancelarMuestra();muestraId=null;sub.hidden=true;})];
        if(editable&&d.capturados===0)botones.unshift(boton('Editar plan',()=>void muestraForm(mc,r,m)),boton('Anular muestra',()=>void decision(mc,'muestras',m,'Anular muestra','La muestra se conserva como anulada.','activa','anular'),'peligro compacto'));
        encabezado(sub,'Muestra '+m.codigo,m.matriz+' · '+estado(m.estado).textContent,botones);
        bloque(sub,[['Recepción',fecha(m.fechaRecepcion)],['Previstos',d.previstos],['Capturados',d.capturados],['Pendientes',d.pendientes]]);
        if(m.observaciones)sub.append(nota('Observaciones: '+m.observaciones));
        if(d.previstos){const prog=el('progress');prog.max=d.previstos;prog.value=d.capturados;prog.setAttribute('aria-label','Progreso de captura');const progreso=el('div',undefined,'progreso-peec');progreso.append(prog,el('span',d.capturados+' de '+d.previstos+' resultados registrados.'));sub.append(progreso);}
        if(revision)mensaje(sub,'El plan requiere revisión. Se bloquearon las operaciones de captura; no se sustituyeron resultados.',true);
        sub.append(construirTabla({titulo:'Resultados previstos',columnas:[col('Analito','analito'),col('Equipo','equipo'),col('Método','metodologia'),col('Unidad',x=>x.unidadMedida||'Cualitativo'),col('Informado',x=>x.resultado?valorOriginal(x.resultado):'—'),col('Procesamiento',x=>fecha(x.resultado?.fechaProcesamiento)),col('Estado',x=>estado(x.resultado?.estado||'pendiente'))]},d,x=>{
            const b=el('div',undefined,'peec-botones');
            if(x.resultado){b.append(boton('Ver',()=>void verResultado(mc,x)));if(editable&&x.resultado.estado==='capturado')b.append(boton('Corregir',()=>void captura(mc,r,m,x)));}
            else if(editable)b.append(boton('Capturar',()=>void captura(mc,r,m,x),'primario compacto'));
            else b.append(el('span','Solo consulta'));
            return b;
        }));
        if(d.resultadosFueraPlan.length)sub.append(nota('Resultados fuera del plan: '+d.resultadosFueraPlan.length+'. Consulta con el responsable antes de continuar.'));
        if(!ctx.soloLectura)sub.append(nota('Registra los envíos, informes y revisiones en el seguimiento documental de la ronda.'));
        if(scroll)sub.scrollIntoView({block:'start',behavior:'smooth'});
    }catch(e){if(mc.vigente()){sub.replaceChildren();mensaje(sub,e.message,true);}}
}
window.CCERondas=Object.freeze({barra,acciones,montar,cancelarConsulta,limpiar,validar:Object.freeze({fechaCalendario,cuerpoRonda,elegibles,cuerpoMuestra,cuerpoResultado})});
})();
