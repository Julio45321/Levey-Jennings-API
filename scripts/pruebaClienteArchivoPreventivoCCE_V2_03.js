'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
class Nodo{
    constructor(tag,t=''){this.tag=tag;this.t=t;this.children=[];this.ev={};}
    set textContent(v){this.t=String(v);this.children=[];}get textContent(){return this.t+this.children.map(n=>n.textContent).join(' ');}
    append(...xs){this.children.push(...xs);}replaceChildren(...xs){this.t='';this.children=xs;}addEventListener(k,f){this.ev[k]=f;}
}
const root=new Nodo('div'),ctx={ubicacionId:'1'.repeat(24),departamentoId:'2'.repeat(24),equipoId:'3'.repeat(24),analitoId:'4'.repeat(24)};
const d={_id:'5'.repeat(24),fechaGuardado:'2026-12-28T21:00:00.000Z',huellaContenido:'a'.repeat(64),procedimiento:{_id:'6'.repeat(24),identidadCCI:ctx,matriz:'FICTICIA',metodologia:'M'},eta:{_id:'7'.repeat(24),version:1,porcentaje:10,fuente:{nombre:'FICTICIA',version:'1',referencia:'R'}},periodo:{inicio:'2026-11-01',fin:'2026-11-30',fechaProcesamientoPEEC:'2026-12-01'},referenciaEvaluacion:'Prueba',declaracionPreInforme:true,clasificacion:'analisis_preparatorio_no_vinculado',autorizaUsoClinico:false,niveles:[{nivelControl:'Nivel 1',estadisticos:{cvPorcentual:2},referencia:{valor:100,documento:'R'},metricas:{sigma:4,sesgo:2,esc:2.35,x:20,y:20,estado:'estimacion_exploratoria'},motivos:[]}]};
let pendiente=null,post=0;
const api={get:async(r,q,s)=>{if(pendiente)await pendiente;if(s?.aborted)throw Error('abort');if(r.endsWith(d._id))return {...d,evidencia:{formato:'CCE-ANALISIS-METODO-1',criterio:{justificacion:'FICTICIA'},niveles:[{...d.niveles[0],evidenciaCCI:{mediciones:[{fecha:'2026-11-01',medicionId:'MED-1',valor:102,parametroId:'P',parametroVersion:1}]}}]}};return {formato:'CCE-ANALISIS-METODO-1',total:1,registros:[d],pagina:q.pagina,limite:q.limite};},solicitar:async(r,opt)=>{assert.equal(r,'/api/cce/v2/analisis-preventivos');assert.equal(opt.method,'POST');post++;return {...d,reutilizado:false};}};
const doc={getElementById:()=>root,createElement:t=>new Nodo(t)},c={window:{CCEApi:api},document:doc,AbortController,Intl,Date};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../publicCCE_V2/archivarPreventivo.js'),'utf8'),c);
const m=c.window.CCEArchivoPreventivo,todos=n=>[n,...n.children.flatMap(todos)];
(async()=>{
    await m.listar(ctx);assert.match(root.textContent,/Sigma/);assert.match(root.textContent,/FICTICIA/);assert.equal(post,0);
    const b=todos(root).find(n=>n.tag==='button'&&n.textContent==='Ver evidencia');await b.ev.click();assert.match(root.textContent,/MED-1/);
    await m.guardar({procedimientoId:d.procedimiento._id,especificacionId:d.eta._id},ctx);assert.equal(post,1);
    let resolver;pendiente=new Promise(r=>resolver=r);const x=m.listar(ctx);m.limpiar();resolver();await x;assert.doesNotMatch(root.textContent,/FICTICIA/);
    console.log('PRUEBA CLIENTE ARCHIVO PREVENTIVO CCE V2 03 APROBADA. DOM simulado, consulta, detalle y cancelación sin red.');
})().catch(e=>{console.error(e);process.exitCode=1;});
