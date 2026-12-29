'use strict';
// Diagnostico previo al PEEC. Solo consultas CCI; ninguna escritura ni decision oficial.
const {consultaCCI}=require('./consultaCCI_CCE_V2.service');
const {validarPeriodoCCI,validarCriterioCCI}=require('../config/criteriosEvaluacionCCE_V2');
const {sellar}=require('../utils/instantaneaPreventivaCCE_V2');
const error=(status,mensaje)=>Object.assign(new Error(mensaje),{status,esErrorCCE:true});
const claves=['nivelControl','desde','hasta','fechaCorte','escala','comparabilidad','justificacion'];
function crearPreventivo(catalogo,lector) {
    async function capturar(id,q,auth) {
        if(!q||Object.keys(q).some(k=>!claves.includes(k))||claves.some(k=>typeof q[k]!=='string'))
            throw error(400,'Filtros preventivos invalidos.');
        let periodo,criterio;
        try {
            periodo=validarPeriodoCCI({inicio:q.desde,fin:q.hasta,fechaProcesamientoPEEC:q.fechaCorte});
            criterio=validarCriterioCCI({minMediciones:20,minJornadas:10,justificacion:q.justificacion,escalaRazonConfirmada:q.escala==='true',comparabilidadConfirmada:q.comparabilidad==='true'});
        } catch(e) { if(e.esErrorCriterioCCE)throw error(400,e.message);throw e; }
        const config=await catalogo.configuracion(id,auth);
        if(!config.nivelesControl.some(n=>n.nivelControl===q.nivelControl))throw error(400,'Nivel no configurado en CCI.');
        const identidad=config.identidadCCI;
        const r=await lector.consultar({identidadCCI:identidad,tipoResultado:'cuantitativo',unidadMedida:identidad.unidadCCI},
            {nivelControl:q.nivelControl,periodo:{inicio:periodo.inicio,fin:periodo.fin,fechaProcesamientoPEEC:periodo.fechaProcesamientoPEEC},criterio},auth);
        const final=await catalogo.configuracion(id,auth);
        if(JSON.stringify(config)!==JSON.stringify(final))throw error(409,'Configuracion CCI modificada durante consulta.');
        const disponible=r.estado==='precision_observada_disponible'&&r.grupos.length===1&&r.estadisticos&&r.motivos.length===0;
        const g=disponible?r.grupos[0]:null;
        return sellar({formato:'CCE-PREVENTIVO-1',origen:'cci_v2_integracion_test',soloLectura:true,identidadCCI:identidad,nivelControl:q.nivelControl,
            periodo,criterio,estado:disponible?'disponible':'pendiente',motivos:disponible?[]:r.motivos,
            estadisticos:disponible?r.estadisticos:null,jornadas:disponible?g.jornadas:null,
            referenciaControl:disponible?{valor:g.materiales.control.media,lote:g.loteControl,referencia:g.materiales.control.referencia,
                origen:'objetivo_control_Diana',independenciaVerificada:false}:null,
            autorizaUsoClinico:false,aplicaReglasCCI:false},r);
    }
    return Object.freeze({capturar,consultar:async(...args)=>(await capturar(...args)).vista});
}
// Carga diferida: facilita pruebas aisladas sin dependencias instaladas ni conexiones.
const servicio=()=>crearPreventivo(consultaCCI,require('./precisionCCI_CCE_V2.service').lectorPrecisionCCI);
const preventivo=Object.freeze({consultar:(...args)=>servicio().consultar(...args),capturar:(...args)=>servicio().capturar(...args)});
module.exports={crearPreventivo,preventivo};
