'use strict';
const U=require('../utils/instantaneaPreventivaCCE_V2');
const {validarPeriodoCCI,validarCriterioCCI}=require('../config/criteriosEvaluacionCCE_V2');
const error=U.error,exigir=(ok,status,m)=>{if(!ok)throw error(status,m);};
const positivas=v=>Number.isSafeInteger(v)&&v>0;
const nivelesPermitidos=['Nivel 1','Nivel 2','Nivel 3'];
function claves(x,ks){exigir(x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k)),400,'Campos de análisis inválidos.');}
function id(x){exigir(U.oid(x),400,'Identificador inválido.');return x;}
function texto(x,max){exigir(typeof x==='string'&&U.texto(x.trim(),max),400,'Texto de análisis inválido.');return x.trim();}
function solicitud(b){
    claves(b,['procedimientoId','procedimientoVersion','especificacionId','especificacionVersion','periodo','niveles','referenciaEvaluacion','declaracionPreInforme','confirmar']);
    exigir(b.confirmar===true&&typeof b.declaracionPreInforme==='boolean'&&positivas(b.procedimientoVersion)&&positivas(b.especificacionVersion),400,'Confirma el registro exploratorio y las versiones.');
    const q=b.periodo;claves(q,['desde','hasta','fechaCorte','escala','comparabilidad','justificacion']);
    exigir(q.escala==='true'&&q.comparabilidad==='true',400,'Confirma la escala y comparabilidad.');
    let periodo,criterio;
    try{periodo=validarPeriodoCCI({inicio:q.desde,fin:q.hasta,fechaProcesamientoPEEC:q.fechaCorte});
        criterio=validarCriterioCCI({minMediciones:20,minJornadas:10,justificacion:texto(q.justificacion,500),escalaRazonConfirmada:true,comparabilidadConfirmada:true});
    }catch(e){if(e.esErrorCriterioCCE)throw error(400,e.message);throw e;}
    exigir(Array.isArray(b.niveles)&&b.niveles.length>=1&&b.niveles.length<=3,400,'Selecciona los niveles configurados.');
    const niveles=b.niveles.map(n=>{
        claves(n,['nivelControl','huellaEvidencia','referencia']);
        exigir(nivelesPermitidos.includes(n.nivelControl)&&U.firma(n.huellaEvidencia),400,'Nivel o huella inválidos.');
        let referencia=null;
        if(n.referencia!==null){const r=n.referencia;claves(r,['valor','documento','confirmada']);exigir(U.positivo(r.valor)&&r.confirmada===true,400,'Referencia no confirmada.');referencia={valor:r.valor,documento:texto(r.documento,500),confirmada:true};}
        return {nivelControl:n.nivelControl,huellaEvidencia:n.huellaEvidencia,referencia};
    });
    exigir(new Set(niveles.map(n=>n.nivelControl)).size===niveles.length&&niveles.some(n=>n.referencia!==null),400,'Se requiere al menos una referencia independiente documentada y niveles únicos.');
    return {procedimientoId:id(b.procedimientoId),procedimientoVersion:b.procedimientoVersion,especificacionId:id(b.especificacionId),especificacionVersion:b.especificacionVersion,periodo,criterio,niveles,referenciaEvaluacion:b.referenciaEvaluacion===null?null:texto(b.referenciaEvaluacion,120),declaracionPreInforme:b.declaracionPreInforme};
}
function hoy(fecha){
    const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:process.env.ZONA_HORARIA_LABORATORIO||'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(fecha).map(v=>[v.type,v.value]));
    return p.year+'-'+p.month+'-'+p.day;
}
function validarMeta(meta,s,fecha){
    const p=U.proceder(meta.p),eta=U.etaVigente(meta.e,p,fecha);
    exigir(p._id===s.procedimientoId&&p.version===s.procedimientoVersion&&eta._id===s.especificacionId&&eta.version===s.especificacionVersion,409,'Cambió el procedimiento o ETa. Actualiza el análisis.');
    return {p,eta};
}
function crearServicio({catalogo,preventivo,repo,reloj=()=>new Date()}){
    async function guardar(b,usuario,auth){
        usuario=texto(usuario,128);exigir(!/\s/.test(usuario),400,'Usuario inválido.');
        const s=solicitud(b),fechaInicio=reloj();exigir(s.periodo.fin<=hoy(fechaInicio),400,'No se permite evidencia de fechas futuras.');
        await repo.verificar();
        const original=validarMeta(await repo.leerMeta(s.procedimientoId),s,fechaInicio),{p,eta}=original,a=p.identidadCCI;
        const cfg=await catalogo.configuracion(a.analitoId,auth);
        exigir(U.identidadIgual(cfg.identidadCCI,a)&&Array.isArray(cfg.nivelesControl)&&cfg.nivelesControl.length===s.niveles.length&&cfg.nivelesControl.every(n=>s.niveles.some(x=>x.nivelControl===n.nivelControl)),409,'Cambió la identidad o los niveles CCI.');
        const niveles=[];
        for(const n of cfg.nivelesControl){
            const ref=s.niveles.find(x=>x.nivelControl===n.nivelControl);
            const captura=await preventivo.capturar(a.analitoId,{nivelControl:n.nivelControl,desde:s.periodo.inicio,hasta:s.periodo.fin,fechaCorte:s.periodo.fechaProcesamientoPEEC,escala:'true',comparabilidad:'true',justificacion:s.criterio.justificacion},auth);
            niveles.push(U.construirNivel(captura,ref,p,eta,s.periodo,s.criterio));
        }
        exigir(U.iguales(await catalogo.configuracion(a.analitoId,auth),cfg),409,'La configuración CCI cambió durante el análisis.');
        const contenido=U.construirContenido({...original,periodo:s.periodo,criterio:s.criterio,niveles,referenciaEvaluacion:s.referenciaEvaluacion,declaracionPreInforme:s.declaracionPreInforme});
        // La persistencia vuelve a adquirir el bloqueo de procedimiento usado por ETa.
        return repo.guardar(contenido,usuario,s);
    }
    async function listar(q){
        exigir(q&&typeof q==='object'&&!Array.isArray(q)&&Object.keys(q).every(k=>['ubicacionId','departamentoId','equipoId','analitoId','pagina','limite'].includes(k)),400,'Filtros no permitidos.');
        const filtro=Object.fromEntries(['ubicacionId','departamentoId','equipoId','analitoId'].map(k=>[k,id(q[k])]));
        const entero=(v,d,max)=>{if(v===undefined)return d;exigir(typeof v==='string'&&/^[1-9][0-9]*$/.test(v)&&Number.isSafeInteger(Number(v))&&Number(v)<=max,400,'Paginación inválida.');return Number(v);};
        return repo.listar(filtro,entero(q.pagina,1,10000),entero(q.limite,10,20));
    }
    return Object.freeze({guardar,listar,detalle:async idAnalisis=>repo.detalle(id(idAnalisis))});
}
function crearRepoMongo(){
    const {obtenerConexionCCE_V2}=require('../config/databaseCCE_V2'),{obtenerModelosCCE_V2}=require('../models/cceV2'),{obtenerModeloETaCCE_V2}=require('../models/cceV2/especificacionETa'),{obtenerModeloAnalisisPreventivo,exigirEstructura}=require('../models/cceV2/analisisPreventivo');
    const query=(q,s)=>s?q.session(s):q;
    function modelos(){return {cn:obtenerConexionCCE_V2(),A:obtenerModeloAnalisisPreventivo(),P:obtenerModelosCCE_V2().ProcedimientoCCE_V2,E:obtenerModeloETaCCE_V2()};}
    async function leerMeta(id,{P,E},ses=null,bloquear=false){
        const p=bloquear?await P.findOneAndUpdate({_id:id,activo:true,tipoResultado:'cuantitativo'},{$inc:{__v:1}},{session:ses,returnDocument:'after',timestamps:false}).lean():await query(P.findById(id),ses).lean();
        exigir(p,409,'Procedimiento no disponible.');
        const e=await query(E.findOne({procedimientoId:id,estado:'autorizada'}),ses).lean();
        return {p,e};
    }
    async function verificar(){const {cn,A}=modelos();await exigirEstructura(cn,A);}
    async function guardar(contenido,usuario,s){
        const m=modelos(),{cn,A}=m;await exigirEstructura(cn,A);
        const ses=await cn.startSession();
        try{
            let out;
            await ses.withTransaction(async()=>{
                const actual=validarMeta(await leerMeta(s.procedimientoId,m,ses,true),s,new Date());
                exigir(U.iguales(actual.p,contenido.procedimiento)&&U.iguales(actual.eta,contenido.eta),409,'Cambió el procedimiento o ETa durante el registro.');
                const doc=U.documento(contenido,usuario,new Date());
                const previo=await A.findOne({huellaContenido:doc.huellaContenido}).session(ses).lean();
                if(previo){exigir(previo.contenidoJSON===doc.contenidoJSON,409,'Conflicto de huella.');out={...U.resumen(previo),reutilizado:true};return;}
                const [d]=await A.create([doc],{session:ses});
                out={...U.resumen(d.toObject()),reutilizado:false};
            });return out;
        }catch(e){
            if(e.esErrorCCE)throw e;
            if(e.code===11000)throw error(409,'Registro concurrente. Consulta Historial antes de repetir.');
            if(['ValidationError','StrictModeError','CastError'].includes(e.name))throw error(409,'Análisis no persistible.');
            throw e;
        }finally{await ses.endSession();}
    }
    async function listar(filtro,pagina,limite){
        const {cn,A}=modelos();await exigirEstructura(cn,A);
        const [xs,total]=await Promise.all([A.find(filtro).sort({fechaGuardado:-1,_id:-1}).skip((pagina-1)*limite).limit(limite).lean(),A.countDocuments(filtro)]);
        return {formato:U.FORMATO,registros:xs.map(U.resumen),total,pagina,limite};
    }
    async function detalle(id){
        const {cn,A}=modelos();await exigirEstructura(cn,A);
        const d=await A.findById(id).lean();exigir(d,404,'Análisis no encontrado.');
        return {...U.resumen(d),evidencia:U.verificar(d)};
    }
    return {verificar,leerMeta:id=>leerMeta(id,modelos()),guardar,listar,detalle};
}
const instancia=()=>crearServicio({catalogo:require('./consultaCCI_CCE_V2.service').consultaCCI,preventivo:require('./preventivoCCE_V2.service').preventivo,repo:crearRepoMongo()});
module.exports={crearServicio,crearRepoMongo,solicitud,analisis:{guardar:(...a)=>instancia().guardar(...a),listar:(...a)=>instancia().listar(...a),detalle:(...a)=>instancia().detalle(...a)}};
