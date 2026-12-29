'use strict';
// DOM de prueba y transporte simulado. No navegador real, Firebase ni MongoDB.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
class Nodo{
    constructor(tag,txt=''){this.tag=tag;this.txt=txt;this.children=[];this.events={};this.value='';this.checked=false;this.disabled=false;this.hidden=false;this.attrs={};}
    set textContent(t){this.txt=String(t);this.children=[];}get textContent(){return this.txt+this.children.map(x=>x.textContent).join(' ');}
    append(...xs){this.children.push(...xs);}replaceChildren(...xs){this.children=xs;this.txt='';if(this.tag==='select')this.value='';}
    add(x){this.append(x);}setAttribute(k,v){this.attrs[k]=v;}
    addEventListener(k,f){this.events[k]=f;}
    querySelectorAll(s){return this.children.flatMap(c=>[...(s.split(',').includes(c.tag)?[c]:[]),...c.querySelectorAll(s)]);}
    reset(){for(const x of this.querySelectorAll('input,select,textarea')){x.value='';x.checked=false;}}
    async evento(k){await this.events[k]?.({preventDefault(){}});await tick();}
}
class Option extends Nodo{constructor(t,v){super('option',t);this.value=v;}}
const ids={};for(const k of ['pacal-nuevo','pacal-historial','lab','dep','equipo','analito','recargar'])ids['red-'+k]=new Nodo('div');
const document={getElementById:k=>ids[k],createElement:t=>new Nodo(t)};
const ctx={ubicacionId:'1'.repeat(24),departamentoId:'2'.repeat(24),equipoId:'3'.repeat(24),analitoId:'4'.repeat(24)},ident={...ctx,versionConfiguracionCCI:1,numeroSerie:'S',unidadCCI:'mg/dL',metodoCCI:'M'};
const cfg={identidadCCI:ident},proc={_id:'5'.repeat(24),identidadCCI:ident,version:1,activo:true,tipoResultado:'cuantitativo',unidadMedida:'mg/dL',matriz:'FICTICIA',metodologia:'M FICTICIO'};
const analysis={_id:'6'.repeat(24),procedimiento:proc,autorizaUsoClinico:false,fechaGuardado:'2026-12-28T20:00:00Z',eta:{porcentaje:10,version:1},referenciaEvaluacion:'SIMULACION',declaracionPreInforme:true,niveles:[{nivelControl:'Nivel 1',estadisticos:{media:100,cvPorcentual:2.2067},referencia:{valor:101},metricas:{sigma:4.083,sesgo:-0.9901,esc:2.433,x:22.0671,y:9.901}}]};
const EF='CCE-PACAL-REGISTRO-1';let e=null,informes=[],calls=[],pending=null,fail=false;
const n=x=>x===null?null:{original:x,valor:Number(x)};
const api={get:async(r,q,signal)=>{
    calls.push({r,q});if(pending&&r==='pacal')await pending;if(signal?.aborted)throw new DOMException('Cancelado','AbortError');
    if(r==='cci/procedimientos')return {registros:[proc],total:1};
    if(r==='analisis-preventivos')return {registros:[analysis],total:1,pagina:q.pagina,limite:20};
    if(r==='pacal')return {formato:EF,registros:e?[{envio:e,informe:informes.at(-1)??null,totalVersiones:informes.length}]:[],total:e?1:0,pagina:q.pagina,limite:10};
    if(r==='pacal/'+e?._id)return {formato:EF,envio:e,informes};
    throw Error('Ruta no esperada '+r);
},solicitar:async(r,o)=>{
    calls.push({r,b:o.body});if(fail)throw Error('Resultado no recibido');
    const b=o.body;
    if(r.endsWith('/envios')){e={_id:'7'.repeat(24),fechaGuardado:'2026-12-28T21:00:00Z',huellaContenido:'a'.repeat(64),formato:EF,tipo:'envio',version:1,autorizaUsoClinico:false,contexto:ctx,procedimiento:proc,analisis:analysis,datos:{...b,resultadoEnviado:n(b.resultadoEnviado)}};return {envio:e,reutilizado:false};}
    const i={_id:(8+informes.length).toString().repeat(24),formato:EF,tipo:'informe',version:informes.length+1,autorizaUsoClinico:false,contexto:ctx,envioId:e._id,huellaEnvio:e.huellaContenido,datos:{...b,resultadoLaboratorio:n(b.resultadoLaboratorio),valorAsignado:n(b.valorAsignado),desviacionProveedor:n(b.desviacionProveedor),zProveedor:n(b.zProveedor),pivProveedor:n(b.pivProveedor)},comparacion:{noDictamen:true,diferencia:5,diferenciaPorcentual:5,zCalculado:2,coincideResultadoInforme:true,temporal:'mismo_dia_sin_hora_documental'}};
    informes.push(i);return {informe:i,reutilizado:false};
}};
const w={CCEApi:api,confirm:()=>true},context={window:w,document,Option,Node:Nodo,AbortController,Date,Intl,DOMException,console};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../publicCCE_V2/pacalRedisenio.js'),'utf8'),context);
const root=ids['red-pacal-nuevo'],hist=ids['red-pacal-historial'];
const all=n=>[n,...n.children.flatMap(all)],find=(id,r=root)=>all(r).find(x=>x.id==='red-pacal-'+id),button=(t,r=root)=>all(r).find(x=>x.tag==='button'&&x.textContent===t);
const tick=async()=>{for(let i=0;i<10;i++)await new Promise(r=>setImmediate(r));};
function formOf(id){return all(root).find(n=>n.tag==='form'&&all(n).some(x=>x.id==='red-pacal-'+id));}
(async()=>{
    await w.CCEPacal.mostrar(cfg,'pacal');assert.match(root.textContent,/Registrar resultado enviado/);
    find('procedimiento').value=proc._id;await find('procedimiento').evento('change');
    find('analisis').value=analysis._id;await find('analisis').evento('change');assert.match(root.textContent,/4.083/);
    find('ronda').value='R-01';find('muestra').value='M-01';find('resultado').value='105.0';
    const f=formOf('guardar-envio');await f.evento('submit');assert.equal(calls.filter(c=>c.b).length,0);
    f.querySelectorAll('input').find(x=>x.type==='checkbox').checked=true;await f.evento('submit');
    assert.equal(calls.find(c=>c.b).b.analisisId,analysis._id);assert.match(root.textContent,/Registrar informe recibido/);
    assert.equal(ids['red-lab'].disabled,false);
    for(const [k,v] of [['informe-codigo','I-01'],['informe-documento','FICTICIO'],['informe-resultado','105.0'],['informe-asignado','100'],['informe-de','2.5'],['informe-z','2'],['informe-piv','32'],['informe-clasificacion','DICTAMEN FICTICIO']])find(k).value=v;
    const fi=formOf('guardar-informe');fi.querySelectorAll('input').find(x=>x.type==='checkbox').checked=true;await fi.evento('submit');
    assert.equal(informes.length,1);assert.match(root.textContent,/DICTAMEN FICTICIO/);assert.match(root.textContent,/Contraste calculado/);assert.match(root.textContent,/Mismo día/);
    await button('Registrar corrección').evento('click');assert.equal(button('Registrar corrección').disabled,true);
    find('informe-motivo').value='Corrección ficticia';find('informe-piv').value='';find('informe-clasificacion').value='RECTIFICADO';
    const f2=formOf('guardar-informe');f2.querySelectorAll('input').find(x=>x.type==='checkbox').checked=true;await f2.evento('submit');
    assert.equal(informes.length,2);assert.equal(informes[1].datos.pivProveedor,null);assert.match(root.textContent,/RECTIFICADO/);
    await w.CCEPacal.mostrar(cfg,'historial');assert.match(hist.textContent,/Comparativa PACAL/);await button('Ver informe',hist).evento('click');
    assert.match(hist.textContent,/4.083/);assert.match(hist.textContent,/RECTIFICADO/);assert.equal(button('Registrar corrección',hist),undefined);
    const before=calls.filter(x=>x.b).length;
    await w.CCEPacal.mostrar(cfg,'pacal');find('procedimiento').value=proc._id;await find('procedimiento').evento('change');
    find('ronda').value='R-02';find('muestra').value='M-02';find('resultado').value='99';const f3=formOf('guardar-envio');f3.querySelectorAll('input').find(x=>x.type==='checkbox').checked=true;fail=true;await f3.evento('submit');
    assert.match(root.textContent,/Resultado no verificado/);await f3.evento('submit');assert.equal(calls.filter(x=>x.b).length,before+1);
    let liberar;pending=new Promise(r=>liberar=r);
    const late=w.CCEPacal.mostrar(cfg,'historial');await tick();w.CCEPacal.limpiar();liberar();await late;
    assert.doesNotMatch(hist.textContent,/RECTIFICADO/);assert.doesNotMatch(root.textContent,/R-01/);
    console.log('CORRECTO: captura confirmada, análisis vinculado, informe, versión, historial solo lectura, fallo incierto y cancelación al cambiar/salir.');
    console.log('PRUEBA CLIENTE PACAL CCE V2 04 APROBADA. DOM simulado; sin red ni bases de datos.');
})().catch(e=>{console.error(e);process.exitCode=1;});
