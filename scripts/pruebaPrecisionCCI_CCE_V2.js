'use strict';
const assert=require('node:assert/strict');
const {crearLectorPrecisionCCI}=require('../services/precisionCCI_CCE_V2.service');
const {calcularPrecisionObservada}=require('../utils/precisionObservadaCCE_V2');
const AUTH='Bearer abc.def.ghi';
let contador=0;const oid=()=>String(++contador).padStart(24,'0');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,'Numeros distintos: '+a+' y '+b);
function fixture(){
    const u={_id:oid(),nombre:'Laboratorio ficticio',activo:true};
    const d={_id:oid(),nombre:'Departamento ficticio',activo:true,ubicacionId:u._id,codigo:'D'};
    const e={_id:oid(),nombre:'Equipo ficticio',activo:true,departamentoId:d._id,codigo:'E',numeroSerie:'S',modelo:'M',marca:'M'};
    const a={_id:oid(),nombre:'Analito ficticio',activo:true,departamentoId:d._id,equipoId:e._id,codigo:'A',unidadMedida:'unidad ficticia',metodo:'Metodo ficticio',versionConfiguracion:1};
    const identidad={ubicacionId:u._id,departamentoId:d._id,equipoId:e._id,analitoId:a._id,numeroSerie:e.numeroSerie,metodoCCI:a.metodo,unidadCCI:a.unidadMedida,versionConfiguracionCCI:1};
    const proc={_id:oid(),familiaId:oid(),version:1,identidadCCI:identidad,tipoResultado:'cuantitativo',unidadMedida:a.unidadMedida};
    const c={departamentoId:d._id,analitoId:a._id,equipoId:e._id,versionConfiguracion:1,prueba:a.nombre,equipo:e.nombre,nivelControl:'Nivel 1',lote:'LOTE',cicloEstadisticoId:oid(),claveEstadistica:'a'.repeat(64)};
    const par={...c,_id:oid(),version:1,estado:'validado',media:101,desviacionEstandar:3,fechaValidacion:'2026-10-01T12:00:00.000Z',fechaActivacion:'2026-10-02T12:00:00.000Z',fechaDesactivacion:null};
    const pm={parametroId:par._id,version:1,media:par.media,desviacionEstandar:par.desviacionEstandar};
    const mat=()=>({referencia:'REF',lote:'LOTE',fechaCaducidad:'2027-01-01T00:00:00.000Z'});
    const materiales=()=>[{control:{...mat(),nivelControl:'Nivel 1',minimo:90,media:100,maximo:110},reactivo:mat(),calibrador:{...mat(),valorAsignado:100}}];
    const rr=[],detalles=new Map();
    for(let i=1;i<=10;i++){
        const fecha='2026-11-'+String(i).padStart(2,'0')+'T12:00:00.000Z',_id=oid(),j=oid();
        const ms=[98,102].map((valor,k)=>({...c,_id:oid(),corridaId:_id,registroDiarioId:j,fecha,valor,numeroMedicion:k+1,estado:'valida',tipoMedicion:'seguimiento',parametrosUtilizados:{...pm}}));
        const mediciones=ms.map(m=>({_id:m._id,corridaId:m.corridaId,nivelControl:m.nivelControl,valor:m.valor,numeroMedicion:m.numeroMedicion,estado:m.estado}));
        rr.push({_id,registroDiarioId:j,equipoId:e._id,fechaCorrida:fecha,estado:'aceptada',materialesPorNivel:materiales(),mediciones});
        detalles.set(_id,{corridaId:_id,fechaCorrida:fecha,estado:'aceptada',tipoCorrida:'seguimiento',N:2,mediciones:ms,consultaRetrospectiva:true,evaluacionRecalculada:false,
            evaluacionWestgard:{fechaEvaluacion:fecha,estado:'sin_alertas',evaluacionCompleta:true,medicionesEvaluadas:ms.map(m=>({medicionId:m._id,corridaId:_id,nivelControl:m.nivelControl,lote:m.lote,fecha,valor:m.valor,parametroId:pm.parametroId,version:pm.version,mediaObjetivo:pm.media,desviacionEstandarObjetivo:pm.desviacionEstandar}))}});
    }
    const f={proc,rr,detalles,params:[par],usos:[],base:'cci_v2_integracion_test',cambioRango:false,llamadasRango:0,peticiones:0,conflictos:new Set()};
    const singular={ubicaciones:['ubicacion',u],departamentos:['departamento',d],equipos:['equipo',e],analitos:['analito',a]};
    const respuesta=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json'}});
    const lector=crearLectorPrecisionCCI(async(url,opt)=>{
        const z=new URL(url);f.peticiones++;
        assert.equal(z.origin,'http://127.0.0.1:3000');assert.equal(opt.method,'GET');assert.equal(opt.redirect,'error');assert.equal(opt.headers.Authorization,AUTH);
        const ruta=z.pathname;
        if(ruta==='/api/sistema/estado')return respuesta({estado:'operativo',modoPruebas:true,mongoDBConectado:true,baseDatos:f.base});
        const [,api,tipo,id]=ruta.split('/');
        if(api==='api'&&singular[tipo]){const [k,v]=singular[tipo];return id===v._id?respuesta({[k]:v}):respuesta({},404);}
        if(ruta==='/api/control/jornadas/rango'){
            assert.equal(z.searchParams.get('analitoId'),a._id);
            assert.equal(z.searchParams.get('departamentoId'),d._id);
            f.llamadasRango++;
            const rows=structuredClone(f.rr);
            if(f.cambioRango&&f.llamadasRango>1)rows[0].estado='advertencia';
            return respuesta({corridas:rows});
        }
        if(ruta.startsWith('/api/control/corridas/')){
            const k=ruta.split('/').at(-1);
            return f.conflictos.has(k)?respuesta({},409):respuesta(f.detalles.get(k));
        }
        if(ruta==='/api/control/parametros'){assert.equal(z.searchParams.get('estado'),'validado');return respuesta({parametros:f.params,total:f.params.length});}
        if(ruta.includes('/usos-calibrador/'))return respuesta({usos:f.usos});
        throw new Error('Ruta simulada no permitida');
    });
    f.solicitud={nivelControl:'Nivel 1',periodo:{inicio:'2026-11-01',fin:'2026-11-10',fechaProcesamientoPEEC:'2026-11-11'},
        criterio:{minMediciones:20,minJornadas:10,justificacion:'Prueba ficticia de compatibilidad',escalaRazonConfirmada:true,comparabilidadConfirmada:true}};
    f.ejecutar=()=>lector.consultar(f.proc,f.solicitud,AUTH);
    f.agregarUso=()=>f.usos.push({_id:oid(),registroDiarioId:f.rr[0].registroDiarioId,departamentoId:d._id,analitoId:a._id,equipoId:e._id,fechaUso:'2026-11-05T00:00:00.000Z'});
    return f;
}
async function main(){
    const s=calcularPrecisionObservada([98,102]);near(s.media,100);near(s.desviacionEstandar,Math.sqrt(8));near(s.cvPorcentual,Math.sqrt(8));
    assert.throws(()=>calcularPrecisionObservada([5,5]),e=>e.codigo==='de_cero');
    assert.throws(()=>calcularPrecisionObservada([0,0]),e=>e.codigo==='media_no_positiva');
    assert.throws(()=>calcularPrecisionObservada([-1,10]),e=>e.codigo==='observaciones_invalidas_para_cv');
    const f=fixture(),r=await f.ejecutar();assert.equal(r.estado,'precision_observada_disponible');assert.equal(r.mediciones.length,20);assert.equal(r.grupos.length,1);assert.equal(r.suficiencia.jornadas,10);
    near(r.estadisticos.media,100);near(r.estadisticos.desviacionEstandar,Math.sqrt(80/19));near(r.estadisticos.cvPorcentual,Math.sqrt(80/19));
    assert.notEqual(r.estadisticos.media,101); // no usar media objetivo
    assert.equal(r.estadisticos.mediaDecimal,'100');
    assert.equal(Number(r.estadisticos.cvPorcentualDecimal),r.estadisticos.cvPorcentual);
    assert.equal(Number(r.estadisticos.desviacionEstandarDecimal),r.estadisticos.desviacionEstandar);
    assert.deepEqual(r.procedenciaProcedimiento,{procedimientoId:f.proc._id,familiaProcedimientoId:f.proc.familiaId,procedimientoVersion:1});
    assert.equal(r.identidadCCI.analitoId,f.proc.identidadCCI.analitoId);
    console.log('CORRECTO: procedencia del procedimiento y decimales de trabajo de precision conservados');
    console.log('CORRECTO: lectura GET, 20 observaciones, 10 jornadas, DE muestral y CV independiente del objetivo');
    async function bloqueo(cambiar,motivo){
        const t=fixture();cambiar(t);const x=await t.ejecutar();assert.equal(x.estado,'no_evaluable_cci');assert.equal(x.estadisticos,null);assert.ok(x.motivos.includes(motivo),JSON.stringify(x.motivos));
    }
    // Los dos formatos legitimos de campo no informado se reconocen sin imputacion.
    for (const ausente of [false,true]){
        const t=fixture(),r=t.rr[0],m=r.mediciones[0];
        if(ausente)delete m.numeroMedicion;else m.numeroMedicion=null;
        const x=await t.ejecutar();
        assert.equal(x.estado,'no_evaluable_cci');
        assert.equal(x.estadisticos,null);
        assert.equal(x.corridasConNumeracionIncompleta,1);
        assert.ok(x.motivos.includes('numeracion_medicion_ausente'));
        assert.equal(x.exclusiones.filter(z=>z.corridaId===r._id&&z.motivo==='numeracion_medicion_ausente').length,2);
        assert.equal(x.mediciones.length,18);
        assert.ok(!x.mediciones.some(z=>z.corridaId===r._id));
    }
    // Un numero faltante en otro nivel de la misma corrida tambien bloquea el resultado.
    await bloqueo(t=>{
        const v=t.rr[0],m={...v.mediciones[0],_id:oid(),nivelControl:'Nivel 2',numeroMedicion:null};
        v.mediciones.push(m);
    },'numeracion_medicion_ausente');
    await bloqueo(t=>t.conflictos.add(t.rr[0]._id),'corrida_cci_conflicto_evidencia');
    for(const v of [0,3,'1',1.5]){
        const t=fixture();t.rr[0].mediciones[0].numeroMedicion=v;
        await assert.rejects(()=>t.ejecutar(),e=>e.esErrorCCE&&e.status===502);
    }
    console.log('CORRECTO: numeracion ausente o nula reconocida sin imputar; corrida no evaluable; conflicto 409 y numeros invalidos bloqueados');
    await bloqueo(t=>t.rr.pop(),'mediciones_insuficientes');
    await bloqueo(t=>{t.rr[0].estado='rechazada';},'corrida_no_aceptada_en_periodo');
    await bloqueo(t=>{t.rr[0].materialesPorNivel[0].reactivo.lote='CAMBIO';},'distintas_condiciones_analiticas');
    await bloqueo(t=>{delete t.rr[0].materialesPorNivel;},'materiales_sin_evidencia_completa');
    await bloqueo(t=>t.agregarUso(),'calibracion_en_periodo');
    await bloqueo(t=>{t.params[0].fechaActivacion='2026-12-01T12:00:00.000Z';},'parametro_no_validado_o_no_vigente');
    await bloqueo(t=>{t.detalles.get(t.rr[0]._id).evaluacionWestgard.medicionesEvaluadas=[];},'medicion_sin_evidencia_westgard');
    await bloqueo(t=>{t.detalles.get(t.rr[0]._id).evaluacionWestgard.fechaEvaluacion='2026-11-11T12:00:00.000Z';},'westgard_fuera_de_fecha_corte');
    await bloqueo(t=>{t.cambioRango=true;},'rango_cci_cambio_durante_lectura');
    await bloqueo(t=>{t.proc.identidadCCI.versionConfiguracionCCI=2;},'identidad_cci_no_compatible');
    console.log('CORRECTO: insuficiencia, rechazo, cambios de material, calibracion, identidad, evidencia y vigencia de parametros');
    const malo=fixture();malo.base='base_no_permitida';await assert.rejects(()=>malo.ejecutar(),e=>e.esErrorCCE&&e.status===503);
    const otro=fixture();otro.detalles.get(otro.rr[0]._id).mediciones[0].valor=999;
    await assert.rejects(()=>otro.ejecutar(),e=>e.esErrorCCE&&e.status===502);
    console.log('CORRECTO: base incompatible y discrepancia resumen-detalle bloqueadas');
    console.log('PRUEBAS DE PRECISION CCI APROBADAS. Datos ficticios. Sin red ni MongoDB.');
}
main().catch(e=>{console.error('PRUEBA DE PRECISION NO COMPLETADA:',e.name,e.message);process.exitCode=1;});
