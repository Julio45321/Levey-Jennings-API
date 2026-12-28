'use strict';
// Pruebas aisladas: no requieren MongoDB, Firebase ni dependencias externas.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root,p),'utf8');
const clone = x => structuredClone(x);
const A='a'.repeat(24), B='b'.repeat(24), C='c'.repeat(24), D='d'.repeat(24),
      E='e'.repeat(24), F='f'.repeat(24), G='1'.repeat(24);
const docs=[
    {_id:C,departamentoId:A,nombre:'HPL',activo:true,creadoPor:'original'},
    {_id:D,departamentoId:B,nombre:'HPL',activo:true,creadoPor:'otro'},
    {_id:E,departamentoId:A,nombre:'Otro',activo:true,creadoPor:'original'}
];
const historico={_id:G,calibradores:[{calibradorId:C,nombre:'HPL'}],departamentoId:A,analitoId:F,equipoId:E};
const historialOriginal=JSON.stringify(historico);
let cambios=0, usosNuevos=0, fallaEntorno=false;
const query = v=>({lean:async()=>clone(v),sort(){return this;},collation(){return this;},session(){return this;}});
function coincide(d,f){return Object.entries(f).every(([k,v])=>v&&v.$in?v.$in.includes(d[k]):k==='nombre'?d[k].toLowerCase()===v.toLowerCase():d[k]===v);}
const catalogo={
    find:f=>query(docs.filter(d=>coincide(d,f))),
    findOne:f=>query(docs.find(d=>coincide(d,f))||null),
    findOneAndUpdate(f,u,o){
        assert.equal(o.new,true);assert.equal(o.runValidators,true);
        assert.ok(f.departamentoId);assert.equal(typeof f.activo,'boolean');
        if(f.nombre)assert.equal(o.collation.strength,2);
        assert.deepEqual(Object.keys(u.$set).sort(),['activo','actualizadoPor']);
        const d=docs.find(d=>coincide(d,f));
        if(d){Object.assign(d,u.$set);cambios++;}
        return query(d||null);
    },
    async create(v){
        if(docs.some(d=>coincide(d,{departamentoId:v.departamentoId,nombre:v.nombre})))throw Object.assign(new Error('duplicate'),{code:11000});
        const d={...v,_id:'2'.repeat(24),activo:true};docs.push(d);cambios++;
        return {toObject:()=>clone(d)};
    }
};
const mongoose={connection:{readyState:1,name:'cci_v2_integracion_test'},startSession:async()=>({withTransaction:async fn=>fn(),endSession:async()=>{}})};
const models={
    mongoose,
    '../config/entornoCCI_V2':{validarEntornoCCI_V2(){if(fallaEntorno)throw Error();return 'cci_v2_integracion_test';}},
    '../models/catalogoCalibrador':catalogo,
    '../models/departamento':{findOne:f=>query([A,B].includes(f._id)&&f.activo?{_id:f._id}:null)},
    '../models/registroDiario':{findById:()=>({session:async()=>({estado:'abierto',departamentoId:A,fechaRegistro:new Date('2026-12-23T00:00:00.000Z'),analitos:[{analitoId:F,equipoId:E}]})})},
    '../models/equipo':{findOne:()=>query({_id:E})},
    '../models/analito':{findOne:()=>query({_id:F})},
    '../models/usoCalibrador':Object.assign(function(){usosNuevos++;throw new Error('No se esperaba escritura de uso');},{find:()=>query([historico]),findOne:()=>query(historico)})
};
function cargar(nombre,mods){
    const module={exports:{}};
    vm.runInNewContext(read(nombre),{module,exports:module.exports,require:n=>{assert.ok(n in mods,n);return mods[n];},console,Date,Set},{filename:nombre});
    return module.exports;
}
const servicio=cargar('services/usoCalibradores.service.js',models);
const rutas=new Map(), middle=[];
const router={use:fn=>middle.push(fn)};
for(const m of ['get','post','patch'])router[m]=(url,fn)=>rutas.set(m+' '+url,fn);
cargar('routes/jornadas.routes.js',{
    express:{Router:()=>router},
    '../services/registrosDiarios.service':{},
    '../services/capturaRegistroDiario.service':{},
    '../services/usoCalibradores.service':servicio
});
async function llamar(uid,params,body){
    let code=200, payload;
    const req={usuarioFirebase:uid?{uid}:null,params,body,get:()=>undefined,method:'PATCH',path:'/calibradores/'+params.calibradorId+'/estado'};
    const res={status(n){code=n;return this;},json(v){payload=v;return this;}};
    let i=0;
    async function avanzar(){return i<middle.length?middle[i++](req,res,avanzar):rutas.get('patch /calibradores/:calibradorId/estado')(req,res);}
    await avanzar();
    // El primer middleware original no devuelve la promesa de next().
    await new Promise(resolve=>setImmediate(resolve));
    return {code,payload};
}
async function probarSelector(){
    // DOM elemental simulado para ejecutar la función real del selector, sin navegador.
    class Elemento{
        constructor(tag='div'){this.tag=tag;this.children=[];this.attrs={};this.dataset={};this.style={};this.className='';this.classList={toggle(){}};this.events={};this.value='';this.hidden=false;this.disabled=false;this.checked=false;this.open=false;this._texto='';this.scrollHeight=180;this.offsetHeight=180;this.offsetWidth=300;}
        append(...ns){for(const n of ns)this.children.push(n);}
        replaceChildren(...ns){this._texto='';this.children=[];this.append(...ns);}
        get textContent(){return this._texto+this.children.map(n=>typeof n==='string'?n:n.textContent).join('');}
        set textContent(t){this._texto=String(t);this.children=[];}
        setAttribute(k,v){this.attrs[k]=String(v);}
        addEventListener(k,fn){this.events[k]=fn;}
        focus(){}
        getBoundingClientRect(){return {top:50,bottom:100,right:450};}
        insertRow(){const e=new Elemento('tr');this.append(e);return e;}
        insertCell(){const e=new Elemento('td');this.append(e);return e;}
        contains(n){return this===n||this.children.some(c=>typeof c!=='string'&&c.contains(n));}
        showModal(){this.open=true;}
        close(){this.open=false;this.events.close?.();}
        querySelectorAll(q){
            const coincide=(e,k)=>{
                if(k.startsWith('.'))return e.className.split(' ').includes(k.slice(1));
                if(k==='input:not(:disabled)')return e.tag==='input'&&!e.disabled;
                if(k.startsWith('input[data-indice-cal='))return e.tag==='input'&&e.dataset.indiceCal===k.match(/"([^"]+)"/)[1];
                return e.tag===k;
            };
            const todos=[];
            for(const c of this.children)if(typeof c!=='string'){
                if(q.split(',').some(k=>coincide(c,k)))todos.push(c);
                todos.push(...c.querySelectorAll(q));
            }
            return todos;
        }
        querySelector(q){return this.querySelectorAll(q)[0]||null;}
    }
    const elementos=new Map();
    const el=id=>{if(!elementos.has(id))elementos.set(id,new Elemento());return elementos.get(id);};
    const nodo=(tag,t,p)=>{const n=new Elemento(tag);if(t!==undefined)n.textContent=t;if(p)p.append(n);return n;};
    const catalogo=[{_id:C,nombre:'HPL',activo:true},{_id:D,nombre:'Otro',activo:true}];
    const llamadas=[];let modo='ok';
    async function apiCaptura(url,method='GET',body){
        llamadas.push({url,method,body});
        if(method==='PATCH'){
            if(modo==='incierto')throw Error('sin respuesta');
            const c=catalogo.find(c=>url.includes(c._id));
            c.activo=false;
            if(modo==='reconciliar')throw Error('respuesta perdida');
            return {calibrador:clone(c)};
        }
        if(method==='GET'){
            if(modo==='incierto')throw Error('sin conexion');
            return {calibradores:clone(catalogo.filter(c=>c.activo))};
        }
        if(method==='POST'&&url.endsWith('/calibradores')){
            const c=catalogo.find(c=>c.nombre.toLowerCase()===body.nombre.toLowerCase());c.activo=true;
            return {calibrador:clone(c)};
        }
        if(method==='POST'&&url.endsWith('/usos-calibrador'))return {uso:{_id:G,calibradores:body.calibradorIds.map(id=>({calibradorId:id,nombre:catalogo.find(c=>c._id===id).nombre}))}};
        throw Error('llamada inesperada');
    }
    const app=read('public/app.js');
    const fragmento=app.slice(app.indexOf('  function mostrarCalibracion('),app.indexOf('  el("abrirCalibracionV2").addEventListener'));
    const contexto={el,nodo,AbortController,window:new Elemento(),innerWidth:820,innerHeight:600,
        idCal:v=>String(v?._id??v??''),normal:v=>v.trim().toUpperCase(),apiCal:'/api/control/jornadas',apiCaptura};
    vm.runInNewContext(fragmento+'\nthis.mostrar=mostrarCalibracion;',contexto);
    const abrir=()=>contexto.mostrar({departamento:'Química clínica',equipo:'Equipo de prueba',fecha:'23/12/2026',j:{_id:G},departamentoId:A,equipoId:E,fechaUso:'2026-12-23',analitosEquipo:[{nombre:'Glucosa',analitoId:F},{nombre:'Urea',analitoId:E},{nombre:'Histórico',analitoId:G}],catalogo:clone(catalogo.filter(c=>c.activo)),usos:[null,null,clone(historico)]});
    abrir();
    const filas=()=>el('calFilasV2').children;
    const marcar=i=>{const n=filas()[i].querySelector('input');n.checked=true;n.onchange();};
    const boton=i=>filas()[i].querySelectorAll('button').find(b=>b.attrs['aria-controls']==='calMenuV2');
    const opciones=el('calOpcionesV2');
    const check=i=>{const n=opciones.querySelectorAll('input')[i];n.checked=true;n.onchange();};
    const basura=i=>opciones.querySelectorAll('.cal-eliminar-catalogo')[i];
    const cancelar=()=>opciones.querySelector('.cal-cancelar-retiro').onclick();
    const confirmar=()=>opciones.querySelector('.cal-aceptar-retiro').onclick();
    const etiquetas=i=>filas()[i].querySelectorAll('.cal-etiqueta').length; // la clase efectiva incluye color
    marcar(0);boton(0).onclick();check(0);check(1);el('calListoV2').events.click();
    marcar(1);boton(1).onclick();check(0);
    basura(0).onclick();assert.equal(opciones.querySelectorAll('input')[0].checked,true);cancelar();assert.equal(llamadas.length,0);
    basura(0).onclick();await confirmar();
    assert.equal(opciones.querySelectorAll('input').length,1);
    assert.equal(opciones.querySelector('label').textContent,'Otro');
    assert.equal(etiquetas(0),1);assert.equal(etiquetas(1),0);assert.equal(etiquetas(2),1);
    assert.equal(filas()[2].querySelector('.cal-etiqueta').textContent,'HPL');
    assert.equal(el('calConfirmarV2').disabled,true);
    el('calAgregarV2').events.click();el('calTextoV2').value='HPL';await el('calIncluirV2').events.click();
    assert.equal(opciones.querySelectorAll('input').length,2);assert.equal(el('calConfirmarV2').disabled,false);
    el('calListoV2').events.click();await el('calConfirmarV2').events.click();
    const posts=llamadas.filter(x=>x.url.endsWith('/usos-calibrador'));
    assert.equal(JSON.stringify(posts.map(x=>x.body.calibradorIds)),JSON.stringify([[D],[C]]));
    assert.equal(filas().filter(f=>f.querySelector('.cal-registrado')).length,3);
    el('calCancelarV2').events.click();abrir();marcar(0);boton(0).onclick();
    modo='reconciliar';basura(0).onclick();await confirmar();assert.equal(opciones.querySelectorAll('input').length,1);
    modo='incierto';basura(0).onclick();await confirmar();assert.equal(el('calConfirmarV2').disabled,true);assert.equal(el('calAgregarV2').disabled,true);assert.match(el('calEstadoV2').textContent,/Resultado incierto/);
    console.log('CORRECTO: selector simulado, cancelar sin escritura, retiro en varias filas, historico, reactivacion, IDs correctos, reconciliacion y bloqueo incierto.');
}

(async()=>{
    const html=read('public/index.html'), app=read('public/app.js'), css=read('public/estilos.css');
    assert.ok(html.includes('<h3>Introducción de datos de material de prueba</h3>'));
    assert.ok((html.includes('app.js?v=b250p2')||html.includes('app.js?v=b250p3a')||html.includes('app.js?v=b250p3b')||html.includes('app.js?v=cci-tabla-01'))&&(html.includes('estilos.css?v=b250p2')||html.includes('estilos.css?v=cci-tabla-01')));
    assert.ok(app.includes('["calibrador","control","reactivo"].entries()'));
    assert.ok(app.includes('grupo.open=tipo==="calibrador"'));
    assert.ok(app.includes('const tipos = {control:"Control",calibrador:"Calibrador",reactivo:"Reactivo"}'));
    assert.ok(css.includes('#calibracionV2 #calOpcionesV2 .cal-eliminar-catalogo'));
    assert.ok(app.includes('porRetirar!==indice')&&app.includes('f.usados.delete(indice)'));
    console.log('CORRECTO: titulo, orden visual, apertura de calibrador, campos originales e icono localizado.');
    let r=await llamar(null,{calibradorId:C},{departamentoId:A,activo:false});
    assert.equal(r.code,401);assert.equal(cambios,0);
    for(const [id,body] of [['bad',{departamentoId:A,activo:false}],[C,{departamentoId:A,activo:true}],[C,{departamentoId:A,activo:false,otro:1}],[C,{departamentoId:'bad',activo:false}]]){
        r=await llamar('quimico',{calibradorId:id},body);assert.equal(r.code,400);
    }
    assert.equal(cambios,0);
    r=await llamar('quimico',{calibradorId:C},{departamentoId:B,activo:false});
    assert.equal(r.code,404);assert.equal(cambios,0);
    fallaEntorno=true;
    r=await llamar('quimico',{calibradorId:C},{departamentoId:A,activo:false});assert.equal(r.code,503);
    fallaEntorno=false;assert.equal(cambios,0);
    mongoose.connection.name='cci_v2_laboratorio_real';
    r=await llamar('quimico',{calibradorId:C},{departamentoId:A,activo:false});assert.equal(r.code,503);
    mongoose.connection.name='cci_v2_integracion_test';
    console.log('CORRECTO: autenticacion, solicitud estricta, departamento y destino bloqueados antes de escribir.');
    r=await llamar('quimico',{calibradorId:C},{departamentoId:A,activo:false});
    assert.equal(r.code,200);assert.equal(r.payload.calibrador.activo,false);
    assert.equal(docs[0].actualizadoPor,'quimico');assert.equal(docs[0].creadoPor,'original');assert.equal(docs[1].activo,true);
    assert.equal(cambios,1);assert.equal(docs.length,3);
    r=await llamar('otro',{calibradorId:C},{departamentoId:A,activo:false});
    assert.equal(r.code,200);assert.equal(cambios,1);assert.equal(docs[0].actualizadoPor,'quimico');
    assert.equal((await servicio.listarCalibradores(A)).map(c=>c._id).join(','),E);
    await assert.rejects(servicio.registrarUsoCalibrador({registroDiarioId:G,departamentoId:A,analitoId:F,equipoId:E,fechaUso:'2026-12-23',calibradorIds:[C]},'quimico'),e=>e.status===409);
    assert.equal(usosNuevos,0);
    assert.equal(JSON.stringify((await servicio.listarUsosCalibrador({departamentoId:A,analitoId:F,equipoId:E}))[0]),historialOriginal);
    console.log('CORRECTO: retiro logico idempotente, catalogo activo, uso nuevo bloqueado e historial original intacto.');
    const recuperado=await servicio.crearCalibrador({departamentoId:A,nombre:'hpl'},'quimico2');
    assert.equal(recuperado._id,C);assert.equal(recuperado.nombre,'HPL');assert.equal(recuperado.activo,true);assert.equal(recuperado.actualizadoPor,'quimico2');assert.equal(recuperado.creadoPor,'original');assert.equal(docs.length,3);
    await assert.rejects(servicio.crearCalibrador({departamentoId:A,nombre:'HPL'},'quimico2'),e=>e.status===409);
    const nuevo=await servicio.crearCalibrador({departamentoId:A,nombre:'Tercer calibrador'},'quimico2');
    assert.equal(nuevo.activo,true);assert.equal(docs.length,4);
    assert.equal(JSON.stringify(historico),historialOriginal);
    console.log('CORRECTO: reactivacion con el mismo ID, duplicados bloqueados y altas normales.');
    await probarSelector();
    console.log('PRUEBA CAMBIOS VISUALES CCI REAL 02 APROBADA. Sin red ni MongoDB.');
})().catch(e=>{console.error(e);process.exitCode=1;});
