'use strict';
// Resolucion pura de la especificacion ETa versionada. No conecta a MongoDB ni modifica el catalogo.
const Decimal=require('decimal.js');
const {POLITICA_CCE_V2:p}=require('../config/criteriosEvaluacionCCE_V2');
const D=Decimal.clone({precision:50,rounding:Decimal.ROUND_HALF_EVEN});
const estados=['propuesta','autorizada','sustituida','retirada','descartada'];
const autorizados=['autorizada','sustituida','retirada'];
const fuentes=['resultados_clinicos','variacion_biologica','estado_del_arte','normativa','criterio_externo_adoptado','fabricante','otra'];
const error=(status,codigo)=>Object.assign(new Error(codigo),{status,codigo,esErrorCCE:true});
const exigir=(x,codigo)=>{if(!x)throw error(409,codigo);};
const oid=v=>v!=null&&/^[a-f0-9]{24}$/i.test(String(v));
const version=v=>Number.isSafeInteger(v)&&v>=1;
const texto=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const fecha=v=>{
    const s=v instanceof Date&&Number.isFinite(v.getTime())?v.toISOString():v;
    exigir(typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s,'fecha_eta_invalida');
    return s;
};
const decimal=v=>new D(String(v));
const positivo=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const opcional=v=>v==null||(typeof v==='number'&&Number.isFinite(v));
function inicioDiaEnZona(d,zona){
    const iso=d+'T00:00:00.000Z';
    if(typeof d!=='string'||!/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(d)||!Number.isFinite(Date.parse(iso))||new Date(iso).toISOString()!==iso)throw error(400,'fecha_peec_invalida');
    let f;
    try{f=new Intl.DateTimeFormat('en-CA',{timeZone:zona,calendar:'gregory',numberingSystem:'latn',year:'numeric',month:'2-digit',day:'2-digit'});}
    catch{throw error(503,'zona_horaria_laboratorio_invalida');}
    function dia(ms){
        const a=Object.fromEntries(f.formatToParts(new Date(ms)).map(x=>[x.type,x.value]));
        return a.year.padStart(4,'0')+'-'+a.month+'-'+a.day;
    }
    // Encuentra el primer instante del dia local (sin suponer un offset fijo ni 24h por dia).
    let lo=Date.parse(iso)-36*3600000,hi=Date.parse(iso)+36*3600000;
    while(lo+1<hi){const m=Math.floor((lo+hi)/2);if(dia(m)<d)lo=m;else hi=m;}
    if(dia(hi)!==d||dia(hi-1)>=d)throw error(400,'fecha_local_no_existente_o_ambigua');
    return new Date(hi).toISOString();
}
function confirmar(x={}){
    if(!x||Object.getPrototypeOf(x)!==Object.prototype||Object.keys(x).some(k=>!['aplicabilidadConfirmada','justificacionAplicabilidad'].includes(k)))throw error(400,'criterio_eta_invalido');
    if(x.aplicabilidadConfirmada!==undefined&&typeof x.aplicabilidadConfirmada!=='boolean')throw error(400,'confirmacion_eta_invalida');
    const confirmado=x.aplicabilidadConfirmada===true;
    if(confirmado&&!texto(x.justificacionAplicabilidad,2000))throw error(400,'justificacion_eta_requerida');
    if(!confirmado&&x.justificacionAplicabilidad!=null)throw error(400,'justificacion_eta_sin_confirmacion');
    return {aplicabilidadConfirmada:confirmado,justificacionAplicabilidad:confirmado?x.justificacionAplicabilidad.trim():null};
}
function historiaValida(lista,procedimientoId,procedimientoVersion,unidad){
    exigir(Array.isArray(lista)&&lista.length<=500,'historial_eta_invalido_o_excesivo');
    const ids=new Set(),vs=new Set(),out=[];
    for(const x of lista){
        exigir(x&&oid(x._id)&&oid(x.procedimientoId)&&String(x.procedimientoId)===procedimientoId&&x.procedimientoVersion===procedimientoVersion&&version(x.version)&&estados.includes(x.estado)&&
            !ids.has(String(x._id))&&!vs.has(x.version),'identidad_o_version_eta_incompatible');
        exigir(x.unidadMedida===unidad,'unidad_eta_incompatible');
        ids.add(String(x._id));vs.add(x.version);
        const autorizada=autorizados.includes(x.estado),cerrada=['sustituida','retirada','descartada'].includes(x.estado);
        let inicio=null,fin=null;
        if(autorizada){
            exigir(texto(x.autorizadoPor,128)&&texto(x.motivoAutorizacion,1000)&&x.fechaInicioVigencia!=null,'autorizacion_eta_incompleta');
            inicio=fecha(x.fechaInicioVigencia);
        }else exigir(x.autorizadoPor==null&&x.motivoAutorizacion==null&&x.fechaInicioVigencia==null,'autorizacion_eta_incompatible');
        if(cerrada){
            exigir(texto(x.cerradoPor,128)&&texto(x.motivoCierre,1000)&&x.fechaCierre!=null,'cierre_eta_incompleto');
            const cierre=fecha(x.fechaCierre);
            if(autorizada){fin=fecha(x.fechaFinVigencia);exigir(fin===cierre&&fin>inicio,'vigencia_eta_incompatible');}
            else exigir(x.fechaFinVigencia==null,'vigencia_eta_incompatible');
        }else exigir(x.cerradoPor==null&&x.motivoCierre==null&&x.fechaCierre==null&&x.fechaFinVigencia==null,'cierre_eta_incompatible');
        out.push({x,inicio,fin});
    }
    out.sort((a,b)=>a.x.version-b.x.version);
    // Esta interfaz recibe toda la historia de la identidad de procedimiento, no una version elegida.
    for(let j=0;j<out.length;j++){
        const {x}=out[j];
        exigir(x.version===j+1&&(j===0?x.anteriorId==null:String(x.anteriorId)===String(out[j-1].x._id)),'historial_eta_incompleto');
    }
    return out;
}
function tramosValidos(x){
    exigir(Array.isArray(x.tramos)&&x.tramos.length>=1&&x.tramos.length<=30,'tramos_eta_invalidos');
    const ts=x.tramos.map((t,indice)=>{
        exigir(t&&opcional(t.minimoIncluido)&&opcional(t.maximoExcluido)&&['porcentual','absoluto','combinado'].includes(t.tipo),'tramo_eta_invalido');
        const min=t.minimoIncluido==null?null:decimal(t.minimoIncluido),max=t.maximoExcluido==null?null:decimal(t.maximoExcluido);
        exigir(!min||!max||min.lt(max),'tramo_eta_invertido');
        const usaP=t.tipo!=='absoluto',usaA=t.tipo!=='porcentual';
        exigir((usaP?positivo(t.porcentaje):t.porcentaje==null)&&(usaA?positivo(t.valorAbsoluto):t.valorAbsoluto==null)&&
            (t.tipo==='combinado'?['mayor','menor'].includes(t.seleccion):t.seleccion==null),'limites_eta_invalidos');
        return {t,indice,min,max};
    });
    ts.sort((a,b)=>a.min===null?(b.min===null?0:-1):b.min===null?1:a.min.comparedTo(b.min));
    for(let j=1;j<ts.length;j++)exigir(ts[j-1].max!==null&&ts[j].min!==null&&ts[j-1].max.lte(ts[j].min),'tramos_eta_solapados');
    return ts;
}
function resolverETaPEEC(peecCalculado,especificaciones,solicitud={},zonaHoraria=process.env.ZONA_HORARIA_LABORATORIO||'America/Mexico_City'){
    const c=confirmar(solicitud),v=peecCalculado,s=v?.procedencia,datos=v?.peec;
    exigir(v?.versionPolitica===p.version&&v.autorizaUsoClinico===false&&['metricas_peec_disponibles','metricas_peec_parciales','no_evaluable_peec','no_aplica_cualitativo'].includes(v.estado)&&
        s&&datos&&oid(s.procedimientoId)&&version(s.procedimientoVersion)&&oid(s.resultadoId)&&oid(s.informeId)&&version(s.informeVersion),'evidencia_peec_incompatible');
    const corte=inicioDiaEnZona(s.fechaProcesamiento,zonaHoraria);
    const salida={estado:'no_evaluable_eta',versionPolitica:p.version,alcance:'especificacion_exploratoria',autorizaUsoClinico:false,
        motivos:[],criterioAplicabilidad:c,procedimientoId:String(s.procedimientoId),procedimientoVersion:s.procedimientoVersion,
        resultadoId:String(s.resultadoId),informeId:String(s.informeId),informeVersion:s.informeVersion,
        fechaProcesamiento:s.fechaProcesamiento,zonaHoraria,instanteCorte:corte,unidadMedida:datos.unidadMedida??null,
        valorAsignado:datos.valorAsignado??null,valorAsignadoOriginal:datos.valorAsignadoOriginal??null,
        especificacion:null,tramo:null,componenteAplicado:null,etaPorcentual:null,etaPorcentualDecimal:null,
        limiteAbsolutoEquivalente:null,limiteAbsolutoDecimal:null};
    const bloquear=m=>{if(!salida.motivos.includes(m))salida.motivos.push(m);};
    if(datos.tipoResultado==='cualitativo'){salida.estado='no_aplica_cualitativo';bloquear('eta_numerico_no_aplica');return salida;}
    exigir(datos.tipoResultado==='cuantitativo'&&texto(datos.unidadMedida,80),'unidad_peec_incompatible');
    const historia=historiaValida(especificaciones,salida.procedimientoId,salida.procedimientoVersion,datos.unidadMedida);
    const candidatos=historia.filter(z=>z.inicio!==null&&z.inicio<corte&&(z.fin===null||z.fin>corte));
    if(candidatos.length!==1){bloquear(candidatos.length?'eta_ambigua_en_fecha':'sin_eta_autorizada_en_fecha');}
    if(!positivo(datos.valorAsignado))bloquear('valor_asignado_no_positivo_o_ausente');
    let a=null;
    const orig=datos.valorAsignadoOriginal;
    if(datos.valorAsignado!=null&&orig==null)bloquear('valor_asignado_original_ausente');
    else if(datos.valorAsignado!=null){
        exigir(typeof orig==='string'&&orig.length<=80&&/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(orig)&&
            typeof datos.valorAsignado==='number'&&Number.isFinite(datos.valorAsignado),'valor_asignado_invalido');
        a=new D(orig);exigir(a.isFinite()&&a.eq(decimal(datos.valorAsignado)),'original_asignado_incompatible');
    }else exigir(orig==null,'original_asignado_sin_valor');
    if(v.confirmaciones?.escalaRazonConfirmada!==true||!texto(v.confirmaciones?.justificacionEscala,2000))bloquear('escala_razon_no_confirmada');
    if(!c.aplicabilidadConfirmada)bloquear('aplicabilidad_eta_no_confirmada');
    if(candidatos.length!==1)return salida;
    const {x,inicio,fin}=candidatos[0],fuente=x.fuente;
    exigir(fuente&&fuentes.includes(fuente.tipo)&&texto(fuente.nombre,200)&&texto(fuente.version,150)&&texto(fuente.referencia,1000)&&texto(x.criterio,2000)&&texto(x.justificacion,2000),'fuente_eta_incompleta');
    salida.especificacion={especificacionId:String(x._id),version:x.version,procedimientoId:String(x.procedimientoId),
        procedimientoVersion:x.procedimientoVersion,estadoRegistrado:x.estado,unidadMedida:x.unidadMedida,
        fuente:{tipo:fuente.tipo,nombre:fuente.nombre,version:fuente.version,referencia:fuente.referencia},
        criterio:x.criterio,justificacion:x.justificacion,autorizadoPor:x.autorizadoPor,motivoAutorizacion:x.motivoAutorizacion,
        fechaInicioVigencia:inicio,fechaFinVigencia:fin,anteriorId:x.anteriorId==null?null:String(x.anteriorId),
        cerradoPor:x.cerradoPor??null,motivoCierre:x.motivoCierre??null,fechaCierre:x.fechaCierre==null?null:fecha(x.fechaCierre)};
    const ts=tramosValidos(x);
    if(a===null||a.lte(0))return salida;
    const seleccionados=ts.filter(q=>(q.min===null||a.gte(q.min))&&(q.max===null||a.lt(q.max)));
    if(seleccionados.length!==1){bloquear(seleccionados.length?'eta_tramo_ambiguo':'eta_asignado_fuera_de_tramos');return salida;}
    const {t,indice}=seleccionados[0];
    salida.tramo={indice,minimoIncluido:t.minimoIncluido??null,maximoExcluido:t.maximoExcluido??null,tipo:t.tipo,
        porcentaje:t.porcentaje??null,valorAbsoluto:t.valorAbsoluto??null,seleccion:t.seleccion??null};
    if(salida.motivos.length)return salida;
    const por=t.tipo==='absoluto'?null:decimal(t.porcentaje),abs=t.tipo==='porcentual'?null:decimal(t.valorAbsoluto);
    const porEnUnidad=por===null?null:a.times(por).div(100);
    let pct,limite,componente;
    if(t.tipo==='porcentual'){pct=por;limite=porEnUnidad;componente='porcentual';}
    else if(t.tipo==='absoluto'){pct=abs.div(a).times(100);limite=abs;componente='absoluto';}
    else {
        const cmp=porEnUnidad.comparedTo(abs);
        if(cmp===0){pct=por;limite=abs;componente='ambos_iguales';}
        else if((t.seleccion==='mayor'&&cmp>0)||(t.seleccion==='menor'&&cmp<0)){pct=por;limite=porEnUnidad;componente='porcentual';}
        else{pct=abs.div(a).times(100);limite=abs;componente='absoluto';}
    }
    const pn=pct.toNumber(),ln=limite.toNumber();
    if(!positivo(pn)||!positivo(ln)){bloquear('eta_equivalente_fuera_de_rango_numerico');return salida;}
    salida.componenteAplicado=componente;salida.etaPorcentual=pn;salida.etaPorcentualDecimal=pct.toString();
    salida.limiteAbsolutoEquivalente=ln;salida.limiteAbsolutoDecimal=limite.toString();
    salida.estado='eta_disponible';
    return salida;
}
module.exports={resolverETaPEEC,inicioDiaEnZona};
