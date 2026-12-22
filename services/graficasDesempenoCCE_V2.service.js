'use strict';
const c=require('./comunesFlujoCCE_V2');
const {obtenerConexionCCE_V2}=require('../config/databaseCCE_V2');
const {obtenerModelosCompletosCCE_V2}=require('../models/cceV2/registroCompleto');
const {MAX_RESULTADOS,validarFiltroGraficas,extraerPuntoGraficaCCE,construirDatosGraficasCCE}=require('../utils/datosGraficasCCE_V2');
async function leer(fn){
    const ses=await obtenerConexionCCE_V2().startSession();
    try{let r;await ses.withTransaction(async()=>{r=await fn(obtenerModelosCompletosCCE_V2(),ses);});return r;}finally{await ses.endSession();}
}
async function historial(id,filtros){
    id=c.id(id);const periodo=validarFiltroGraficas(filtros);
    return leer(async(M,ses)=>{
        const q=await M.ProcedimientoCCE_V2.findById(id).session(ses).lean();
        if(!q)throw c.error(404,'Procedimiento no encontrado.');
        const rs=await M.ResultadoCCE_V2.find({procedimientoId:id,estado:'revisado',fechaProcesamiento:{$gte:c.fechaCalendario(periodo.desde),$lte:c.fechaCalendario(periodo.hasta)}})
            .select('_id informeId informeVersion fechaProcesamiento').sort({fechaProcesamiento:1,_id:1}).limit(MAX_RESULTADOS+1).session(ses).lean();
        if(rs.length>MAX_RESULTADOS)throw c.error(422,'Demasiados resultados para la grafica. Reduzca el periodo; no se truncaron datos.');
        const map=new Map(rs.map(r=>[String(r._id),r]));
        // Agrupar solo IDs y versiones, sin cargar las instantaneas de versiones anteriores.
        const E=M.EvaluacionCCE_V2;
        const ultimas=await E.aggregate([{$match:{resultadoId:{$in:rs.map(r=>r._id)}}},{$project:{resultadoId:1,version:1}},{$sort:{resultadoId:1,version:-1}},
            {$group:{_id:'$resultadoId',evaluacionId:{$first:'$_id'},version:{$first:'$version'}}}]).session(ses);
        const extraidos=[];
        if(ultimas.length){
            const cursor=E.find({_id:{$in:ultimas.map(x=>x.evaluacionId)}}).session(ses).lean().cursor({batchSize:5});
            try{
                for await(const d of cursor){
                    const r=map.get(String(d.resultadoId)),x=extraerPuntoGraficaCCE(d);
                    if(!r||String(r.informeId)!==String(d.informeId)||r.informeVersion!==d.informeVersion||c.dia(r.fechaProcesamiento)!==x.punto.fechaProcesamiento)
                        throw c.error(409,'Resultado o informe vigente incompatible con la evaluacion.');
                    extraidos.push(x);
                }
            }finally{await cursor.close();}
            if(extraidos.length!==ultimas.length)throw c.error(409,'Historial cambiado durante la lectura.');
        }
        return construirDatosGraficasCCE({procedimiento:q,extraidos,periodo,sinEvaluacion:rs.length-extraidos.length});
    });
}
async function archivada(id){
    id=c.id(id);
    const d=await obtenerModelosCompletosCCE_V2().EvaluacionCCE_V2.findById(id).lean();
    if(!d)throw c.error(404,'Evaluacion no encontrada.');
    const x=extraerPuntoGraficaCCE(d),q=x.procedimiento;
    // Recuperar la identidad conservada, no la configuracion actual (que puede estar retirada).
    const procedimiento={_id:q.procedimientoId,familiaId:q.familiaProcedimientoId,version:q.procedimientoVersion,
        identidadCCI:{analito:q.analito,equipo:q.equipo,laboratorio:q.laboratorio},matriz:q.matriz,metodologia:q.metodologia,
        tipoResultado:q.tipoResultado,unidadMedida:q.unidadMedida};
    return construirDatosGraficasCCE({procedimiento,extraidos:[x],modo:'evaluacion_archivada'});
}
module.exports={historial,archivada};
