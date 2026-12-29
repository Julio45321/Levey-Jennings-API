'use strict';
// DOM simulado y recursos locales. Sin red, Firebase, MongoDB ni escrituras clínicas.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f));
class Nodo{
    constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.ev={};this.t='';this.value='';}
    set textContent(v){this.t=String(v);this.children=[];}get textContent(){return this.t+this.children.map(x=>x.textContent).join(' ');}
    append(...xs){this.children.push(...xs);}replaceChildren(...xs){this.children=xs;this.t='';}
    setAttribute(k,v){this.attrs[k]=String(v);}addEventListener(k,v){this.ev[k]=v;}
}
const all=n=>[n,...n.children.flatMap(all)],doc={createElement:t=>new Nodo(t),createElementNS:(ns,t)=>new Nodo(t)};
const win={},ctx={window:win,document:doc,Intl};
vm.runInNewContext(read('publicCCE_V2/opspecsCartas.js').toString('utf8'),ctx);
const C=win.CCECartasOPSpecs,web=require('../web/interfazCCE_V2');
const originales={
    'opspecs_n2_50.png':'1472eb92705b2cd066a8d8bed3cb84b9b4c45d988031f570f46138e811fb2e69',
    'opspecs_n2_90.png':'9c460cd233b01348673c2709a8928e4cbb6033696c17675dcd136cc2458617d6',
    'opspecs_n3_50.png':'976ad789ff3659e0c238d1ff722874b6ad407cd7afc6ab8e57f9c33b65545f5a',
    'opspecs_n3_90.png':'45e89d713906168f0a6c639636edadc41a4d1a6cd3aab65dea27a5754e881872',
    'opspecs_n4_50.png':'8876443d8e2ac615f630ccf8ee981f69417eabdcc98989772d0b596d4b7bbe22',
    'opspecs_n4_90.png':'c4af7fa34c7b90227748a007556b65584b4bfe0e781b9e6a4f75d8fa6d2c52e4',
    'opspecs_n6_50.png':'c75ccff50daa746d574d65aaa296fdb358e8ddcd22628ccd7959046b11f82cdb',
    'opspecs_n6_90.png':'e1a8579a1a8d353d8db238b6c5484fc3da161da50a51904dc3a93d43d55085b3',
};
assert.equal(C.cartas.length,8);assert.equal(new Set(C.cartas.map(q=>q.id)).size,8);
const combinaciones=C.cartas.map(q=>[q.materiales,q.n,q.aqa].join('-')).sort().join(',');
assert.equal(combinaciones,['2-2-90','2-4-90','2-2-50','2-4-50','3-3-90','3-6-90','3-3-50','3-6-50'].sort().join(','));
for(const c of C.cartas){
    const ruta='publicCCE_V2/'+c.archivo;assert.equal(web.archivos[c.archivo],ruta);
    const png=read(ruta);assert.equal(png.readUInt32BE(16),2287);assert.equal(png.readUInt32BE(20),1283);
    assert.equal(crypto.createHash('sha256').update(png).digest('hex'),originales[c.archivo]);
}
const html=read('publicCCE_V2/redisenio.html').toString('utf8');
assert.match(html,/<h3>Cartas OPSpecs<\/h3>/);assert.ok(html.indexOf('opspecsCartas.js')<html.indexOf('historialDetalle.js'));
assert.equal(web.archivos['opspecsCartas.js'],'publicCCE_V2/opspecsCartas.js');assert.match(web.csp,/img-src 'self' blob:/);
assert.equal(JSON.stringify(C.posicion(0,0)),JSON.stringify({cx:147,cy:1093}));
assert.equal(JSON.stringify(C.posicion(50,100)),JSON.stringify({cx:2246,cy:95}));
assert.equal(JSON.stringify(C.posicion(25,50)),JSON.stringify({cx:1196.5,cy:594}));
for(const [x,y] of [[50.1,0],[0,100.1],[-1,0],[0,-1],[NaN,2],[null,1],[1,Infinity]])assert.equal(C.posicion(x,y),null);
const datos=[{nombre:'Nivel 1',estado:'estimacion_exploratoria',x:22.0671,y:9.901},{nombre:'Nivel 2',estado:'pendiente',x:1,y:1},{nombre:'Nivel 3',estado:'estimacion_exploratoria',x:51,y:2}];
const original=JSON.stringify(datos),parent=new Nodo('div');
const chart=()=>all(parent).find(n=>n.tag==='svg'&&n.attrs.role==='img');
const select=()=>all(parent).find(n=>n.tag==='select');
const point=()=>all(chart()).filter(n=>n.tag==='circle');
const image=()=>all(chart()).find(n=>n.tag==='image');
C.montar(parent,datos);
assert.match(parent.textContent,/Selecciona una carta para visualizar la posición de los niveles\./);
assert.doesNotMatch(parent.textContent,/No se elige ni se recomienda/);
assert.match(parent.textContent,/no constituyen reglas OPSpecs validadas/);
assert.equal(point().length,1);assert.equal(point()[0].attrs.cx,String(C.posicion(22.0671,9.901).cx));
assert.equal(point()[0].attrs.cy,String(C.posicion(22.0671,9.901).cy));
assert.match(parent.textContent,/Nivel 3.*Fuera de escala/);assert.doesNotMatch(parent.textContent,/Nivel 2 · X/);
for(const c of C.cartas){
    select().value=c.id;select().ev.change();
    assert.equal(image().attrs.href,c.archivo);assert.equal(point().length,1);
}
C.montar(parent,datos);assert.equal(select().value,C.cartas.at(-1).id);
const expand=all(parent).find(n=>n.tag==='button');expand.ev.click();assert.equal(expand.attrs['aria-pressed'],'true');expand.ev.click();assert.equal(expand.attrs['aria-pressed'],'false');
C.olvidar(parent);C.montar(parent,datos);assert.equal(select().value,'n2_90');
const h=new Nodo('div');C.montar(h,datos,{historico:true});
assert.match(h.textContent,/coordenadas originales archivadas/);assert.match(h.textContent,/no quedó archivada/);
assert.equal(JSON.stringify(datos),original);
C.montar(parent,[]);assert.match(parent.textContent,/Sin coordenadas disponibles/);assert.equal(point().length,0);
image().ev.error();assert.match(parent.textContent,/No fue posible cargar/);
console.log('CORRECTO: 8 cartas originales, SHA-256 de imágenes, escala fija, ejes, puntos y niveles sin imputación.');
console.log('CORRECTO: selector, ampliación, fuera de escala, histórico sin alterar y recursos públicos enumerados.');
console.log('PRUEBA CARTAS OPSPECS CCE V2 AJUSTE 01 APROBADA. DOM simulado; sin Firebase, red ni MongoDB.');
