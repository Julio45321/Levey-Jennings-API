'use strict';
// DOM y almacenamiento simulados. No Firebase, red ni MongoDB.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
class Nodo{
    constructor(tag,text=''){this.tag=tag;this.texto=text;this.children=[];this.events={};this.value='';this.checked=false;this.disabled=false;this.validity={valid:true};}
    set textContent(t){this.texto=String(t);this.children=[];}get textContent(){return this.texto+this.children.map(c=>c.textContent).join(' ');}
    get valueAsNumber(){return Number(this.value);}
    append(...xs){this.children.push(...xs);}replaceChildren(...xs){this.children=xs;this.texto='';}
    add(x){this.append(x);}addEventListener(t,f){this.events[t]=f;}
    async click(){assert.equal(this.disabled,false);this.events.click?.();await tick();}
}
class Option extends Nodo{constructor(t,v){super('option',t);this.value=v;}}
const ids=Object.fromEntries(['eta-resumen','eta-contenido','eta-historial','eta-tabla'].map(id=>['red-'+id,new Nodo('div')]));
const root=ids['red-eta-contenido'],todos=n=>[n,...n.children.flatMap(todos)];
const button=(t,r=root)=>{const x=todos(r).find(x=>x.tag==='button'&&x.textContent===t);assert.ok(x,t);return x;};
const campo=t=>{const x=todos(root).find(x=>x.tag==='label'&&x.children[0]?.textContent===t);assert.ok(x,t);return x.children[1];};
const tick=async()=>{for(let i=0;i<30;i++)await new Promise(r=>setImmediate(r));};
const a={ubicacionId:'1'.repeat(24),departamentoId:'2'.repeat(24),equipoId:'3'.repeat(24),analitoId:'4'.repeat(24),versionConfiguracionCCI:1,analito:'Glucosa',numeroSerie:'S',metodoCCI:'Enzimático',unidadCCI:'mg/dL'};
const p={_id:'5'.repeat(24),activo:true,tipoResultado:'cuantitativo',unidadMedida:'mg/dL',version:1,identidadCCI:a,matriz:'Suero',metodologia:a.metodoCCI};
const cfg={identidadCCI:a,nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'}]};
let ps=[p],history=[],compatible=true,confirmar=true,posts=[],aplicados=[],pendiente=null,fallar=false,actualizaciones=0;
const clone=x=>JSON.parse(JSON.stringify(x));
const api={get:async(r,q,s)=>{
    if(pendiente)await pendiente;
    if(s?.aborted)throw Object.assign(Error('Cancelado'),{name:'AbortError'});
    if(r.endsWith('/configuracion'))return cfg;
    if(r==='cci/procedimientos'){assert.equal(q.analitoId,a.analitoId);return {registros:ps,total:ps.length};}
    if(r.endsWith('/compatibilidad'))return {compatible};
    if(r.startsWith('especificaciones-eta/vigente/')){const v=history.find(x=>x.estado==='autorizada');if(!v)throw Object.assign(Error('Sin ETa'),{status:404});return clone(v);}
    if(r==='especificaciones-eta')return clone({registros:history,total:history.length});
    throw Error('Ruta no esperada '+r);
},solicitar:async(r,opt)=>{
    assert.equal(opt.method,'POST');posts.push({r,b:opt.body});
    const b=opt.body;
    if(r==='/api/cce/v2/cci/procedimientos'){ps=[p];return p;}
    assert.equal(r,'/api/cce/v2/especificaciones-eta/version-simple');assert.equal(b.confirmar,true);
    assert.equal(b.procedimientoId,p._id);assert.equal(b.vigenteId,history.find(x=>x.estado==='autorizada')?._id??null);
    if(fallar)throw Error('Conflicto ficticio');
    const prev=history.find(x=>x.estado==='autorizada');if(prev)prev.estado='sustituida';
    const d={_id:String(6+history.length).repeat(24),estado:'autorizada',version:history.length+1,procedimientoId:p._id,procedimientoVersion:p.version,unidadMedida:p.unidadMedida,
        fuente:b.fuente,tramos:[{tipo:'porcentual',porcentaje:b.porcentaje}],autorizadoPor:'UID-FICTICIO',motivoAutorizacion:b.motivo,fechaInicioVigencia:new Date().toISOString()};
    history.unshift(d);return clone(d);
}};
const context={window:{CCEApi:api,confirm:()=>confirmar},document:{getElementById:id=>ids[id],createElement:t=>new Nodo(t)},Option,AbortController,Date,Intl};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../publicCCE_V2/etaRedisenio.js'),'utf8'),context);
const mod=context.window.CCEEtaRedisenio;
const cargar=(editar=false)=>mod.cargar(cfg,v=>aplicados.push(v),{editar,actualizado:()=>actualizaciones++});
function llenar(n){
    campo('ETa (%)').value=String(n);campo('Tipo de fuente').value='otra';campo('Fuente').value='Prueba';campo('Versión / año').value='2026';campo('Referencia verificable').value='Ficticia';campo('Motivo y aplicabilidad').value='Escenario ficticio';todos(root).find(x=>x.type==='checkbox').checked=true;
}
(async()=>{
    await cargar(true);assert.equal(posts.length,0);assert.match(root.textContent,/Sin configurar|sin configurar/);
    await button('Guardar ETa').click();assert.equal(posts.length,0);
    llenar(10);confirmar=false;await button('Guardar ETa').click();assert.equal(posts.length,0);
    confirmar=true;await button('Guardar ETa').click();assert.equal(posts.length,1);
    assert.equal(aplicados.at(-1).porcentaje,10);assert.equal(actualizaciones,1);
    assert.match(ids['red-eta-resumen'].textContent,/10 %/);
    await cargar();assert.equal(aplicados.at(-1).porcentaje,10);assert.equal(posts.length,1);
    await button('Editar ETa').click();llenar(12);await button('Cancelar').click();assert.equal(posts.length,1);
    await button('Editar ETa').click();llenar(12);await button('Guardar ETa').click();assert.equal(posts.length,2);
    assert.equal(aplicados.at(-1).porcentaje,12);assert.match(ids['red-eta-historial'].textContent,/Sustituida/);assert.match(ids['red-eta-historial'].textContent,/10 %/);
    console.log('CORRECTO: guardar explícito, cancelar, recuperación automática, edición versionada y consulta de historial.');
    await mod.cargarTabla([{_id:a.analitoId,nombre:a.analito,unidadMedida:'mg/dL',versionConfiguracion:1}],a,(id,pid)=>{assert.equal(id,a.analitoId);assert.equal(pid,p._id);actualizaciones++;});
    assert.match(ids['red-eta-tabla'].textContent,/Glucosa.*12 %/);await button('Editar',ids['red-eta-tabla']).click();assert.equal(actualizaciones,3);
    compatible=false;await mod.revalidar();assert.equal(aplicados.at(-1),null);assert.match(root.textContent,/cambió/);
    compatible=true;await cargar(true);llenar(13);fallar=true;await button('Guardar ETa').click();assert.equal(aplicados.at(-1),null);assert.match(root.textContent,/Operación no verificada/);
    fallar=false;await cargar();assert.equal(aplicados.at(-1).porcentaje,12);
    history[0].tramos=[{tipo:'absoluto',valorAbsoluto:3}];await cargar(true);assert.equal(aplicados.at(-1),null);assert.match(root.textContent,/no es un porcentaje uniforme/);
    console.log('CORRECTO: tabla del catálogo, no conversión de criterios absolutos, vínculo exacto y bloqueo de operación incierta.');
    ps=[];history=[];await cargar(true);campo('Matriz').value='Suero';confirmar=false;await button('Registrar procedimiento').click();assert.equal(posts.length,3);
    confirmar=true;await button('Registrar procedimiento').click();assert.equal(posts.length,4);
    let liberar;pendiente=new Promise(r=>liberar=r);void cargar();await tick();mod.limpiar();liberar();await tick();assert.match(root.textContent,/Selecciona Configurar/);
    console.log('PRUEBA ETa SIMPLIFICADO CCE V2 02B APROBADA. Sin red ni bases de datos.');
})().catch(e=>{console.error(e);process.exitCode=1;});
