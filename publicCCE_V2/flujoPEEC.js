(() => {
'use strict';
const api=window.CCEApi,{el,construirTabla,estado}=window.CCEVistas;
const {abrir,boton,campo,checkbox,grid,nota,detalle,fecha,validarId,valor}=window.CCEFormularios;
const pref=id=>'seguimiento/ronda/'+validarId(id);
const dia=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}/.test(v)?v.slice(0,10):'';
const estadoLista=['pendiente','capturado','enviado','informe_recibido','revisado'];
const etiquetas={pendiente:'Pendientes',capturado:'Capturados',enviado:'Enviados',informe_recibido:'Informe recibido',revisado:'Revisados'};
const origenes=[['captura_manual','Captura manual'],['transcripcion_pdf','Transcripción de PDF'],['transcripcion_excel','Transcripción de Excel']];
const camposFaltantes={valorAsignado:'Valor asignado',desviacionEstandarPEEC:'DE PEEC',puntajeZProveedor:'Z del proveedor',resultadoEsperado:'Resultado esperado',clasificacionProveedor:'Clasificación del proveedor',criterioProveedor:'Criterio del proveedor'};
const col=(nombre,leer)=>({nombre,leer:typeof leer==='function'?leer:r=>r[leer]});
const original=(r,k='valorReportado')=>r?.[k+'Original']??r?.[k]??null;
const informado=r=>r?.tipoResultado==='cuantitativo'?original(r):r?.resultadoReportado??null;
const confirmar=l=>l.querySelector('input').checked===true;
function calendario(v){
    if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))throw new Error('Selecciona una fecha de calendario.');
    const d=new Date(v+'T00:00:00Z');
    if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==v)throw new Error('Fecha no válida.');
    return v;
}
function decimal(v,positivo=false){
    const s=String(v??'').trim();if(!s)return null;
    if(s.length>80||!/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(s)||!Number.isFinite(Number(s))||(positivo&&Number(s)<=0))throw new Error(positivo?'La DE informada debe ser positiva; deja vacío si no se informó.':'Escribe el decimal original con punto, sin separadores.');
    return s;
}
function listaIds(xs){
    if(!Array.isArray(xs)||!xs.length||xs.length>500)throw new Error('Selecciona entre 1 y 500 resultados.');
    const ids=xs.map(x=>validarId(x.resultado._id));
    if(new Set(ids).size!==ids.length)throw new Error('Resultados repetidos.');
    return ids;
}
function cuerpoEnvio(r,x,filas){
    if(x.confirmar!==true||!['completo','parcial'].includes(x.modo))throw new Error('Confirma el registro documental del envío.');
    if(r.estado!=='abierta'||filas.some(f=>f.estado!=='capturado'||f.compatible!==true||!f.resultado))throw new Error('Selecciona resultados capturados compatibles de una ronda abierta.');
    const ids=listaIds(filas),fechaEnvio=calendario(x.fechaEnvio);
    if(filas.some(f=>!dia(f.resultado.fechaProcesamiento)||fechaEnvio<dia(f.resultado.fechaProcesamiento)))throw new Error('El envío no puede preceder al procesamiento.');
    const tardio=fechaEnvio>dia(r.fechaLimiteEnvio);
    return {modo:x.modo,...(x.modo==='parcial'?{resultadoIds:ids}:{}),fechaEnvio,referenciaEnvio:valor(x.referenciaEnvio,200,true),motivoEnvioTardio:tardio?valor(x.motivoEnvioTardio,1000):null,confirmar:true};
}
function cuerpoFila(x,datos){
    const r=x.resultado;if(!r||x.compatible!==true)throw new Error('Resultado incompatible.');
    const f={resultadoId:validarId(r._id),clasificacionProveedor:valor(datos.clasificacionProveedor,200,true),criterioProveedor:valor(datos.criterioProveedor,2000,true)};
    if(r.tipoResultado==='cuantitativo'){
        if(!r.unidadMedida)throw new Error('La unidad del resultado es inválida.');
        if(String(datos.unidadMedida??'').trim()!==r.unidadMedida)throw new Error('La unidad del informe debe coincidir exactamente con la enviada.');
        return {...f,unidadMedida:r.unidadMedida,valorAsignado:decimal(datos.valorAsignado),desviacionEstandarPEEC:decimal(datos.desviacionEstandarPEEC,true),puntajeZProveedor:decimal(datos.puntajeZProveedor)};
    }
    if(r.tipoResultado==='cualitativo')return {...f,resultadoEsperado:valor(datos.resultadoEsperado,200,true)};
    throw new Error('Tipo de resultado incompatible.');
}
function cuerpoInforme(r,x,filas,previo=null){
    if(r.estado!=='abierta'||x.confirmar!==true)throw new Error('Confirma la recepción documental en una ronda abierta.');
    const ids=listaIds(filas.map(f=>f.registro)),fechaRecepcion=calendario(x.fechaRecepcion);
    if(filas.some(({registro:a})=>a.compatible!==true||!a.resultado.fechaEnvio||fechaRecepcion<dia(a.resultado.fechaEnvio)||(!previo?(a.estado!=='enviado'||a.resultado.informeId!=null):(a.estado!=='informe_recibido'||a.informe?._id!==previo._id||a.informe?.version!==previo.version))))throw new Error('Selecciona resultados enviados sin informe, o todos los resultados vigentes de la corrección. La recepción no precede al envío.');
    const codigo=valor(x.codigo,100);
    if(previo&&(codigo!==previo.codigo||fechaRecepcion<dia(previo.fechaRecepcion)||ids.length!==previo.resultadosIds.length||previo.resultadosIds.some(id=>!ids.includes(id))))throw new Error('La nueva versión conserva el código y todos los resultados de la anterior.');
    if(!origenes.some(([k])=>k===x.origen))throw new Error('Selecciona el origen del informe.');
    const referenciaDocumento=valor(x.referenciaDocumento,500,x.origen==='captura_manual');
    return {codigo,fechaRecepcion,origen:x.origen,referenciaDocumento,observaciones:valor(x.observaciones,5000,true),filas:filas.map(f=>cuerpoFila(f.registro,f.datos)),confirmar:true,...(previo?{motivoCorreccion:valor(x.motivoCorreccion,1000)}:{})};
}
function cuerpoRevision(x,informe,obs,confirm){
    if(confirm!==true||x.estado!=='informe_recibido'||x.compatible!==true||x.informe?._id!==informe._id||x.informe?.version!==informe.version||!Number.isSafeInteger(informe.version)||informe.version<1)throw new Error('Confirma el informe vigente pendiente de revisión.');
    return {confirmar:true,informeId:validarId(informe._id),informeVersion:informe.version,observaciones:valor(obs,1000)};
}
function cuerpoCierre(res,motivo,confirm){
    if(confirm!==true||res.puedeCerrar!==true||res.inconsistencias.length||res.ronda.estado!=='abierta')throw new Error('El servidor no permite cerrar esta ronda.');
    return {confirmar:true,motivo:valor(motivo,1000)};
}
function validaResumen(s,r){
    if(s?.ronda?._id!==r._id||!Array.isArray(s.inconsistencias)||!Array.isArray(s.motivosBloqueo)||s.alcance!=='documental_no_clinico'||!Number.isSafeInteger(s.procedimientosPrevistos)||s.procedimientosPrevistos<0||estadoLista.some(e=>!Number.isSafeInteger(s.estados?.[e])||s.estados[e]<0)||estadoLista.reduce((n,e)=>n+s.estados[e],0)!==s.procedimientosPrevistos)throw new Error('Resumen documental inconsistente.');
    return s;
}
async function listaResultados(m,r,estadoFiltro){
    const filas=[],vistas=new Set();let total=-1;
    for(let pagina=1;pagina<=10;pagina++){
        const d=await m.leer(pref(r._id)+'/resultados',{pagina,limite:100,...(estadoFiltro?{estado:estadoFiltro}:{})});
        if(!Array.isArray(d.registros)||!Number.isSafeInteger(d.total)||d.total<0||d.total>1000||d.registros.length>100||(total!==-1&&d.total!==total))throw new Error('Consulta demasiado amplia o cambiante. No se efectuó ningún registro.');
        total=d.total;
        for(const x of d.registros){
            if(estadoFiltro&&x.estado!==estadoFiltro||!x.procedimiento)throw new Error('Respuesta de resultados incompatible.');
            const id=validarId(x.muestraId)+':'+validarId(x.procedimiento.procedimientoId);
            if(vistas.has(id))throw new Error('Resultado duplicado en la consulta.');
            vistas.add(id);filas.push(x);
        }
        if(filas.length===total)return filas;
        if(filas.length>total||!d.registros.length)break;
    }
    throw new Error('No se pudo consultar el conjunto completo.');
}
function escoger(parent,filas,preseleccion,onChange){
    const box=el('div',undefined,'plan-procedimientos'),checks=[];
    for(const f of filas){
        const l=el('label'),i=el('input'),d=el('span');i.type='checkbox';i.value=validarId(f.resultado._id);i.checked=preseleccion.has(i.value);
        d.append(el('strong',f.codigoMuestra+' · '+f.procedimiento.analito),el('span',[f.procedimiento.equipo,informado(f.resultado)??'—',f.resultado.unidadMedida||'Cualitativo'].join(' · '),'plan-meta'));l.append(i,d);box.append(l);checks.push({i,f});i.addEventListener('change',onChange);
    }
    parent.append(box);
    return ()=>checks.filter(x=>x.i.checked).map(x=>x.f);
}
function detalleResultado(parent,x){
    const r=x.resultado;
    detalle(parent,[['Muestra',x.codigoMuestra],['Analito',x.procedimiento.analito],['Equipo',x.procedimiento.equipo],['Unidad',r.unidadMedida||'Cualitativo'],['Resultado informado',informado(r)],['Fecha de procesamiento',fecha(r.fechaProcesamiento)],['Fecha de envío',fecha(r.fechaEnvio)],['Estado',estado(x.estado).textContent]]);
}
async function envio(ctx,r,pre=null){
    const m=abrir(ctx,'Registrar envío PEEC','Constancia de envío externo ya realizado o simulación ficticia en pruebas. No transmite datos.','Registrar envío');
    try{
        const [s,filas]=await Promise.all([m.leer(pref(r._id)),listaResultados(m,r,'capturado')]);if(!m.actual())return;
        validaResumen(s,r);if(s.ronda.estado!=='abierta'||s.inconsistencias.length||filas.some(x=>!x.compatible)||filas.length!==s.estados.capturado||!filas.length)throw new Error('No hay resultados capturados compatibles o cambió el estado de la ronda.');
        const completo=s.estados.pendiente===0&&filas.length<=500;
        const modo=campo('Modo',{opciones:[['parcial','Seleccionar resultados'],...(completo?[['completo','Todos los capturados pendientes de envío']]:[])],v:pre?'parcial':completo?'completo':'parcial',requerido:true,ancho:true});
        const f=campo('Fecha del envío',{tipo:'date',requerido:true}),ref=campo('Folio o referencia (opcional)',{max:200});
        const motivo=campo('Motivo de envío fuera de plazo',{max:1000,ancho:true});grid(m.campos,modo,f,ref,motivo);
        const listado=el('div');m.campos.append(listado);
        let seleccion=()=>[];const conf=checkbox('Confirmo que registro el envío ya realizado o simulado en el entorno de pruebas.');m.campos.append(conf);
        const contar=nota('');m.campos.append(contar);
        function actualizar(){const xs=modo.i.value==='completo'?filas:seleccion();listado.hidden=modo.i.value==='completo';const tardio=!!f.i.value&&f.i.value>dia(s.ronda.fechaLimiteEnvio);motivo.l.hidden=!tardio;motivo.i.required=tardio;contar.textContent=xs.length+' resultado(s) a registrar. El servidor comprobará las condiciones del envío.';m.listo(xs.length>0&&xs.length<=500);}
        seleccion=escoger(listado,filas,new Set(pre?[pre]:[]),actualizar);modo.i.addEventListener('change',actualizar);f.i.addEventListener('change',actualizar);actualizar();
        m.submit(async()=>{
            const xs=modo.i.value==='completo'?filas:seleccion();
            const body=cuerpoEnvio(s.ronda,{modo:modo.i.value,fechaEnvio:f.i.value,referenciaEnvio:ref.i.value,motivoEnvioTardio:motivo.i.value,confirmar:confirmar(conf)},xs);
            // Para modo completo comprobar de nuevo que la selección visible no cambió.
            if(body.modo==='completo'){const ahora=await listaResultados(m,r,'capturado');if(ahora.length!==xs.length||ahora.some(a=>!xs.some(b=>a.resultado?._id===b.resultado?._id&&a.resultado?.updatedAt===b.resultado?.updatedAt)))throw new Error('Cambió la selección. Cierra y actualiza antes de registrar.');}
            const respuesta=await m.enviar('envios/ronda/'+r._id,'POST',body);m.exito('Envío documental registrado: '+respuesta.total+' resultado(s).');
        });
    }catch(e){m.mensaje(e.message,true);}
}
function informeCampos(parent,x,prev){
    const card=el('section',undefined,'informe-fila'),r=x.resultado;
    card.append(el('h4',x.codigoMuestra+' · '+x.procedimiento.analito),nota([x.procedimiento.equipo,'Informado: '+(informado(r)??'—')+' '+(r.unidadMedida||''),'Envío: '+fecha(r.fechaEnvio)].join(' · ')));
    const campos={};
    function f(k,t,o={}){campos[k]=campo(t,{v:original(prev,k)??'',...o});return campos[k];}
    if(r.tipoResultado==='cuantitativo'){
        grid(card,f('unidadMedida','Unidad que figura en el informe',{v:prev?.unidadMedida??'',max:80,requerido:true}),f('valorAsignado','Valor asignado',{max:80}),f('desviacionEstandarPEEC','DE de evaluación PEEC',{max:80}),f('puntajeZProveedor','Z informado por el proveedor',{max:80}));
        card.append(nota('Unidad enviada: '+r.unidadMedida+'. Los valores numéricos son opcionales si el proveedor no los informa. No se convierten unidades ni se calcula Z en este formulario.'));
    }else if(r.tipoResultado==='cualitativo'){
        grid(card,f('resultadoEsperado','Resultado esperado (si se informa)',{max:200,ancho:true}));
    }else throw new Error('Tipo de resultado incompatible.');
    grid(card,f('clasificacionProveedor','Clasificación exacta del proveedor',{max:200}),f('criterioProveedor','Criterio del proveedor (si se informa)',{max:2000,ancho:true}));
    parent.append(card);
    return {card,leer:()=>Object.fromEntries(Object.entries(campos).map(([k,v])=>[k,v.i.value]))};
}
async function informeForm(ctx,r,pre=null,prevId=null){
    const correccion=!!prevId,m=abrir(ctx,correccion?'Nueva versión del informe':'Registrar informe PEEC','Transcribe el informe externo sin inventar datos. El sistema conserva la referencia y los valores originales.',correccion?'Guardar nueva versión':'Registrar informe');
    try{
        const [s,filas,prev]=await Promise.all([m.leer(pref(r._id)),listaResultados(m,r,correccion?'informe_recibido':'enviado'),correccion?m.leer('informes/'+validarId(prevId)):null]);if(!m.actual())return;
        validaResumen(s,r);
        if(s.ronda.estado!=='abierta'||s.inconsistencias.length)throw new Error('La ronda no permite registrar informes.');
        const xs=correccion?filas.filter(x=>x.informe?._id===prevId&&x.informe?.version===prev.version):filas.filter(x=>x.resultado?.informeId==null);
        if(!xs.length||xs.some(x=>!x.compatible)||correccion&&(prev.rondaId!==r._id||!Array.isArray(prev.filas)||!Array.isArray(prev.resultadosIds)||xs.length!==prev.resultadosIds.length||xs.some(x=>!prev.resultadosIds.includes(x.resultado._id)||!prev.filas.some(f=>f.resultadoId===x.resultado._id))))throw new Error('No existen resultados compatibles o el informe ya no es vigente y corregible.');
        const codigo=campo('Código del informe',{v:prev?.codigo,max:100,requerido:true,readonly:correccion}),f=campo('Fecha de recepción',{tipo:'date',v:dia(prev?.fechaRecepcion),requerido:true}),origen=campo('Origen del informe',{opciones:[['','Seleccionar'],...origenes],v:prev?.origen,requerido:true}),ref=campo('Referencia al documento',{v:prev?.referenciaDocumento,max:500});
        const obs=campo('Observaciones (opcional)',{v:prev?.observaciones,max:5000,ancho:true,tipo:'textarea'}),motivo=correccion?campo('Motivo de la nueva versión',{max:1000,requerido:true,ancho:true}):null;
        grid(m.campos,codigo,f,origen,ref,obs,...(motivo?[motivo]:[]));m.campos.append(nota('La referencia puede ser el nombre del PDF, folio o ubicación documental. Este punto registra la referencia; no sube archivos ni los envía al proveedor.'));
        origen.i.addEventListener('change',()=>{ref.i.required=origen.i.value!=='captura_manual'&&!!origen.i.value;});ref.i.required=!!origen.i.value&&origen.i.value!=='captura_manual';
        const seleccion=el('div'),form=el('div');m.campos.append(el('h3','Resultados incluidos','separador'),seleccion,form);
        const conf=checkbox('Confirmo que los datos corresponden al informe recibido (o ficticio de pruebas). No se emitirá una interpretación clínica.');m.campos.append(conf);
        const campos=new Map();let elegidos=()=>xs;
        function actualizar(){
            const sel=elegidos(),ids=new Set(sel.map(x=>x.resultado._id));
            for(const [id,o] of campos)if(!ids.has(id)){o.card.remove();campos.delete(id);}
            for(const x of sel)if(!campos.has(x.resultado._id))campos.set(x.resultado._id,informeCampos(form,x,prev?.filas.find(y=>y.resultadoId===x.resultado._id)));
            m.listo(sel.length>0&&sel.length<=500);
        }
        if(!correccion)elegidos=escoger(seleccion,xs,new Set(pre?[pre]:xs.length===1?[xs[0].resultado._id]:[]),actualizar);
        else seleccion.append(nota('La versión incluye exactamente los mismos '+xs.length+' resultados del informe anterior.'));
        actualizar();
        m.submit(async()=>{
            const body=cuerpoInforme(s.ronda,{codigo:codigo.i.value,fechaRecepcion:f.i.value,origen:origen.i.value,referenciaDocumento:ref.i.value,observaciones:obs.i.value,motivoCorreccion:motivo?.i.value,confirmar:confirmar(conf)},elegidos().map(registro=>({registro,datos:campos.get(registro.resultado._id).leer()})),prev);
            const ruta='informes/ronda/'+r._id+(correccion?'/version/'+prev._id:'');const guardado=await m.enviar(ruta,'POST',body);m.exito('Informe '+guardado.codigo+' · versión '+guardado.version+' registrado.');
        });
    }catch(e){m.mensaje(e.message,true);}
}
function mostrarFila(parent,f){
    const pares=[['Unidad',f.unidadMedida||'Cualitativo']];
    if(f.tipoResultado==='cuantitativo')pares.push(['Valor asignado',original(f,'valorAsignado')],['DE de evaluación',original(f,'desviacionEstandarPEEC')],['Z del proveedor',original(f,'puntajeZProveedor')]);
    else pares.push(['Resultado esperado',f.resultadoEsperado]);
    pares.push(['Clasificación del proveedor',f.clasificacionProveedor],['Criterio del proveedor',f.criterioProveedor]);
    detalle(parent,pares.map(([k,v])=>[k,v??'No informado']));
}
async function verInforme(ctx,r,id){
    const m=abrir(ctx,'Informe PEEC','Consulta documental de la versión almacenada.','');
    try{
        const d=await m.leer('informes/'+validarId(id));if(!m.actual())return;
        if(d.rondaId!==r._id||!Array.isArray(d.filas))throw new Error('Informe ajeno a la ronda.');
        detalle(m.campos,[['Código',d.codigo],['Versión',d.version],['Recepción',fecha(d.fechaRecepcion)],['Origen',origenes.find(([k])=>k===d.origen)?.[1]||d.origen],['Documento',d.referenciaDocumento],['Observaciones',d.observaciones],['Motivo de corrección',d.motivoCorreccion]]);
        const xs=await listaResultados(m,r);if(!m.actual())return;
        for(const f of d.filas){const x=xs.find(x=>x.resultado?._id===f.resultadoId),card=el('section',undefined,'informe-fila');card.append(el('h4',x?x.codigoMuestra+' · '+x.procedimiento.analito:'Resultado '+f.resultadoId));mostrarFila(card,f);m.campos.append(card);}
        if(d.anteriorId)m.campos.append(boton('Consultar versión anterior',()=>void verInforme(ctx,r,d.anteriorId)));
    }catch(e){m.mensaje(e.message,true);}
}
async function revision(ctx,r,x){
    const m=abrir(ctx,'Revisión documental',x.codigoMuestra+' · '+x.procedimiento.analito,'Confirmar revisión');
    try{
        const [s,d]=await Promise.all([m.leer(pref(r._id)),m.leer('informes/'+validarId(x.informe?._id))]);if(!m.actual())return;
        validaResumen(s,r);if(s.ronda.estado!=='abierta'||s.inconsistencias.length||d.rondaId!==r._id||d.version!==x.informe.version)throw new Error('Informe incompatible o ronda no disponible.');
        const f=d.filas.find(f=>f.resultadoId===x.resultado._id);if(!f)throw new Error('El informe no contiene el resultado.');
        detalleResultado(m.campos,x);
        detalle(m.campos,[['Informe',d.codigo+' · v'+d.version],['Documento',d.referenciaDocumento],['Recepción',fecha(d.fechaRecepcion)]]);
        mostrarFila(m.campos,f);
        if(x.datosNoInformados?.length)m.campos.append(nota('Datos no informados por el proveedor: '+x.datosNoInformados.map(k=>camposFaltantes[k]||k).join(', ')+'. No se sustituyen por cero.'));
        const obs=campo('Observaciones de revisión',{max:1000,requerido:true,ancho:true,tipo:'textarea'});grid(m.campos,obs);
        const conf=checkbox('Confirmo que revisé la transcripción, identidad, unidad y versión del informe. Esto no acredita desempeño clínico.');m.campos.append(conf);m.listo();
        m.submit(async()=>{const body=cuerpoRevision(x,d,obs.i.value,confirmar(conf));await m.enviar(pref(r._id)+'/resultados/'+validarId(x.resultado._id)+'/revisar','POST',body);m.exito('Revisión documental confirmada.');});
    }catch(e){m.mensaje(e.message,true);}
}
async function cerrarRonda(ctx,r){
    const m=abrir(ctx,'Cerrar ronda documental','No permite más escrituras en el flujo documental de la ronda. Las evaluaciones analíticas son independientes.','Cerrar ronda');
    try{
        const s=validaResumen(await m.leer(pref(r._id)),r);if(!m.actual())return;
        if(!s.puedeCerrar||s.inconsistencias.length)throw new Error(s.motivosBloqueo.join(' ')||'Cierre bloqueado.');
        detalle(m.campos,[['Ronda',r.codigo],['Resultados revisados',s.estados.revisado],['Con datos de proveedor no informados',s.resultadosConDatosProveedorNoInformados]]);
        const motivo=campo('Motivo del cierre documental',{max:1000,requerido:true,ancho:true,tipo:'textarea'});grid(m.campos,motivo);
        const conf=checkbox('Confirmo el cierre documental de esta ronda. No representa aprobación clínica.');m.campos.append(conf);m.listo();
        m.submit(async()=>{await m.enviar(pref(r._id)+'/cerrar','POST',cuerpoCierre(s,motivo.i.value,confirmar(conf)));m.exito('Ronda cerrada documentalmente.');});
    }catch(e){m.mensaje(e.message,true);}
}
function aviso(parent,t,error=false){const p=el('p',t,error?'mensaje error':'nota');p.setAttribute('role','status');parent.append(p);return p;}
function verRegistro(ctx,r,x){
    if(x.informe)return void verInforme(ctx,r,x.informe._id);
    const m=abrir(ctx,'Resultado de la ronda',x.codigoMuestra+' · '+x.procedimiento.analito,'');
    if(x.resultado)detalleResultado(m.campos,x);
    else detalle(m.campos,[['Muestra',x.codigoMuestra],['Analito',x.procedimiento.analito],['Estado','Pendiente de captura']]);
}
function loteDetalle(ctx,l){
    const m=abrir(ctx,'Constancia de envío PEEC','Registro documental. No representa una transmisión electrónica.','');
    detalle(m.campos,[['Identificador del lote',l.loteEnvioId],['Fecha de envío',fecha(l.fechaEnvio)],['Referencia',l.referenciaEnvio],['Cantidad',l.total],['Plazo registrado',fecha(l.fechaLimiteEnvio)],['Fuera de plazo',l.fueraPlazo?'Sí':'No'],['Motivo de retraso',l.motivoEnvioTardio]]);
}
async function montar(ctx,r,parent){
    parent.replaceChildren(el('h3','Seguimiento documental PEEC'));const carga=aviso(parent,'Consultando el estado de la ronda…');
    try{
        const s=validaResumen(await api.get(pref(r._id),{},ctx.signal),r);
        if(!ctx.vigente())return;
        carga.remove();
        const resumen=el('div',undefined,'flujo-resumen');
        for(const k of estadoLista){const b=el('div',undefined,'tarjeta');b.append(el('span',etiquetas[k]),el('strong',s.estados[k],'numero'));resumen.append(b);}
        parent.append(resumen);
        const escritura=!ctx.soloLectura&&s.ronda.estado==='abierta'&&!s.inconsistencias.length;
        const acciones=el('div',undefined,'peec-botones flujo-acciones');
        if(escritura){
            if(s.estados.capturado>0)acciones.append(boton('Registrar envío',()=>void envio(ctx,r),'primario'));
            if(s.estados.enviado>0)acciones.append(boton('Registrar informe',()=>void informeForm(ctx,r),'primario'));
            if(s.puedeCerrar)acciones.append(boton('Cerrar ronda documental',()=>void cerrarRonda(ctx,r),'peligro compacto'));
        }
        if(acciones.childElementCount)parent.append(acciones);
        if(s.inconsistencias.length)aviso(parent,'Inconsistencias de trazabilidad: '+s.inconsistencias.length+'. Operaciones bloqueadas; consulta al responsable.',true);
        if(s.ronda.estado==='abierta'&&!s.puedeCerrar)aviso(parent,'Cierre pendiente: '+s.motivosBloqueo.join(' '));
        if(s.ronda.estado==='cerrada')aviso(parent,'Cierre documental registrado el '+fecha(s.ronda.fechaCierre)+'. No equivale a dictamen clínico.');
        const tabs=el('div',undefined,'flujo-pestanas'),area=el('div',undefined,'flujo-area');parent.append(tabs,area);
        const vistas=[['resultados','Resultados y revisión'],['envios','Envíos registrados'],['informes','Informes y versiones'],['auditoria','Auditoría']];
        let tab='resultados',pagina=1,filtro='',epoca=0,control=null;
        const bs=vistas.map(([k,t])=>{const b=boton(t,()=>{tab=k;pagina=1;filtro='';void consulta();});b.dataset.vista=k;tabs.append(b);return b;});
        async function consulta(){
            const actual=++epoca;control?.abort();const c=new AbortController();control=c;
            const signal=AbortSignal.any([ctx.signal,c.signal]);const vivo=()=>ctx.vigente()&&!signal.aborted&&actual===epoca;
            bs.forEach(b=>b.setAttribute('aria-pressed',String(tab===b.dataset.vista)));
            area.replaceChildren();
            if(tab==='resultados'){
                const l=campo('Estado',{opciones:[['','Todos'],...estadoLista.map(k=>[k,etiquetas[k]])],v:filtro});l.i.addEventListener('change',()=>{filtro=l.i.value;pagina=1;void consulta();});l.l.className='flujo-filtro';area.append(l.l);
            }
            const cuerpo=el('div');area.append(cuerpo);aviso(cuerpo,'Consultando…');
            try{
                const ruta=tab==='envios'?'envios/ronda/'+r._id:tab==='informes'?'informes/ronda/'+r._id:pref(r._id)+'/'+tab;
                const d=await api.get(ruta,tab==='envios'?{}:{pagina,limite:15,...(tab==='resultados'&&filtro?{estado:filtro}:{})},signal);
                if(!vivo())return;
                if(!Array.isArray(d.registros)||!Number.isSafeInteger(d.total)||d.total<0||(tab!=='envios'&&d.registros.length>15))throw new Error('Consulta documental inválida.');
                cuerpo.replaceChildren();
                if(tab==='resultados'){
                    const columnas=[col('Muestra','codigoMuestra'),col('Analito',x=>x.procedimiento.analito),col('Unidad',x=>x.procedimiento.unidadMedida||'Cualitativo'),col('Informado',x=>informado(x.resultado)),col('Estado',x=>estado(x.estado)),col('Informe',x=>x.informe?x.informe.codigo+' · v'+x.informe.version:'—'),col('Clasificación',x=>x.resultado?.clasificacionProveedor)];
                    cuerpo.append(construirTabla({titulo:'Resultados y revisión documental',columnas},d,x=>{
                        const b=el('div',undefined,'acciones-fila');b.append(boton('Ver',()=>verRegistro(ctx,r,x)));
                        if(escritura&&x.compatible&&x.resultado){
                            if(x.estado==='capturado')b.append(boton('Envío',()=>void envio(ctx,r,x.resultado._id)));
                            if(x.estado==='enviado')b.append(boton('Informe',()=>void informeForm(ctx,r,x.resultado._id)));
                            if(x.estado==='informe_recibido'&&x.informe)b.append(boton('Revisar',()=>void revision(ctx,r,x),'primario compacto'));
                        }
                        return b;
                    }));
                }else if(tab==='envios'){
                    if(d.resultadosSinLote)aviso(cuerpo,'Hay '+d.resultadosSinLote+' resultados enviados sin lote asociado.',true);
                    cuerpo.append(construirTabla({titulo:'Envíos registrados',columnas:[col('Fecha',x=>fecha(x.fechaEnvio)),col('Referencia','referenciaEnvio'),col('Resultados','total'),col('Plazo',x=>x.fueraPlazo?'Fuera de plazo':'En plazo')]},d,l=>boton('Ver lote',()=>loteDetalle(ctx,l))));
                }else if(tab==='informes'){
                    const sustituidos=new Set(d.registros.map(x=>x.anteriorId).filter(Boolean));
                    cuerpo.append(construirTabla({titulo:'Informes y versiones',columnas:[col('Código','codigo'),col('Versión','version'),col('Recepción',x=>fecha(x.fechaRecepcion)),col('Documento','referenciaDocumento'),col('Resultados',x=>x.resultadosIds?.length??'—')]},d,x=>{
                        const b=el('div',undefined,'acciones-fila');b.append(boton('Consultar',()=>void verInforme(ctx,r,x._id)));
                        if(escritura&&!sustituidos.has(x._id))b.append(boton('Nueva versión',()=>void informeForm(ctx,r,null,x._id)));return b;
                    }));
                    if(!ctx.soloLectura)cuerpo.append(nota('La corrección solo procede sobre una versión vigente sin revisión ni evaluación. El servidor verifica estas condiciones.'));
                }else{
                    cuerpo.append(construirTabla({titulo:'Auditoría de la ronda',columnas:[col('Fecha',x=>typeof x.fecha==='string'?x.fecha.replace('T',' ').slice(0,19)+' UTC':'—'),col('Entidad','entidad'),col('Operación','accion')]},d,x=>boton('Ver detalle',()=>{const m=abrir(ctx,'Auditoría documental','Evento registrado por el servidor.','');detalle(m.campos,[['Fecha',x.fecha],['Entidad',x.entidad],['ID de entidad',x.entidadId],['Operación',x.accion],['Usuario UID',x.usuarioUid],['Detalle',x.detalle]]);})));
                }
                if(tab!=='envios'){
                    const p=el('div',undefined,'paginacion'),n=Math.max(1,Math.ceil(d.total/15)),a=boton('Anterior',()=>{pagina--;void consulta();}),b=boton('Siguiente',()=>{pagina++;void consulta();});a.disabled=pagina<=1;b.disabled=pagina>=n;p.append(a,el('span','Página '+pagina+' de '+n),b);cuerpo.append(p);
                }
            }catch(e){if(vivo()){cuerpo.replaceChildren();aviso(cuerpo,e.message,true);}}
        }
        void consulta();
    }catch(e){if(ctx.vigente()){parent.replaceChildren(el('h3','Seguimiento documental PEEC'));aviso(parent,e.message,true);}}
}
window.CCEFlujoPEEC=Object.freeze({montar,validar:Object.freeze({calendario,decimal,cuerpoEnvio,cuerpoFila,cuerpoInforme,cuerpoRevision,cuerpoCierre,validaResumen})});
})();
