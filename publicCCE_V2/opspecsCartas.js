(() => {
'use strict';
// Referencias gráficas documentales, no son reglas validadas ni instrucciones de QC.
// Fuente: externo(1).docx, anexo de 8 cartas. Imágenes originales sin alteración.
// Marco del área de trazado medido sobre las ocho imágenes (2287 x 1283 px).
const ancho=2287,alto=1283,izq=147,der=2246,arr=95,abajo=1093;
const cartas=Object.freeze([
    ['n2_90',2,2,90],['n4_90',2,4,90],['n2_50',2,2,50],['n4_50',2,4,50],
    ['n3_90',3,3,90],['n6_90',3,6,90],['n3_50',3,3,50],['n6_50',3,6,50]
].map(([id,materiales,n,aqa])=>Object.freeze({id,materiales,n,aqa,archivo:'opspecs_'+id+'.png',etiqueta:materiales+' materiales · N='+n+' · '+aqa+' % AQA'})));
const elecciones=new WeakMap();
const E=(t,v,cl)=>{const e=document.createElement(t);if(v!==undefined)e.textContent=String(v);if(cl)e.className=cl;return e;};
const svg=(t,a={},v)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',t);for(const [k,x] of Object.entries(a))e.setAttribute(k,String(x));if(v!==undefined)e.textContent=String(v);return e;};
const fin=x=>typeof x==='number'&&Number.isFinite(x);
const num=x=>new Intl.NumberFormat('es-MX',{maximumFractionDigits:4}).format(x);
const paleta=Object.freeze({'Nivel 1':'#0879be','Nivel 2':'#d17826','Nivel 3':'#168466'});
function posicion(x,y){
    if(!fin(x)||!fin(y)||x<0||y<0||x>50||y>100)return null;
    return {cx:izq+(der-izq)*x/50,cy:abajo-(abajo-arr)*y/100};
}
function disponibles(xs){return (Array.isArray(xs)?xs:[]).filter(x=>x?.estado==='estimacion_exploratoria'&&Object.hasOwn(paleta,x.nombre)&&fin(x.x)&&fin(x.y)&&x.x>=0&&x.y>=0);}
function montar(contenedor,xs=[],{historico=false}={}){
    const datos=disponibles(xs),raiz=E('div',undefined,'opspecs-view');
    const campo=E('label',undefined,'opspecs-selector'),select=E('select');
    campo.append(E('span','Carta de referencia'),select);
    for(const c of cartas){const op=E('option',c.etiqueta);op.value=c.id;select.append(op);}
    select.value=elecciones.get(contenedor)??cartas[0].id;
    const cab=E('div',undefined,'opspecs-cab'),ampliar=E('button','Ampliar carta','secundario compacto');
    ampliar.type='button';ampliar.setAttribute('aria-pressed','false');
    const graf=E('div',undefined,'opspecs-lienzo'),legend=E('div',undefined,'opspecs-niveles'),estado=E('p',undefined,'opspecs-estado');
    estado.setAttribute('role','status');
    const nota=E('p','Fuente: anexo de 8 cartas del documento aportado. Curvas reconstruidas para planificación; no constituyen reglas OPSpecs validadas. N indica mediciones totales por evento de control, no por nivel. X = CV/ETa × 100; Y = |sesgo|/ETa × 100.','muted red-nota');
    const contexto=E('p',historico?'Se muestran las coordenadas originales archivadas; la carta de referencia se elige al consultar, no quedó archivada ni modifica el registro.':'Selecciona una carta para visualizar la posición de los niveles.','muted red-nota');
    cab.append(campo,ampliar);raiz.append(cab,contexto,graf,legend,estado,nota);
    contenedor.replaceChildren(raiz);
    let grande=false;
    ampliar.addEventListener('click',()=>{
        grande=!grande;raiz.className='opspecs-view'+(grande?' opspecs-ampliada':'');
        ampliar.textContent=grande?'Reducir carta':'Ampliar carta';ampliar.setAttribute('aria-pressed',String(grande));
    });
    function dibujar(){
        const c=cartas.find(q=>q.id===select.value)??cartas[0];select.value=c.id;elecciones.set(contenedor,c.id);
        const s=svg('svg',{viewBox:'0 0 '+ancho+' '+alto,role:'img','aria-label':'Carta OPSpecs normalizada, '+c.etiqueta+'; coordenadas por nivel'});
        const imagen=svg('image',{href:c.archivo,x:0,y:0,width:ancho,height:alto});
        imagen.addEventListener('error',()=>{graf.replaceChildren(E('p','No fue posible cargar la carta de referencia.','red-vacio'));});
        s.append(imagen);legend.replaceChildren();
        const fuera=[];
        for(const v of datos){
            const p=posicion(v.x,v.y),color=paleta[v.nombre],texto=v.nombre+' · X '+num(v.x)+' % · Y '+num(v.y)+' %';
            const linea=E('div',undefined,'opspecs-nivel-dato'),marca=svg('svg',{viewBox:'0 0 16 16','aria-hidden':'true'});
            marca.append(svg('circle',{cx:8,cy:8,r:6,fill:color,stroke:'#fff','stroke-width':1}));
            linea.append(marca,E('span',texto+(p?'':' · Fuera de escala')));legend.append(linea);
            if(!p){fuera.push(v.nombre);continue;}
            const punto=svg('circle',{...p,r:19,fill:color,stroke:'#fff','stroke-width':6,tabindex:0,'aria-label':texto});
            punto.append(svg('title',{},texto));s.append(punto);
            // El marcador mantiene coordenadas exactas; el rótulo se desplaza hacia el interior.
            const derecha=p.cx>der-250,tx=p.cx+(derecha?-26:26),ty=p.cy<arr+65?p.cy+55:p.cy-23;
            s.append(svg('text',{x:tx,y:ty,'text-anchor':derecha?'end':'start','font-size':38,'font-weight':700,fill:color,stroke:'#fff','stroke-width':8,'paint-order':'stroke','pointer-events':'none'},v.nombre));
        }
        graf.replaceChildren(s);
        estado.textContent=!datos.length?'Sin coordenadas disponibles. Se requiere CV, ETa y referencia independiente confirmada.':fuera.length?'Fuera de los límites de la carta (X: 0–50 %, Y: 0–100 %): '+fuera.join(', ')+'. Se conservan los valores exactos sin desplazar los puntos.':'';
    }
    select.addEventListener('change',dibujar);dibujar();
    return raiz;
}
function olvidar(contenedor){elecciones.delete(contenedor);}
window.CCECartasOPSpecs=Object.freeze({cartas,posicion,montar,olvidar});
})();
