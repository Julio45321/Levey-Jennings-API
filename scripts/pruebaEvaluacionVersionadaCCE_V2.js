'use strict';
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {fixture,metadatos,id}=require('./fixtures/evaluacionCCE_V2');
const {crearDocumentoEvaluacionCCE:crear,verificarDocumentoEvaluacionCCE:verificar}=require('../utils/instantaneaEvaluacionCCE_V2');
const evaluar=(x=fixture(),m=metadatos())=>crear(x,m);
const aproximadamente=(a,b)=>assert.ok(Math.abs(a-b)<1e-10);
async function main(){
    const x=fixture(),original=JSON.stringify(x),e=evaluar(x),s=verificar(e);
    assert.equal(JSON.stringify(x),original);
    assert.equal(e.estado,'evaluada'); assert.equal(e.metricas.sesgoPorcentual,2);
    aproximadamente(e.metricas.cvPorcentual,2); aproximadamente(e.metricas.errorTotalEstimadoPorcentual,5.3);
    aproximadamente(e.metricas.sigmaMetrico,2); aproximadamente(e.metricas.deltaEScrit,0.35);
    aproximadamente(e.metricas.opspecsXPorcentual,100/3); aproximadamente(e.metricas.opspecsYPorcentual,100/3);
    assert.equal(e.metricas.cumpleEta,true); assert.equal(s.autorizaUsoClinico,false);assert.equal(s.aplicaReglasCCI,false);
    assert.equal(s.insumos.precisionCCI.mediciones.length,20);assert.equal(s.insumos.precisionCCI.mediciones[0].medicionId,id(100));
    assert.equal(s.insumos.resultado.valorReportadoOriginal,'102'); assert.equal(s.insumos.informeVigente.filas[0].clasificacionProveedor,'Dictamen original ficticio');
    assert.equal(e.huellaEvidencia,createHash('sha256').update(e.evidenciaJSON).digest('hex'));
    const multi=fixture();multi.informeVigente.resultadosIds.push(id(999));multi.informeVigente.filas.push({...multi.informeVigente.filas[0],resultadoId:id(999)});
    assert.equal(evaluar(multi).evidenciaJSON,e.evidenciaJSON);
    console.log('CORRECTO: evaluacion completa, decimales originales, evidencia CCI y fila del informe');
    for(const entrada of [fixture({positivoCCI:false}),fixture({conETa:false}),fixture({confirmarEscala:false})]){
        const d=evaluar(entrada),v=verificar(d);assert.equal(d.estado,'no_evaluable');assert.equal(d.metricas,null);assert.ok(d.motivos.length);
        assert.ok(v.motores.peec);assert.ok(v.motores.errorTotal);assert.ok(v.motores.sigma);
    }
    const sinEta=verificar(evaluar(fixture({conETa:false})));assert.equal(sinEta.motores.errorTotal.estado,'et_disponible_sin_eta');
    const cual=evaluar(fixture({cualitativo:true}));assert.equal(cual.estado,'no_aplica_cualitativo');assert.equal(cual.metricas,null);verificar(cual);
    console.log('CORRECTO: falta de evidencia y cualitativos conservados sin metricas completas');
    const abierta=fixture();Object.assign(abierta.ronda,{estado:'abierta',fechaCierre:null,cerradoPor:null,motivoCierreDocumental:null});verificar(evaluar(abierta));
    for(const cambiar of [
        z=>z.ronda.estado='cancelada',z=>z.muestra.estado='anulada',z=>z.muestra.procedimientosPrevistos[0].procedimientoVersion=2,
        z=>z.resultado.informeVersion=2,z=>z.ronda.ubicacionId=id(999),z=>z.resultado.valorReportadoOriginal='103',
        z=>z.informeVigente.resultadosIds.push(id(999)),z=>z.procedimiento.fechaInicioVigencia=new Date('2026-11-15T12:00:00Z')
    ]){
        const z=fixture();cambiar(z);assert.throws(()=>evaluar(z));
    }
    assert.throws(()=>evaluar(fixture(),metadatos({fechaCalculo:new Date('2026-11-20T13:00:00Z')})));
    assert.throws(()=>evaluar(fixture(),metadatos({version:2})));
    const v2=evaluar(fixture(),metadatos({version:2,anteriorId:id(90),motivo:'Nueva evaluacion ficticia'}));verificar(v2);
    assert.notEqual(v2.huellaEvidencia,e.huellaEvidencia);assert.equal(v2.anteriorId,id(90));verificar(e);
    assert.throws(()=>verificar({...e,metricas:{...e.metricas,sigmaMetrico:999}}));
    assert.throws(()=>verificar({...e,evidenciaJSON:e.evidenciaJSON+' '}));
    const alterado=e.evidenciaJSON.replace('"sigmaMetrico":2','"sigmaMetrico":9');
    assert.notEqual(alterado,e.evidenciaJSON);
    assert.throws(()=>verificar({...e,evidenciaJSON:alterado,huellaEvidencia:createHash('sha256').update(alterado).digest('hex')}));
    console.log('CORRECTO: relaciones, vigencia, cierre documental, versiones y deteccion de alteraciones');
    const mongoose=require('mongoose');
    const {schema}=require('../models/cceV2/evaluacionVersionada');
    assert.equal(require('../models/cceV2/esquemasComplementarios').EvaluacionCCE_V2,schema);
    assert.equal(schema.options.collection,'cce_v2_evaluaciones');assert.equal(schema.options.autoCreate,false);assert.equal(schema.options.autoIndex,false);
    assert.equal(schema.indexes().length,3);
    assert.ok(schema.indexes().some(([k,o])=>k.resultadoId===1&&k.version===1&&o.unique&&o.name==='evaluacion_resultado_version_unica'));
    const cn=mongoose.createConnection();
    try{
        const E=cn.model('EvaluacionCCE_V2',schema),doc=new E(e);
        await doc.validate();verificar(doc.toObject());
        await new E(cual).validate();await new E(v2).validate();
        await assert.rejects(new E({...e,metricas:{...e.metricas,sigmaMetrico:999}}).validate(),err=>!!err.errors?.evidenciaJSON);
        const bloqueo=err=>err.codigo==='EVALUACION_CCE_INMUTABLE';
        await assert.rejects(E.updateOne({_id:doc._id},{$set:{estado:'no_evaluable'}}).exec(),bloqueo);
        await assert.rejects(E.deleteMany({resultadoId:e.resultadoId}).exec(),bloqueo);
        doc.$isNew=false;
        await assert.rejects(doc.save({validateBeforeSave:false}),bloqueo);
        assert.equal(cn.readyState,0);assert.equal(mongoose.connection.readyState,0);
    }finally{await cn.destroy();}
    console.log('CORRECTO: modelo registrado, indice unico por version y bloqueo de edicion y eliminacion');
    console.log('PRUEBAS DE EVALUACION VERSIONADA CCE V2 APROBADAS. Datos ficticios. Sin conexion a MongoDB.');
}
main().catch(e=>{console.error('PRUEBA EVALUACION FALLIDA:',e.message);process.exitCode=1;});
