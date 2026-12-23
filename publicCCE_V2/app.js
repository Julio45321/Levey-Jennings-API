(() => {
'use strict';
const $=id=>document.getElementById(id),{secciones,construirTabla,el}=window.CCEVistas,api=window.CCEApi;
const tabs=[...document.querySelectorAll('[data-seccion]')];
let activo=false,seccion='rondas',tipo=0,pagina=1,estadoRonda='',control=null,controlEstado=null,epoca=0;
function cancelar(){window.CCERondas.cancelarConsulta();window.CCEConfiguracion.cerrar();control?.abort();control=null;epoca++;}
function mensaje(t,error=false){$('vista-mensaje').textContent=t;$('vista-mensaje').classList.toggle('error',error);}
function estadoConexion(id,texto,clase=''){$(id).textContent=texto;$(id).className='conexion'+(clase?' '+clase:'');}
function boton(t,handler,disabled=false){const b=el('button',t,'secundario compacto');b.type='button';b.disabled=disabled;b.addEventListener('click',handler);return b;}
function selector(t,opciones,valor,handler){
    const l=el('label',t),s=el('select');for(const [v,n] of opciones){const o=el('option',n);o.value=v;s.append(o);}
    s.value=valor;s.addEventListener('change',()=>handler(s.value));l.append(s);return l;
}
function filtros(){
    const v=secciones[seccion],f=$('filtros');f.replaceChildren();
    if(seccion!=='archivo'&&v.tablas.length>1)f.append(selector('Tipo de registro',v.tablas.map((t,i)=>[String(i),t.titulo]),String(tipo),z=>{tipo=Number(z);pagina=1;void cargar();}));
    if(v.estadoRonda)f.append(selector('Estado de la ronda',[['','Todos'],['abierta','Abierta'],['cerrada','Cerrada'],['cancelada','Cancelada']],estadoRonda,z=>{estadoRonda=z;pagina=1;void cargar();}));
}
async function cargar(){
    if(!activo)return;
    cancelar();const actual=epoca,c=new AbortController();control=c;
    const v=secciones[seccion],tabla=v.tablas[tipo],cuerpo=$('vista-cuerpo');
    cuerpo.replaceChildren();$('actualizar').disabled=true;mensaje('Consultando registros…');$('vista').setAttribute('aria-busy','true');
    const esConfig=seccion==='configuracion',esRondas=seccion==='rondas',esHistorial=seccion==='historial';
    const consulta={pagina,limite:15,...tabla.filtro,...(v.estadoRonda&&estadoRonda?{estado:estadoRonda}:{}),...(esConfig?window.CCEConfiguracion.filtros(tabla.ruta):{})};
    try{
        if(['desempeno','estrategias','acciones','archivo'].includes(seccion)){
            const ctx={ruta:tabla.ruta,signal:c.signal,vigente:()=>activo&&actual===epoca,recargar:async texto=>{if(!activo||actual!==epoca)return;const carga=cargar();const nueva=epoca;await carga;if(activo&&epoca===nueva&&!$('vista-mensaje').classList.contains('error'))mensaje(texto);}};
            if(seccion==='archivo')await window.CCEArchivo.montar(ctx,cuerpo);else if(seccion==='desempeno')await window.CCEDesempeno.montar(ctx,cuerpo);else await window.CCEPlanificacion.montar(ctx,cuerpo,seccion);if(ctx.vigente())mensaje('');return;
        }
        const d=await api.get(tabla.ruta,consulta,c.signal);
        if(!activo||actual!==epoca)return;
        if(!d||!Array.isArray(d.registros)||!Number.isSafeInteger(d.total)||d.total<0||d.registros.length>15)throw new Error('Formato de registros inesperado.');
        if(esConfig||seccion==='archivo')d.registros=await window.CCEConfiguracion.enriquecer(tabla.ruta,d.registros,c.signal);
        if(!activo||actual!==epoca)return;
        const total=el('div',undefined,'resumen'),tarjeta=el('div',undefined,'tarjeta');tarjeta.append(el('span',tabla.titulo+' · Total de la consulta'),el('strong',d.total,'numero'));total.append(tarjeta);
        const ctx={soloSeguimiento:esHistorial,ruta:tabla.ruta,signal:c.signal,vigente:()=>activo&&actual===epoca,recargar:async texto=>{if(!activo||actual!==epoca)return;const carga=cargar();const nueva=epoca;await carga;if(activo&&epoca===nueva&&!$('vista-mensaje').classList.contains('error'))mensaje(texto);}};
        cuerpo.append(total);
        if(esConfig)cuerpo.append(window.CCEConfiguracion.barra(ctx));
        if(esRondas)cuerpo.append(window.CCERondas.barra(ctx));
        cuerpo.append(construirTabla(tabla,d,esConfig?(r=>window.CCEConfiguracion.acciones(ctx,r)):(esRondas||esHistorial)?(r=>window.CCERondas.acciones(ctx,r)):null));
        const paginas=Math.max(1,Math.ceil(d.total/15)),pag=el('div',undefined,'paginacion');
        pag.append(boton('Anterior',()=>{pagina--;void cargar();},pagina<=1),el('span','Página '+pagina+' de '+paginas),boton('Siguiente',()=>{pagina++;void cargar();},pagina>=paginas));cuerpo.append(pag);
        if(esRondas||esHistorial)window.CCERondas.montar(ctx,cuerpo);
        mensaje(d.total?d.registros.length+' registros en esta página.':'No existen registros en esta consulta.');
    }catch(e){
        if(!activo||actual!==epoca||e.name==='AbortError')return;
        mensaje('No se pudo consultar. '+(e.status?e.message:'Comprueba la conexión y vuelve a intentar.'),true);
    }finally{if(activo&&actual===epoca){$('actualizar').disabled=false;$('vista').setAttribute('aria-busy','false');}}
}
function navegar(n,focus=false){
    if(!activo||!Object.hasOwn(secciones,n))return;
    seccion=n;tipo=0;pagina=1;estadoRonda='';
    for(const t of tabs){if(t.dataset.seccion===n)t.setAttribute('aria-current','page');else t.removeAttribute('aria-current');}
    $('vista-titulo').textContent=secciones[n].titulo;$('vista-descripcion').textContent=secciones[n].descripcion;filtros();void cargar();if(focus)$('vista').focus({preventScroll:true});
}
async function verificar(){
    if(!activo)return;
    controlEstado?.abort();const c=new AbortController();controlEstado=c;$('verificar-conexion').disabled=true;
    estadoConexion('estado-cce','Verificando CCE…');estadoConexion('estado-cci','Verificando CCI…');
    async function comprobar(ruta,id,base,ok,err){
        try{const d=await api.get(ruta,{},c.signal);if(d.base!==base||(id==='estado-cci'?d.soloLectura!==true:d.conectado!==true))throw new Error('Base incompatible');if(activo&&!c.signal.aborted)estadoConexion(id,ok,'ok');}
        catch{if(activo&&!c.signal.aborted)estadoConexion(id,err,'error');}
    }
    await Promise.all([comprobar('sistema/estado','estado-cce','cce_v2_integracion_test','CCE de pruebas conectado','CCE no disponible'),comprobar('cci/estado','estado-cci','cci_v2_integracion_test','CCI de pruebas · solo lectura','CCI no disponible')]);
    if(activo&&!c.signal.aborted)$('verificar-conexion').disabled=false;
}
function iniciar(){activo=true;estadoConexion('estado-cce','CCE de pruebas conectado','ok');estadoConexion('estado-cci','CCI no consultado');$('verificar-conexion').disabled=false;navegar('rondas');}
function bloquear(){activo=false;cancelar();window.CCERondas.limpiar();window.CCEDesempeno.limpiar();window.CCEPlanificacion.limpiar();window.CCEArchivo.limpiar();controlEstado?.abort();$('vista-cuerpo').replaceChildren();$('filtros').replaceChildren();mensaje('');estadoConexion('estado-cce','Conexión sin verificar');estadoConexion('estado-cci','CCI no consultado');}
for(const t of tabs)t.addEventListener('click',()=>navegar(t.dataset.seccion,true));
$('actualizar').addEventListener('click',()=>void cargar());
$('verificar-conexion').addEventListener('click',()=>void verificar());
window.CCEApp=Object.freeze({iniciar,bloquear});
})();
