'use strict';
const U=require('../utils/registroPACALCCE_V2'),P=require('../utils/instantaneaPreventivaCCE_V2');
const {exigir,error}=U;
function crearServicio({repo,catalogo,reloj=()=>new Date()}){
    const actor=u=>{exigir(P.texto(u,128)&&! /\s/.test(u),400,'Usuario inválido.');return u;};
    async function guardarEnvio(body,uid,auth){
        actor(uid);const ahora=reloj(),d=U.envio(body,ahora);
        await repo.verificar();
        const proc=await repo.procedimiento(d.procedimientoId);
        const p=P.proceder(proc);
        exigir(U.mismoContexto(p.identidadCCI,d.contexto)&&p.version===d.procedimientoVersion&&p.unidadMedida===d.unidad,409,'Procedimiento no compatible con la selección.');
        const actual=await catalogo.identidad(d.contexto.analitoId,auth);
        exigir(P.identidadIgual(actual,p.identidadCCI),409,'La configuración CCI cambió; actualiza los catálogos.');
        const a=d.analisisId?await repo.analisis(d.analisisId):null;
        const c=U.construirEnvio(d,p,a,ahora);
        const r=await repo.insertar(U.documento(c,uid,ahora));
        return {envio:U.resumen(r.doc),reutilizado:r.reutilizado};
    }
    function validarContexto(q,paginacion=false){
        exigir(q&&typeof q==='object'&&!Array.isArray(q)&&Object.keys(q).every(k=>[...U.camposCtx,...(paginacion?['pagina','limite']:[])].includes(k)),400,'Filtro PACAL inválido.');
        const ctx=U.contexto(Object.fromEntries(U.camposCtx.map(k=>[k,q[k]])));
        const entero=(x,d,max)=>{if(x===undefined)return d;exigir(typeof x==='string'&&/^[1-9][0-9]*$/.test(x)&&Number.isSafeInteger(Number(x))&&Number(x)<=max,400,'Paginación inválida.');return Number(x);};
        return {ctx,pagina:entero(q.pagina,1,10000),limite:entero(q.limite,10,20)};
    }
    async function obtenerEnvio(id,ctx){
        U.id(id);const d=await repo.porId(id);
        exigir(d&&d.tipo==='envio'&&U.mismoContexto(d,ctx),404,'Envío no encontrado en la selección.');
        return d;
    }
    async function versiones(doc){
        const rr=await repo.informes(doc.claveCaso);
        exigir(rr.length<=30,409,'Demasiadas versiones de informe.');
        const out=[];for(const r of rr)out.push(U.verificarInforme(r,doc,out.at(-1)??null));
        return out;
    }
    async function guardarInforme(id,body,uid){
        actor(uid);U.id(id);
        await repo.verificar();const ahora=reloj(),ctx=U.contexto(body?.contexto),doc=await obtenerEnvio(id,ctx),env=U.verificar(doc),vs=await versiones(doc);
        // Idempotencia en reintento exacto, incluso si el primer POST se confirmó pero se perdió la respuesta.
        const anterior=body?.anteriorId===null?null:vs.find(x=>x._id===body?.anteriorId);
        exigir(body?.anteriorId===null||anterior,409,'Versión anterior no encontrada.');
        const d=U.informe(body,ahora,env,anterior);
        const c=U.construirInforme(doc,env,d,anterior);
        const existente=vs.find(x=>x.version===c.version);
        if(existente){exigir(existente.huellaContenido===P.huella(c),409,'Ya existe otra versión de informe. Consulta antes de continuar.');return {informe:existente,reutilizado:true};}
        exigir((vs.at(-1)?._id??null)===d.anteriorId&&c.version<=30,409,'La versión vigente cambió o se alcanzó el límite de versiones.');
        const r=await repo.insertar(U.documento(c,uid,ahora));
        return {informe:U.verificarInforme(r.doc,doc,anterior),reutilizado:r.reutilizado};
    }
    async function listar(q){
        const {ctx,pagina,limite}=validarContexto(q,true);await repo.verificar();
        const {docs,total}=await repo.listar(ctx,pagina,limite);
        const registros=[];for(const d of docs){const vs=await versiones(d);registros.push({envio:U.resumen(d),informe:vs.at(-1)??null,totalVersiones:vs.length});}
        return {formato:U.FORMATO,registros,total,pagina,limite};
    }
    async function detalle(id,q){
        const {ctx}=validarContexto(q);await repo.verificar();
        const d=await obtenerEnvio(id,ctx);return {formato:U.FORMATO,envio:U.resumen(d),informes:await versiones(d)};
    }
    return Object.freeze({guardarEnvio,guardarInforme,listar,detalle});
}
function crearRepoMongo(){
    const {obtenerConexionCCE_V2}=require('../config/databaseCCE_V2'),{obtenerModelosCCE_V2}=require('../models/cceV2'),{obtenerModeloAnalisisPreventivo,exigirEstructura:exigirA}=require('../models/cceV2/analisisPreventivo'),{obtenerModeloRegistroPACAL,exigirEstructura}=require('../models/cceV2/registroPACAL');
    const modelo=()=>obtenerModeloRegistroPACAL();
    async function verificar(){await exigirEstructura(obtenerConexionCCE_V2(),modelo());}
    async function insertar(d){
        const m=modelo(),f={claveCaso:d.claveCaso,tipo:d.tipo,version:d.version};
        const existente=async()=>{const doc=await m.findOne(f).lean();if(!doc)return null;U.verificar(doc);exigir(doc.huellaContenido===d.huellaContenido&&doc.contenidoJSON===d.contenidoJSON,409,'Ya existe un registro diferente para esta ronda, muestra o versión.');return {doc,reutilizado:true};};
        const previo=await existente();if(previo)return previo;
        try{const doc=await m.create(d);return {doc:doc.toObject(),reutilizado:false};}
        catch(e){if(e.code===11000){const x=await existente();if(x)return x;throw error(409,'Conflicto de registro. Consulta antes de repetir.');}
            if(['ValidationError','CastError','StrictModeError'].includes(e.name))throw error(409,'Registro PACAL no persistible.');throw e;}
    }
    return {verificar,insertar,procedimiento:async id=>obtenerModelosCCE_V2().ProcedimientoCCE_V2.findById(id).lean(),
        analisis:async id=>{const a=obtenerModeloAnalisisPreventivo();await exigirA(obtenerConexionCCE_V2(),a);return a.findById(id).lean();},
        porId:async id=>modelo().findById(id).lean(),
        informes:async claveCaso=>modelo().find({claveCaso,tipo:'informe'}).sort({version:1}).limit(31).lean(),
        listar:async(ctx,pag,lim)=>{const m=modelo(),f={...ctx,tipo:'envio'};const [docs,total]=await Promise.all([m.find(f).sort({fechaGuardado:-1,_id:-1}).skip((pag-1)*lim).limit(lim).lean(),m.countDocuments(f)]);return {docs,total};}};
}
const instancia=()=>crearServicio({repo:crearRepoMongo(),catalogo:require('./consultaCCI_CCE_V2.service').consultaCCI});
module.exports={crearServicio,crearRepoMongo,registros:{guardarEnvio:(...x)=>instancia().guardarEnvio(...x),guardarInforme:(...x)=>instancia().guardarInforme(...x),listar:(...x)=>instancia().listar(...x),detalle:(...x)=>instancia().detalle(...x)}};
