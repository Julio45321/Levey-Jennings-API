(() => {
'use strict';
const api=window.CCEApi,{el}=window.CCEVistas;
const dialog=document.getElementById('editor-configuracion');
const R={proveedores:'catalogos/proveedores',programas:'catalogos/programas',procedimientos:'cci/procedimientos',eta:'especificaciones-eta'};
const nombres={[R.proveedores]:'proveedor',[R.programas]:'programa',[R.procedimientos]:'procedimiento',[R.eta]:'especificación ETa'};
const tiposFuente=[['resultados_clinicos','Resultados clínicos'],['variacion_biologica','Variación biológica'],['estado_del_arte','Estado del arte'],['normativa','Normativa'],['criterio_externo_adoptado','Criterio externo adoptado'],['fabricante','Fabricante'],['otra','Otra fuente documentada']];
let editor=null;
const validarId=x=>{if(typeof x!=='string'||!/^[a-f0-9]{24}$/i.test(x))throw new Error('Identificador no válido. Actualiza la consulta.');return x;};
const valor=(x,max,opcional=false)=>{
    const s=String(x??'').trim();
    if(!s&&opcional)return null;
    if(!s||s.length>max||/[\u0000-\u001f\u007f]/.test(s))throw new Error('Completa los campos obligatorios sin saltos de línea.');
    return s;
};
function decimal(x){
    const s=String(x??'').trim();if(!s)return null;
    if(!/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(s))throw new Error('Usa un número decimal sin separadores de miles.');
    const n=Number(s.replace(',','.'));if(!Number.isFinite(n))throw new Error('Número fuera de rango.');
    return n;
}
function construirTramos(filas){
    if(!Array.isArray(filas)||!filas.length||filas.length>30)throw new Error('Incluye entre 1 y 30 tramos.');
    const tramos=filas.map(t=>{
        if(!['porcentual','absoluto','combinado'].includes(t.tipo))throw new Error('Selecciona un tipo de límite.');
        const minimoIncluido=decimal(t.minimoIncluido),maximoExcluido=decimal(t.maximoExcluido);
        if(minimoIncluido!==null&&maximoExcluido!==null&&minimoIncluido>=maximoExcluido)throw new Error('El límite inferior debe ser menor que el superior.');
        const porcentaje=t.tipo!=='absoluto'?decimal(t.porcentaje):null,valorAbsoluto=t.tipo!=='porcentual'?decimal(t.valorAbsoluto):null;
        if(t.tipo!=='absoluto'&&!(porcentaje>0)||t.tipo!=='porcentual'&&!(valorAbsoluto>0))throw new Error('Los límites de error deben ser positivos.');
        const seleccion=t.tipo==='combinado'?t.seleccion:null;
        if(t.tipo==='combinado'&&!['mayor','menor'].includes(seleccion))throw new Error('Indica si aplica el mayor o menor límite combinado.');
        return {minimoIncluido,maximoExcluido,tipo:t.tipo,porcentaje,valorAbsoluto,seleccion};
    });
    const orden=tramos.map(t=>[t.minimoIncluido??-Infinity,t.maximoExcluido??Infinity]).sort((a,b)=>a[0]-b[0]);
    if(orden.some((t,i)=>i>0&&orden[i-1][1]>t[0]))throw new Error('Los tramos no pueden solaparse.');
    return tramos;
}
function cuerpoCatalogo(ruta,datos,crear){
    const d={nombre:valor(datos.nombre,200)};
    if(crear)d.codigo=valor(datos.codigo,100);
    if(ruta===R.proveedores){
        d.contacto=valor(datos.contacto,200,true);d.correo=valor(datos.correo,254,true);d.sitioWeb=valor(datos.sitioWeb,500,true);
        if(d.correo&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correo))throw new Error('Correo electrónico no válido.');
        if(d.sitioWeb){let u;try{u=new URL(d.sitioWeb);}catch{throw new Error('Sitio web no válido.');}if(!['https:','http:'].includes(u.protocol)||u.username||u.password||!u.hostname)throw new Error('El sitio web debe utilizar HTTP o HTTPS.');}
    }else if(ruta===R.programas){if(crear)d.proveedorId=validarId(datos.proveedorId);d.descripcion=valor(datos.descripcion,2000,true);}
    else throw new Error('Catálogo no permitido.');
    return d;
}
function cuerpoProcedimiento(identidad,datos){
    if(!identidad||identidad.analitoId!==datos.analitoId)throw new Error('Consulta la identidad actual del analito.');
    if(!['cuantitativo','cualitativo'].includes(datos.tipoResultado))throw new Error('Selecciona el tipo de resultado.');
    if(datos.tipoResultado==='cuantitativo'&&!identidad.unidadCCI)throw new Error('El CCI no informa una unidad cuantitativa. Revisa la configuración de origen.');
    const d={analitoId:validarId(datos.analitoId),matriz:valor(datos.matriz,150),tipoResultado:datos.tipoResultado};
    if(!identidad.metodoCCI)d.metodologia=valor(datos.metodologia,200);
    return d;
}
function cuerpoEta(datos,filas,crear){
    if(!tiposFuente.some(([v])=>v===datos.tipoFuente))throw new Error('Selecciona una fuente de calidad.');
    return {...(crear?{procedimientoId:validarId(datos.procedimientoId)}:{}),fuente:{tipo:datos.tipoFuente,nombre:valor(datos.nombreFuente,200),version:valor(datos.versionFuente,150),referencia:valor(datos.referencia,1000)},criterio:valor(datos.criterio,2000),justificacion:valor(datos.justificacion,2000),tramos:construirTramos(filas)};
}
function boton(t,fn,cl='secundario compacto'){const b=el('button',t,cl);b.type='button';b.addEventListener('click',fn);return b;}
function campo(t,{tipo='text',v='',requerido=false,max=undefined,opciones=null,ancho=false,readonly=false}={}){
    const l=el('label',t);if(ancho)l.classList.add('ancho');const i=el(opciones?'select':tipo==='textarea'?'textarea':'input');
    if(opciones)llenar(i,opciones,v);else{if(tipo!=='textarea')i.type=tipo;i.value=v??'';if(max)i.maxLength=max;i.readOnly=readonly;}
    i.required=requerido;l.append(i);return {l,i};
}
function llenar(s,opts,v=''){s.replaceChildren();for(const [id,n] of opts){const o=el('option',n);o.value=id;s.append(o);}s.value=String(v);if(s.selectedIndex<0)s.selectedIndex=0;}
const opciones=(list,label)=>[['','Seleccionar'],...list.map(x=>[validarId(x._id),label(x)])];
const nombreProc=p=>[p.identidadCCI?.laboratorio,p.identidadCCI?.analito,p.identidadCCI?.equipo,p.matriz,'v'+p.version].filter(Boolean).join(' · ');
function checkbox(texto){const l=el('label',undefined,'confirmacion'),i=el('input');i.type='checkbox';i.required=true;l.append(i,el('span',texto));return l;}
function grid(parent,...campos){const g=el('div',undefined,'editor-grid');g.append(...campos.map(c=>c.l||c));parent.append(g);return g;}
function nota(t,cl='nota'){return el('p',t,cl);}
function cerrar(){
    if(editor){editor.control.abort();editor=null;}
    if(dialog.open)dialog.close();dialog.replaceChildren();
}
dialog.addEventListener('cancel',e=>{e.preventDefault();if(!editor?.ocupado)cerrar();});
function abrir(ctx,titulo,sub,etiqueta='Guardar'){
    if(ctx.soloLectura&&etiqueta)throw new Error('Registros guardados permite solo consultas.');
    cerrar();const control=new AbortController(),signal=AbortSignal.any([control.signal,ctx.signal]);
    const cab=el('header',undefined,'editor-cabecera'),d=el('div'),h=el('h2',titulo);h.id='editor-titulo';d.append(h,nota(sub,'muted'));
    const salir=boton('Cerrar',()=>{if(!m.ocupado)cerrar();});salir.setAttribute('aria-label','Cerrar editor');cab.append(d,salir);
    const cont=el('div',undefined,'editor-cuerpo'),f=el('form',undefined,'editor-form'),campos=el('div',undefined,'editor-form'),msg=el('p',undefined,'mensaje');msg.setAttribute('role','status');
    const acciones=el('div',undefined,'editor-acciones'),cancel=boton(etiqueta?'Cancelar':'Cerrar',()=>{if(!m.ocupado)cerrar();}),guardar=el('button',etiqueta,'primario');guardar.type='submit';guardar.disabled=true;
    if(etiqueta)acciones.append(cancel,guardar);else acciones.append(cancel);
    f.append(campos,msg,acciones);cont.append(f);dialog.append(cab,cont);
    const m={control,signal,ctx,campos,msg,guardar,ocupado:false,actual:()=>editor===m&&!signal.aborted&&ctx.vigente(),
        listo(v=true){if(m.actual())guardar.disabled=!v||m.ocupado;},
        mensaje(t,error=false){if(m.actual()){msg.textContent=t;msg.classList.toggle('error',error);}},
        async leer(r,q={}){return api.get(r,q,signal);},
        async enviar(ruta,method,body){if(ctx.soloLectura)throw new Error('Escrituras bloqueadas en Registros guardados.');return api.solicitar('/api/cce/v2/'+ruta,{method,body,signal});},
        exito(t){if(!m.actual())return;cerrar();void ctx.recargar(t);},
        submit(fn){f.addEventListener('submit',async e=>{
            e.preventDefault();if(!m.actual()||m.ocupado||guardar.disabled)return;
            m.ocupado=true;guardar.disabled=true;salir.disabled=true;cancel.disabled=true;f.setAttribute('aria-busy','true');
            const deshabilitados=[...campos.querySelectorAll('input,select,textarea,button')].filter(x=>!x.disabled);
            for(const x of deshabilitados)x.disabled=true;
            m.mensaje('Guardando en la base de pruebas…');
            try{await fn();}
            catch(err){if(m.actual())m.mensaje(err.status?err.message:err.name==='AbortError'?'Solicitud cancelada. Verifica el registro antes de repetir.':err.message+' Si la conexión se interrumpió, actualiza antes de reintentar.',true);}
            finally{if(m.actual()){m.ocupado=false;guardar.disabled=false;salir.disabled=false;cancel.disabled=false;for(const x of deshabilitados)x.disabled=false;f.setAttribute('aria-busy','false');}}
        });}};
    editor=m;dialog.showModal();return m;
}
async function todo(m,ruta,query={}){
    let list=[],total=0;
    for(let pagina=1;pagina<=10;pagina++){
        const d=await m.leer(ruta,{...query,pagina,limite:100});
        if(!Array.isArray(d.registros)||!Number.isSafeInteger(d.total)||d.total<0||d.total>1000)throw new Error('Catálogo demasiado amplio o respuesta inválida. Consulta con filtros.');
        list.push(...d.registros);total=d.total;
        if(list.length>=total){if(list.length!==total||new Set(list.map(x=>validarId(x._id))).size!==list.length)throw new Error('El catálogo cambió durante la consulta. Vuelve a abrir el formulario.');return list;}
        if(!d.registros.length)break;
    }
    throw new Error('No fue posible cargar íntegramente el catálogo.');
}
function detalle(parent,pares){
    const dl=el('dl',undefined,'detalle-registro');for(const [k,v] of pares){dl.append(el('dt',k),el('dd',v==null||v===''?'—':v));}parent.append(dl);
}
function fecha(v){return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}/.test(v)?v.slice(0,10).split('-').reverse().join('/'):'—';}
async function editarCatalogo(ctx,fila=null){
    const ruta=ctx.ruta,crear=!fila,t=nombres[ruta],m=abrir(ctx,(crear?'Nuevo ':'Editar ')+t,'Los cambios quedarán auditados en CCE de pruebas.',crear?'Registrar':'Guardar cambios');
    m.mensaje('Cargando formulario…');
    try{
        const r=fila?await m.leer(ruta+'/'+validarId(fila._id)):{};
        if(!m.actual())return;
        const codigo=campo('Código',{v:r.codigo,requerido:true,max:100,readonly:!crear}),nombre=campo('Nombre',{v:r.nombre,requerido:true,max:200});
        grid(m.campos,codigo,nombre);const refs={codigo,nombre};
        if(ruta===R.proveedores){
            refs.contacto=campo('Contacto',{v:r.contacto,max:200});refs.correo=campo('Correo',{v:r.correo,max:254,tipo:'email'});refs.sitioWeb=campo('Sitio web',{v:r.sitioWeb,max:500,tipo:'url',ancho:true});
            grid(m.campos,refs.contacto,refs.correo,refs.sitioWeb);
        }else{
            if(crear){const p=await todo(m,R.proveedores);if(!m.actual())return;refs.proveedorId=campo('Proveedor activo',{opciones:opciones(p,x=>x.codigo+' · '+x.nombre),requerido:true,ancho:true});grid(m.campos,refs.proveedorId);if(!p.length){m.mensaje('Primero registra un proveedor activo.',true);return;}}
            else{const p=await m.leer(R.proveedores+'/'+validarId(r.proveedorId));if(!m.actual())return;grid(m.campos,campo('Proveedor',{v:p.codigo+' · '+p.nombre,readonly:true,ancho:true}));}
            refs.descripcion=campo('Descripción',{tipo:'textarea',v:r.descripcion,max:2000,ancho:true});grid(m.campos,refs.descripcion);
        }
        m.submit(async()=>{const datos=Object.fromEntries(Object.entries(refs).map(([k,x])=>[k,x.i.value]));await m.enviar(ruta+(crear?'':'/'+validarId(r._id)),crear?'POST':'PATCH',cuerpoCatalogo(ruta,datos,crear));m.exito(crear?'Registro creado correctamente.':'Cambios guardados correctamente.');});
        m.mensaje('');m.listo();
    }catch(e){m.mensaje(e.message,true);}
}
function decision(ctx,r,titulo,descripcion,ruta,bodyBase,motivo=true){
    const m=abrir(ctx,titulo,descripcion,'Confirmar decisión');
    detalle(m.campos,[['Registro',r.codigo||r.fuente?.nombre||r.identidadCCI?.analito||r._id],['Estado actual',r.estado??(r.activo?'Activo':'Inactivo')],['Versión',r.version??'—']]);
    if(ctx.ruta===R.eta){
        detalle(m.campos,[['Procedimiento',r._uiRelacionado||r.procedimientoId],['Fuente',r.fuente?.nombre],['Edición',r.fuente?.version],['Referencia',r.fuente?.referencia],['Criterio',r.criterio],['Justificación',r.justificacion]]);
        for(const [j,t] of (r.tramos||[]).entries()){const b=el('div',undefined,'tramo');b.append(el('strong','Tramo '+(j+1)));detalle(b,[['Mínimo incluido',t.minimoIncluido??'Sin límite'],['Máximo excluido',t.maximoExcluido??'Sin límite'],['Tipo',t.tipo],['Porcentaje',t.porcentaje==null?'No aplica':t.porcentaje+' %'],['Valor absoluto',t.valorAbsoluto==null?'No aplica':t.valorAbsoluto+' '+r.unidadMedida],['Combinación',t.seleccion]]);m.campos.append(b);}
    }
    const razon=motivo?campo('Motivo de la decisión',{tipo:'textarea',max:1000,requerido:true}):null;
    if(razon)m.campos.append(razon.l);
    m.campos.append(checkbox('Confirmo esta operación documental en la base de pruebas.'));
    m.submit(async()=>{const body={...bodyBase,...(motivo?{confirmar:true,motivo:valor(razon.i.value,1000)}:{})};const actual=await m.leer(ctx.ruta+'/'+validarId(r._id));if(actual.updatedAt!==r.updatedAt||actual.estado!==r.estado||actual.activo!==r.activo)throw new Error('El registro cambió. Cancela y actualiza la tabla antes de confirmar.');await m.enviar(ruta,bodyBase.activo===undefined?'POST':'PATCH',body);m.exito('Decisión registrada correctamente.');});m.listo();
}
async function nuevoProcedimiento(ctx){
    const m=abrir(ctx,'Nuevo procedimiento analítico','Selecciona la identidad del control interno. No se modificará el CCI.','Registrar procedimiento');
    const lab=campo('Laboratorio',{opciones:[['','Seleccionar']],requerido:true}),dep=campo('Departamento',{opciones:[['','Seleccionar']],requerido:true}),equ=campo('Equipo',{opciones:[['','Seleccionar']],requerido:true}),ana=campo('Analito',{opciones:[['','Seleccionar']],requerido:true});
    const niveles=[lab,dep,equ,ana],rutas=['cci/ubicaciones','cci/departamentos','cci/equipos','cci/analitos'],keys=['','ubicacionId','departamentoId','equipoId'];grid(m.campos,...niveles);
    const identidadVista=el('div'),tipo=campo('Tipo de resultado',{opciones:[['','Seleccionar'],['cuantitativo','Cuantitativo'],['cualitativo','Cualitativo']],requerido:true}),unidad=campo('Unidad desde CCI',{readonly:true}),matriz=campo('Matriz',{requerido:true,max:150}),metodo=campo('Metodología',{requerido:true,max:200});
    m.campos.append(identidadVista);grid(m.campos,tipo,unidad,matriz,metodo);
    let identidad=null,generacion=0;
    function limpiar(n){identidad=null;identidadVista.replaceChildren();m.listo(false);unidad.i.value='';metodo.i.value='';metodo.i.readOnly=false;for(let i=n;i<4;i++){llenar(niveles[i].i,[['','Seleccionar']]);niveles[i].i.disabled=true;}}
    async function cargarNivel(n){
        const g=++generacion;limpiar(n);m.mensaje('Consultando catálogos CCI…');
        try{const data=await m.leer(rutas[n],n?{[keys[n]]:validarId(niveles[n-1].i.value)}:{});if(!m.actual()||g!==generacion)return;if(!Array.isArray(data.registros))throw new Error('Catálogo CCI no válido.');llenar(niveles[n].i,opciones(data.registros,x=>x.nombre));niveles[n].i.disabled=false;m.mensaje(data.registros.length?'':'No hay registros activos en esta selección.');}
        catch(e){if(m.actual()&&g===generacion)m.mensaje(e.message,true);}
    }
    function actualizarTipo(){unidad.i.value=tipo.i.value==='cuantitativo'?(identidad?.unidadCCI||'Unidad no disponible'):tipo.i.value==='cualitativo'?'No aplica':'';}
    async function leerIdentidad(){
        const g=++generacion;limpiar(4);if(!ana.i.value){m.mensaje('Selecciona un analito.');return;}m.mensaje('Verificando identidad CCI…');
        try{
            const d=await m.leer('cci/analitos/'+validarId(ana.i.value)+'/identidad');
            if(!m.actual()||g!==generacion)return;
            if(d.analitoId!==ana.i.value||d.equipoId!==equ.i.value||d.departamentoId!==dep.i.value||d.ubicacionId!==lab.i.value)throw new Error('La identidad CCI no coincide con la selección.');
            identidad=d;metodo.i.value=d.metodoCCI||'';metodo.i.readOnly=Boolean(d.metodoCCI);
            actualizarTipo();detalle(identidadVista,[['Serie del equipo',d.numeroSerie],['Versión de configuración CCI',d.versionConfiguracionCCI]]);
            m.mensaje(d.metodoCCI?'Identidad recuperada del CCI.':'CCI no indica metodología. Captúrala explícitamente.');m.listo();
        }catch(e){if(m.actual()&&g===generacion)m.mensaje(e.message,true);}
    }
    for(let i=0;i<3;i++)niveles[i].i.addEventListener('change',()=>{if(niveles[i].i.value)void cargarNivel(i+1);else{generacion++;limpiar(i+1);m.mensaje('Selecciona una opción.');}});
    ana.i.addEventListener('change',()=>void leerIdentidad());tipo.i.addEventListener('change',actualizarTipo);
    m.submit(async()=>{await m.enviar(R.procedimientos,'POST',cuerpoProcedimiento(identidad,{analitoId:ana.i.value,tipoResultado:tipo.i.value,matriz:matriz.i.value,metodologia:metodo.i.value}));m.exito('Procedimiento registrado con identidad CCI.');});
    void cargarNivel(0);
}
async function compatibilidad(ctx,r){
    const m=abrir(ctx,'Compatibilidad con CCI','Comparación de la identidad archivada con la configuración de origen.','');
    m.mensaje('Consultando CCI…');
    try{const d=await m.leer(R.procedimientos+'/'+validarId(r._id)+'/compatibilidad');if(!m.actual())return;if(typeof d.compatible!=='boolean'||!Array.isArray(d.cambios))throw new Error('Respuesta de compatibilidad no válida.');m.campos.append(nota(d.compatible?'Identidad compatible con el CCI.':'Identidad no compatible: '+d.cambios.join(', '),d.compatible?'nota':'advertencia'));m.mensaje('Consulta completada sin escribir en CCI.');}catch(e){m.mensaje(e.message,true);}
}
async function editarEta(ctx,fila=null){
    const crear=!fila,m=abrir(ctx,crear?'Nueva propuesta ETa':'Editar propuesta ETa','El error total permitido requiere una fuente documentada y un procedimiento cuantitativo.','Guardar propuesta');
    m.mensaje('Cargando procedimiento y formulario…');
    try{
        const r=fila?await m.leer(R.eta+'/'+validarId(fila._id)):{};
        if(!m.actual())return;
        if(fila&&r.estado!=='propuesta')throw new Error('Solo se pueden editar propuestas vigentes.');
        let procedimiento=null,selectorProc=null;
        const unidad=campo('Unidad del procedimiento',{readonly:true}),version=campo('Versión del procedimiento',{readonly:true});
        if(crear){
            const ps=(await todo(m,R.procedimientos)).filter(p=>p.activo&&p.tipoResultado==='cuantitativo');if(!m.actual())return;
            selectorProc=campo('Procedimiento cuantitativo activo',{opciones:opciones(ps,nombreProc),requerido:true,ancho:true});
            selectorProc.i.addEventListener('change',()=>{procedimiento=ps.find(p=>p._id===selectorProc.i.value)||null;unidad.i.value=procedimiento?.unidadMedida||'';version.i.value=procedimiento?.version??'';m.listo(Boolean(procedimiento));});
            grid(m.campos,selectorProc,unidad,version);
            if(!ps.length){m.mensaje('Registra primero un procedimiento cuantitativo activo.',true);return;}
        }else{
            procedimiento=await m.leer(R.procedimientos+'/'+validarId(r.procedimientoId));if(!m.actual())return;
            if(!procedimiento.activo||procedimiento.tipoResultado!=='cuantitativo')throw new Error('El procedimiento no está activo o no es cuantitativo.');
            unidad.i.value=procedimiento.unidadMedida;version.i.value=procedimiento.version;grid(m.campos,campo('Procedimiento',{v:nombreProc(procedimiento),readonly:true,ancho:true}),unidad,version);
        }
        m.campos.append(nota('Entorno de pruebas: no introduzcas valores de referencia reales sin revisión profesional. No se precarga ninguna meta ETa.','advertencia'));
        m.campos.append(el('h3','Fuente y justificación','separador'));
        const f=r.fuente||{},tipoFuente=campo('Tipo de fuente',{opciones:[['','Seleccionar'],...tiposFuente],v:f.tipo,requerido:true}),nombreFuente=campo('Nombre de la fuente',{v:f.nombre,requerido:true,max:200}),versionFuente=campo('Versión / edición',{v:f.version,requerido:true,max:150}),referencia=campo('Referencia verificable',{v:f.referencia,requerido:true,max:1000});
        const criterio=campo('Criterio de aplicación',{tipo:'textarea',v:r.criterio,requerido:true,max:2000,ancho:true}),justificacion=campo('Justificación técnica',{tipo:'textarea',v:r.justificacion,requerido:true,max:2000,ancho:true});
        grid(m.campos,tipoFuente,nombreFuente,versionFuente,referencia,criterio,justificacion);
        m.campos.append(el('h3','Límites por concentración','separador'),nota('El límite mínimo se incluye y el máximo se excluye. Deja un extremo vacío para indicar que no tiene límite. Los huecos no tienen ETa aplicable. El valor absoluto utiliza la unidad del procedimiento.'));
        const cont=el('div',undefined,'tramos'),filas=[];m.campos.append(cont);
        const agregar=boton('+ Agregar tramo',()=>anadir());m.campos.append(agregar);
        function actualizarTramos(){for(const [i,f] of filas.entries()){f.titulo.textContent='Tramo '+(i+1);f.quitar.disabled=filas.length<=1;}agregar.disabled=filas.length>=30;}
        function anadir(t={}){
            if(filas.length>=30)return;
            const box=el('section',undefined,'tramo'),cab=el('div',undefined,'tramo-cabecera'),titulo=el('strong','');
            const quitar=boton('Quitar',()=>{const i=filas.findIndex(x=>x.box===box);if(i>=0&&filas.length>1){filas.splice(i,1);box.remove();actualizarTramos();}},'peligro compacto');
            cab.append(titulo,quitar);box.append(cab);
            const refs={minimoIncluido:campo('Mínimo incluido (opcional)',{v:t.minimoIncluido}),maximoExcluido:campo('Máximo excluido (opcional)',{v:t.maximoExcluido}),
                tipo:campo('Tipo de límite',{opciones:[['','Seleccionar'],['porcentual','Porcentual (%)'],['absoluto','Absoluto'],['combinado','Combinado']],v:t.tipo,requerido:true}),
                porcentaje:campo('Porcentaje (%)',{v:t.porcentaje}),valorAbsoluto:campo('Valor absoluto',{v:t.valorAbsoluto}),seleccion:campo('Criterio combinado',{opciones:[['','Seleccionar'],['mayor','Aplicar el mayor'],['menor','Aplicar el menor']],v:t.seleccion})};
            for(const k of ['minimoIncluido','maximoExcluido','porcentaje','valorAbsoluto'])refs[k].i.inputMode='decimal';
            grid(box,refs.minimoIncluido,refs.maximoExcluido,refs.tipo,refs.porcentaje,refs.valorAbsoluto,refs.seleccion);
            function aplicar(){
                const t=refs.tipo.i.value,p=t==='porcentual'||t==='combinado',a=t==='absoluto'||t==='combinado',c=t==='combinado';
                for(const [k,v] of [['porcentaje',p],['valorAbsoluto',a],['seleccion',c]]){refs[k].l.hidden=!v;refs[k].i.disabled=!v;refs[k].i.required=v;}
            }
            refs.tipo.i.addEventListener('change',aplicar);aplicar();filas.push({box,titulo,quitar,refs});cont.append(box);actualizarTramos();
        }
        for(const t of r.tramos?.length?r.tramos:[{}])anadir(t);
        m.submit(async()=>{
            if(!procedimiento||!procedimiento.activo||procedimiento.tipoResultado!=='cuantitativo')throw new Error('Selecciona un procedimiento cuantitativo activo.');
            const datos={procedimientoId:procedimiento._id,tipoFuente:tipoFuente.i.value,nombreFuente:nombreFuente.i.value,versionFuente:versionFuente.i.value,referencia:referencia.i.value,criterio:criterio.i.value,justificacion:justificacion.i.value};
            const datosTramos=filas.map(({refs})=>Object.fromEntries(Object.entries(refs).map(([k,x])=>[k,x.i.value])));
            const body=cuerpoEta(datos,datosTramos,crear);
            await m.enviar(R.eta+(crear?'':'/'+validarId(r._id)),crear?'POST':'PATCH',body);
            m.exito(crear?'Propuesta ETa registrada. Aún no está autorizada.':'Propuesta ETa actualizada.');
        });
        m.mensaje('');m.listo(!crear);
    }catch(e){m.mensaje(e.message,true);}
}
async function ver(ctx,r){
    const m=abrir(ctx,'Detalle de '+nombres[ctx.ruta],'Registro almacenado en la base de pruebas.','');
    m.mensaje('Consultando registro…');
    try{
        const d=await m.leer(ctx.ruta+'/'+validarId(r._id));if(!m.actual())return;
        const pares=[];
        if(ctx.ruta===R.proveedores)pares.push(['Código',d.codigo],['Nombre',d.nombre],['Contacto',d.contacto],['Correo',d.correo],['Sitio web',d.sitioWeb]);
        if(ctx.ruta===R.programas){const p=await m.leer(R.proveedores+'/'+validarId(d.proveedorId));if(!m.actual())return;pares.push(['Código',d.codigo],['Nombre',d.nombre],['Proveedor',p.codigo+' · '+p.nombre],['Descripción',d.descripcion]);}
        if(ctx.ruta===R.procedimientos){const i=d.identidadCCI;pares.push(['Laboratorio',i.laboratorio],['Departamento',i.departamento],['Equipo',i.equipo],['Serie',i.numeroSerie],['Analito',i.analito],['Matriz',d.matriz],['Metodología',d.metodologia],['Tipo',d.tipoResultado],['Unidad',d.unidadMedida],['Versión',d.version],['Vigencia inicial',fecha(d.fechaInicioVigencia)],['Vigencia final',fecha(d.fechaFinVigencia)]);}
        if(ctx.ruta===R.eta){
            const p=await m.leer(R.procedimientos+'/'+validarId(d.procedimientoId));if(!m.actual())return;
            pares.push(['Procedimiento',nombreProc(p)],['Versión de ETa',d.version],['Unidad',d.unidadMedida],['Fuente',d.fuente?.nombre],['Tipo de fuente',tiposFuente.find(x=>x[0]===d.fuente?.tipo)?.[1]],['Edición',d.fuente?.version],['Referencia',d.fuente?.referencia],['Criterio',d.criterio],['Justificación',d.justificacion],['Vigencia inicial',fecha(d.fechaInicioVigencia)],['Vigencia final',fecha(d.fechaFinVigencia)],['Motivo de autorización',d.motivoAutorizacion],['Motivo de cierre',d.motivoCierre]);
        }
        pares.push(['Estado',d.estado??(d.activo?'Activo':'Inactivo')],['Fecha de registro',fecha(d.createdAt)]);detalle(m.campos,pares);
        if(ctx.ruta===R.eta){
            m.campos.append(el('h3','Tramos registrados','separador'));
            for(const [j,t] of (d.tramos||[]).entries()){const b=el('div',undefined,'tramo');b.append(el('strong','Tramo '+(j+1)));detalle(b,[['Mínimo incluido',t.minimoIncluido??'Sin límite'],['Máximo excluido',t.maximoExcluido??'Sin límite'],['Tipo',t.tipo],['Porcentaje',t.porcentaje==null?'No aplica':t.porcentaje+' %'],['Valor absoluto',t.valorAbsoluto==null?'No aplica':t.valorAbsoluto+' '+d.unidadMedida],['Combinación',t.seleccion]]);m.campos.append(b);}
        }
        m.mensaje('');
    }catch(e){m.mensaje(e.message,true);}
}
function barra(ctx){
    const row=el('div',undefined,'config-barra');
    row.append(el('p',ctx.ruta===R.eta?'Se conservan las versiones y estados históricos. Registra primero el procedimiento cuantitativo.':'Los registros inactivos también se muestran para preservar la trazabilidad.'));
    const label=ctx.ruta===R.eta?'Nueva propuesta ETa':'Nuevo '+nombres[ctx.ruta];
    row.append(boton(label,()=>{if(ctx.ruta===R.procedimientos)void nuevoProcedimiento(ctx);else if(ctx.ruta===R.eta)void editarEta(ctx);else void editarCatalogo(ctx);},'primario'));
    return row;
}
function acciones(ctx,r){
    const row=el('div',undefined,'acciones-fila'),ruta=ctx.ruta,id=validarId(r._id);
    row.append(boton('Ver',()=>void ver(ctx,r)));
    if(ruta===R.proveedores||ruta===R.programas){
        row.append(boton('Editar',()=>void editarCatalogo(ctx,r)),boton(r.activo?'Desactivar':'Reactivar',()=>decision(ctx,r,r.activo?'Desactivar registro':'Reactivar registro',r.activo?'El registro permanecerá en el historial. Si tiene dependencias activas, la API puede impedirlo.':'La reactivación está sujeta a los datos de origen.',ruta+'/'+id+'/estado',{activo:!r.activo},false)));
    }else if(ruta===R.procedimientos){
        if(r.activo)row.append(boton('Compatibilidad',()=>void compatibilidad(ctx,r)),boton('Retirar',()=>decision(ctx,r,'Retirar procedimiento','La versión quedará archivada. No modifica ni elimina el analito del CCI.',ruta+'/'+id+'/retirar',{}),'peligro compacto'));
    }else if(ruta===R.eta){
        if(r.estado==='propuesta')row.append(boton('Editar',()=>void editarEta(ctx,r)),
            boton('Autorizar',()=>decision(ctx,r,'Autorizar propuesta ETa','Confirma la decisión documental de pruebas. Si existe una especificación autorizada, primero debe retirarse. No habilita uso clínico.',ruta+'/'+id+'/autorizar',{})),
            boton('Descartar',()=>decision(ctx,r,'Descartar propuesta ETa','La propuesta se conservará como descartada en el historial.',ruta+'/'+id+'/descartar',{}),'peligro compacto'));
        if(r.estado==='autorizada')row.append(boton('Retirar',()=>decision(ctx,r,'Retirar ETa autorizada','Cierra la vigencia a partir de la fecha registrada por el servidor. Conserva las evaluaciones archivadas.',ruta+'/'+id+'/retirar',{}),'peligro compacto'));
    }
    return row;
}
async function enriquecer(ruta,registros,signal){
    const esPrograma=ruta===R.programas,esEta=ruta===R.eta;
    if(!esPrograma&&!esEta)return registros;
    const clave=esPrograma?'proveedorId':'procedimientoId',destino=esPrograma?R.proveedores:R.procedimientos;
    const ids=[...new Set(registros.map(r=>validarId(r[clave])))],nombres=new Map();
    await Promise.all(ids.map(async id=>{try{const d=await api.get(destino+'/'+id,{},signal);nombres.set(id,esPrograma?d.codigo+' · '+d.nombre:nombreProc(d));}catch(e){if(e.name==='AbortError'||e.status===401)throw e;nombres.set(id,'No disponible');}}));
    return registros.map(r=>({...r,_uiRelacionado:nombres.get(r[clave])}));
}
function filtros(ruta){return ruta===R.eta?{}:{incluirInactivos:true};}
window.CCEFormularios=Object.freeze({abrir,cerrar,boton,campo,llenar,opciones,checkbox,grid,nota,detalle,fecha,todo,validarId,valor,nombreProc});
window.CCEConfiguracion=Object.freeze({ver,cerrar,barra,acciones,filtros,enriquecer,validar:{cuerpoCatalogo,cuerpoProcedimiento,cuerpoEta,construirTramos}});
})();
