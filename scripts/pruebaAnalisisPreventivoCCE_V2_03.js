'use strict';
// Servicio y composición reales; repositorio y lector CCI simulados. Sin Firebase, red ni MongoDB.
const assert=require('node:assert/strict'),U=require('../utils/instantaneaPreventivaCCE_V2'),{crearServicio}=require('../services/analisisPreventivosCCE_V2.service'),{crearPreventivo}=require('../services/preventivoCCE_V2.service');
const ident={ubicacionId:'1'.repeat(24),departamentoId:'2'.repeat(24),equipoId:'3'.repeat(24),analitoId:'4'.repeat(24),versionConfiguracionCCI:1,laboratorio:'Ficticio',departamento:'Ficticio',equipo:'Ficticio',analito:'Ficticio',numeroSerie:'S',metodoCCI:'M',unidadCCI:'mg/dL'};
const pid='5'.repeat(24),eid='6'.repeat(24),uid='UID-FICTICIO',auth='Bearer FICTICIO';
const p={_id:pid,familiaId:'7'.repeat(24),version:1,activo:true,tipoResultado:'cuantitativo',identidadCCI:ident,metodologia:'M',matriz:'Suero prueba',unidadMedida:'mg/dL',fechaInicioVigencia:new Date('2026-01-01')};
let eta={_id:eid,procedimientoId:pid,procedimientoVersion:1,version:2,estado:'autorizada',unidadMedida:'mg/dL',tramos:[{tipo:'porcentual',porcentaje:10}],fuente:{tipo:'otra',nombre:'FICTICIA',version:'prueba',referencia:'prueba'},fechaInicioVigencia:new Date('2026-01-01'),fechaFinVigencia:null,autorizadoPor:uid,motivoAutorizacion:'Ficticio'};
const cfg={identidadCCI:ident,nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'},{nivelControl:'Nivel 3',tipoNivel:'alto'}]},periodo={desde:'2026-11-01',hasta:'2026-11-30',fechaCorte:'2026-12-01',escala:'true',comparabilidad:'true',justificacion:'Condiciones ficticias'};
let lecturas=0,media=102,write=0,docs=[],estructura=true;
const catalogo={configuracion:async(id,h)=>{assert.equal(id,ident.analitoId);assert.equal(h,auth);return cfg;}};
const lector={consultar:async(pr,q,h)=>{lecturas++;assert.equal(h,auth);assert.equal(pr.identidadCCI.analitoId,ident.analitoId);return q.nivelControl==='Nivel 1'?{
    estado:'precision_observada_disponible',grupos:[{jornadas:10,loteControl:'FICTICIO',materiales:{control:{media:100,referencia:'R'}}}],estadisticos:{media,cvPorcentual:2,n:20},motivos:[],mediciones:[{medicionId:'8'.repeat(24),valor:media}]
}: {estado:'no_evaluable_cci',grupos:[],motivos:['sin_datos_del_nivel'],estadisticos:null,mediciones:[]};}};
const prev=crearPreventivo(catalogo,lector);
const repo={verificar:async()=>{if(!estructura)throw U.error(503,'Estructura pendiente.');},leerMeta:async()=>({p,e:eta}),guardar:async(c,u)=>{
    const now=new Date('2026-12-28T21:00:00Z'),d={_id:'9'.repeat(24),...U.documento(c,u,now)};
    const old=docs.find(x=>x.huellaContenido===d.huellaContenido);if(old)return {...U.resumen(old),reutilizado:true};
    write++;docs.push(d);return {...U.resumen(d),reutilizado:false};
},listar:async(f,pag,lim)=>({formato:U.FORMATO,total:docs.length,pagina:pag,limite:lim,registros:docs.filter(d=>Object.keys(f).every(k=>d[k]===f[k])).map(U.resumen)}),detalle:async()=>({...U.resumen(docs[0]),evidencia:U.verificar(docs[0])})};
const svc=crearServicio({catalogo,preventivo:prev,repo,reloj:()=>new Date('2026-12-28T21:00:00Z')});
const guardar=b=>svc.guardar(b,uid,auth);
(async()=>{
    const vistas=[];for(const n of cfg.nivelesControl)vistas.push(await prev.consultar(ident.analitoId,{...periodo,nivelControl:n.nivelControl},auth));
    const body={procedimientoId:pid,procedimientoVersion:1,especificacionId:eid,especificacionVersion:2,periodo,niveles:vistas.map((v,i)=>({nivelControl:v.nivelControl,huellaEvidencia:v.huellaEvidencia,referencia:i===0?{valor:100,documento:'Documento ficticio',confirmada:true}:null})),referenciaEvaluacion:'Ronda ficticia 01',declaracionPreInforme:true,confirmar:true};
    for(const b of [{confirmar:false},{sigma:999},{niveles:[]},{niveles:[{...body.niveles[0],referencia:{valor:100,documento:'',confirmada:true}}]}])await assert.rejects(guardar({...body,...b}),e=>e.status===400);
    assert.equal(write,0);estructura=false;await assert.rejects(guardar(body),e=>e.status===503);estructura=true;
    await assert.rejects(guardar({...body,especificacionVersion:1}),e=>e.status===409);
    media=103;await assert.rejects(guardar(body),e=>e.status===409);assert.equal(write,0);media=102;
    const v=await guardar(body);assert.equal(v.reutilizado,false);assert.equal(v.niveles[0].metricas.sigma,4);assert.equal(v.niveles[0].metricas.esc,2.35);assert.equal(v.niveles[1].metricas.sigma,null);assert.equal(v.niveles[1].motivos[0],'sin_datos_del_nivel');
    const dup=await guardar(body);assert.equal(dup.reutilizado,true);assert.equal(write,1);
    console.log('CORRECTO: autorización, ETa vigente, huella CCI, métricas servidor, niveles pendientes y deduplicación.');
    const filtro=Object.fromEntries(['ubicacionId','departamentoId','equipoId','analitoId'].map(k=>[k,ident[k]])),hist=await svc.listar(filtro);assert.equal(hist.registros.length,1);
    const det=await svc.detalle(v._id);assert.equal(det.evidencia.niveles[0].evidenciaCCI.mediciones[0].valor,102);assert.equal(det.evidencia.eta.version,2);
    const nuevo=await guardar({...body,referenciaEvaluacion:'Análisis con nombre',declaracionPreInforme:false});
    assert.equal(nuevo.referenciaEvaluacion,'Análisis con nombre');assert.equal(nuevo.declaracionPreInforme,false);assert.equal(nuevo.reutilizado,false);
    assert.equal(U.resumen(docs[0]).declaracionPreInforme,true);assert.equal(U.verificar(docs[1]).declaracionPreInforme,false);
    assert.equal(write,2);
    console.log('CORRECTO: nombre del guardado persistido y confirmación sin atribuir declaración previa; anterior intacto.');
    eta={...eta,version:3,tramos:[{tipo:'porcentual',porcentaje:12}]};assert.equal(U.resumen(docs[0]).eta.porcentaje,10);await assert.rejects(guardar(body),e=>e.status===409);
    const alterado={...docs[0],contenidoJSON:docs[0].contenidoJSON.replace('102','999')};assert.throws(()=>U.verificar(alterado));
    const c=JSON.parse(docs[0].contenidoJSON);c.niveles[0].metricas.sigma=99;assert.throws(()=>U.verificar({...docs[0],...U.documento(c,uid,new Date('2026-12-28T21:00:00Z'))}),/reproducible/);
    assert.ok(lecturas>2);
    console.log('CORRECTO: historial por contexto, evidencia íntegra y reproducible, ETa histórico no modificado.');
    console.log('PRUEBA ANÁLISIS PREVENTIVO CCE V2 03 APROBADA. Sin red ni bases de datos.');
})().catch(e=>{console.error(e);process.exitCode=1;});
