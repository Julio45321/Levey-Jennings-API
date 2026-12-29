'use strict';
// Captura documental manual, separada de dictámenes y de reglas CCI.
const P=require('./instantaneaPreventivaCCE_V2');
const FORMATO='CCE-PACAL-REGISTRO-1',POLITICA='CCE-PACAL-COMPARACION-1',MAX_BYTES=128*1024;
const camposCtx=['ubicacionId','departamentoId','equipoId','analitoId'];
const error=P.error;
const exigir=(x,status,m)=>{if(!x)throw error(status,m);};
const plano=x=>x&&Object.getPrototypeOf(x)===Object.prototype;
const id=v=>{exigir(P.oid(v),400,'Identificador inválido.');return v;};
function exacto(o,ks){exigir(plano(o)&&Object.keys(o).every(k=>ks.includes(k))&&ks.every(k=>Object.hasOwn(o,k)),400,'Campos de registro PACAL incompatibles.');}
function texto(v,max,opcional=false){
    if(opcional&&v===null)return null;
    exigir(typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(v),400,'Texto inválido o incompleto.');
    return v.trim();
}
function fecha(v){
    exigir(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v,400,'Fecha de calendario inválida.');
    return v;
}
function hoy(d){
    const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:process.env.ZONA_HORARIA_LABORATORIO||'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).map(x=>[x.type,x.value]));
    return p.year+'-'+p.month+'-'+p.day;
}
function contexto(o){exacto(o,camposCtx);return Object.fromEntries(camposCtx.map(k=>[k,id(o[k])]));}
function contextoDesde(a){return contexto(Object.fromEntries(camposCtx.map(k=>[k,String(a?.[k]??'')])));}
const mismoContexto=(a,b)=>camposCtx.every(k=>String(a?.[k])===String(b?.[k]));
function numero(v,opcional=false,positivo=false){
    if(opcional&&v===null)return null;
    const original=texto(v,80);exigir(/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(original),400,'Introduce un número con punto decimal, sin unidad.');
    const n=Number(original);
    exigir(Number.isFinite(n)&&Math.abs(n)<=1e15&&(!positivo||n>0)&&!(n===0&&/[1-9]/.test(original.split(/[eE]/)[0])),400,'Valor numérico fuera del intervalo permitido.');
    return {original,valor:n===0?0:n};
}
function envio(b,ahora){
    exacto(b,['contexto','procedimientoId','procedimientoVersion','analisisId','ronda','muestra','fechaProcesamiento','fechaEnvio','resultadoEnviado','unidad','observaciones','confirmar']);
    exigir(b.confirmar===true,400,'Confirma la captura del resultado enviado.');
    const f=fecha(b.fechaProcesamiento),e=fecha(b.fechaEnvio);exigir(f<=e&&e<=hoy(ahora),400,'Las fechas de procesamiento y envío deben ser pasadas o de hoy, en orden.');
    exigir(Number.isSafeInteger(b.procedimientoVersion)&&b.procedimientoVersion>0,400,'Versión de procedimiento inválida.');
    return {contexto:contexto(b.contexto),procedimientoId:id(b.procedimientoId),procedimientoVersion:b.procedimientoVersion,analisisId:b.analisisId===null?null:id(b.analisisId),
        ronda:texto(b.ronda,100),muestra:texto(b.muestra,100),fechaProcesamiento:f,fechaEnvio:e,resultadoEnviado:numero(b.resultadoEnviado),unidad:texto(b.unidad,80),observaciones:texto(b.observaciones,1000,true)};
}
function informe(b,ahora,env,prev){
    exacto(b,['contexto','anteriorId','codigoInforme','fechaRecepcion','documento','unidad','resultadoLaboratorio','valorAsignado','desviacionProveedor','zProveedor','pivProveedor','clasificacionProveedor','criterioProveedor','observaciones','motivoCorreccion','confirmar']);
    exigir(b.confirmar===true,400,'Confirma la transcripción del informe.');
    const ctx=contexto(b.contexto);
    exigir(mismoContexto(ctx,env.contexto),409,'El envío no pertenece a esta selección.');
    const anteriorId=b.anteriorId===null?null:id(b.anteriorId);
    exigir((prev?prev._id:null)===anteriorId,409,'El informe vigente cambió. Actualiza antes de registrar.');
    const f=fecha(b.fechaRecepcion);
    exigir(f>=env.datos.fechaEnvio&&f<=hoy(ahora)&&(!prev||f>=prev.datos.fechaRecepcion),400,'Fecha de recepción incompatible con el envío o la versión anterior.');
    const unidad=texto(b.unidad,80);exigir(unidad===env.datos.unidad,400,'La unidad del informe debe coincidir exactamente con la del envío. No se convierten unidades.');
    const d={contexto:ctx,anteriorId,codigoInforme:texto(b.codigoInforme,100),fechaRecepcion:f,documento:texto(b.documento,500),unidad,
        resultadoLaboratorio:numero(b.resultadoLaboratorio,true),valorAsignado:numero(b.valorAsignado,true),
        desviacionProveedor:numero(b.desviacionProveedor,true,true),zProveedor:numero(b.zProveedor,true),pivProveedor:numero(b.pivProveedor,true),
        clasificacionProveedor:texto(b.clasificacionProveedor,200,true),criterioProveedor:texto(b.criterioProveedor,1000,true),observaciones:texto(b.observaciones,1000,true),motivoCorreccion:texto(b.motivoCorreccion,1000,true)};
    exigir(d.valorAsignado||d.resultadoLaboratorio||d.zProveedor||d.pivProveedor||d.clasificacionProveedor,400,'Transcribe al menos un resultado o clasificación del informe.');
    exigir(prev?d.motivoCorreccion!==null:d.motivoCorreccion===null,400,'Indica el motivo únicamente al registrar una corrección.');
    return d;
}
const key=(d,p)=>P.huella({contexto:d.contexto,familia:p.familiaId,anio:d.fechaProcesamiento.slice(0,4),ronda:d.ronda.normalize('NFKC').toUpperCase(),muestra:d.muestra.normalize('NFKC').toUpperCase()});
function snapshotAnalisis(arch,p,d,ahora){
    if(!arch){exigir(d.analisisId===null,409,'Análisis no encontrado.');return null;}
    const a=P.resumen(arch);
    exigir(a._id===d.analisisId&&a.procedimiento._id===p._id&&a.procedimiento.version===p.version&&P.identidadIgual(a.procedimiento.identidadCCI,p.identidadCCI)&&a.procedimiento.unidadMedida===d.unidad,409,'El análisis pertenece a otro procedimiento o configuración.');
    exigir(a.fechaGuardado<=ahora.toISOString()&&a.periodo.fechaProcesamientoPEEC<=d.fechaProcesamiento,409,'El análisis no corresponde al corte previsto para esta muestra.');
    return a;
}
const canonical=x=>JSON.parse(P.canon(x));
function construirEnvio(d,p,arch,ahora){
    exigir(p._id===d.procedimientoId&&p.version===d.procedimientoVersion&&p.unidadMedida===d.unidad&&mismoContexto(p.identidadCCI,d.contexto),409,'Procedimiento, unidad o contexto incompatible.');
    const a=snapshotAnalisis(arch,p,d,ahora);
    return canonical({formato:FORMATO,politica:POLITICA,tipo:'envio',version:1,claveCaso:key(d,p),contexto:d.contexto,procedimiento:p,datos:d,analisis:a,autorizaUsoClinico:false});
}
function comparar(env,d,fechaEnvioRegistro){
    const v=env.datos.resultadoEnviado.valor,a=d.valorAsignado?.valor,de=d.desviacionProveedor?.valor;
    const finito=n=>Number.isFinite(n)?(n===0?0:n):null;
    // Son cálculos de contraste locales; nunca reconstruyen clasificación, PIV o Z oficiales.
    const diferencia=a===undefined?null:finito(v-a);
    const diferenciaPorcentual=a===undefined||a<=0?null:finito((v-a)/a*100);
    const zCalculado=a===undefined||!(de>0)?null:finito((v-a)/de);
    const aPrev=env.analisis;
    let temporal='sin_analisis_vinculado';
    if(aPrev){
        // Fechas documentales de recepción sólo tienen precisión de día.
        const dia=hoy(new Date(aPrev.fechaGuardado)),captura=hoy(new Date(fechaEnvioRegistro));
        temporal=!aPrev.declaracionPreInforme?'sin_declaracion_pre_informe':
            dia>d.fechaRecepcion||captura>d.fechaRecepcion?'registro_posterior_a_recepcion_declarada':
            dia===d.fechaRecepcion||captura===d.fechaRecepcion?'mismo_dia_sin_hora_documental':
            'archivo_y_envio_registrados_antes_de_fecha_recepcion_declarada';
    }
    return {diferencia,diferenciaPorcentual,zCalculado,coincideResultadoInforme:d.resultadoLaboratorio===null?null:d.resultadoLaboratorio.valor===v,temporal,noDictamen:true};
}
function construirInforme(envDoc,env,d,prev){
    return canonical({formato:FORMATO,politica:POLITICA,tipo:'informe',version:prev?prev.version+1:1,claveCaso:env.claveCaso,contexto:env.contexto,
        envioId:String(envDoc._id),huellaEnvio:envDoc.huellaContenido,datos:d,comparacion:comparar(env,d,envDoc.fechaGuardado),autorizaUsoClinico:false});
}
function documento(c,uid,ahora){
    exigir(P.texto(uid,128)&&! /\s/.test(uid)&&ahora instanceof Date&&Number.isFinite(ahora.getTime()),400,'Autoría inválida.');
    const contenidoJSON=P.canon(c);exigir(Buffer.byteLength(contenidoJSON,'utf8')<=MAX_BYTES,409,'Registro demasiado extenso.');
    return {...c.contexto,tipo:c.tipo,version:c.version,claveCaso:c.claveCaso,creadoPor:uid,fechaGuardado:ahora,contenidoJSON,huellaContenido:P.huella(c),huellaRegistro:P.huella({c,uid,ahora})};
}
function verificar(doc){
    exigir(doc&&typeof doc.contenidoJSON==='string'&&Buffer.byteLength(doc.contenidoJSON,'utf8')<=MAX_BYTES,409,'Registro PACAL inválido.');
    let c;try{c=JSON.parse(doc.contenidoJSON);}catch{throw error(409,'Registro PACAL incompatible.');}
    exigir(c.formato===FORMATO&&c.politica===POLITICA&&c.autorizaUsoClinico===false&&['envio','informe'].includes(c.tipo)&&Number.isSafeInteger(c.version)&&c.version>0&&P.firma(c.claveCaso)&&P.canon(c)===doc.contenidoJSON,409,'Formato PACAL incompatible.');
    exigir(mismoContexto(c.contexto,c.datos?.contexto),409,'Contexto de datos incompatible.');
    const es=documento(c,doc.creadoPor,new Date(doc.fechaGuardado));
    for(const k of [...camposCtx,'tipo','version','claveCaso','huellaContenido','huellaRegistro'])exigir(String(es[k])===String(doc[k]),409,'Huella o identidad del registro PACAL incompatible.');
    if(c.tipo==='envio')exigir(c.version===1&&c.claveCaso===key(c.datos,c.procedimiento)&&mismoContexto(c.contexto,c.procedimiento.identidadCCI)&&c.procedimiento._id===c.datos.procedimientoId&&c.procedimiento.version===c.datos.procedimientoVersion&&c.procedimiento.unidadMedida===c.datos.unidad&&((c.analisis?c.analisis._id:null)===c.datos.analisisId),409,'Envío archivado incompatible.');
    else exigir(P.oid(c.envioId)&&P.firma(c.huellaEnvio)&&c.comparacion?.noDictamen===true,409,'Informe archivado incompatible.');
    return c;
}
function resumen(doc){
    const c=verificar(doc);
    return {_id:String(doc._id),fechaGuardado:new Date(doc.fechaGuardado).toISOString(),creadoPor:doc.creadoPor,huellaContenido:doc.huellaContenido,...c};
}
function verificarInforme(doc,envDoc,prev=null){
    const e=verificar(envDoc),i=verificar(doc);
    exigir(e.tipo==='envio'&&i.tipo==='informe'&&i.envioId===String(envDoc._id)&&i.huellaEnvio===envDoc.huellaContenido&&i.claveCaso===e.claveCaso&&mismoContexto(i.contexto,e.contexto)&&i.datos.unidad===e.datos.unidad,409,'Informe de otro envío.');
    exigir(i.version===(prev?prev.version+1:1)&&i.datos.anteriorId===(prev?prev._id:null),409,'Versión de informe incompatible.');
    exigir(new Date(doc.fechaGuardado)>=new Date(envDoc.fechaGuardado)&&(!prev||new Date(doc.fechaGuardado)>=new Date(prev.fechaGuardado)),409,'Cronología de archivo incompatible.');
    exigir(P.iguales(i.comparacion,comparar(e,i.datos,envDoc.fechaGuardado)),409,'Comparación archivada incompatible.');
    return resumen(doc);
}
module.exports={FORMATO,MAX_BYTES,camposCtx,error,exigir,id,contexto,contextoDesde,mismoContexto,envio,informe,construirEnvio,construirInforme,documento,verificar,resumen,verificarInforme,hoy,key,numero};
