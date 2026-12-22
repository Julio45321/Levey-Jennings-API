'use strict';
// Lectura CCI estrictamente por HTTP GET. Sin modelos ni conexion Mongo CCI.
const {crearConsultaCCI}=require('./consultaCCI_CCE_V2.service');
const {POLITICA_CCE_V2:p,validarCriterioCCI,validarPeriodoCCI,verificarSuficiencia}=require('../config/criteriosEvaluacionCCE_V2');
const {calcularPrecisionObservada}=require('../utils/precisionObservadaCCE_V2');
const BASE='http://127.0.0.1:3000';
const niveles=['Nivel 1','Nivel 2','Nivel 3'];
const estados=['registrada','pendiente_evaluacion','evaluacion_parcial','advertencia','aceptada','rechazada'];
const camposId=['ubicacionId','departamentoId','equipoId','analitoId','numeroSerie','metodoCCI','unidadCCI','versionConfiguracionCCI'];
const error=(status,mensaje)=>Object.assign(new Error(mensaje),{status,esErrorCCE:true});
const exigir=(x,m)=>{if(!x)throw error(502,m||'Evidencia CCI incompatible.');};
const oid=v=>typeof v==='string'&&/^[a-f0-9]{24}$/i.test(v);
const texto=v=>typeof v==='string'&&Boolean(v.trim())&&v.length<=200;
const positiva=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const entero=v=>Number.isSafeInteger(v)&&v>0;
const fecha=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const dia=v=>fecha(v)?v.slice(0,10):null;
const local=v=>{
    exigir(fecha(v),'Fecha de parametro CCI incompatible.');
    const partes=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:process.env.ZONA_HORARIA_LABORATORIO||'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(v)).map(x=>[x.type,x.value]));
    return partes.year+'-'+partes.month+'-'+partes.day;
};
const lista=(v,max)=>{exigir(Array.isArray(v)&&v.length<=max,'Listado CCI invalido o demasiado grande.');return v;};
const jsonClave=x=>JSON.stringify(x);
function identidadCompatible(origen,esperada){
    return camposId.every(k=>String(origen[k]??'')===String(esperada[k]??''));
}
function datosIdentidad(proc){
    const x=proc?.identidadCCI;
    if(!x||proc.tipoResultado!=='cuantitativo'||!texto(proc.unidadMedida)||
        !['ubicacionId','departamentoId','equipoId','analitoId'].every(k=>oid(String(x[k])))||
        !entero(x.versionConfiguracionCCI)||proc.unidadMedida!==x.unidadCCI)throw error(400,'Procedimiento cuantitativo CCE incompatible.');
    return {ubicacionId:String(x.ubicacionId),departamentoId:String(x.departamentoId),equipoId:String(x.equipoId),analitoId:String(x.analitoId),numeroSerie:x.numeroSerie,metodoCCI:x.metodoCCI??null,unidadCCI:x.unidadCCI,versionConfiguracionCCI:x.versionConfiguracionCCI};
}
function material(m,nivel,d,lote){
    if(!Array.isArray(m))return null;
    const xs=m.filter(x=>x?.control?.nivelControl===nivel);
    if(xs.length!==1)return null;
    const x=xs[0], out={};
    for(const k of ['control','reactivo','calibrador']){
        const y=x[k];
        if(!y||!texto(y.referencia)||!texto(y.lote)||!fecha(y.fechaCaducidad)||dia(y.fechaCaducidad)<d)return null;
        out[k]={referencia:y.referencia,lote:y.lote,fechaCaducidad:y.fechaCaducidad};
    }
    if(out.control.lote!==lote || !Number.isFinite(x.calibrador.valorAsignado)||
        ![x.control.minimo,x.control.media,x.control.maximo].every(Number.isFinite)||
        x.control.minimo>x.control.media||x.control.media>x.control.maximo)return null;
    Object.assign(out.control,{minimo:x.control.minimo,media:x.control.media,maximo:x.control.maximo});
    out.calibrador.valorAsignado=x.calibrador.valorAsignado;
    return out;
}
function clavesMedicion(m,identidad,range,day){
    return oid(m._id)&&oid(m.cicloEstadisticoId)&&typeof m.claveEstadistica==='string'&&/^[a-f0-9]{64}$/.test(m.claveEstadistica)&&
        m.departamentoId===identidad.departamentoId&&m.analitoId===identidad.analitoId&&m.equipoId===identidad.equipoId&&
        m.versionConfiguracion===identidad.versionConfiguracionCCI&&m.registroDiarioId===range.registroDiarioId&&m.corridaId===range._id&&
        dia(m.fecha)===day&&texto(m.lote)&&texto(m.prueba)&&texto(m.equipo)&&
        entero(m.numeroMedicion)&&m.numeroMedicion<=2&&Number.isFinite(m.valor);
}
async function jsonLimitado(r){
    const limite=5*1024*1024;
    exigir(r.body&&(r.headers.get('content-type')||'').toLowerCase().includes('application/json')&&Number(r.headers.get('content-length')||0)<=limite,'Respuesta CCI incompatible.');
    const reader=r.body.getReader(),partes=[];let total=0;
    try{
        for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limite){await reader.cancel();throw error(502,'Respuesta CCI demasiado grande.');}partes.push(Buffer.from(value));}
        return JSON.parse(Buffer.concat(partes).toString('utf8'));
    }catch(e){if(e.esErrorCCE)throw e;throw error(502,'JSON CCI invalido.');}finally{reader.releaseLock();}
}
function crearLectorPrecisionCCI(fetchImpl=globalThis.fetch){
    const catalogo=crearConsultaCCI(fetchImpl);
    async function get(ruta,auth,query={}){
        if(typeof auth!=='string'||auth.length>16391||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(auth))throw error(401,'Token CCI invalido.');
        const q=new URLSearchParams(query).toString();
        let r;try{r=await fetchImpl(BASE+ruta+(q?'?'+q:''),{method:'GET',headers:{Authorization:auth,Accept:'application/json'},
            redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000)});}catch{throw error(503,'Lectura CCI no disponible.');}
        if(!r.ok){await r.body?.cancel().catch(()=>{});throw error([401,403,404,409].includes(r.status)?r.status:503,'No fue posible recuperar evidencia CCI.');}
        return jsonLimitado(r);
    }
    async function rango(identidad,periodo,auth){
        const res=await get('/api/control/jornadas/rango',auth,{departamentoId:identidad.departamentoId,analitoId:identidad.analitoId,desde:periodo.inicio,hasta:periodo.fin});
        const corridas=lista(res.corridas,2000),vistos=new Set();
        for(const x of corridas){
            exigir(x&&oid(x._id)&&oid(x.equipoId)&&oid(x.registroDiarioId)&&dia(x.fechaCorrida)&&dia(x.fechaCorrida)>=periodo.inicio&&dia(x.fechaCorrida)<=periodo.fin&&
                estados.includes(x.estado)&&!vistos.has(x._id),'Rango CCI inconsistente.');
            vistos.add(x._id);
            const ms=lista(x.mediciones,6);
            exigir(ms.every(m=>m&&oid(m._id)&&m.corridaId===x._id&&niveles.includes(m.nivelControl)&&Number.isFinite(m.valor)&&(m.numeroMedicion==null||(entero(m.numeroMedicion)&&m.numeroMedicion<=2))&&['valida','pendiente_revision','excluida'].includes(m.estado))&&
                new Set(ms.map(m=>m._id)).size===ms.length,'Mediciones resumidas CCI inconsistentes.');
        }
        return corridas.filter(x=>x.equipoId===identidad.equipoId);
    }
    async function parametros(m,auth){
        const u=m.parametrosUtilizados;
        const res=await get('/api/control/parametros',auth,{prueba:m.prueba,nivelControl:m.nivelControl,lote:m.lote,equipo:m.equipo,version:String(u.version),estado:'validado'});
        const xs=lista(res.parametros,1000);
        exigir(res.total===xs.length,'Listado de parametros CCI inconsistente.');
        const hit=xs.filter(x=>x?._id===u.parametroId);
        if(hit.length!==1)return null;
        return hit[0];
    }
    // Se usa solo con una identidad de procedimiento obtenida por el servidor, no de la peticion web.
    async function consultar(proc,solicitud,auth){
        const identidad=datosIdentidad(proc);
        if(!solicitud||Object.keys(solicitud).some(k=>!['nivelControl','periodo','criterio'].includes(k))||!niveles.includes(solicitud.nivelControl))throw error(400,'Seleccione un nivel CCI.');
        const periodo=validarPeriodoCCI(solicitud.periodo),criterio=validarCriterioCCI(solicitud.criterio),nivel=solicitud.nivelControl;
        const actual=await catalogo.identidad(identidad.analitoId,auth);
        // La vista de diagnostico puede no tener procedimiento persistido.
        // Solo una procedencia completa permite componer una evaluacion PEEC posterior.
        const procedimientoPersistido=proc._id!=null||proc.familiaId!=null||proc.version!=null;
        if(procedimientoPersistido&&(!oid(String(proc._id))||!oid(String(proc.familiaId))||!entero(proc.version)))
            throw error(400,'Procedencia de procedimiento CCE incompleta.');
        const procedenciaProcedimiento=procedimientoPersistido?{procedimientoId:String(proc._id),
            familiaProcedimientoId:String(proc.familiaId),procedimientoVersion:proc.version}:null;
        const salida={estado:'no_evaluable_cci',versionPolitica:p.version,nivelControl:nivel,periodo,criterio,
            identidadCCI:identidad,unidadMedida:proc.unidadMedida,procedenciaProcedimiento,
            motivos:[],exclusiones:[],mediciones:[],grupos:[],calibraciones:[],estadisticos:null,
            alcance:'precision_observada_exploratoria',origen:'cci_v2_integracion_test',soloLectura:true};
        const bloquear=c=>{if(!salida.motivos.includes(c))salida.motivos.push(c);};
        if(!identidadCompatible(actual,identidad)){bloquear('identidad_cci_no_compatible');return salida;}
        const rr=await rango(identidad,periodo,auth);
        if(rr.some(r=>!r.mediciones.length))bloquear('corrida_sin_mediciones_en_resumen');
        const interes=rr.filter(r=>r.mediciones.some(m=>m.nivelControl===nivel));
        salida.corridasConsultadas=interes.length;
        // El origen admite numeroMedicion nulo (incluidos documentos antiguos sin el campo).
        // Es evidencia incompleta, no permiso para reconstruir el orden ni eliminar un valor.
        salida.corridasConNumeracionIncompleta=interes.filter(r=>r.mediciones.some(m=>m.numeroMedicion==null)).length;
        if(!interes.length){bloquear('sin_datos_del_nivel');return salida;}
        if(interes.length>90){bloquear('limite_consulta_demo_90_corridas');return salida;}
        const us=await get('/api/control/jornadas/'+interes[0].registroDiarioId+'/usos-calibrador/'+identidad.analitoId,auth,{
            departamentoId:identidad.departamentoId,equipoId:identidad.equipoId,desde:periodo.inicio,hasta:periodo.fin});
        const usos=lista(us.usos,2000);
        exigir(usos.every(x=>x&&oid(x._id)&&oid(x.registroDiarioId)&&x.departamentoId===identidad.departamentoId&&x.analitoId===identidad.analitoId&&x.equipoId===identidad.equipoId&&
            dia(x.fechaUso)&&dia(x.fechaUso)>=periodo.inicio&&dia(x.fechaUso)<=periodo.fin)&&new Set(usos.map(x=>x._id)).size===usos.length,'Calibraciones CCI inconsistentes.');
        salida.calibraciones=usos.map(x=>({usoId:x._id,fechaUso:x.fechaUso}));
        if(usos.length)bloquear('calibracion_en_periodo');
        const grupoMap=new Map(),paramCache=new Map(),medIds=new Set();
        for(const r of interes){
            const day=dia(r.fechaCorrida),rs=r.mediciones.filter(m=>m.nivelControl===nivel);
            // Una corrida relevante con numeracion incompleta en cualquier nivel no puede
            // sustentar la trazabilidad de su evaluacion conjunta. No imputar ni reordenar.
            const numeracionIncompleta=r.mediciones.some(m=>m.numeroMedicion==null);
            if(numeracionIncompleta)bloquear('numeracion_medicion_ausente');
            // La seleccion no debe esconder alertas o corridas rechazadas en la ventana.
            if(r.estado!=='aceptada'){
                bloquear('corrida_no_aceptada_en_periodo');
                for(const m of rs)salida.exclusiones.push({medicionId:m._id,corridaId:r._id,fecha:day,motivo:'corrida_'+r.estado});
                continue;
            }
            if(numeracionIncompleta){
                for(const m of rs)salida.exclusiones.push({medicionId:m._id,corridaId:r._id,fecha:day,motivo:'numeracion_medicion_ausente'});
                continue;
            }
            let d;
            try{d=await get('/api/control/corridas/'+r._id,auth);}
            catch(e){
                // El endpoint CCI devuelve 409 si el documento retrospectivo es inconsistente.
                // Dejar explicito que no hay evidencia evaluable, sin adivinar su contenido.
                if(!e.esErrorCCE||e.status!==409)throw e;
                bloquear('corrida_cci_conflicto_evidencia');
                for(const m of rs)salida.exclusiones.push({medicionId:m._id,corridaId:r._id,fecha:day,motivo:'corrida_cci_conflicto_evidencia'});
                continue;
            }
            const ms=lista(d.mediciones,6),seleccion=ms.filter(m=>m?.nivelControl===nivel);
            exigir(d.corridaId===r._id&&d.fechaCorrida===r.fechaCorrida&&d.estado===r.estado&&d.N===ms.length&&
                d.consultaRetrospectiva===true&&d.evaluacionRecalculada===false&&
                seleccion.length===rs.length&&seleccion.every(m=>rs.some(a=>a._id===m._id&&a.valor===m.valor&&a.estado===m.estado&&a.numeroMedicion===m.numeroMedicion))&&
                new Set(ms.map(m=>m?._id)).size===ms.length,'Corrida CCI cambio o no coincide con el resumen.');
            if(d.tipoCorrida!=='seguimiento'||d.evaluacionWestgard?.estado!=='sin_alertas'||d.evaluacionWestgard?.evaluacionCompleta!==true){
                bloquear('evidencia_westgard_incompleta');
                for(const m of rs)salida.exclusiones.push({medicionId:m._id,corridaId:r._id,fecha:day,motivo:'evidencia_westgard_incompleta'});
                continue;
            }
            const evFecha=d.evaluacionWestgard.fechaEvaluacion;
            if(!fecha(evFecha)||local(evFecha)<day||local(evFecha)>=periodo.fechaProcesamientoPEEC){
                bloquear('westgard_fuera_de_fecha_corte');
                for(const m of rs)salida.exclusiones.push({medicionId:m._id,corridaId:r._id,fecha:day,motivo:'westgard_fuera_de_fecha_corte'});
                continue;
            }
            for(const m of seleccion){
                exigir(!medIds.has(m._id),'Mediciones duplicadas entre corridas.');medIds.add(m._id);
                const u=m.parametrosUtilizados;
                const excluir=motivo=>{bloquear(motivo);salida.exclusiones.push({medicionId:m._id,corridaId:r._id,fecha:day,motivo});};
                if(m.tipoMedicion!=='seguimiento'||m.estado!=='valida'){excluir('medicion_no_elegible');continue;}
                if(!clavesMedicion(m,identidad,r,day)||!u||!oid(u.parametroId)||!entero(u.version)||!Number.isFinite(u.media)||!positiva(u.desviacionEstandar)||m.valor<0){
                    excluir('identidad_o_parametro_medicion_incompleto');continue;
                }
                const evidencia=d.evaluacionWestgard.medicionesEvaluadas;
                const evaluadas=Array.isArray(evidencia)?evidencia.filter(x=>x?.medicionId===m._id):[];
                if(evaluadas.length!==1||evaluadas[0].corridaId!==r._id||evaluadas[0].nivelControl!==nivel||
                    evaluadas[0].lote!==m.lote||evaluadas[0].fecha!==m.fecha||evaluadas[0].valor!==m.valor||
                    evaluadas[0].parametroId!==u.parametroId||evaluadas[0].version!==u.version||
                    evaluadas[0].mediaObjetivo!==u.media||evaluadas[0].desviacionEstandarObjetivo!==u.desviacionEstandar){
                    excluir('medicion_sin_evidencia_westgard');continue;
                }
                const materiales=material(r.materialesPorNivel,nivel,day,m.lote);
                if(!materiales){excluir('materiales_sin_evidencia_completa');continue;}
                const k=u.parametroId;
                if(!paramCache.has(k))paramCache.set(k,await parametros(m,auth));
                const a=paramCache.get(k);
                if(!a||a.estado!=='validado'||a.version!==u.version||a.cicloEstadisticoId!==m.cicloEstadisticoId||a.claveEstadistica!==m.claveEstadistica||
                    a.departamentoId!==m.departamentoId||a.analitoId!==m.analitoId||a.equipoId!==m.equipoId||a.versionConfiguracion!==m.versionConfiguracion||
                    a.nivelControl!==nivel||a.lote!==m.lote||a.prueba!==m.prueba||a.equipo!==m.equipo||a.media!==u.media||a.desviacionEstandar!==u.desviacionEstandar||
                    !fecha(a.fechaValidacion)||!fecha(a.fechaActivacion)||a.fechaValidacion>a.fechaActivacion||
                    local(a.fechaActivacion)>day||a.fechaActivacion>evFecha||(a.fechaDesactivacion!=null&&(!fecha(a.fechaDesactivacion)||a.fechaDesactivacion<=evFecha||local(a.fechaDesactivacion)<day))){
                    excluir('parametro_no_validado_o_no_vigente');continue;
                }
                const identidadGrupo={cicloEstadisticoId:m.cicloEstadisticoId,claveEstadistica:m.claveEstadistica,parametroId:k,parametroVersion:u.version,
                    versionConfiguracionCCI:m.versionConfiguracion,nivelControl:nivel,loteControl:m.lote,unidadMedida:proc.unidadMedida,materiales,
                    fechaValidacion:a.fechaValidacion,fechaActivacion:a.fechaActivacion,fechaDesactivacion:a.fechaDesactivacion??null};
                const clave=jsonClave(identidadGrupo);
                if(!grupoMap.has(clave))grupoMap.set(clave,{...identidadGrupo,mediciones:0,jornadas:new Set()});
                const g=grupoMap.get(clave);g.mediciones++;g.jornadas.add(day);
                salida.mediciones.push({medicionId:m._id,corridaId:r._id,registroDiarioId:r.registroDiarioId,fecha:m.fecha,valor:m.valor,
                    numeroMedicion:m.numeroMedicion,fechaEvaluacionWestgard:evFecha,cicloEstadisticoId:m.cicloEstadisticoId,parametroId:k,parametroVersion:u.version});
            }
        }
        salida.grupos=[...grupoMap.values()].map(g=>({...g,jornadas:g.jornadas.size}));
        if(grupoMap.size!==1)bloquear(grupoMap.size?'distintas_condiciones_analiticas':'sin_mediciones_elegibles');
        if(salida.mediciones.length>p.maxMediciones){bloquear('demasiadas_mediciones');return salida;}
        const rec=verificarSuficiencia({mediciones:salida.mediciones.length,jornadas:new Set(salida.mediciones.map(m=>dia(m.fecha))).size},criterio);
        salida.suficiencia=rec;rec.motivos.forEach(bloquear);
        const nueva=await catalogo.identidad(identidad.analitoId,auth);
        if(!identidadCompatible(nueva,identidad))bloquear('identidad_cci_cambio_durante_lectura');
        // Releer rango y usos para detectar modificaciones durante la captura de evidencia.
        const final=await rango(identidad,periodo,auth);
        const firma=xs=>jsonClave(xs.map(r=>({id:r._id,fecha:r.fechaCorrida,estado:r.estado,jornada:r.registroDiarioId,materiales:r.materialesPorNivel,mediciones:r.mediciones})));
        if(firma(final)!==firma(rr))bloquear('rango_cci_cambio_durante_lectura');
        const finalUs=await get('/api/control/jornadas/'+interes[0].registroDiarioId+'/usos-calibrador/'+identidad.analitoId,auth,{departamentoId:identidad.departamentoId,equipoId:identidad.equipoId,desde:periodo.inicio,hasta:periodo.fin});
        if(jsonClave(finalUs.usos)!==jsonClave(usos))bloquear('calibraciones_cambiaron_durante_lectura');
        if(salida.motivos.length)return salida;
        try{salida.estadisticos=calcularPrecisionObservada(salida.mediciones.map(m=>m.valor));salida.estado='precision_observada_disponible';}
        catch(e){if(!e.esErrorPrecisionCCE)throw e;bloquear(e.codigo);}
        return salida;
    }
    return Object.freeze({consultar});
}
module.exports={crearLectorPrecisionCCI,lectorPrecisionCCI:crearLectorPrecisionCCI()};
