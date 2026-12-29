(() => {
'use strict';
// Vistas estrictamente de lectura: la fuente es el contenido archivado, nunca el CCI actual.
const E=(t,v,cl)=>{const n=document.createElement(t);if(v!==undefined)n.textContent=String(v);if(cl)n.className=cl;return n;};
const val=x=>x==null||x===''?'—':String(x);
const fin=x=>typeof x==='number'&&Number.isFinite(x);
const num=x=>fin(x)?new Intl.NumberFormat('es-MX',{maximumFractionDigits:4}).format(x):'—';
const exact=x=>fin(x)?String(x):val(x);
const qty=(x,u)=>fin(x)?num(x)+(u?' '+u:''):'—';
const fecha=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))?new Date(x).toLocaleString('es-MX',{timeZone:'America/Mexico_City'}):'—';
const yes=x=>x===true?'Sí':x===false?'No':'—';
const campos=['ubicacionId','departamentoId','equipoId','analitoId'];
const firma=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),oid=x=>typeof x==='string'&&/^[a-f0-9]{24}$/.test(x);
const colores={'Nivel 1':'#0879be','Nivel 2':'#d17826','Nivel 3':'#168466'};
const mismo=(a,b)=>a&&b&&campos.every(k=>a[k]===b[k]);
const orden=x=>Array.isArray(x)?x.map(orden):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,orden(x[k])])):x;
const igual=(a,b)=>JSON.stringify(orden(a))===JSON.stringify(orden(b));
const titulo=(t)=>E('h4',t,'hist-subtitulo');
const vacio=t=>E('p',t,'red-vacio');
function tabla(cols,rows){const z=E('div',undefined,'tabla-scroll'),t=E('table'),head=E('thead'),r=E('tr'),body=E('tbody');for(const c of cols)r.append(E('th',c));head.append(r);for(const fila of rows){const tr=E('tr');for(const c of fila)tr.append(E('td',val(c)));body.append(tr);}t.append(head,body);z.append(t);return z;}
function datos(xs){const d=E('dl',undefined,'hist-datos');for(const [k,v] of xs){const r=E('div');r.append(E('dt',k),E('dd',val(v)));d.append(r);}return d;}
function indicador(k,v){const d=E('div',undefined,'red-medida');d.append(E('span',k),E('strong',v));return d;}
function caja(t){const a=E('section',undefined,'hist-caja');a.append(titulo(t));return a;}
function detalle(t,contenido){const d=E('details',undefined,'hist-detalles');d.append(E('summary',t),contenido);return d;}
function svg(t,a={},v){const n=document.createElementNS('http://www.w3.org/2000/svg',t);for(const [k,x] of Object.entries(a))n.setAttribute(k,String(x));if(v!==undefined)n.textContent=String(v);return n;}
function lienzo(label,w=500,h=285){return svg('svg',{viewBox:'0 0 '+w+' '+h,role:'img','aria-label':label});}
function puntos(niveles){return niveles.map(n=>({nombre:n.nivelControl,color:colores[n.nivelControl],...n.metricas})).filter(n=>n.estado==='estimacion_exploratoria'&&fin(n.x)&&n.x>=0&&fin(n.y)&&n.y>=0&&fin(n.sigma)&&fin(n.esc));}
// Sólo coordenadas archivadas; las cartas documentales se eligen para consulta.
function plano(niveles){
    const p=E('div');
    if(window.CCECartasOPSpecs)window.CCECartasOPSpecs.montar(p,puntos(niveles),{historico:true});
    else p.append(vacio('No se cargaron las cartas OPSpecs. Actualiza la página.'));
    return p;
}
function barras(niveles,k,label){
    const xs=puntos(niveles);if(!xs.length)return vacio('Sin indicadores archivados.');
    const w=500,h=65+xs.length*48,left=105,right=35,W=w-left-right,lo=Math.min(0,...xs.map(n=>n[k])),hi=Math.max(0,...xs.map(n=>n[k])),scale=Math.max(Math.abs(lo),Math.abs(hi),1),low=lo/scale,high=hi/scale,span=high-low||1;
    const X=x=>left+(x/scale-low)/span*W;
    const s=lienzo(label,w,h),zero=X(0);
    s.append(svg('line',{x1:zero,x2:zero,y1:7,y2:h-28,stroke:'#7795aa'}));
    for(const [j,x] of xs.entries()){
        const y=14+j*48,end=X(x[k]),c=svg('rect',{x:Math.min(zero,end),y,width:Math.max(1,Math.abs(end-zero)),height:19,rx:3,fill:x.color});
        c.append(svg('title',{},x.nombre+': '+exact(x[k])));s.append(svg('text',{x:left-10,y:y+13,'font-size':12,'text-anchor':'end',fill:'#11354e'},x.nombre),c,
            svg('text',{x:Math.max(left,Math.min(end,w-right)),y:y+34,'font-size':11,'text-anchor':end>zero?'end':'start',fill:'#11354e'},num(x[k])));
    }
    s.append(svg('text',{x:left,y:h-8,'font-size':10,fill:'#526b7b'},num(lo)),svg('text',{x:w-right,y:h-8,'text-anchor':'end','font-size':10,fill:'#526b7b'},num(hi)));
    return s;
}
function medicionesSerie(n,u){
    const ms=n.evidenciaCCI?.mediciones;
    if(!Array.isArray(ms)||!ms.length)return vacio('Sin mediciones elegibles archivadas para este nivel.');
    // No se inventa el orden ni se generan límites Westgard. Sólo dibuja fechas/valores conservados.
    if(ms.some(m=>!fin(m.valor)||typeof m.fecha!=='string'||!Number.isFinite(Date.parse(m.fecha))))return vacio('La evidencia archivada no contiene fechas y valores suficientes para graficar.');
    const xs=[...ms].sort((a,b)=>Date.parse(a.fecha)-Date.parse(b.fecha)||(a.numeroMedicion??0)-(b.numeroMedicion??0));
    const w=Math.max(500,Math.min(1200,xs.length*18+70)),h=215,l=64,r=22,t=18,H=h-t-43,W=w-l-r;
    const media=n.estadisticos?.media,objetivo=n.materialControl?.valor;
    const vs=[...xs.map(m=>m.valor),...[media,objetivo].filter(fin)],scl=Math.max(...vs.map(Math.abs),1),mins=Math.min(...vs)/scl,maxs=Math.max(...vs)/scl;
    const pad=Math.max((maxs-mins)*.1,.000001),lo=mins-pad,hi=maxs+pad;
    const X=i=>l+(xs.length===1?.5:i/(xs.length-1))*W,Y=v=>t+H-(v/scl-lo)/(hi-lo)*H,s=lienzo('Mediciones elegibles archivadas de '+n.nivelControl,w,h);
    for(let j=0;j<=4;j++){const f=lo+(hi-lo)*j/4,yy=t+H-H*j/4;s.append(svg('line',{x1:l,x2:w-r,y1:yy,y2:yy,stroke:'#dce6ee'}),svg('text',{x:l-6,y:yy+3,'text-anchor':'end','font-size':10,fill:'#526b7b'},num(f*scl)));}
    for(const [v,c] of [[media,'#0879be'],[objetivo,'#168466']])if(fin(v))s.append(svg('line',{x1:l,x2:w-r,y1:Y(v),y2:Y(v),stroke:c,'stroke-dasharray':'5 3'}));
    const pts=xs.map((m,i)=>X(i)+','+Y(m.valor)).join(' ');
    s.append(svg('polyline',{points:pts,fill:'none',stroke:'#6b8eaa','stroke-width':1.4}));
    for(const [i,m] of xs.entries()){const c=svg('circle',{cx:X(i),cy:Y(m.valor),r:3,fill:'#0879be'});c.append(svg('title',{},m.fecha.slice(0,10)+' · M'+val(m.numeroMedicion)+' · '+exact(m.valor)+' '+val(u)));s.append(c);}
    const ticks=[...new Set([0,Math.floor((xs.length-1)/2),xs.length-1])];
    for(const i of ticks)s.append(svg('text',{x:X(i),y:h-18,'text-anchor':i===0?'start':i===xs.length-1?'end':'middle','font-size':10,fill:'#526b7b'},xs[i].fecha.slice(0,10)));
    s.append(svg('text',{x:l,y:12,'font-size':10,fill:'#526b7b'},val(u)));
    return s;
}
function validar(d,resumen,ctx){
    const e=d?.evidencia;
    if(!oid(d?._id)||d._id!==resumen?._id||!firma(d.huellaContenido)||d.huellaContenido!==resumen.huellaContenido||
        d.autorizaUsoClinico!==false||d.clasificacion!=='analisis_preparatorio_no_vinculado'||e?.formato!=='CCE-ANALISIS-METODO-1'||e.autorizaUsoClinico!==false||
        !mismo(d.procedimiento?.identidadCCI,ctx)||!mismo(e.procedimiento?.identidadCCI,ctx)||!igual(d.procedimiento,resumen.procedimiento)||!igual(d.procedimiento,e.procedimiento)||
        !igual(d.eta,resumen.eta)||!igual(d.eta,e.eta)||!igual(d.periodo,e.periodo)||!igual(d.periodo,resumen.periodo)||d.fechaGuardado!==resumen.fechaGuardado||
        d.referenciaEvaluacion!==e.referenciaEvaluacion||d.declaracionPreInforme!==e.declaracionPreInforme||d.referenciaEvaluacion!==resumen.referenciaEvaluacion||d.declaracionPreInforme!==resumen.declaracionPreInforme||
        !Array.isArray(e.niveles)||!Array.isArray(d.niveles)||!igual(d.niveles,resumen.niveles)||e.niveles.length!==d.niveles.length||
        e.niveles.some((n,i)=>!['Nivel 1','Nivel 2','Nivel 3'].includes(n.nivelControl)||n.nivelControl!==d.niveles[i].nivelControl||
            !igual(n.metricas,d.niveles[i].metricas)||!igual(n.estadisticos,d.niveles[i].estadisticos)||!igual(n.referencia,d.niveles[i].referencia)||!igual(n.materialControl,d.niveles[i].materialControl)||!igual(n.motivos,d.niveles[i].motivos)||n.jornadas!==d.niveles[i].jornadas||!firma(n.huellaEvidencia)))
        throw Error('El detalle histórico no coincide con el análisis archivado.');
    return d;
}
function evidenciaNivel(n,u){
    const r=n.evidenciaCCI??{},s=n.estadisticos,ref=n.referencia,mat=n.materialControl,m=n.metricas??{};
    const a=E('article',undefined,'hist-nivel'),cab=E('div',undefined,'red-nivel-cab');
    cab.append(E('span',n.nivelControl),E('span',m.estado==='estimacion_exploratoria'?'Exploratorio':'Pendiente'));a.append(cab);
    const body=E('div',undefined,'hist-nivel-body'),k=E('div',undefined,'hist-indicadores');
    for(const [l,v] of [['Media observada',qty(s?.media,u)],['DE muestral',qty(s?.desviacionEstandar,u)],['CV observado',qty(s?.cvPorcentual,'%')],['Objetivo DIANA',qty(mat?.valor,u)],['Referencia independiente',qty(ref?.valor,u)],['Sesgo firmado',qty(m.sesgo,'%')],['Sigma',num(m.sigma)],['ΔEScrit (DE)',num(m.esc)],['X normalizado',qty(m.x,'%')],['Y normalizado',qty(m.y,'%')],['Mediciones válidas',val(s?.n)],['Jornadas válidas',val(n.jornadas)]])k.append(indicador(l,v));
    body.append(k,datos([['Lote del control',mat?.lote],['Referencia de material',mat?.referencia],['Origen del objetivo DIANA',mat?.origen],['Independencia del objetivo DIANA verificada',yes(mat?.independenciaVerificada)],['Documento de referencia independiente',ref?.documento],['Referencia confirmada',yes(ref?.confirmada)],['Estado de evidencia',n.vista?.estado],['Motivos pendientes',n.motivos?.length?n.motivos.join(' · '):'Ninguno archivado'],['Método estadístico',s?.metodo],['Precisión decimal',s?.precisionDecimal]]));
    const exactos=E('div');exactos.append(datos([['Media (precisión archivada)',s?.mediaDecimal??exact(s?.media)],['DE (precisión archivada)',s?.desviacionEstandarDecimal??exact(s?.desviacionEstandar)],['CV (precisión archivada)',s?.cvPorcentualDecimal??exact(s?.cvPorcentual)],...['sesgo','sigma','esc','x','y'].map(z=>[z,exact(m[z])])]));
    body.append(detalle('Valores numéricos a precisión original',exactos));
    body.append(titulo('Mediciones CCI conservadas'),medicionesSerie(n,u),E('p','Serie descriptiva de mediciones elegibles y líneas de media observada (azul) y objetivo DIANA (verde), cuando existen. No es una gráfica Levey-Jennings ni una nueva evaluación Westgard.','muted red-nota'));
    const ms=Array.isArray(r.mediciones)?r.mediciones:[];
    if(ms.length)body.append(tabla(['Fecha registrada (UTC)','Medición','Valor original ('+val(u)+')','ID medición','ID corrida','ID jornada','Fecha evaluación Westgard (UTC)','Ciclo estadístico','Parámetro / versión'],ms.map(x=>[x.fecha,x.numeroMedicion,exact(x.valor),x.medicionId,x.corridaId,x.registroDiarioId,x.fechaEvaluacionWestgard,x.cicloEstadisticoId,val(x.parametroId)+' · v'+val(x.parametroVersion)])));
    const grupos=Array.isArray(r.grupos)?r.grupos:[];
    body.append(titulo('Ciclos, parámetros y materiales'));
    if(!grupos.length)body.append(vacio('Sin grupos de materiales archivados.'));
    for(const [i,g] of grupos.entries()){
        const box=E('div',undefined,'hist-grupo');
        box.append(E('h5','Grupo '+(i+1)+' · '+val(g.loteControl)),datos([['Ciclo estadístico',g.cicloEstadisticoId],['Clave estadística',g.claveEstadistica],['Parámetro',g.parametroId],['Versión del parámetro',g.parametroVersion],['Configuración CCI',g.versionConfiguracionCCI],['Validación (UTC)',g.fechaValidacion],['Activación (UTC)',g.fechaActivacion],['Desactivación (UTC)',g.fechaDesactivacion],['Mediciones',g.mediciones],['Jornadas',g.jornadas]]));
        if(g.materiales)box.append(tabla(['Material','Referencia','Lote','Caducidad','Mínimo','Media','Máximo','Valor asignado'],['calibrador','control','reactivo'].map(y=>{const q=g.materiales[y];return [y,q?.referencia,q?.lote,q?.fechaCaducidad,exact(q?.minimo),exact(q?.media),exact(q?.maximo),exact(q?.valorAsignado)];})));
        body.append(box);
    }
    body.append(titulo('Exclusiones, calibraciones y suficiencia'),datos([['Corridas consultadas',r.corridasConsultadas],['Corridas con numeración incompleta',r.corridasConNumeracionIncompleta],['Motivos del lector CCI',r.motivos?.length?r.motivos.join(' · '):'Ninguno archivado']]));
    if(r.suficiencia)body.append(datos([['Suficiencia comprobada',yes(r.suficiencia.suficiente)],['Mediciones evaluadas para suficiencia',r.suficiencia.mediciones],['Jornadas evaluadas para suficiencia',r.suficiencia.jornadas],['Mínimo de mediciones',r.suficiencia.minMediciones],['Mínimo de jornadas',r.suficiencia.minJornadas],['Motivos de insuficiencia',r.suficiencia.motivos?.length?r.suficiencia.motivos.join(' · '):'Ninguno archivado']]));
    const ex=Array.isArray(r.exclusiones)?r.exclusiones:[],cal=Array.isArray(r.calibraciones)?r.calibraciones:[];
    body.append(ex.length?tabla(['Fecha','ID medición','ID corrida','Motivo de exclusión'],ex.map(x=>[x.fecha,x.medicionId,x.corridaId,x.motivo])):E('p','Sin exclusiones archivadas.','muted'),cal.length?tabla(['Fecha de uso','ID calibración'],cal.map(x=>[x.fechaUso,x.usoId])):E('p','Sin calibraciones archivadas.','muted'));
    a.append(body);return a;
}
function render(d){
    const c=d.evidencia,p=c.procedimiento,a=p.identidadCCI,eta=c.eta,periodo=c.periodo,crit=c.criterio,ns=c.niveles,u=p.unidadMedida;
    const base=E('div',undefined,'hist-completo'),ident=caja('Identidad analítica al guardar'),period=caja('Periodo y criterio de selección'),et=caja('ETa histórico autorizado');
    ident.append(datos([['Laboratorio',a.laboratorio],['Departamento',a.departamento],['Equipo',a.equipo],['Número de serie',a.numeroSerie],['Analito',a.analito],['Unidad de medida',u],['Configuración CCI','v'+val(a.versionConfiguracionCCI)],['Método CCI',a.metodoCCI],['Método CCE',p.metodologia],['Matriz',p.matriz],['Procedimiento CCE','v'+val(p.version)],['Fecha de archivo',fecha(d.fechaGuardado)],['Nombre del guardado',c.referenciaEvaluacion],['Declaró no conocer el informe',yes(c.declaracionPreInforme)]]));
    period.append(datos([['Desde',periodo.inicio],['Hasta',periodo.fin],['Fecha de corte prevista',periodo.fechaProcesamientoPEEC],['Mínimo de mediciones',crit?.minMediciones],['Mínimo de jornadas',crit?.minJornadas],['Escala de razón confirmada',yes(crit?.escalaRazonConfirmada)],['Comparabilidad confirmada',yes(crit?.comparabilidadConfirmada)],['Justificación técnica',crit?.justificacion]]));
    et.append(E('div',qty(eta.porcentaje,'%')+' · v'+val(eta.version),'hist-eta'),datos([['Tipo de fuente',eta.fuente?.tipo],['Fuente',eta.fuente?.nombre],['Versión / año',eta.fuente?.version],['Referencia',eta.fuente?.referencia],['Inicio de vigencia al archivar',fecha(eta.fechaInicioVigencia)],['Autorizado por',eta.autorizadoPor],['Motivo de autorización',eta.motivoAutorizacion]]));
    const meta=E('div',undefined,'hist-meta');meta.append(ident,period,et);base.append(E('p','Datos originales del análisis archivado. No se consulta ni sustituye el CV, ETa o sesgo con valores actuales.','hist-lectura'),meta);
    const graph=E('div',undefined,'red-graficas hist-graficas'),pl=caja('Cartas OPSpecs'),metric=caja('Sigma métrico y error sistemático crítico');
    pl.append(plano(ns));
    metric.append(tabla(['Nivel','Sigma','ΔEScrit (DE)','X (%)','Y (%)'],ns.map(n=>[n.nivelControl,num(n.metricas?.sigma),num(n.metricas?.esc),num(n.metricas?.x),num(n.metricas?.y)])),E('p','ΔEScrit = Sigma − 1,65 DE. Indicadores exploratorios; no dictamen PACAL.','muted red-nota'),E('h5','Sigma por nivel'),barras(ns,'sigma','Sigma archivado por nivel'),E('h5','Error sistemático crítico por nivel (DE)'),barras(ns,'esc','Error sistemático crítico archivado por nivel'));
    graph.append(pl,metric);base.append(graph,titulo('Desempeño y evidencia por nivel'));
    for(const n of ns)base.append(evidenciaNivel(n,u));
    return base;
}
async function recuperar(resumen,ctx,signal){
    if(!oid(resumen?._id)||!firma(resumen.huellaContenido)||!mismo(resumen.procedimiento?.identidadCCI,ctx))throw Error('Referencia histórica incompatible.');
    const d=await window.CCEApi.get('analisis-preventivos/'+resumen._id,{},signal);
    return validar(d,resumen,ctx);
}
window.CCEHistorialDetalle=Object.freeze({recuperar,render,plano,barras,medicionesSerie,validar});
})();
