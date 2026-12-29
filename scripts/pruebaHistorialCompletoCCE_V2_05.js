'use strict';
// Instantáneas canónicas reales, repositorio/DOM simulados. No usa .env, red, MongoDB ni Firebase.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const P=require('../utils/instantaneaPreventivaCCE_V2'),U=require('../utils/registroPACALCCE_V2');
const {validarPeriodoCCI,validarCriterioCCI}=require('../config/criteriosEvaluacionCCE_V2');
const ctx={ubicacionId:'1'.repeat(24),departamentoId:'2'.repeat(24),equipoId:'3'.repeat(24),analitoId:'4'.repeat(24)},uid='UID-FICTICIO';
const id=n=>n.toString(16).padStart(24,'0');
function fixture(){
    const ident={...ctx,versionConfiguracionCCI:1,laboratorio:'Laboratorio ficticio original',departamento:'Química ficticia',equipo:'Analizador ficticio',analito:'Glucosa ficticia',numeroSerie:'QC-001',metodoCCI:'Glucosa oxidasa',unidadCCI:'mg/dL'};
    const p=P.proceder({_id:id(10),familiaId:id(11),version:1,activo:true,tipoResultado:'cuantitativo',identidadCCI:ident,matriz:'SUERO FICTICIO',metodologia:'GLUCOSA OXIDASA FICTICIA',unidadMedida:'mg/dL',fechaInicioVigencia:new Date('2026-12-01T12:00:00Z')});
    const periodo=validarPeriodoCCI({inicio:'2026-12-16',fin:'2026-12-27',fechaProcesamientoPEEC:'2026-12-28'});
    const criterio=validarCriterioCCI({minMediciones:20,minJornadas:10,justificacion:'Justificación ficticia archivada',escalaRazonConfirmada:true,comparabilidadConfirmada:true});
    const pares=[[98,102],[101,99],[97,103],[102,98],[99,101],[103,97]],ms=Array.from({length:24},(_,i)=>{const day=new Date(Date.UTC(2026,11,16+Math.floor(i/2),12)).toISOString();return {medicionId:id(100+i),corridaId:id(200+Math.floor(i/2)),registroDiarioId:id(300+Math.floor(i/2)),fecha:day,valor:pares[Math.floor(i/2)%6][i%2],numeroMedicion:i%2+1,fechaEvaluacionWestgard:day,cicloEstadisticoId:id(400),parametroId:id(401),parametroVersion:1};});
    const media=100,de=Math.sqrt(ms.reduce((s,m)=>s+(m.valor-media)**2,0)/(ms.length-1)),stats={n:24,media,desviacionEstandar:de,cvPorcentual:de,mediaDecimal:'100',desviacionEstandarDecimal:String(de),cvPorcentualDecimal:String(de),metodo:'muestral_n_menos_1',precisionDecimal:50};
    const mat={referencia:'MATERIAL FICTICIO',fechaCaducidad:'2028-01-01T00:00:00Z'};
    const g={cicloEstadisticoId:id(400),claveEstadistica:'a'.repeat(64),parametroId:id(401),parametroVersion:1,loteControl:'CONTROL-FICTICIO-ORIGINAL',versionConfiguracionCCI:1,nivelControl:'Nivel 1',unidadMedida:'mg/dL',materiales:{control:{...mat,lote:'CONTROL-FICTICIO-ORIGINAL',minimo:85,media:100,maximo:115},calibrador:{...mat,lote:'CAL-FICTICIO',valorAsignado:100},reactivo:{...mat,lote:'REACT-FICTICIO'}},mediciones:24,jornadas:12,fechaValidacion:'2026-12-01T00:00:00Z',fechaActivacion:'2026-12-01T12:00:00Z',fechaDesactivacion:null};
    const cap=(nivel,disp)=>P.sellar({formato:'CCE-PREVENTIVO-1',origen:'cci_v2_integracion_test',soloLectura:true,identidadCCI:ident,nivelControl:nivel,periodo,criterio,estado:disp?'disponible':'pendiente',motivos:disp?[]:['sin_datos_del_nivel'],estadisticos:disp?stats:null,jornadas:disp?12:null,referenciaControl:disp?{valor:100,lote:g.loteControl,referencia:mat.referencia,origen:'objetivo_control_Diana',independenciaVerificada:false}:null,autorizaUsoClinico:false,aplicaReglasCCI:false},
        {estado:disp?'precision_observada_disponible':'no_evaluable_cci',mediciones:disp?ms:[],grupos:disp?[g]:[],exclusiones:[],calibraciones:[],motivos:disp?[]:['sin_datos_del_nivel'],estadisticos:disp?stats:null,corridasConsultadas:disp?12:0,corridasConNumeracionIncompleta:0,suficiencia:disp?{suficiente:true,mediciones:24,jornadas:12}:null});
    function crear(version,pct,aid,t,reference){
        const eta=P.etaVigente({_id:id(20+version),procedimientoId:p._id,procedimientoVersion:1,version,estado:'autorizada',unidadMedida:'mg/dL',tramos:[{tipo:'porcentual',porcentaje:pct}],fuente:{tipo:'otra',nombre:'Fuente ficticia '+version,version:'2026',referencia:'REF-ETA-'+version},fechaInicioVigencia:new Date('2026-12-01T12:00:00Z'),fechaFinVigencia:null,autorizadoPor:uid,motivoAutorizacion:'Justificación ETa ficticia'},p,new Date(t));
        const ns=['Nivel 1','Nivel 3'].map((n,i)=>{const x=cap(n,i===0);return P.construirNivel(x,{nivelControl:n,huellaEvidencia:x.vista.huellaEvidencia,referencia:i===0?{valor:101,documento:'CERT-FICTICIO',confirmada:true}:null},p,eta,periodo,criterio);});
        const contenido=P.construirContenido({p,eta,periodo,criterio,niveles:ns,referenciaEvaluacion:reference,declaracionPreInforme:true});
        return {_id:aid,...P.documento(contenido,uid,new Date(t))};
    }
    const anterior=crear(1,10,id(30),'2026-12-28T22:49:39Z','SIMULACION-ORIGINAL'),actual=crear(2,12,id(31),'2026-12-29T14:00:00Z','SIMULACION-POSTERIOR');
    const now=new Date('2026-12-29T15:10:30Z'),b=U.envio({contexto:ctx,procedimientoId:p._id,procedimientoVersion:1,analisisId:anterior._id,ronda:'SIMULACION-ORIGINAL',muestra:'M-01-FICTICIA',fechaProcesamiento:'2026-12-29',fechaEnvio:'2026-12-29',resultadoEnviado:'105.0',unidad:'mg/dL',observaciones:'Envío ficticio',confirmar:true},now);
    const envio={_id:id(50),...U.documento(U.construirEnvio(b,p,anterior,now),uid,now)},env=U.verificar(envio);
    const body={contexto:ctx,anteriorId:null,codigoInforme:'INFORME-FICTICIO-01',fechaRecepcion:'2026-12-29',documento:'DOCUMENTO FICTICIO DE PRUEBA',unidad:'mg/dL',resultadoLaboratorio:'105.0',valorAsignado:'100.0',desviacionProveedor:'2.5',zProveedor:'2.0',pivProveedor:null,clasificacionProveedor:'FICTICIA',criterioProveedor:'Solo prueba',observaciones:null,motivoCorreccion:null,confirmar:true};
    const i1={_id:id(51),...U.documento(U.construirInforme(envio,env,U.informe(body,now,env,null),null),uid,new Date('2026-12-29T15:30:00Z'))};
    const v1=U.verificarInforme(i1,envio);
    const i2={_id:id(52),...U.documento(U.construirInforme(envio,env,U.informe({...body,anteriorId:v1._id,valorAsignado:'102.0',motivoCorreccion:'FICTICIA'},now,env,v1),v1),uid,new Date('2026-12-29T15:31:00Z'))};
    const v2=U.verificarInforme(i2,envio,v1);
    const resumen=[actual,anterior].map(P.resumen),detalles=Object.fromEntries([actual,anterior].map(d=>[d._id,{...P.resumen(d),evidencia:P.verificar(d)}]));
    return {ctx,ident,resumen,detalles,envio:U.resumen(envio),informes:[v1,v2]};
}
class Nodo{
    constructor(tag){this.tag=tag;this.t='';this.children=[];this.ev={};this.attrs={};this.disabled=false;this.open=false;}
    set textContent(v){this.t=String(v);this.children=[];}get textContent(){return this.t+this.children.map(n=>n.textContent).join(' ');}
    append(...xs){this.children.push(...xs);}replaceChildren(...xs){this.t='';this.children=xs;}addEventListener(k,f){this.ev[k]=f;}setAttribute(k,v){this.attrs[k]=String(v);}
}
const tick=()=>new Promise(r=>setImmediate(r)),all=n=>[n,...n.children.flatMap(all)];
async function main(){
    const f=fixture(),antes=JSON.stringify(f),ids=Object.fromEntries(['analisis-historial','pacal-nuevo','pacal-historial'].map(k=>['red-'+k,new Nodo('div')]));let calls=[],block=null,wrong=false;
    const api={get:async(r,q,s)=>{calls.push({r,q});if(block&&r.startsWith('analisis-preventivos/'))await block;if(s?.aborted)throw Error('cancelado');
        if(r==='analisis-preventivos')return {formato:P.FORMATO,total:2,pagina:q.pagina,limite:q.limite,registros:f.resumen};
        if(r.startsWith('analisis-preventivos/')){const d=f.detalles[r.split('/')[1]];return wrong?{...d,huellaContenido:'b'.repeat(64)}:d;}
        if(r==='pacal')return {formato:U.FORMATO,total:1,pagina:q.pagina,limite:q.limite,registros:[{envio:f.envio,informe:f.informes[1],totalVersiones:2}]};
        if(r==='pacal/'+f.envio._id)return {formato:U.FORMATO,envio:f.envio,informes:f.informes};
        throw Error('Ruta no permitida: '+r);
    },solicitar:async()=>{throw Error('Historial no debe escribir');}};
    const root=ids['red-analisis-historial'],pacal=ids['red-pacal-historial'];
    const win={CCEApi:api},dom={getElementById:k=>ids[k],createElement:t=>new Nodo(t),createElementNS:(_,t)=>new Nodo(t)};
    const c={window:win,document:dom,Node:Nodo,AbortController,Intl,Date};
    for(const name of ['opspecsCartas','historialDetalle','archivarPreventivo','pacalRedisenio'])vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../publicCCE_V2/'+name+'.js'),'utf8'),c);
    const A=win.CCEArchivoPreventivo,H=win.CCEHistorialDetalle;
    await A.listar(ctx);assert.match(root.textContent,/Nombre del guardado/);assert.match(root.textContent,/Fuente ficticia 2/);assert.match(root.textContent,/Justificación ficticia archivada/);assert.match(root.textContent,/Nivel 3/);
    let graphs=all(root).filter(x=>x.tag==='svg'&&x.attrs.role==='img');assert.equal(graphs.length,4);
    assert.equal(all(graphs[0]).filter(x=>x.tag==='circle').length,1);assert.equal(all(graphs[3]).filter(x=>x.tag==='circle').length,24);
    assert.match(root.textContent,/CONTROL-FICTICIO-ORIGINAL/);assert.match(root.textContent,/CAL-FICTICIO/);assert.match(root.textContent,/REACT-FICTICIO/);assert.match(root.textContent,/sin_datos_del_nivel/);
    assert.doesNotMatch(root.textContent,/Trazabilidad y contenido técnico original/);assert.ok(!all(root).some(n=>n.tag==='pre'));
    const b=all(root).filter(n=>n.tag==='button'&&n.textContent==='Ver análisis completo');assert.equal(b.length,2);assert.equal(b[0].disabled,true);
    await b[1].ev.click();assert.match(root.textContent,/Fuente ficticia 1/);assert.equal(b[1].disabled,true);
    const point=all(root).find(x=>x.tag==='circle'&&x.children[0]?.textContent.startsWith('Nivel 1 · X'));
    const m=f.resumen[1].niveles[0].metricas;assert.equal(point.attrs.cx,String(147+2099*m.x/50));assert.equal(point.attrs.cy,String(1093-998*m.y/100));
    assert.match(root.textContent,/4\.083/);assert.match(root.textContent,/-0\.9901/);
    assert.doesNotMatch(root.textContent,/Trazabilidad y contenido técnico original/);assert.ok(!all(root).some(n=>n.tag==='pre'));
    wrong=true;await b[0].ev.click();assert.match(root.textContent,/no coincide/);assert.equal(all(root).filter(x=>x.tag==='svg').length,0);wrong=false;
    await win.CCEPacal.mostrar({identidadCCI:ctx},'historial');assert.match(pacal.textContent,/INFORME-FICTICIO-01/);assert.match(pacal.textContent,/Fuente ficticia 1/);assert.match(pacal.textContent,/4\.083/);assert.doesNotMatch(pacal.textContent,/Fuente ficticia 2/);
    assert.equal(all(pacal).filter(x=>x.tag==='form').length,0);
    const v1=all(pacal).find(x=>x.tag==='button'&&x.textContent==='Ver v1');v1.ev.click();assert.match(pacal.textContent,/105\.0 mg\/dL/);assert.match(pacal.textContent,/5 mg\/dL/);
    assert.throws(()=>H.validar(f.detalles[f.resumen[0]._id],f.resumen[1],ctx),/no coincide/);
    assert.throws(()=>H.validar(f.detalles[f.resumen[1]._id],f.resumen[1],{...ctx,analitoId:id(999)}),/no coincide/);
    let liberar;block=new Promise(r=>liberar=r);const later=A.listar(ctx);await tick();A.limpiar();liberar();await later;assert.doesNotMatch(root.textContent,/Fuente ficticia/);
    win.CCEPacal.limpiar();assert.doesNotMatch(pacal.textContent,/INFORME-FICTICIO-01/);
    assert.equal(JSON.stringify(f),antes);
    assert.ok(calls.every(x=>x.r.startsWith('analisis-preventivos')||x.r.startsWith('pacal')));
    const web=require('../web/interfazCCE_V2');assert.equal(web.archivos['historialDetalle.js'],'publicCCE_V2/historialDetalle.js');assert.match(web.csp,/script-src 'self'/);
    console.log('CORRECTO: bloque JSON técnico eliminado de la vista; integridad, instantánea y evidencia originales conservadas.');
    console.log('CORRECTO: archivo canónico, recuperación automática, coordenadas originales y cartas documentales, evidencia y niveles pendientes sin imputación.');
    console.log('CORRECTO: vínculo PACAL con análisis anterior y ETa histórico, versiones de informe, integridad, contexto y cancelación. Sólo lectura.');
    console.log('PRUEBA HISTORIAL COMPLETO CCE V2 05 APROBADA. Simulación; sin Firebase, red ni bases de datos.');
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={fixture};
