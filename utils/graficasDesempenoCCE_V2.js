'use strict';
const {ChartJSNodeCanvas}=require('chartjs-node-canvas');
const ANCHO=1200,ALTO=660;
const tipos=['sigma','delta-escrit','opspecs'];
const colores={'Nivel 1':'#1766B3','Nivel 2':'#087F70','Nivel 3':'#9659B5'};
const campos={sigma:'sigmaMetrico','delta-escrit':'deltaEScrit'};
const titulos={sigma:'Sigma métrico','delta-escrit':'Error sistemático crítico (ΔEScrit)',opspecs:'Puntos operacionales OPSpecs'};
const err=(status,codigo)=>Object.assign(new Error(codigo),{status,codigo,esErrorCCE:true});
function exigir(x,status,c){if(!x)throw err(status,c);}
let canvas;
// Limite solo de dibujo PNG (no recorta ni altera el JSON exacto).
const MAX_DIBUJO=1e9;
function verificarDibujo(v){
    exigir(Number.isFinite(v)&&Math.abs(v)<=MAX_DIBUJO,422,'rango_no_representable_en_png_consultar_json');
    return v;
}
function opcionesGraficaCCE(tipo,d){
    exigir(tipos.includes(tipo),400,'tipo_grafica_invalido');
    exigir(d?.formato==='CCE-V2-GRAFICAS-1'&&Array.isArray(d.registros)&&d.registros.length<=120&&d.autorizaUsoClinico===false&&
        d.curvasDecisionOPSpecs===false&&d.unePuntos===false,409,'datos_grafica_incompatibles');
    const ops=tipo==='opspecs';
    const buenos=d.registros.filter(x=>x.estado==='evaluada');
    const porNivel=Object.entries(colores).map(([nivel,color])=>{
        const puntos=buenos.filter(x=>x.nivelControl===nivel);
        return {label:nivel,borderColor:color,backgroundColor:color,pointRadius:5,pointHoverRadius:7,clip:8,
            pointStyle:nivel==='Nivel 2'?'rectRot':nivel==='Nivel 3'?'triangle':'circle',showLine:false,
            data:ops?puntos.map(x=>({x:verificarDibujo(x.opspecsXPorcentual),y:verificarDibujo(x.opspecsYPorcentual)})):
                d.registros.map(x=>x.estado==='evaluada'&&x.nivelControl===nivel?verificarDibujo(x[campos[tipo]]):null)};
    }).filter(x=>buenos.some(y=>y.nivelControl===x.label));
    // El historial es una secuencia de observaciones PEEC; no se unen puntos ni se interpretan como corridas CCI.
    const recortar=(v,max)=>v.length<=max?v:v.slice(0,max-1)+'…';
    const titulo=[titulos[tipo],recortar(d.procedimiento.analito,60)+' | '+recortar(d.procedimiento.equipo,42)+' | Versión '+d.procedimiento.procedimientoVersion,
        'Evaluaciones exploratorias | '+d.evaluables+' evaluables, '+d.noEvaluables+' no evaluables, '+d.cualitativos+' cualitativas'];
    if(d.periodo)titulo.push(d.periodo.desde+' a '+d.periodo.hasta);
    const aviso=d.evaluables===0?(d.estado==='no_aplica_cualitativo'?'No aplica a resultados cualitativos':'No hay indicadores numéricos evaluables'):null;
    const pie=ops?'Coordenadas normalizadas; sin límites de decisión ni curvas de potencia.':'Puntos individuales por resultado PEEC; sin interpolación ni dictamen clínico.';
    const mensajeVacio={id:'mensajeVacioCCE',afterDraw(chart){
        if(!aviso)return;
        const a=chart.chartArea,ctx=chart.ctx;if(!a)return;
        ctx.save();ctx.fillStyle='#475569';ctx.font='bold 19px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.fillText(aviso,(a.left+a.right)/2,(a.top+a.bottom)/2);ctx.restore();
    }};
    const yTitulo=ops?'Magnitud de diferencia / ETa (%)':tipo==='sigma'?'Sigma métrico':'ΔEScrit (DE)';
    const xTitulo=ops?'CV observado / ETa (%)':'Fecha de procesamiento PEEC';
    return {
        type:ops?'scatter':'line',
        data:{...(ops?{}:{labels:d.registros.map(r=>r.etiqueta)}),datasets:porNivel},
        plugins:[mensajeVacio],
        options:{responsive:false,animation:false,spanGaps:false,
            layout:{padding:{top:8,left:12,right:20,bottom:8}},
            plugins:{title:{display:true,text:titulo,color:'#17334B',font:{size:16,weight:'bold'},padding:{bottom:15}},
                subtitle:{display:true,text:pie,color:'#526477',font:{size:13},padding:{bottom:9}},
                legend:{display:porNivel.length>0,position:'bottom',labels:{usePointStyle:true,color:'#283D4F',font:{size:13}}},
                tooltip:{enabled:false}},
            scales:{
                x:ops?{type:'linear',grace:'5%',title:{display:true,text:xTitulo,color:'#334155',font:{size:14}},min:0,suggestedMax:100,grid:{color:'#E0E7EF'}}:
                    {type:'category',offset:true,title:{display:true,text:xTitulo,color:'#334155',font:{size:14}},ticks:{autoSkip:true,maxTicksLimit:22,maxRotation:55,minRotation:30,color:'#475569'},grid:{color:'#E9EDF2'}},
                y:{type:'linear',grace:'5%',...(ops?{min:0,suggestedMax:100}:{suggestedMin:0,suggestedMax:6}),
                    title:{display:true,text:yTitulo,color:'#334155',font:{size:14}},grid:{color:'#E0E7EF'},ticks:{color:'#475569'}}
            }
        }
    };
}
async function generarGraficaCCE(tipo,datos){
    const config=opcionesGraficaCCE(tipo,datos);
    if(!canvas)canvas=new ChartJSNodeCanvas({width:ANCHO,height:ALTO,backgroundColour:'white'});
    return canvas.renderToBuffer(config,'image/png');
}
module.exports={ANCHO,ALTO,tipos,opcionesGraficaCCE,generarGraficaCCE};
