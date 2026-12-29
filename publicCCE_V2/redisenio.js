(() => {
'use strict';
const $=id=>document.getElementById('red-'+id),api=window.CCEApi,calc=window.CCEPreventivo.calcular;
const el=(tag,text,cl)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cl)n.className=cl;return n;};
const num=v=>typeof v==='number'&&Number.isFinite(v)?new Intl.NumberFormat('es-MX',{maximumFractionDigits:4}).format(v):'—';
const str=v=>v===null||v===undefined||v===''?'—':String(v);
const qty=(v,u)=>typeof v==='number'&&Number.isFinite(v)?num(v)+(u?' '+u:''):'—';
const oid=x=>typeof x==='string'&&/^[a-f0-9]{24}$/i.test(x);
const validList=d=>{if(!Array.isArray(d?.registros)||d.registros.some(x=>!oid(x._id)))throw Error('Catálogo incompatible.');return d.registros;};
const day=(d=new Date())=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;};
const shift=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const labels={metodo:'Análisis individual del método',datos:'Datos de desempeño analítico',pacal:'Evaluación externa PACAL',historial:'Historial por analito'};
let etaDocumentado=null,guardando=false,registroGuardado=null,guardadoIncierto=false;
let activo=false,tab='metodo',control=null,revision=0,config=null,analitos=[],memoria=new Map(),cargando=false;
function aviso(t='',error=false){$('mensaje').textContent=t;$('mensaje').classList.toggle('error',error);}
function estado(t,cl=''){$('estado').textContent=t;$('estado').className='conexion '+cl;}
function cancelar(){guardando=false;control?.abort();control=null;revision++;cargando=false;setBusy(false);}
function setBusy(v){cargando=v;$('consultar').disabled=v||!config||!$('escala').checked||!$('comparable').checked||!$('justificacion').value.trim();$('recargar').disabled=v;actualizarGuardar();}
function operacion(){cancelar();const n=revision;control=new AbortController();return {signal:control.signal,vigente:()=>activo&&n===revision&&!control?.signal.aborted};}
function fallo(e,o){if(o.vigente()&&e.name!=='AbortError'){aviso(e.message||'No fue posible completar la consulta.',true);estado('Consulta no completada','error');}}
function vacio(parent,t){parent.replaceChildren(el('div',t,'red-vacio'));}
function seleccion(id,xs,placeholder,label=x=>x.nombre){const s=$(id);s.replaceChildren(new Option(placeholder,''));for(const x of xs)s.add(new Option(label(x),x._id));s.disabled=xs.length===0;}
function limpiarDesde(id){limpiarArchivo();window.CCEEtaRedisenio?.limpiar();window.CCEEtaRedisenio?.limpiarTabla();etaDocumentado=null;const a=['lab','dep','equipo','analito'];for(let i=a.indexOf(id);i<a.length;i++)seleccion(a[i],[],'Seleccionar');config=null;analitos=[];$('identidad').textContent='';}
function key(){return config?config.identidadCCI.analitoId+':'+config.identidadCCI.versionConfiguracionCCI:null;}
function info(){const k=key();if(!k)return new Map();if(!memoria.has(k))memoria.set(k,new Map());return memoria.get(k);}
function ficha(n){const m=info();if(!m.has(n))m.set(n,{evidencia:null,eta:etaDocumentado?.porcentaje??null,etaDocumento:etaDocumentado,referencia:null,documentoReferencia:'',confirmada:false});return m.get(n);}
function datosPeriodo(){return {desde:$('desde').value,hasta:$('hasta').value,fechaCorte:$('corte').value,escala:String($('escala').checked),comparabilidad:String($('comparable').checked),justificacion:$('justificacion').value.trim()};}
function resetPeriodo(){limpiarArchivo();memoria.clear();cancelar();aviso();render();setBusy(false);}
async function cargar(tipo,procedimientoId=null,editar=false){
    if(!activo||guardando||window.CCEPacal?.ocupado())return;window.CCEPacal?.limpiar();const o=operacion();aviso();limpiarArchivo();
    const siguiente={lab:'dep',dep:'equipo',equipo:'analito'}[tipo];
    if(tipo==='inicio'){limpiarDesde('lab');memoria.clear();}else if(siguiente){limpiarDesde(siguiente);if(tipo!=='equipo')memoria.clear();}else{window.CCEEtaRedisenio?.limpiar();etaDocumentado=null;config=null;$('identidad').textContent='';}
    render();setBusy(true);
    try{
        if(tipo==='inicio'){
            const d=await api.get('cci/ubicaciones',{},o.signal);if(!o.vigente())return;
            seleccion('lab',validList(d),'Seleccionar laboratorio');estado('CCI de pruebas conectado','ok');
        }else if(tipo==='lab'&&$('lab').value){
            const d=await api.get('cci/departamentos',{ubicacionId:$('lab').value},o.signal);if(!o.vigente())return;seleccion('dep',validList(d),'Seleccionar departamento');
        }else if(tipo==='dep'&&$('dep').value){
            const d=await api.get('cci/equipos',{departamentoId:$('dep').value},o.signal);if(!o.vigente())return;
            seleccion('equipo',validList(d),'Seleccionar equipo',x=>x.nombre+' · '+x.numeroSerie);
        }else if(tipo==='equipo'&&$('equipo').value){
            const d=await api.get('cci/analitos',{equipoId:$('equipo').value},o.signal);if(!o.vigente())return;
            analitos=validList(d);seleccion('analito',analitos,'Seleccionar analito');
        }else if(tipo==='analito'&&$('analito').value){
            const id=$('analito').value,d=await api.get('cci/analitos/'+id+'/configuracion',{},o.signal);if(!o.vigente())return;
            const a=d.identidadCCI;
            if(!a||a.analitoId!==id||a.ubicacionId!==$('lab').value||a.departamentoId!==$('dep').value||a.equipoId!==$('equipo').value||
                !Number.isSafeInteger(a.versionConfiguracionCCI)||!Array.isArray(d.nivelesControl)||!d.nivelesControl.length||d.nivelesControl.length>3||
                d.nivelesControl.some(n=>!['Nivel 1','Nivel 2','Nivel 3'].includes(n.nivelControl))||new Set(d.nivelesControl.map(n=>n.nivelControl)).size!==d.nivelesControl.length)throw Error('Identidad o niveles CCI incompatibles.');
            config=d;for(const n of d.nivelesControl){const f=ficha(n.nivelControl);f.eta=null;f.etaDocumento=null;} $('identidad').textContent=[a.metodoCCI||'Método no indicado',a.unidadCCI,'Serie '+a.numeroSerie,'Configuración v'+a.versionConfiguracionCCI].join(' · ');
            for(const k of memoria.keys())if(k.startsWith(id+':')&&k!==key())memoria.delete(k);
            window.CCEEtaRedisenio?.cargar(d,eta=>{
                if(!activo||config!==d)return;
                etaDocumentado=eta;
                for(const n of config.nivelesControl){const f=ficha(n.nivelControl);if(eta&&f.ultimoProcedimiento&&f.ultimoProcedimiento!==eta.procedimientoId){f.referencia=null;f.documentoReferencia='';f.confirmada=false;}if(eta)f.ultimoProcedimiento=eta.procedimientoId;f.eta=eta?.porcentaje??null;f.etaDocumento=eta;}
                invalidarConfirmacion();renderNiveles();renderGraficas();renderDatos();actualizarGuardar();
            },{procedimientoId,editar,irDatos:()=>{if(guardando||window.CCEPacal?.ocupado())return;tab='datos';mostrarTab();refrescarEta();},actualizado:refrescarEta});
        }
        if(o.vigente()){render();estado('CCI de pruebas conectado','ok');if(tab==='datos'&&tipo!=='analito')refrescarEta();if(tab!=='historial')refrescarPacal();}
    }catch(e){fallo(e,o);}finally{if(o.vigente()){setBusy(false);if(tab==='historial'){refrescarArchivo();refrescarPacal();}}}
}
function metrica(f){const s=f.evidencia?.estadisticos;return calc({media:s?.media,cv:s?.cvPorcentual,referencia:f.referencia,eta:f.eta,confirmada:f.confirmada});}
function medida(t,v){const e=el('div',undefined,'red-medida');e.append(el('span',t),el('strong',v));return e;}
function razones(e){if(!e)return 'Pendiente de consultar CCI.';if(e.estado==='disponible')return 'Evidencia CCI disponible · '+e.estadisticos.n+' mediciones / '+e.jornadas+' jornadas.';return (e.motivos?.length?e.motivos.map(m=>m.replaceAll('_',' ')).join(' · '):'Sin evidencia suficiente.');}
function renderNiveles(){
    const p=$('niveles');p.replaceChildren();
    if($('eta-distintivo'))$('eta-distintivo').textContent=etaDocumentado?'ETa autorizado v'+etaDocumentado.version+' · '+num(etaDocumentado.porcentaje)+' %':'ETa pendiente';
    if(!config){vacio(p,'Selecciona laboratorio, departamento, equipo y analito.');return;}
    for(const [i,n] of config.nivelesControl.entries()){
        const f=ficha(n.nivelControl),e=f.evidencia,s=e?.estadisticos,ref=e?.referenciaControl;
        const a=el('article',undefined,'red-nivel'),h=el('div',undefined,'red-nivel-cab'),b=el('div',undefined,'red-nivel-contenido');
        h.append(el('span',n.nivelControl+' · '+n.tipoNivel.toUpperCase()),el('span',e?.estado==='disponible'?'Disponible':'Pendiente'));
        const m=el('div',undefined,'red-medidas');m.append(medida('Media observada (CCI)',qty(s?.media,config.identidadCCI.unidadCCI)),medida('CV observado (CCI)',qty(s?.cvPorcentual,'%')),medida('Objetivo DIANA',qty(ref?.valor,config.identidadCCI.unidadCCI)),medida('Lote control',str(ref?.lote)));
        const r=el('label',undefined,'red-campo'),ri=el('input');ri.type='number';ri.min='0.000001';ri.step='any';ri.placeholder='Valor asignado independiente';ri.value=f.referencia??'';ri.disabled=!s||guardando;r.append(el('span','Referencia independiente ('+config.identidadCCI.unidadCCI+')'),ri);
        const dl=el('label',undefined,'red-campo'),di=el('input');di.type='text';di.maxLength=500;di.value=f.documentoReferencia??'';di.disabled=!s||guardando;di.placeholder='Certificado, informe o documento independiente';dl.append(el('span','Documento de referencia'),di);
        const c=el('label',undefined,'red-confirmar'),ci=el('input');ci.type='checkbox';ci.checked=f.confirmada;ci.disabled=!s||!(f.referencia>0)||!f.documentoReferencia?.trim()||guardando;c.title='La referencia debe ser independiente, trazable y comparable con este material y nivel.';c.append(ci,el('span','Confirmo el valor asignado'));
        const metricas=el('div',undefined,'red-metricas');
        const update=()=>{const x=metrica(f);metricas.replaceChildren(medida('Sesgo estimado',qty(x.sesgo,'%')),medida('Sigma',num(x.sigma)),medida('ΔEScrit (DE)',num(x.esc)));renderGraficas();renderDatos();actualizarGuardar();};
        ri.addEventListener('input',()=>{f.referencia=ri.value!==''&&ri.validity.valid?ri.valueAsNumber:null;f.confirmada=false;ci.checked=false;ci.disabled=!s||!(f.referencia>0)||!f.documentoReferencia?.trim()||guardando;invalidarConfirmacion();update();});
        di.addEventListener('input',()=>{f.documentoReferencia=di.value.trim();f.confirmada=false;ci.checked=false;ci.disabled=!s||!(f.referencia>0)||!f.documentoReferencia||guardando;invalidarConfirmacion();update();});
        ci.addEventListener('change',()=>{f.confirmada=ci.checked;invalidarConfirmacion();update();});
        b.append(m,el('p',razones(e),'red-motivos'),r,dl,c,metricas);a.append(h,b);p.append(a);update();
    }
}
async function consultar(){
    if(!activo||!config||cargando||guardando||$('consultar').disabled)return;
    const o=operacion(),d=datosPeriodo(),a=config.identidadCCI,ns=config.nivelesControl.map(n=>n.nivelControl);
    if(!d.desde||!d.hasta||!d.fechaCorte||d.desde>d.hasta||d.hasta>=d.fechaCorte||!d.justificacion){aviso('Verifica el periodo y la justificación.',true);return;}
    invalidarConfirmacion();guardadoIncierto=false;setBusy(true);aviso('Consultando evidencia CCI por nivel…');
    // Invalidar toda evidencia anterior antes de iniciar una nueva lectura.
    for(const n of ns){const f=ficha(n);f.evidencia=null;f.referencia=null;f.documentoReferencia='';f.confirmada=false;}render();
    try{
        await window.CCEEtaRedisenio?.revalidar?.();if(!o.vigente())return;
        for(const n of ns){
            const r=await api.get('cci/analitos/'+a.analitoId+'/preventivo',{...d,nivelControl:n},o.signal);
            if(!o.vigente())return;
            if(r.formato!=='CCE-PREVENTIVO-1'||!(/^[a-f0-9]{64}$/.test(r.huellaEvidencia))||r.origen!=='cci_v2_integracion_test'||r.soloLectura!==true||r.autorizaUsoClinico!==false||
                r.nivelControl!==n||JSON.stringify(r.identidadCCI)!==JSON.stringify(a)||r.periodo?.inicio!==d.desde||r.periodo?.fin!==d.hasta||
                r.periodo?.fechaProcesamientoPEEC!==d.fechaCorte||!['pendiente','disponible'].includes(r.estado)||
                (r.estado==='disponible'&&(!r.estadisticos||!(r.estadisticos.cvPorcentual>0)||!Number.isFinite(r.estadisticos.media))))throw Error('Evidencia CCI incompatible.');
            ficha(n).evidencia=r;render();
        }
        aviso('Consulta finalizada. Los niveles sin evidencia suficiente permanecen pendientes.');estado('CCI de pruebas conectado','ok');
    }catch(e){if(o.vigente()){for(const n of ns){const f=ficha(n);f.evidencia=null;f.referencia=null;f.documentoReferencia='';f.confirmada=false;}render();}fallo(e,o);}
    finally{if(o.vigente())setBusy(false);}
}
function renderGraficas(){
    const p=$('plano'),b=$('barras');
    if(!config)window.CCECartasOPSpecs?.olvidar(p);
    const xs=config?config.nivelesControl.map(n=>({nombre:n.nivelControl,...metrica(ficha(n.nivelControl))})).filter(x=>x.estado==='estimacion_exploratoria'):[];
    if(window.CCECartasOPSpecs)window.CCECartasOPSpecs.montar(p,xs);
    else vacio(p,'No se cargaron las cartas OPSpecs. Actualiza la página.');
    if(!config){vacio(b,'Sin analito seleccionado.');return;}
    if(!xs.length){vacio(b,'Sin indicadores calculados.');return;}
    const tbl=crearTabla(['Nivel','Sigma','ΔEScrit (DE)','CV / ETa (%)','|Sesgo| / ETa (%)'],xs.map(x=>[x.nombre,num(x.sigma),num(x.esc),num(x.x),num(x.y)]));tbl.querySelector('table').classList.add('red-metricas-tabla');b.replaceChildren(tbl);
}
function crearTabla(cols,rows){const z=el('div',undefined,'tabla-scroll'),t=el('table'),th=el('thead'),tr=el('tr'),body=el('tbody');for(const v of cols)tr.append(el('th',v));th.append(tr);for(const row of rows){const r=el('tr');for(const v of row){const td=el('td');if(v instanceof Node)td.append(v);else td.textContent=str(v);r.append(td);}body.append(r);}t.append(th,body);z.append(t);return z;}
function renderDatos(){
    const p=$('tabla-datos');if(!analitos.length){vacio(p,'Selecciona un laboratorio, departamento y equipo.');return;}
    const rows=[];for(const a of analitos){
        const ns=a.nivelesControl??[],m=memoria.get(a._id+':'+a.versionConfiguracion);
        for(const n of ns.length?ns:[{nivelControl:'—'}]){
            const f=m?.get(n.nivelControl),s=f?.evidencia?.estadisticos,x=f?metrica(f):{};
            const btn=el('button','Analizar','secundario');btn.type='button';btn.addEventListener('click',()=>{$('analito').value=a._id;tab='metodo';mostrarTab();void cargar('analito');});
            rows.push([a.nombre,a.unidadMedida,n.nivelControl,qty(s?.cvPorcentual,'%'),qty(f?.eta,'%'),f?.etaDocumento?'Autorizado v'+f.etaDocumento.version+' · '+f.etaDocumento.matriz:'—',qty(x.sesgo,'%'),num(x.sigma),num(x.esc),x.estado==='estimacion_exploratoria'?'Exploratorio':'Pendiente',btn]);
        }
    }
    p.replaceChildren(crearTabla(['Analito','Unidades','Nivel','CV','ETa','Origen ETa','Sesgo','Sigma','ΔEScrit','Estado','Acciones'],rows));
}
function render(){renderNiveles();renderGraficas();renderDatos();actualizarGuardar();}
function refrescarEta(){
    if(!activo||tab!=='datos')return;
    const ctx={ubicacionId:$('lab').value,departamentoId:$('dep').value,equipoId:$('equipo').value};
    void window.CCEEtaRedisenio?.cargarTabla(analitos,ctx,(id,pid)=>{
        if(!activo||tab!=='datos'||!analitos.some(a=>a._id===id)||$('equipo').value!==ctx.equipoId)return;
        $('analito').value=id;void cargar('analito',pid,true);
    });
}
$('eta-recargar').addEventListener('click',refrescarEta);
function refrescarPacal(){if(activo&&tab==='historial'){const ctx=contextoHistorico();void window.CCEPacal?.mostrar(ctx?{identidadCCI:ctx}:null,tab);}else if(activo&&tab==='pacal')void window.CCEPacal?.mostrar(config,tab);else window.CCEPacal?.limpiar();}
function mostrarTab(){
    $('titulo').textContent=labels[tab];
    for(const a of Object.keys(labels))$(a).hidden=a!==tab;
    for(const b of document.querySelectorAll('[data-tab]')){if(b.dataset.tab===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}
}
for(const b of document.querySelectorAll('[data-tab]'))b.addEventListener('click',()=>{
    if(guardando||window.CCEPacal?.ocupado())return;tab=b.dataset.tab;mostrarTab();refrescarPacal();if(tab==='historial')refrescarArchivo();else window.CCEArchivoPreventivo?.limpiar();if(tab==='datos')refrescarEta();else window.CCEEtaRedisenio?.limpiarTabla();if(tab==='metodo'&&config)void window.CCEEtaRedisenio?.revalidar?.();
});
for(const id of ['lab','dep','equipo','analito'])$(id).addEventListener('change',()=>void cargar(id));
for(const id of ['desde','hasta','corte','escala','comparable','justificacion'])$(id).addEventListener('change',resetPeriodo);
$('justificacion').addEventListener('input',()=>{if(memoria.size)resetPeriodo();else setBusy(cargando);});
$('consultar').addEventListener('click',()=>void consultar());
$('recargar').addEventListener('click',()=>void cargar('inicio'));
function contextoArchivo(){const a=config?.identidadCCI;return a?Object.fromEntries(['ubicacionId','departamentoId','equipoId','analitoId'].map(k=>[k,a[k]])):null;}
function invalidarConfirmacion(){
    registroGuardado=null;
    if($('analisis-confirmar'))$('analisis-confirmar').checked=false;
}
function limpiarArchivo(){
    registroGuardado=null;guardadoIncierto=false;window.CCEArchivoPreventivo?.limpiar();
    for(const id of ['analisis-nombre'])if($(id))$(id).value='';
    if($('analisis-confirmar'))$('analisis-confirmar').checked=false;
}
function contextoHistorico(){const c={ubicacionId:$('lab').value,departamentoId:$('dep').value,equipoId:$('equipo').value,analitoId:$('analito').value};return Object.values(c).every(oid)?c:null;}
function refrescarArchivo(){if(activo&&tab==='historial')void window.CCEArchivoPreventivo?.listar(contextoHistorico());}
// El nombre usa el campo compatible existente; la confirmación NO equivale a desconocer un informe.
function nombreGuardado(){
    const n=$('analisis-nombre').value.trim();
    return n.length>0&&n.length<=120&&!/[\u0000-\u001f\u007f]/.test(n)?n:null;
}
function candidato(){
    if(!config||!etaDocumentado||!oid(etaDocumentado.especificacionId)||!oid(etaDocumentado.procedimientoId))return null;
    const d=datosPeriodo(),ns=[];
    for(const n of config.nivelesControl){
        const f=ficha(n.nivelControl),e=f.evidencia;
        if(!e||!(/^[a-f0-9]{64}$/.test(e.huellaEvidencia))||e.periodo?.inicio!==d.desde||e.periodo?.fin!==d.hasta||e.periodo?.fechaProcesamientoPEEC!==d.fechaCorte)return null;
        const completa=f.confirmada===true&&f.referencia>0&&f.documentoReferencia?.trim()&&metrica(f).estado==='estimacion_exploratoria';
        ns.push({nivelControl:n.nivelControl,huellaEvidencia:e.huellaEvidencia,referencia:completa?{valor:f.referencia,documento:f.documentoReferencia.trim(),confirmada:true}:null});
    }
    if(!ns.some(n=>n.referencia!==null))return null;
    return {procedimientoId:etaDocumentado.procedimientoId,procedimientoVersion:etaDocumentado.procedimientoVersion,especificacionId:etaDocumentado.especificacionId,especificacionVersion:etaDocumentado.version,
        periodo:d,niveles:ns,referenciaEvaluacion:nombreGuardado(),declaracionPreInforme:false,confirmar:$('analisis-confirmar').checked===true};
}
function actualizarGuardar(){
    const b=$('analisis-guardar'),m=$('analisis-estado');if(!b||!m)return;
    const c=candidato(),listo=$('analisis-listo');b.disabled=guardando||cargando||!activo||!c||!c.referenciaEvaluacion||!c.confirmar||Boolean(registroGuardado)||guardadoIncierto;
    if(listo)listo.hidden=b.disabled;
    for(const k of ['analisis-nombre','analisis-confirmar','lab','dep','equipo','analito','desde','hasta','corte','escala','comparable','justificacion'])if($(k)){
        if(guardando){if(!$(k).disabled){$(k).disabled=true;$(k).dataset.bloqueoArchivo='1';}}
        else if($(k).dataset.bloqueoArchivo==='1'){$(k).disabled=false;delete $(k).dataset.bloqueoArchivo;}
    }
    if($('eta-resumen'))$('eta-resumen').inert=guardando;
    if(guardadoIncierto&&!guardando)m.textContent='Guardado no verificado. Consulta Historial y vuelve a consultar CCI antes de reintentar.';
    else if(guardando)m.textContent='Verificando evidencia y guardando análisis…';
    else if(registroGuardado)m.textContent=registroGuardado;
    else m.textContent=c?c.niveles.filter(n=>n.referencia!==null).length+' de '+c.niveles.length+' niveles listos para archivar.'+(!c.referenciaEvaluacion?' Escribe el nombre del guardado.':!c.confirmar?' Confirma el guardado.':''):'Consulta CCI y documenta una referencia independiente para al menos un nivel.';
}
async function guardarAnalisis(){
    if(guardando||cargando||$('analisis-guardar').disabled)return;
    const body=candidato(),ctx=contextoArchivo();if(!body||!body.referenciaEvaluacion||body.confirmar!==true||!ctx)return;
    const completos=body.niveles.filter(n=>n.referencia!==null).length;
    if(!window.confirm('¿Guardar el análisis exploratorio de '+config.identidadCCI.analito+'? '+completos+' de '+body.niveles.length+' niveles completos; los demás quedarán pendientes. No constituye un resultado PACAL.'))return;
    const o=operacion();guardando=true;setBusy(true);renderNiveles();
    try {
        const d=await window.CCEArchivoPreventivo.guardar(body,ctx,o.signal);if(!o.vigente())return;
        registroGuardado=(d.reutilizado?'El análisis ya estaba archivado.':'Análisis guardado correctamente.')+' Consulta Historial.';
        aviso(registroGuardado);
    }catch(e){
        if(o.vigente()){guardadoIncierto=true;registroGuardado='Guardado no verificado: '+e.message+' Consulta Historial y vuelve a consultar CCI antes de reintentar.';aviso(registroGuardado,true);}
    }finally{if(o.vigente()){guardando=false;$('analisis-confirmar').checked=false;setBusy(false);renderNiveles();actualizarGuardar();}}
}
$('analisis-guardar').addEventListener('click',()=>void guardarAnalisis());
$('analisis-recargar').addEventListener('click',refrescarArchivo);
$('analisis-nombre').addEventListener('input',()=>{invalidarConfirmacion();actualizarGuardar();});
$('analisis-confirmar').addEventListener('change',()=>{actualizarGuardar();});

function bloquear(){activo=false;window.CCEPacal?.limpiar();cancelar();memoria.clear();limpiarDesde('lab');aviso();estado('CCI no consultado');for(const id of ['escala','comparable'])$(id).checked=false;$('justificacion').value='';render();setBusy(false);}
function iniciar(){bloquear();activo=true;tab='metodo';mostrarTab();const hoy=day();$('desde').value=shift(hoy,-45);$('hasta').value=shift(hoy,-1);$('corte').value=hoy;void cargar('inicio');}
window.CCEApp=Object.freeze({iniciar,bloquear});
})();
