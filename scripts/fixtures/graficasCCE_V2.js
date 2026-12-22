'use strict';
const {fixture,metadatos,id}=require('./evaluacionCCE_V2');
const {crearDocumentoEvaluacionCCE}=require('../../utils/instantaneaEvaluacionCCE_V2');
// Casos independientes, con la misma identidad de procedimiento salvo si son cualitativos.
function caso(n,opts={},nivel='Nivel 1'){
    const x=fixture(opts);
    x.resultado._id=id(1000+n);x.resultado.muestraId=id(2000+n);x.muestra._id=x.resultado.muestraId;
    x.informeVigente._id=id(3000+n);x.resultado.informeId=x.informeVigente._id;
    x.informeVigente.resultadosIds=[x.resultado._id];x.informeVigente.filas[0].resultadoId=x.resultado._id;
    x.muestra.codigo='FICTICIO-M'+n;x.informeVigente.codigo='FICTICIO-INF'+n;
    if(x.precisionCCI){x.precisionCCI.nivelControl=nivel;for(const g of x.precisionCCI.grupos)g.nivelControl=nivel;}
    return x;
}
function documento(x,n,extra={}){
    return {_id:id(4000+n),...crearDocumentoEvaluacionCCE(x,metadatos(extra))};
}
module.exports={caso,documento};
