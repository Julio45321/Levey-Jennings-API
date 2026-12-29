(() => {
'use strict';
const api=window.CCEApi, $=id=>document.getElementById('red-'+id);
const E=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const oid=v=>typeof v==='string'&&/^[a-f0-9]{24}$/i.test(v);
const positivo=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const claves=['ubicacionId','departamentoId','equipoId','analitoId','versionConfiguracionCCI','numeroSerie','metodoCCI','unidadCCI'];
const fuentes=[['resultados_clinicos','Resultados clínicos'],['variacion_biologica','Variación biológica'],['estado_del_arte','Estado del arte'],['normativa','Normativa'],['criterio_externo_adoptado','Criterio externo adoptado'],['fabricante','Fabricante'],['otra','Otra fuente documentada']];
const nombresEstado={propuesta:'Propuesta',autorizada:'Vigente',sustituida:'Sustituida',retirada:'Retirada',descartada:'Descartada'};
const igual=(a,b)=>claves.every(k=>String(a?.[k]??'')===String(b?.[k]??''));
const texto=(v,max)=>typeof v==='string'&&v.trim()&&v.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const compatible=(p,a)=>oid(p?._id)&&p.activo===true&&p.tipoResultado==='cuantitativo'&&p.unidadMedida===a.unidadCCI&&Number.isSafeInteger(p.version)&&p.version>0&&igual(p.identidadCCI,a)&&texto(p.matriz,150)&&texto(p.metodologia,200);
const valor=e=>{
    if(!Array.isArray(e?.tramos)||e.tramos.length!==1)return null;
    const t=e.tramos[0];return t.tipo==='porcentual'&&t.minimoIncluido==null&&t.maximoExcluido==null&&t.valorAbsoluto==null&&t.seleccion==null&&positivo(t.porcentaje)?t.porcentaje:null;
};
const pct=e=>valor(e)===null?(e?'Por tramos / absoluto':'—'):new Intl.NumberFormat('es-MX',{maximumFractionDigits:6}).format(valor(e))+' %';
function valida(e,p){
    if(!oid(e?._id)||e.procedimientoId!==p._id||e.procedimientoVersion!==p.version||e.unidadMedida!==p.unidadMedida||!Object.hasOwn(nombresEstado,e.estado)||
        !Number.isSafeInteger(e.version)||e.version<1||!Array.isArray(e.tramos)||!e.tramos.length||
        !fuentes.some(f=>f[0]===e.fuente?.tipo)||!texto(e.fuente.nombre,200)||!texto(e.fuente.version,150)||!texto(e.fuente.referencia,1000))
        throw Error('Especificación ETa incompatible.');
    if(['autorizada','sustituida','retirada'].includes(e.estado)&&(!texto(e.autorizadoPor,128)||!texto(e.motivoAutorizacion,1000)||!Number.isFinite(Date.parse(e.fechaInicioVigencia))))
        throw Error('ETa sin autorización verificable.');
    return e;
}
function lista(d){
    if(!Array.isArray(d?.registros)||!Number.isSafeInteger(d.total)||d.total!==d.registros.length||d.registros.some(x=>!oid(x?._id)))
        throw Error('Listado incompleto. Solicita al administrador revisar el catálogo.');
    return d.registros;
}
async function procedimientos(a,signal){
    const d=await api.get('cci/procedimientos',{analitoId:a.analitoId,incluirInactivos:'false',limite:100},signal);
    return lista(d).filter(p=>compatible(p,a));
}
async function estado(p,signal){
    const c=await api.get('cci/procedimientos/'+p._id+'/compatibilidad',{},signal);
    if(c?.compatible!==true)throw Error('La configuración CCI cambió. Actualiza catálogos.');
    const h=lista(await api.get('especificaciones-eta',{procedimientoId:p._id,limite:100},signal)).map(e=>valida(e,p)).sort((a,b)=>b.version-a.version);
    if(new Set(h.map(e=>e.version)).size!==h.length||h.filter(e=>e.estado==='autorizada').length>1||h.filter(e=>e.estado==='propuesta').length>1)throw Error('Historial ETa incompatible.');
    let v=null;try{v=valida(await api.get('especificaciones-eta/vigente/'+p._id,{},signal),p);}catch(e){if(e.status!==404)throw e;}
    const registrada=h.find(e=>e.estado==='autorizada');
    if(v?.estado&&v.estado!=='autorizada'||(v?._id??null)!==(registrada?._id??null)||
       v&&(v.version!==registrada.version||JSON.stringify(v.tramos)!==JSON.stringify(registrada.tramos)||JSON.stringify(v.fuente)!==JSON.stringify(registrada.fuente)))throw Error('Cambió la versión vigente. Consulta nuevamente.');
    return {p,h,v,propuesta:h.find(e=>e.estado==='propuesta')??null};
}
function documento(s){const v=s?.v,p=s?.p;if(valor(v)===null)return null;return {porcentaje:valor(v),version:v.version,especificacionId:v._id,procedimientoId:p._id,procedimientoVersion:p.version,matriz:p.matriz,metodologia:p.metodologia,fuente:v.fuente.nombre,fuenteVersion:v.fuente.version,referencia:v.fuente.referencia};}
function boton(t,fn,cls='secundario'){const b=E('button',t,cls);b.type='button';b.addEventListener('click',fn);return b;}
function campo(t,type='text',max){const l=E('label',undefined,'red-campo'),i=E(type==='select'?'select':'input');if(type!=='select')i.type=type;if(max)i.maxLength=max;l.append(E('span',t),i);return {l,i};}
function tabla(cols,rows){const z=E('div',undefined,'tabla-scroll'),t=E('table'),head=E('thead'),body=E('tbody'),tr=E('tr');cols.forEach(c=>tr.append(E('th',c)));head.append(tr);for(const row of rows){const r=E('tr');for(const x of row){const c=E('td');if(typeof x==='string')c.textContent=x;else c.append(x);r.append(c);}body.append(r);}t.append(head,body);z.append(t);return z;}
let selAbort=null,tablaAbort=null,config=null,callback=null,opciones={},ps=[],s=null,ocupado=false,editando=false,bloqueado=false,mensaje='';
function cancelarSeleccion(){selAbort?.abort();selAbort=null;}
function limpiar(){cancelarSeleccion();config=null;callback=null;opciones={};ps=[];s=null;ocupado=false;editando=false;bloqueado=false;mensaje='';render();}
function limpiarTabla(){tablaAbort?.abort();tablaAbort=null;$('eta-tabla')?.replaceChildren(E('p','Selecciona laboratorio, departamento y equipo.','red-vacio'));}
function nuevaOp(){cancelarSeleccion();const c=new AbortController();selAbort=c;return {signal:c.signal,actual:()=>selAbort===c&&!c.signal.aborted&&config!==null};}
function avisar(t,err=false){mensaje=t;bloqueado=err;render();}
function notificar(x){callback?.(x);}
async function cargar(c,cb,opts={}){
    limpiar();if(!c?.identidadCCI||!oid(c.identidadCCI.analitoId))return;
    config=c;callback=cb;opciones=opts;await consultar(opts.procedimientoId,opts.editar);
}
async function consultar(id,abrir=false){
    if(!config||ocupado)return;
    const o=nuevaOp(),a=config.identidadCCI;ocupado=true;editando=false;bloqueado=false;s=null;ps=[];notificar(null);avisar('Consultando ETa…');
    try {
        const xs=await procedimientos(a,o.signal);if(!o.actual())return;
        ps=xs;ocupado=false;
        if(id&&!xs.some(p=>p._id===id)){avisar('El procedimiento seleccionado ya no está disponible.',true);return;}
        if(id||xs.length===1){await elegir(id||xs[0]._id,abrir);return;}
        editando=abrir&&!xs.length;avisar(xs.length?'Selecciona la matriz y el método.':'Sin procedimiento compatible. Configúralo en Datos.');
    }catch(e){if(o.actual()){ocupado=false;avisar(e.message,true);}}
}
async function elegir(id,abrir=false){
    if(!config||ocupado)return;
    const p=ps.find(x=>x._id===id),o=nuevaOp();s=null;ocupado=true;editando=false;notificar(null);avisar('Verificando versión vigente…');
    try {
        if(!p){ocupado=false;avisar('Selecciona un procedimiento.');return;}
        const x=await estado(p,o.signal);if(!o.actual())return;
        s=x;ocupado=false;editando=abrir;
        notificar(documento(s));
        avisar(s.v?(valor(s.v)===null?'ETa complejo: no se convierte automáticamente.':'ETa vigente recuperado automáticamente.'):'ETa sin configurar.');
    }catch(e){if(o.actual()){ocupado=false;avisar(e.message,true);}}
}
async function mutar(r,b,verificar,despues){
    if(!config||ocupado||bloqueado)return;
    const original=config,o=nuevaOp();ocupado=true;editando=false;notificar(null);avisar('Guardando en CCE de pruebas…');
    try {
        const d=await api.solicitar('/api/cce/v2/'+r,{method:'POST',body:b,signal:o.signal});
        if(!o.actual())return;verificar(d);ocupado=false;
        await despues(d);if(config===original&&callback&&!bloqueado)opciones.actualizado?.();
    }catch(e){if(o.actual()){ocupado=false;notificar(null);avisar('Operación no verificada. Consulta de nuevo antes de guardar: '+e.message,true);}}
}
function selector(fn){
    const f=campo('Procedimiento (matriz / método)','select');f.i.add(new Option('Seleccionar',''));ps.forEach(p=>f.i.add(new Option(p.matriz+' · '+p.metodologia+' · v'+p.version,p._id)));
    f.i.value=s?.p._id??'';f.i.disabled=ocupado||bloqueado;f.i.addEventListener('change',()=>fn(f.i.value));return f.l;
}
function render(){
    const a=$('eta-resumen'),ed=$('eta-contenido'),h=$('eta-historial');if(!a||!ed||!h)return;
    a.replaceChildren();ed.replaceChildren();h.replaceChildren();
    if(!config){a.append(E('p','Selecciona el analito.','muted'));ed.append(E('p','Selecciona Configurar o Editar en la tabla.','muted'));h.append(E('p','Selecciona un analito y procedimiento.','muted'));return;}
    if(ps.length>1){a.append(selector(id=>void elegir(id)));ed.append(selector(id=>void elegir(id,true)));}
    const v=s?.v,doc=documento(s);
    if(s){const grid=E('div',undefined,'red-eta-lectura');grid.append(E('strong',pct(v)),E('span',v?'Versión '+v.version+' · '+v.fuente.nombre+' · '+v.fuente.version:'Sin ETa autorizado'),E('span',s.p.matriz+' · '+s.p.metodologia));a.append(grid);}
    a.append(E('p',mensaje,bloqueado?'mensaje error':'muted'));
    const botones=E('div',undefined,'red-eta-botones');
    const refrescar=boton('Consultar nuevamente',()=>void consultar(s?.p._id));refrescar.disabled=ocupado;botones.append(refrescar);
    const ir=boton('Administrar en Datos',()=>opciones.irDatos?.(),'secundario');botones.append(ir);a.append(botones);
    const m=E('p',mensaje,bloqueado?'mensaje error':'mensaje');ed.append(m);
    if(s){h.append(E('h4',config.identidadCCI.analito+' · '+s.p.matriz+' · '+s.p.metodologia));
        if(s.h.length)h.append(tabla(['Versión','ETa','Fuente','Referencia','Estado','Inicio de vigencia'],s.h.map(x=>['v'+x.version,pct(x),x.fuente.nombre+' · '+x.fuente.version,x.fuente.referencia,nombresEstado[x.estado],x.fechaInicioVigencia?new Date(x.fechaInicioVigencia).toLocaleDateString('es-MX'):'—'])));
        else h.append(E('p','No hay versiones registradas.','muted'));
    }else h.append(E('p','Selecciona el procedimiento.','muted'));
    if(ocupado)return;
    if(bloqueado){ed.append(boton('Consultar nuevamente',()=>void consultar(s?.p._id)));return;}
    if(!s){
        if(ps.length)return;
        const f=E('div',undefined,'red-eta-form'),mat=campo('Matriz','text',150),met=campo('Método analítico','text',200);
        met.i.value=config.identidadCCI.metodoCCI??'';met.i.disabled=Boolean(config.identidadCCI.metodoCCI);
        f.append(mat.l,met.l,boton('Registrar procedimiento',()=>{
            if(!texto(mat.i.value,150)||!texto(met.i.value,200)){m.textContent='Indica matriz y método.';return;}
            if(!window.confirm('¿Registrar el procedimiento cuantitativo en CCE de pruebas?'))return;
            const a=config.identidadCCI;
            void mutar('cci/procedimientos',{analitoId:a.analitoId,matriz:mat.i.value.trim(),tipoResultado:'cuantitativo',metodologia:met.i.value.trim()},d=>{if(!compatible(d,a))throw Error('Procedimiento incompatible.');},d=>consultar(d._id,true));
        },'primario'));ed.append(f);return;
    }
    ed.append(E('h4',config.identidadCCI.analito+' · '+s.p.matriz+' · '+s.p.metodologia));
    if(s.propuesta||v&&!doc){ed.append(E('p',s.propuesta?'Existe una propuesta pendiente. Resuélvela en la configuración anterior.':'El ETa vigente no es un porcentaje uniforme. Utiliza la configuración anterior.','muted'));return;}
    if(!editando){ed.append(E('p',v?'ETa vigente: '+pct(v)+' · v'+v.version:'Sin ETa autorizado.','muted'),boton(v?'Editar ETa':'Configurar ETa',()=>{editando=true;render();},'primario'));return;}
    const f=E('div',undefined,'red-eta-form'),eta=campo('ETa (%)','number'),tipo=campo('Tipo de fuente','select'),nombre=campo('Fuente','text',200),version=campo('Versión / año','text',150),ref=campo('Referencia verificable','text',1000),mot=campo('Motivo y aplicabilidad','text',1000);
    eta.i.min='0';eta.i.step='any';eta.i.value=valor(v)??'';tipo.i.add(new Option('Seleccionar fuente',''));fuentes.forEach(x=>tipo.i.add(new Option(x[1],x[0])));tipo.i.value=v?.fuente.tipo??'';
    nombre.i.value=v?.fuente.nombre??'';version.i.value=v?.fuente.version??'';ref.i.value=v?.fuente.referencia??'';
    const check=E('label',undefined,'red-confirmar red-eta-confirmacion'),ci=E('input');ci.type='checkbox';check.append(ci,E('span','Confirmo la fuente, la aplicación del ETa porcentual a los niveles del método y el guardado de una nueva versión autorizada.'));
    const guardar=boton('Guardar ETa',()=>{
        const n=eta.i.valueAsNumber;
        if(!positivo(n)||!eta.i.validity.valid||!fuentes.some(x=>x[0]===tipo.i.value)||!texto(nombre.i.value,200)||!texto(version.i.value,150)||!texto(ref.i.value,1000)||!texto(mot.i.value,1000)||!ci.checked){
            m.textContent='Completa el porcentaje positivo, fuente, referencia, motivo y confirmación.';m.className='mensaje error';return;
        }
        if(!window.confirm('¿Guardar y autorizar ETa '+n+' % para '+config.identidadCCI.analito+' ('+s.p.matriz+')? '+(v?'La versión anterior quedará en el historial.':'')))return;
        const original=config,p=s.p,b={procedimientoId:p._id,procedimientoVersion:p.version,vigenteId:v?._id??null,ultimaId:s.h[0]?._id??null,porcentaje:n,fuente:{tipo:tipo.i.value,nombre:nombre.i.value.trim(),version:version.i.value.trim(),referencia:ref.i.value.trim()},motivo:mot.i.value.trim(),confirmar:true};
        const nuevaVersion=(s.h[0]?.version??0)+1;
        void mutar('especificaciones-eta/version-simple',b,d=>{valida(d,p);if(d.estado!=='autorizada'||valor(d)!==n||d.version!==nuevaVersion)throw Error('Versión guardada no verificable.');},async d=>{await elegir(p._id);if(config===original&&!bloqueado&&s?.v?._id!==d._id){notificar(null);avisar('El ETa cambió durante la verificación. Consulta nuevamente.',true);}});
    },'primario');
    f.append(eta.l,tipo.l,nombre.l,version.l,ref.l,mot.l,check,guardar,boton('Cancelar',()=>{editando=false;render();}));ed.append(f);
}
async function cargarTabla(analitos,ctx,onEdit){
    limpiarTabla();const root=$('eta-tabla');if(!root||!analitos.length)return;
    const c=new AbortController();tablaAbort=c;const actual=()=>tablaAbort===c&&!c.signal.aborted;
    root.replaceChildren(E('p','Consultando ETa por analito…','muted'));const rows=[];
    for(const a of analitos){
        try {
            const d=await api.get('cci/analitos/'+a._id+'/configuracion',{},c.signal);if(!actual())return;
            const id=d?.identidadCCI;if(!id||id.analitoId!==a._id||id.ubicacionId!==ctx.ubicacionId||id.departamentoId!==ctx.departamentoId||id.equipoId!==ctx.equipoId||id.versionConfiguracionCCI!==a.versionConfiguracion)throw Error('Identidad incompatible.');
            const pp=await procedimientos(id,c.signal);if(!actual())return;
            if(!pp.length)rows.push([a.nombre,a.unidadMedida,id.metodoCCI||'—','—','—','Sin procedimiento',boton('Configurar',()=>onEdit(a._id,null))]);
            for(const p of pp){
                try{const st=await estado(p,c.signal);if(!actual())return;
                    const v=st.v;rows.push([a.nombre,a.unidadMedida,p.metodologia+' · '+p.matriz,pct(v),v?v.fuente.nombre+' · '+v.fuente.version:'—',st.propuesta?'Propuesta pendiente':v?'v'+v.version:'Sin configurar',boton(st.propuesta||v&&valor(v)===null?'Consultar':v?'Editar':'Configurar',()=>onEdit(a._id,p._id))]);
                }catch(e){if(!actual())return;rows.push([a.nombre,a.unidadMedida,p.metodologia+' · '+p.matriz,'—','—','No verificado',boton('Consultar',()=>onEdit(a._id,p._id))]);}
            }
        }catch(e){if(!actual())return;rows.push([a.nombre,a.unidadMedida,'—','—','—','No verificado',boton('Consultar',()=>onEdit(a._id,null))]);}
        if(actual())root.replaceChildren(tabla(['Analito','Unidades','Método / matriz','ETa','Fuente','Versión / estado','Acción'],rows));
    }
}
async function revalidar(){
    if(ocupado)return; // no accepted value is exposed while a write or lookup is pending.
    const id=s?.p._id;if(id)await elegir(id);else if(config)await consultar();
}
window.CCEEtaRedisenio=Object.freeze({cargar,limpiar,cargarTabla,limpiarTabla,revalidar});
})();
