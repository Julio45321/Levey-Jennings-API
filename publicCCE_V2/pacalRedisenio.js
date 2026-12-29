(() => {
'use strict';
const api=window.CCEApi,FORMATO='CCE-PACAL-REGISTRO-1',RUTA='pacal';
const $=id=>document.getElementById('red-'+id),CAMPOS=['ubicacionId','departamentoId','equipoId','analitoId'];
const E=(t,v,cl)=>{const n=document.createElement(t);if(v!==undefined)n.textContent=v;if(cl)n.className=cl;return n;};
const oid=v=>typeof v==='string'&&/^[a-f0-9]{24}$/.test(v);
const str=x=>x==null||x===''?'—':String(x);
const num=x=>typeof x==='number'&&Number.isFinite(x)?new Intl.NumberFormat('es-MX',{maximumFractionDigits:4}).format(x):'—';
const date=v=>Number.isFinite(Date.parse(v))?new Date(v).toLocaleString('es-MX',{timeZone:'America/Mexico_City'}):'—';
const day=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;};
const mismo=(a,b)=>a&&b&&CAMPOS.every(k=>a[k]===b[k]);
const mismaIdentidad=(a,b)=>mismo(a,b)&&['versionConfiguracionCCI','numeroSerie','unidadCCI','metodoCCI'].every(k=>a[k]===b[k]);
const boton=(t,fn,cl='secundario compacto')=>{const b=E('button',t,cl);b.type='button';b.addEventListener('click',fn);return b;};
function tabla(cols,rows){
    const z=E('div',undefined,'tabla-scroll'),t=E('table'),h=E('thead'),tr=E('tr'),b=E('tbody');
    cols.forEach(x=>tr.append(E('th',x)));h.append(tr);
    for(const row of rows){const r=E('tr');for(const v of row){const td=E('td');if(v instanceof Node)td.append(v);else td.textContent=str(v);r.append(td);}b.append(r);}t.append(h,b);z.append(t);return z;
}
function campo(t,tag='input',opts={}){
    const l=E('label',undefined,'red-campo'),i=E(tag);l.append(E('span',t),i);
    if(tag==='input')i.type=opts.type||'text';
    if(opts.numero)i.inputMode='decimal';
    if(opts.max)i.maxLength=opts.max;if(opts.required)i.required=true;if(opts.value!==undefined)i.value=opts.value;
    if(opts.type==='date')i.max=day();if(opts.placeholder)i.placeholder=opts.placeholder;
    if(opts.id)i.id='red-pacal-'+opts.id;
    return {l,i};
}
function check(t){const l=E('label',undefined,'red-confirmar'),i=E('input');i.type='checkbox';l.append(i,E('span',t));return {l,i};}
function val(i,opt=false){const s=i.value.trim();return opt&&!s?null:s;}
const temporal={
    sin_analisis_vinculado:'Sin análisis vinculado',
    sin_declaracion_pre_informe:'Sin declaración previa al informe',
    registro_posterior_a_recepcion_declarada:'Registro posterior a la fecha de recepción declarada',
    mismo_dia_sin_hora_documental:'Mismo día; no se puede verificar el orden por hora del informe',
    archivo_y_envio_registrados_antes_de_fecha_recepcion_declarada:'Archivo y envío registrados antes de la fecha de recepción declarada'
};
let actual=null,bloqueo=null;
function vigente(s){return actual===s&&!s.control.signal.aborted;}
function mensaje(s,t,error=false){if(vigente(s)){s.m.textContent=t;s.m.className='mensaje'+(error?' error':'');}}
function bloquearGlobal(s,v){
    if(v){
        bloqueo={s,prev:[]};
        for(const id of ['lab','dep','equipo','analito','recargar']){
            const x=$(id);if(x){bloqueo.prev.push([x,x.disabled]);x.disabled=true;}
        }
        s.busy=true;
    }else if(bloqueo?.s===s){for(const [x,prev] of bloqueo.prev)x.disabled=prev;bloqueo=null;s.busy=false;}
}
function limpiar(){
    if(actual){actual.control.abort();bloquearGlobal(actual,false);}
    actual=null;
    for(const id of ['pacal-nuevo','pacal-historial'])$(id)?.replaceChildren(E('div','Selecciona laboratorio, departamento, equipo y analito.','red-vacio'));
}
function validarEnvio(e,s){
    if(!oid(e?._id)||e.formato!==FORMATO||e.tipo!=='envio'||e.autorizaUsoClinico!==false||e.version!==1||!mismo(e.contexto,s.ctx)||!mismo(e.procedimiento?.identidadCCI,s.ctx)||e.datos?.contexto?.analitoId!==s.ctx.analitoId||e.datos?.unidad!==e.procedimiento.unidadMedida||!e.datos.resultadoEnviado||!Number.isFinite(e.datos.resultadoEnviado.valor))
        throw Error('Envío PACAL incompatible.');
    if(e.analisis&&(!oid(e.analisis._id)||e.analisis.procedimiento?._id!==e.procedimiento._id||!Array.isArray(e.analisis.niveles)||e.analisis.autorizaUsoClinico!==false))throw Error('Análisis vinculado incompatible.');
    return e;
}
function validarInforme(i,e,s){
    if(!oid(i?._id)||i.formato!==FORMATO||i.tipo!=='informe'||i.autorizaUsoClinico!==false||i.envioId!==e._id||i.huellaEnvio!==e.huellaContenido||!mismo(i.contexto,s.ctx)||i.datos?.unidad!==e.datos.unidad||!i.comparacion?.noDictamen||!Number.isSafeInteger(i.version)||i.version<1)
        throw Error('Informe PACAL incompatible.');
    return i;
}
function panel(t){const a=E('article',undefined,'panel pacal-panel');a.append(E('h3',t));return a;}
function mostrarAnalisis(a,parent){
    if(!a){parent.replaceChildren(E('p','Sin análisis del método vinculado.','muted'));return;}
    parent.replaceChildren(E('p','Análisis archivado: '+date(a.fechaGuardado)+' · ETa '+num(a.eta?.porcentaje)+' % · v'+str(a.eta?.version),'muted'),
        E('p','Nombre del guardado: '+str(a.referenciaEvaluacion)+' · '+(a.declaracionPreInforme?'Declaración de desconocimiento del informe':'Sin declaración previa'),'muted'),
        tabla(['Nivel','Media CCI','CV (%)','Referencia','Sesgo (%)','Sigma','ΔEScrit (DE)','X (%)','Y (%)'],a.niveles.map(n=>[n.nivelControl,num(n.estadisticos?.media),num(n.estadisticos?.cvPorcentual),num(n.referencia?.valor),num(n.metricas?.sesgo),num(n.metricas?.sigma),num(n.metricas?.esc),num(n.metricas?.x),num(n.metricas?.y)])));
}
async function cargarAnalisis(s,proc,select,info,more,page=1){
    const n=++s.revisionAnalisis,ctx=s.ctx;select.disabled=true;more.disabled=true;
    if(page===1){s.analisis=[];select.replaceChildren(new Option('Sin vincular análisis',''));info.replaceChildren();}
    if(!proc){select.disabled=false;more.hidden=true;return;}
    try{
        const d=await api.get('analisis-preventivos',{...ctx,pagina:page,limite:20},s.control.signal);
        if(!vigente(s)||n!==s.revisionAnalisis)return;
        if(!Array.isArray(d.registros)||d.pagina!==page||d.limite!==20||!Number.isSafeInteger(d.total))throw Error('Análisis archivados incompatibles.');
        for(const a of d.registros){
            if(!oid(a?._id)||a.autorizaUsoClinico!==false||!mismo(a.procedimiento?.identidadCCI,ctx))throw Error('Análisis de otro contexto.');
            if(a.procedimiento._id===proc._id&&a.procedimiento.version===proc.version){
                s.analisis.push(a);select.add(new Option(date(a.fechaGuardado)+' · '+str(a.referenciaEvaluacion)+' · ETa '+num(a.eta?.porcentaje)+' %',a._id));
            }
        }
        s.paginaAnalisis=page;more.hidden=page*20>=d.total;more.disabled=false;select.disabled=false;
    }catch(e){if(vigente(s)&&n===s.revisionAnalisis){mensaje(s,e.message,true);more.hidden=true;select.disabled=true;}}
}
function formularioEnvio(s){
    const a=panel('Registrar resultado enviado a PACAL'),f=E('form',undefined,'pacal-form'),g=E('div',undefined,'pacal-grid');
    const proc=campo('Procedimiento CCE (matriz / método)','select',{required:true,id:'procedimiento'});
    proc.i.add(new Option('Selecciona procedimiento',''));for(const p of s.procesos)proc.i.add(new Option(p.matriz+' · '+p.metodologia+' · v'+p.version,p._id));
    const anal=campo('Vincular análisis del método (opcional)','select',{id:'analisis'});anal.i.add(new Option('Sin vincular análisis',''));anal.i.disabled=true;
    const more=boton('Cargar más análisis',()=>{const p=s.procesos.find(x=>x._id===proc.i.value);void cargarAnalisis(s,p,anal.i,info,more,s.paginaAnalisis+1);});more.hidden=true;
    const info=E('div',undefined,'pacal-analisis-previo');
    const ronda=campo('Ronda / evaluación PACAL','input',{max:100,required:true,id:'ronda',placeholder:'Código de evaluación'});
    const muestra=campo('Muestra','input',{max:100,required:true,id:'muestra',placeholder:'Código de muestra'});
    const procesado=campo('Fecha de procesamiento','input',{type:'date',required:true,value:day(),id:'procesado'});
    const enviado=campo('Fecha de envío a PACAL','input',{type:'date',required:true,value:day(),id:'enviado'});
    const resultado=campo('Resultado enviado','input',{numero:true,max:80,required:true,id:'resultado',placeholder:'Ej. 105.2'});
    const unidad=campo('Unidad de medida','input',{id:'unidad'});unidad.i.readOnly=true;unidad.i.value=s.cfg.identidadCCI.unidadCCI;
    const obs=campo('Observaciones (opcional)','input',{max:1000,id:'observaciones'});
    g.append(proc.l,anal.l,ronda.l,muestra.l,procesado.l,enviado.l,resultado.l,unidad.l,obs.l);
    const c=check('Confirmo que el resultado, muestra, ronda, unidad y análisis seleccionado (si existe) corresponden al envío. No contiene datos personales.');
    const b=E('button','Guardar resultado enviado','primario');b.type='submit';b.id='red-pacal-guardar-envio';
    b.disabled=!s.procesos.length;
    f.append(g,more,info,c.l,b);
    a.append(E('p','Registra el valor que enviaste al proveedor. El análisis seleccionado se conserva tal como fue archivado.','muted'),f);
    if(!s.procesos.length)a.append(E('p','Registra un procedimiento compatible en Datos antes de capturar el envío.','mensaje'));
    proc.i.addEventListener('change',()=>{const p=s.procesos.find(x=>x._id===proc.i.value);void cargarAnalisis(s,p,anal.i,info,more);});
    anal.i.addEventListener('change',()=>{const a=s.analisis.find(x=>x._id===anal.i.value);if(a)mostrarAnalisis(a,info);else info.replaceChildren();});
    f.addEventListener('submit',async ev=>{
        ev.preventDefault();if(!vigente(s)||s.busy||s.incierto)return;
        const p=s.procesos.find(x=>x._id===proc.i.value);
        if(!p||!c.i.checked||(anal.i.value&&!s.analisis.some(a=>a._id===anal.i.value))){mensaje(s,'Selecciona un procedimiento y confirma el envío.',true);return;}
        const body={contexto:s.ctx,procedimientoId:p._id,procedimientoVersion:p.version,analisisId:anal.i.value||null,ronda:val(ronda.i),muestra:val(muestra.i),fechaProcesamiento:val(procesado.i),fechaEnvio:val(enviado.i),resultadoEnviado:val(resultado.i),unidad:p.unidadMedida,observaciones:val(obs.i,true),confirmar:true};
        if(!window.confirm('¿Archivar el resultado enviado? No se sobrescribe; verifica muestra, valor y método.'))return;
        await guardar(s, f, 'envios', body, async d=>{const e=validarEnvio(d.envio,s);if(typeof d.reutilizado!=='boolean'||e.datos.ronda!==body.ronda||e.datos.muestra!==body.muestra||e.datos.resultadoEnviado.original!==body.resultadoEnviado)throw Error('Guardado no verificado.');
            f.reset();unidad.i.value=s.cfg.identidadCCI.unidadCCI;procesado.i.value=enviado.i.value=day();selectLimpiar(anal.i);info.replaceChildren();more.hidden=true;s.revisionAnalisis++;
            mensaje(s,d.reutilizado?'El envío ya estaba archivado.':'Resultado enviado archivado.');await cargarLista(s,1,e._id);});
    });
    return a;
}
function selectLimpiar(x){x.replaceChildren(new Option('Sin vincular análisis',''));x.disabled=true;}
function datosDL(xs){const d=E('dl');for(const [k,v] of xs){const row=E('div');row.append(E('dt',k),E('dd',str(v)));d.append(row);}return d;}
function comparar(s,e,i){
    const z=E('article',undefined,'red-comparacion'),g=E('div',undefined,'red-comparacion-grid'),a=E('div'),b=E('div'),ed=e.datos,p=e.procedimiento;
    z.append(E('h4',ed.ronda+' · Muestra '+ed.muestra+' · '+p.matriz+' · '+p.metodologia));
    a.append(E('h5','Nuestro laboratorio'),datosDL([['Resultado enviado',ed.resultadoEnviado.original+' '+ed.unidad],['Procesamiento',ed.fechaProcesamiento],['Fecha de envío',ed.fechaEnvio],['Registro en CCE',date(e.fechaGuardado)],['Registrado por (UID)',e.creadoPor],['Observaciones del envío',ed.observaciones],['Unidad de medida',ed.unidad],['Análisis archivado',e.analisis?date(e.analisis.fechaGuardado):'Sin vínculo']]));
    const detalle=E('div');mostrarAnalisis(e.analisis,detalle);
    b.append(E('h5','Informe externo PACAL'));
    if(!i)b.append(E('p','Pendiente de registrar el informe recibido.','muted'));
    else{
        const d=i.datos,c=i.comparacion;
        b.append(datosDL([['Informe',d.codigoInforme+' · v'+i.version],['Fecha de recepción',d.fechaRecepcion],['Documento',d.documento],['Registrado en CCE',date(i.fechaGuardado)],['Registrado por (UID)',i.creadoPor],['Unidad del informe',d.unidad],['Resultado de laboratorio informado',d.resultadoLaboratorio?.original],['Valor asignado',d.valorAsignado?.original],['DE proveedor',d.desviacionProveedor?.original],['Z informado',d.zProveedor?.original],['PIV informado',d.pivProveedor?.original],['Clasificación informada',d.clasificacionProveedor],['Criterio informado',d.criterioProveedor],['Observaciones',d.observaciones],['Motivo de corrección',d.motivoCorreccion]]));
        b.append(E('h5','Contraste calculado en CCE (no oficial)'),datosDL([['Envío − valor asignado',Number.isFinite(c.diferencia)?num(c.diferencia)+' '+ed.unidad:'—'],['Diferencia relativa (%)',num(c.diferenciaPorcentual)],['Z calculado del envío',num(c.zCalculado)]]));
        if(c.coincideResultadoInforme===false)b.append(E('p','El valor registrado en el informe no coincide con el envío archivado. Revisa el documento; no se modifica el envío.','mensaje error'));
        b.append(E('p',temporal[c.temporal]||'Cronología no verificada.','muted'));
    }
    g.append(a,b);z.append(g,detalle);return z;
}
function formularioInforme(s,e,anterior){
    const a=panel(anterior?'Registrar corrección del informe':'Registrar informe recibido de PACAL'),f=E('form',undefined,'pacal-form'),g=E('div',undefined,'pacal-grid');
    const d=anterior?.datos||{},v=k=>d[k]??'',n=k=>d[k]?.original??'';
    const codigo=campo('Código del informe','input',{max:100,required:true,value:v('codigoInforme'),id:'informe-codigo'});
    const fecha=campo('Fecha de recepción','input',{type:'date',required:true,value:day(),id:'informe-fecha'});
    const doc=campo('Documento / referencia original','input',{max:500,required:true,value:v('documento'),id:'informe-documento'});
    const unidad=campo('Unidad del informe','input',{max:80,required:true,value:e.datos.unidad,id:'informe-unidad'});
    const lab=campo('Resultado del laboratorio en informe (opcional)','input',{numero:true,max:80,value:n('resultadoLaboratorio'),id:'informe-resultado'});
    const asignado=campo('Valor asignado (si se informa)','input',{numero:true,max:80,value:n('valorAsignado'),id:'informe-asignado'});
    const de=campo('DE del proveedor (si se informa)','input',{numero:true,max:80,value:n('desviacionProveedor'),id:'informe-de'});
    const z=campo('Puntaje Z oficial (si se informa)','input',{numero:true,max:80,value:n('zProveedor'),id:'informe-z'});
    const piv=campo('PIV oficial (si se informa)','input',{numero:true,max:80,value:n('pivProveedor'),id:'informe-piv'});
    const cl=campo('Clasificación del proveedor (texto literal)','input',{max:200,value:v('clasificacionProveedor'),id:'informe-clasificacion'});
    const criterio=campo('Criterio del proveedor (opcional)','input',{max:1000,value:v('criterioProveedor'),id:'informe-criterio'});
    const obs=campo('Observaciones (opcional)','input',{max:1000,value:v('observaciones'),id:'informe-observaciones'});
    const motivo=campo('Motivo de corrección','input',{max:1000,required:true,id:'informe-motivo'});
    g.append(codigo.l,fecha.l,doc.l,unidad.l,lab.l,asignado.l,de.l,z.l,piv.l,cl.l,criterio.l,obs.l);if(anterior)g.append(motivo.l);
    const c=check('Confirmo que transcribí el documento recibido para esta ronda y muestra. Los campos no informados quedan vacíos.');
    const b=E('button',anterior?'Guardar nueva versión':'Guardar informe PACAL','primario');b.type='submit';b.id='red-pacal-guardar-informe';
    f.append(g,c.l,b);a.append(E('p','No se calcula ni sustituye la clasificación oficial. Conserva el documento original fuera de este registro y transcribe únicamente datos publicados por el proveedor.','muted'),f);
    f.addEventListener('submit',async ev=>{
        ev.preventDefault();if(!vigente(s)||s.busy||s.incierto)return;
        if(!c.i.checked){mensaje(s,'Confirma la transcripción del informe.',true);return;}
        const body={contexto:s.ctx,anteriorId:anterior?anterior._id:null,codigoInforme:val(codigo.i),fechaRecepcion:val(fecha.i),documento:val(doc.i),unidad:val(unidad.i),resultadoLaboratorio:val(lab.i,true),valorAsignado:val(asignado.i,true),desviacionProveedor:val(de.i,true),zProveedor:val(z.i,true),pivProveedor:val(piv.i,true),clasificacionProveedor:val(cl.i,true),criterioProveedor:val(criterio.i,true),observaciones:val(obs.i,true),motivoCorreccion:anterior?val(motivo.i):null,confirmar:true};
        if(!window.confirm('¿Archivar la transcripción? Se conservarán el envío y las versiones anteriores.'))return;
        await guardar(s,f,e._id+'/informes',body,async r=>{const i=validarInforme(r.informe,e,s);if(typeof r.reutilizado!=='boolean'||i.datos.codigoInforme!==body.codigoInforme||i.datos.anteriorId!==body.anteriorId)throw Error('Guardado no verificado.');
            mensaje(s,r.reutilizado?'El informe ya estaba archivado.':'Informe PACAL archivado.');await cargarLista(s,s.pagina,e._id);});
    });
    return a;
}
async function guardar(s,form,ruta,body,ok){
    bloquearGlobal(s,true);
    const controles=Array.from(form.querySelectorAll('input,select,button,textarea')),prev=controles.map(x=>x.disabled);controles.forEach(x=>x.disabled=true);
    mensaje(s,'Archivando en CCE de pruebas…');
    try{const r=await api.solicitar('/api/cce/v2/'+RUTA+'/'+ruta,{method:'POST',body,signal:s.control.signal});if(vigente(s))await ok(r);}
    catch(e){if(vigente(s)){s.incierto=!Number.isInteger(e.status)||e.status>=500||e.status===409;mensaje(s,(s.incierto?'Resultado no verificado. Actualiza registros antes de repetir. ':'')+e.message,true);}}
    finally{if(vigente(s)){bloquearGlobal(s,false);controles.forEach((x,i)=>x.disabled=s.incierto||prev[i]);}}
}
async function ver(s,id){
    if(!vigente(s)||!oid(id))return;
    const n=++s.revDetalle;s.det.replaceChildren(E('p','Consultando informe…','muted'));
    try{
        const d=await api.get(RUTA+'/'+id,s.ctx,s.control.signal);
        if(!vigente(s)||n!==s.revDetalle)return;
        const e=validarEnvio(d.envio,s);if(d.formato!==FORMATO||e._id!==id||!Array.isArray(d.informes))throw Error('Detalle incompatible.');
        const vs=d.informes.map(x=>validarInforme(x,e,s)),i=vs.at(-1)??null;
        s.det.replaceChildren(comparar(s,e,i));
        if(vs.length){const anterior=E('div');s.det.append(E('h4','Versiones del informe'),tabla(['Versión','Código','Recibido','Clasificación','Documento','Motivo','Acción'],vs.map(v=>[v.version,v.datos.codigoInforme,v.datos.fechaRecepcion,v.datos.clasificacionProveedor,v.datos.documento,v.datos.motivoCorreccion,boton('Ver v'+v.version,()=>{if(!s.busy)anterior.replaceChildren(comparar(s,e,v));})])),anterior);}
        if(s.modo==='historial'&&e.analisis&&window.CCEHistorialDetalle){
            const linked=E('details',undefined,'hist-detalles hist-vinculado'),contenido=E('div');
            linked.append(E('summary','Análisis completo vinculado a este envío · '+date(e.analisis.fechaGuardado)),contenido);
            s.det.append(linked);let cargado=false,cargando=false;
            const cargar=async()=>{
                if(cargado||cargando||!vigente(s)||n!==s.revDetalle)return;
                cargando=true;contenido.replaceChildren(E('p','Recuperando la evidencia original vinculada…','muted'));
                try{
                    const d=await window.CCEHistorialDetalle.recuperar(e.analisis,s.ctx,s.control.signal);
                    if(vigente(s)&&n===s.revDetalle){contenido.replaceChildren(window.CCEHistorialDetalle.render(d));cargado=true;}
                }catch(er){if(vigente(s)&&n===s.revDetalle)contenido.replaceChildren(E('p',er.message,'mensaje error'),boton('Reintentar análisis vinculado',cargar));}
                finally{cargando=false;}
            };
            linked.addEventListener('toggle',()=>{if(linked.open)void cargar();});
            // Abierto por defecto: la comparación permite ver todos los datos del análisis exacto, no el más reciente.
            linked.open=true;await cargar();
        }
        if(s.modo==='pacal'){
            if(!i)s.det.append(formularioInforme(s,e,null));
            else{const b=boton('Registrar corrección',()=>{if(!s.busy&&!s.incierto){b.disabled=true;s.det.append(formularioInforme(s,e,i));}});s.det.append(b);}
        }
    }catch(e){if(vigente(s)&&n===s.revDetalle)s.det.replaceChildren(E('p',e.message,'mensaje error'));}
}
async function cargarLista(s,pagina=1,seleccion=null){
    if(!vigente(s))return;
    const rev=++s.revLista;++s.revDetalle;s.det.replaceChildren();s.list.replaceChildren(E('p','Consultando registros PACAL…','muted'));
    try{
        const d=await api.get(RUTA,{...s.ctx,pagina,limite:10},s.control.signal);
        if(!vigente(s)||rev!==s.revLista)return;
        if(d.formato!==FORMATO||d.pagina!==pagina||d.limite!==10||!Array.isArray(d.registros)||!Number.isSafeInteger(d.total))throw Error('Listado PACAL incompatible.');
        s.pagina=pagina;
        const rows=d.registros.map(x=>{const e=validarEnvio(x.envio,s),i=x.informe?validarInforme(x.informe,e,s):null;return [e.datos.ronda,e.datos.muestra,e.datos.fechaEnvio,e.datos.resultadoEnviado.original+' '+e.datos.unidad,e.analisis?date(e.analisis.fechaGuardado):'Sin vínculo',i?.datos.valorAsignado?.original,i?.datos.zProveedor?.original,i?.datos.pivProveedor?.original,i?str(i.datos.clasificacionProveedor):'Pendiente',boton(i?'Ver informe':s.modo==='pacal'?'Registrar informe':'Ver envío',()=>{if(!s.busy)void ver(s,e._id);})];});
        s.list.replaceChildren(rows.length?tabla(['Ronda','Muestra','Enviado el','Resultado enviado','Análisis','Asignado','Z oficial','PIV oficial','Clasificación','Acción'],rows):E('p','No hay envíos PACAL archivados para este analito.','red-vacio'));
        const nav=E('div',undefined,'red-eta-botones');if(pagina>1)nav.append(boton('Anterior',()=>{if(!s.busy)void cargarLista(s,pagina-1);}));if(pagina*10<d.total)nav.append(boton('Siguiente',()=>{if(!s.busy)void cargarLista(s,pagina+1);}));
        nav.append(E('span',d.total+' envíos registrados','muted'));s.list.append(nav);
        if(seleccion)await ver(s,seleccion);
        else if(s.modo==='historial'&&window.CCEHistorialDetalle&&d.registros.length)await ver(s,d.registros[0].envio._id);
    }catch(e){if(vigente(s)&&rev===s.revLista){s.list.replaceChildren(E('p',e.message,'mensaje error'));}}
}
async function mostrar(cfg,modo){
    limpiar();const root=$(modo==='pacal'?'pacal-nuevo':'pacal-historial');if(!root||!cfg)return;
    const a=cfg.identidadCCI,ctx=Object.fromEntries(CAMPOS.map(k=>[k,a[k]]));if(!CAMPOS.every(k=>oid(ctx[k])))return;
    const s={cfg,ctx,modo,control:new AbortController(),busy:false,incierto:false,m:E('p',undefined,'mensaje'),list:E('div'),det:E('div'),procesos:[],analisis:[],revLista:0,revDetalle:0,revisionAnalisis:0,pagina:1};
    actual=s;s.m.setAttribute('role','status');s.m.id='red-pacal-mensaje';
    const registros=panel(modo==='pacal'?'Envíos y evaluaciones externas PACAL':'Comparativa PACAL por analito');
    registros.append(boton('Actualizar registros',()=>{if(!s.busy)void mostrar(cfg,modo);}),s.list,s.det);
    const form=E('div');root.replaceChildren(s.m,form,registros);
    if(modo==='pacal'){
        form.append(E('p','Consultando procedimientos CCE…','muted'));
        try{
            const d=await api.get('cci/procedimientos',{analitoId:ctx.analitoId,limite:100},s.control.signal);
            if(!vigente(s))return;
            if(!Array.isArray(d.registros)||d.total>d.registros.length||d.registros.some(p=>!oid(p._id)))throw Error('Catálogo de procedimientos incompatible.');
            s.procesos=d.registros.filter(p=>p.activo===true&&p.tipoResultado==='cuantitativo'&&mismaIdentidad(p.identidadCCI,a)&&p.unidadMedida===a.unidadCCI);
            form.replaceChildren(formularioEnvio(s));
        }catch(e){if(vigente(s))form.replaceChildren(E('p',e.message,'mensaje error'));}
    }
    if(vigente(s))await cargarLista(s);
}
window.CCEPacal=Object.freeze({mostrar,limpiar,ocupado:()=>actual?.busy===true});
})();
