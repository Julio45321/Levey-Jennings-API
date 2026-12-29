(() => {
'use strict';
const api=window.CCEApi,$=id=>document.getElementById('red-'+id),FORMATO='CCE-ANALISIS-METODO-1',ruta='analisis-preventivos';
const E=(tag,t,cl)=>{const n=document.createElement(tag);if(t!==undefined)n.textContent=t;if(cl)n.className=cl;return n;};
const num=v=>typeof v==='number'&&Number.isFinite(v)?new Intl.NumberFormat('es-MX',{maximumFractionDigits:4}).format(v):'—';
const val=v=>v==null||v===''?'—':String(v);
const oid=v=>typeof v==='string'&&/^[a-f0-9]{24}$/.test(v);
const fmt=v=>Number.isFinite(Date.parse(v))?new Date(v).toLocaleString('es-MX',{timeZone:'America/Mexico_City'}):'—';
const boton=(t,fn)=>{const b=E('button',t,'secundario compacto');b.type='button';b.addEventListener('click',fn);return b;};
function tabla(cols,rows){const z=E('div',undefined,'tabla-scroll'),t=E('table'),h=E('thead'),r=E('tr'),b=E('tbody');for(const x of cols)r.append(E('th',x));h.append(r);for(const row of rows){const tr=E('tr');for(const x of row)tr.append(E('td',val(x)));b.append(tr);}t.append(h,b);z.append(t);return z;}
function validar(d,ctx){
    const a=d?.procedimiento?.identidadCCI;
    if(!oid(d?._id)||d.autorizaUsoClinico!==false||d.clasificacion!=='analisis_preparatorio_no_vinculado'||!a||
        ['ubicacionId','departamentoId','equipoId','analitoId'].some(k=>a[k]!==ctx[k])||!Array.isArray(d.niveles)||!d.niveles.length||d.niveles.length>3||
        !Array.isArray(d.niveles[0]?.motivos)||!Number.isFinite(Date.parse(d.fechaGuardado))||!d.eta||!d.periodo)throw Error('Análisis archivado incompatible.');
    return d;
}
async function guardar(body,ctx,signal){
    const d=await api.solicitar('/api/cce/v2/'+ruta,{method:'POST',body,signal});
    validar(d,ctx);
    if(d.procedimiento._id!==body.procedimientoId||d.eta._id!==body.especificacionId||typeof d.reutilizado!=='boolean')throw Error('Respuesta de guardado no verificada.');
    return d;
}
let current=null,revision=null;
function limpiar(){
    revision?.abort();revision=null;current=null;
    $('analisis-historial')?.replaceChildren(E('p','Selecciona el analito para consultar los análisis archivados.','red-vacio'));
}
function op(){revision?.abort();const c=new AbortController();revision=c;return {signal:c.signal,actual:()=>revision===c&&!c.signal.aborted};}
function tarjetas(rows,ctx,parent){
    const det=E('div',undefined,'hist-seleccion-detalle');
    let elegido=null;
    const botones=[];
    async function abrir(d){
        const o=op();elegido=d._id;
        for(const [id,b] of botones){b.disabled=id===elegido;b.setAttribute?.('aria-pressed',String(id===elegido));}
        det.replaceChildren(E('p','Consultando análisis completo archivado…','muted'));
        try{
            // Los datos y el gráfico de este detalle proceden exclusivamente de la instantánea inmutable.
            if(window.CCEHistorialDetalle){
                const res=await window.CCEHistorialDetalle.recuperar(d,ctx,o.signal);
                if(!o.actual()||current!==ctx)return;
                det.replaceChildren(window.CCEHistorialDetalle.render(res));
            }else{
                // Compatibilidad del contrato de lectura para clientes de prueba previos.
                const res=validar(await api.get(ruta+'/'+d._id,{},o.signal),ctx);
                if(!o.actual()||current!==ctx)return;
                if(res._id!==d._id||res.huellaContenido!==d.huellaContenido||res.evidencia?.formato!==FORMATO||!Array.isArray(res.evidencia.niveles))throw Error('Detalle incompatible.');
                det.replaceChildren(E('p','Visor completo no disponible. Actualiza la página para recuperar las gráficas.','mensaje error'),E('p','ETa: '+res.eta.fuente.nombre+' · '+res.eta.fuente.version+' · '+res.eta.fuente.referencia,'muted'),E('p','Justificación del periodo: '+res.evidencia.criterio.justificacion,'muted'));
                for(const n of res.evidencia.niveles){
                    const med=n.evidenciaCCI?.mediciones??[];
                    const h=E('div',undefined,'red-archivo-evidencia');h.append(E('h5',n.nivelControl),E('p','Referencia independiente: '+val(n.referencia?.documento)+' · Material/lote: '+val(n.materialControl?.lote)),E('p','Evidencia: '+med.length+' mediciones · '+val(n.jornadas)+' jornadas','muted'));
                    if(med.length)h.append(tabla(['Fecha','ID medición','Valor','Parámetro (versión)'],med.map(m=>[m.fecha,m.medicionId,num(m.valor),m.parametroId+' · v'+m.parametroVersion])));
                    det.append(h);
                }
            }
        }catch(e){if(o.actual()&&current===ctx){det.replaceChildren(E('p',e.message,'mensaje error'),boton('Reintentar detalle',()=>void abrir(d)));}}
    }
    const lista=E('div',undefined,'hist-lista-analisis');
    for(const d of rows){
        const card=E('article',undefined,'red-archivo-card'),head=E('div',undefined,'red-head');
        const ver=boton(window.CCEHistorialDetalle?'Ver análisis completo':'Ver evidencia',()=>abrir(d));botones.push([d._id,ver]);
        head.append(E('h4',fmt(d.fechaGuardado)+' · '+d.procedimiento.matriz+' · '+d.procedimiento.metodologia),E('span','ETa '+num(d.eta.porcentaje)+' % · v'+d.eta.version,'etiqueta'),ver);
        card.append(head,E('p','Evidencia: '+d.periodo.inicio+' a '+d.periodo.fin+' · Corte previsto: '+d.periodo.fechaProcesamientoPEEC,'muted'),E('p','Nombre del guardado: '+val(d.referenciaEvaluacion)+' · '+(d.declaracionPreInforme?'Usuario declaró no conocer el informe':'Sin declaración previa al informe'),'muted'));
        const table=tabla(['Nivel','Media CCI','CV (%)','Referencia','Sesgo (%)','Sigma','X (%)','Y (%)','ΔEScrit (DE)','Estado'],d.niveles.map(n=>[n.nivelControl,num(n.estadisticos?.media),num(n.estadisticos?.cvPorcentual),num(n.referencia?.valor),num(n.metricas?.sesgo),num(n.metricas?.sigma),num(n.metricas?.x),num(n.metricas?.y),num(n.metricas?.esc),n.metricas?.estado==='estimacion_exploratoria'?'Exploratorio':'Pendiente']));
        card.append(table);lista.append(card);
    }
    parent.append(lista);
    return {abrir,det};
}
async function listar(ctx,pagina=1){
    const p=$('analisis-historial');if(!p)return;
    if(!ctx){limpiar();return;}
    current=ctx;const o=op();p.replaceChildren(E('p','Consultando análisis archivados…','muted'));
    try{
        const d=await api.get(ruta,{...ctx,pagina,limite:10},o.signal);
        if(!o.actual()||current!==ctx)return;
        if(d.formato!==FORMATO||!Array.isArray(d.registros)||!Number.isSafeInteger(d.total)||d.pagina!==pagina||d.limite!==10)throw Error('Historial de análisis incompatible.');
        const rows=d.registros.map(x=>validar(x,ctx));p.replaceChildren();
        if(!rows.length)p.append(E('p','No hay análisis archivados para este analito.','red-vacio'));
        const vista=rows.length?tarjetas(rows,ctx,p):null;
        const nav=E('div',undefined,'red-eta-botones');
        if(pagina>1)nav.append(boton('Anterior',()=>void listar(ctx,pagina-1)));
        if(pagina*10<d.total)nav.append(boton('Siguiente',()=>void listar(ctx,pagina+1)));
        nav.append(E('span',d.total+' análisis archivados','muted'));p.append(nav);if(vista)p.append(vista.det);
        if(vista&&window.CCEHistorialDetalle)await vista.abrir(rows[0]);
    }catch(e){if(o.actual()&&current===ctx)p.replaceChildren(E('p',e.message,'mensaje error'));}
}
window.CCEArchivoPreventivo=Object.freeze({guardar,listar,limpiar});
})();
