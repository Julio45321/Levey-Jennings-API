'use strict';
// DOM y transporte simulados. No arranca navegador, ni Firebase, ni MongoDB.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const leer=f=>fs.readFileSync(path.join(__dirname,'../publicCCE_V2',f),'utf8');
class Nodo{
    constructor(tag,text=''){this.tag=tag;this.texto=text;this.children=[];this.events={};this.attrs={};this.dataset={};this.value='';this.checked=false;this.validity={valid:true};this.classList={toggle(){},add(){}};}
    set textContent(t){this.texto=String(t);this.children=[];} get textContent(){return this.texto+this.children.map(n=>n.textContent).join(' ');}
    get valueAsNumber(){return Number(this.value);}
    append(...xs){this.children.push(...xs);} replaceChildren(...xs){this.children=xs;this.texto='';if(this.tag==='select')this.value='';}
    add(x){this.append(x);} setAttribute(k,v){this.attrs[k]=v;} removeAttribute(k){delete this.attrs[k];}
    addEventListener(k,f){this.events[k]=f;}
    querySelector(tag){if(this.tag===tag)return this;for(const c of this.children){const a=c.querySelector(tag);if(a)return a;}return null;}
    async evento(k){const r=this.events[k]?.();await r;for(let i=0;i<10;i++)await new Promise(resolve=>setImmediate(resolve));}
}
const ids={},html=leer('redisenio.html');
assert.doesNotMatch(html,/Registros PEEC anteriores|Comparativa de informes PEEC anteriores|red-filtros-pacal|red-filtros-historial|red-informes|red-comparativa/);
const accesos=html.match(/<nav class="hist-accesos"[^>]*>(.*?)<\/nav>/)[1];
assert.deepEqual([...accesos.matchAll(/href="#([^"]+)">([^<]+)<\/a>/g)].map(m=>[m[1],m[2]]),[['red-analisis-historial','Análisis y gráficas'],['red-pacal-historial','Comparativa PACAL'],['red-eta-historial','Versiones ETa']]);
assert.match(html,/id="red-pacal-nuevo"/);
assert.doesNotMatch(leer('redisenio.js'),/cargarProcesos|filtrosHistoricos|renderHistorial|desempeno\/procedimiento/);
assert.match(html,/id="red-escala"> Confirmar escala para cálculos relativos/);
assert.match(html,/id="red-comparable"> Confirmar condiciones analíticas del periodo/);
assert.match(html,/Resultados exploratorios\.<\/p>/);
assert.doesNotMatch(html,/id="usuario"|no dictamen PACAL ni cambio de reglas CCI/);
assert.doesNotMatch(leer('redisenio.js'),/Copiar objetivo DIANA|red-copiar/);
assert.match(html,/Nombre del guardado<input id="red-analisis-nombre"/);
assert.match(html,/id="red-analisis-confirmar"> Confirmar guardado\./);
assert.match(html,/id="red-analisis-listo"[^>]*hidden>Análisis listo para ser guardado/);
assert.match(html,/<p class="pie">Control externo de la calidad \(CCE\) · Entorno de pruebas<\/p>/);
assert.doesNotMatch(html,/href="\/cce-v2\/"|Interfaz CCE anterior|Rediseño CCE|Declaro que aún no conozco|Los niveles sin referencia confirmada quedarán pendientes/);
assert.match(leer('archivarPreventivo.js'),/Nombre del guardado:/);
assert.match(leer('historialDetalle.js'),/Nombre del guardado/);
assert.match(leer('pacalRedisenio.js'),/Nombre del guardado:/);
for(const m of html.matchAll(/<([a-z]+)[^>]* id="(red-[^"]+)"/g))ids[m[2]]=new Nodo(m[1]);
const tabs=['metodo','datos','pacal','historial'].map(t=>Object.assign(new Nodo('button'),{dataset:{tab:t}}));
const document={getElementById:id=>ids[id],createElement:t=>new Nodo(t),createElementNS:(ns,t)=>new Nodo(t),querySelectorAll:()=>tabs};
class Option extends Nodo{constructor(t,v){super('option',t);this.value=v;}}
const uid='1'.repeat(24),did='2'.repeat(24),eid='3'.repeat(24),aid='4'.repeat(24),pid='5'.repeat(24);
const identidad={ubicacionId:uid,departamentoId:did,equipoId:eid,analitoId:aid,versionConfiguracionCCI:1,laboratorio:'Ficticio',departamento:'Quimica',equipo:'Equipo',analito:'Glucosa',numeroSerie:'S',metodoCCI:'M',unidadCCI:'mg/dL'};
const niveles=[{nivelControl:'Nivel 1',tipoNivel:'bajo'},{nivelControl:'Nivel 3',tipoNivel:'alto'}],cfg={identidadCCI:identidad,nivelesControl:niveles,medicionesPorNivel:2};
const listas={'cci/ubicaciones':[{_id:uid,nombre:'Ficticio'}],'cci/departamentos':[{_id:did,nombre:'Quimica'}],'cci/equipos':[{_id:eid,nombre:'Equipo',numeroSerie:'S'}],'cci/analitos':[{_id:aid,nombre:'Glucosa',unidadMedida:'mg/dL',versionConfiguracion:1,nivelesControl:niveles}]};
let llamadas=[],pendiente=null;
const api={get:async(r,q,s)=>{
    llamadas.push(r);if(pendiente&&r.endsWith('/preventivo'))await pendiente;
    if(s?.aborted)throw new DOMException('Cancelado','AbortError');
    if(r in listas)return {registros:listas[r],total:listas[r].length};
    if(r.endsWith('/configuracion'))return cfg;
    if(r.endsWith('/preventivo'))return {formato:'CCE-PREVENTIVO-1',origen:'cci_v2_integracion_test',soloLectura:true,autorizaUsoClinico:false,identidadCCI:identidad,nivelControl:q.nivelControl,
        periodo:{inicio:q.desde,fin:q.hasta,fechaProcesamientoPEEC:q.fechaCorte},huellaEvidencia:'a'.repeat(64),estado:q.nivelControl==='Nivel 1'?'disponible':'pendiente',estadisticos:q.nivelControl==='Nivel 1'?{media:102,cvPorcentual:2,n:20}:null,jornadas:10,
        referenciaControl:{valor:100,lote:'FICTICIO-01'},motivos:['sin_datos_del_nivel']};
    throw Error('Ruta inesperada.');
}};
let notificarEta=null,guardados=[],consultasArchivo=[],consultasPacal=[],limpiezasPacal=0,aceptarConfirmacion=true;
const context={window:{confirm:()=>aceptarConfirmacion,CCEArchivoPreventivo:{limpiar(){},listar(c){consultasArchivo.push(c);},async guardar(b,c){guardados.push({b,c});return {reutilizado:false};}},CCEPacal:{ocupado:()=>false,limpiar(){limpiezasPacal++;},mostrar(c,t){consultasPacal.push({c,t});}},CCEApi:api,CCEPreventivo:require('../publicCCE_V2/indicadoresPreventivos'),CCEEtaRedisenio:{limpiar(){notificarEta=null;},limpiarTabla(){},cargarTabla(){},cargar(c,cb){notificarEta=cb;}}},document,Option,Node:Nodo,AbortController,DOMException,Intl,Date,console};
vm.runInNewContext(leer('opspecsCartas.js'),context);
vm.runInNewContext(leer('redisenio.js'),context);
const $=x=>ids['red-'+x], tick=async()=>{for(let i=0;i<15;i++)await new Promise(r=>setImmediate(r));};
const todos=n=>[n,...n.children.flatMap(todos)];
(async()=>{
    context.window.CCEApp.iniciar();await tick();
    for(const [id,v] of [['lab',uid],['dep',did],['equipo',eid],['analito',aid]]){$(id).value=v;await $(id).evento('change');}
    assert.equal($('niveles').children.length,2);
    assert.match($('niveles').textContent,/Nivel 1/);assert.doesNotMatch($('niveles').textContent,/Nivel 2/);
    $('escala').checked=true;$('comparable').checked=true;$('justificacion').value='Prueba ficticia';await $('justificacion').evento('input');
    await $('consultar').evento('click');
    assert.match($('niveles').textContent,/FICTICIO-01/);assert.match($('niveles').textContent,/sin datos del nivel/);
    const inputs=todos($('niveles').children[0]).filter(n=>n.tag==='input');
    assert.equal(inputs.length,3,'Referencia, documento y confirmación; sin campo ETa manual');
    assert.equal(todos($('niveles')).filter(n=>n.tag==='button').length,0);
    assert.match($('niveles').textContent,/Confirmo el valor asignado/);
    assert.doesNotMatch($('niveles').textContent,/Confirmo que el valor asignado es independiente/);
    assert.equal(inputs[0].value,'');assert.equal(inputs[2].disabled,true);
    assert.equal(inputs[2].checked,false);
    inputs[0].value='100';await inputs[0].evento('input');inputs[1].value='Certificado ficticio';await inputs[1].evento('input');inputs[2].checked=true;await inputs[2].evento('change');
    assert.doesNotMatch($('niveles').children[0].textContent,/2\.35/);
    assert.ok(notificarEta);
    notificarEta({porcentaje:10,version:2,especificacionId:'6'.repeat(24),procedimientoId:pid,procedimientoVersion:1,matriz:'Suero'});
    assert.match($('niveles').children[0].textContent,/2\.35/);assert.ok($('plano').querySelector('svg'));
    assert.match($('eta-distintivo').textContent,/ETa autorizado v2/);
    for(const card of $('niveles').children)assert.equal(todos(card).filter(n=>n.tag==='input').length,3);
    // No se permite guardar sin nombre ni confirmación; los cálculos siguen visibles.
    assert.equal($('analisis-guardar').disabled,true);assert.equal($('analisis-listo').hidden,true);
    $('analisis-confirmar').checked=true;await $('analisis-confirmar').evento('change');
    await $('analisis-guardar').evento('click');assert.equal(guardados.length,0);
    $('analisis-nombre').value='   ';await $('analisis-nombre').evento('input');assert.equal($('analisis-confirmar').checked,false);
    $('analisis-nombre').value='A'.repeat(121);await $('analisis-nombre').evento('input');
    $('analisis-confirmar').checked=true;await $('analisis-confirmar').evento('change');assert.equal($('analisis-guardar').disabled,true);
    $('analisis-nombre').value='  Análisis ficticio diciembre  ';await $('analisis-nombre').evento('input');
    assert.equal($('analisis-confirmar').checked,false);assert.equal($('analisis-guardar').disabled,true);
    $('analisis-confirmar').checked=true;await $('analisis-confirmar').evento('change');
    assert.equal($('analisis-listo').hidden,false);assert.equal($('analisis-guardar').disabled,false);
    // Cambiar datos de la referencia invalida la confirmación del guardado.
    inputs[1].value='Certificado ficticio';await inputs[1].evento('input');
    assert.equal($('analisis-confirmar').checked,false);assert.equal($('analisis-listo').hidden,true);
    inputs[2].checked=true;await inputs[2].evento('change');
    $('analisis-confirmar').checked=true;await $('analisis-confirmar').evento('change');
    assert.equal($('analisis-guardar').disabled,false);
    aceptarConfirmacion=false;await $('analisis-guardar').evento('click');assert.equal(guardados.length,0);
    aceptarConfirmacion=true;await $('analisis-guardar').evento('click');assert.equal(guardados.length,1);
    assert.equal(guardados[0].b.referenciaEvaluacion,'Análisis ficticio diciembre');
    assert.equal(guardados[0].b.confirmar,true);assert.equal(guardados[0].b.declaracionPreInforme,false);assert.equal(guardados[0].b.niveles[0].referencia.documento,'Certificado ficticio');assert.equal(guardados[0].b.niveles[1].referencia,null);assert.equal(guardados[0].b.especificacionVersion,2);
    assert.equal($('analisis-guardar').disabled,true);assert.equal($('analisis-confirmar').checked,false);assert.equal($('analisis-listo').hidden,true);assert.match($('analisis-estado').textContent,/guardado correctamente/);
    await tabs[1].evento('click');assert.match($('tabla-datos').textContent,/Exploratorio/);assert.match($('tabla-datos').textContent,/Autorizado v2 · Suero/);
    const llamadasAntes=llamadas.length;
    await tabs[2].evento('click');assert.equal($('pacal').hidden,false);assert.equal(consultasPacal.at(-1).t,'pacal');assert.equal(consultasPacal.at(-1).c.identidadCCI.analitoId,aid);
    await tabs[3].evento('click');assert.equal($('historial').hidden,false);assert.equal(consultasPacal.at(-1).t,'historial');assert.equal(consultasPacal.at(-1).c.identidadCCI.analitoId,aid);assert.equal(consultasArchivo.at(-1).analitoId,aid);
    assert.equal(llamadas.length,llamadasAntes,'Sin llamadas antiguas PEEC al navegar; PACAL y archivo actuales conservados');
    // No se puede publicar una respuesta tardía después del cierre de sesión.
    await tabs[0].evento('click');let liberar;pendiente=new Promise(r=>liberar=r);
    void $('consultar').evento('click');await tick();context.window.CCEApp.bloquear();liberar();await tick();
    assert.doesNotMatch($('niveles').textContent,/FICTICIO-01/);assert.ok(limpiezasPacal>0);assert.ok(!llamadas.some(r=>r==='cci/procedimientos'||r.startsWith('desempeno/')));
    console.log('CORRECTO: dos paneles PEEC anteriores y acceso retirados, sin consultas legadas; tres accesos de Historial y PACAL actual conservados.');
    console.log('CORRECTO: seis ajustes visuales, captura manual de referencia y confirmaciones obligatorias conservadas.');
    console.log('CORRECTO: 5 cambios visuales, nombre, confirmación, estado listo, cancelación, sin declaración falsa ni enlaces anteriores.');
    console.log('CORRECTO: DOM simulado, niveles 1/3, calculos, ETa autorizado en niveles, origen en datos, archivo parcial con referencia documentada, historial y PACAL actuales y cancelacion al salir.');
    console.log('PRUEBA CLIENTE REDISENO CCE V2 APROBADA. Sin navegador real, Firebase ni MongoDB.');
})().catch(e=>{console.error(e);process.exitCode=1;});
