'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {caso,documento}=require('./fixtures/graficasCCE_V2');
const {extraerPuntoGraficaCCE:extraer,construirDatosGraficasCCE:construir,validarFiltroGraficas:validar}=require('../utils/datosGraficasCCE_V2');
const {generarGraficaCCE:png,opcionesGraficaCCE:config,tipos,ANCHO,ALTO}=require('../utils/graficasDesempenoCCE_V2');
const periodo={desde:'2026-11-01',hasta:'2026-11-30'};
const codigo=(f,c)=>assert.throws(f,e=>e.esErrorCCE&&e.codigo===c);
function verificarPNG(b){
    assert.ok(Buffer.isBuffer(b)&&b.length>1000);
    assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(b.subarray(12,16).toString(),'IHDR');assert.equal(b.readUInt32BE(16),ANCHO);assert.equal(b.readUInt32BE(20),ALTO);
}
async function main(){
    const args=process.argv.slice(2);
    assert.ok(!args.length||args.length===2&&args[0]==='--salida','Argumento no permitido.');
    const base=caso(1,{meta:18}),neg=caso(2,{meta:1,reportado:'105'},'Nivel 2'),cero=caso(3,{meta:6,reportado:'100'},'Nivel 3'),no=caso(4,{positivoCCI:false});
    const es=[documento(base,1),documento(neg,2),documento(cero,3),documento(no,4)];
    const extraidos=es.map(extraer),d=construir({procedimiento:base.procedimiento,extraidos,periodo,sinEvaluacion:2});
    assert.equal(d.total,4);assert.equal(d.evaluables,3);assert.equal(d.noEvaluables,1);assert.equal(d.resultadosRevisadosSinEvaluacion,2);
    assert.ok(d.registros[1].sigmaMetrico<0&&d.registros[1].deltaEScrit<0);
    assert.ok(d.registros[1].opspecsXPorcentual>100&&d.registros[1].opspecsYPorcentual>100);
    assert.equal(d.registros[2].opspecsYPorcentual,0);assert.equal(d.registros[3].sigmaMetrico,null);
    assert.ok(d.registros[3].motivos.length);assert.equal(d.registros[3].opspecsXPorcentual,null);
    assert.equal(new Set(d.registros.map(x=>x.etiqueta)).size,4);
    assert.equal(d.registros[0].fechaProcesamiento,'2026-11-11');
    assert.equal(d.registros[0].huellaEvidencia,es[0].huellaEvidencia);
    assert.equal(d.registros[0].decimales.sigmaMetrico,JSON.parse(es[0].evidenciaJSON).motores.sigma.metricasDecimales.sigmaMetrico);
    assert.equal(d.curvasDecisionOPSpecs,false);assert.equal(d.unePuntos,false);assert.equal(d.autorizaUsoClinico,false);
    codigo(()=>validar({desde:'2026-02-30',hasta:'2026-03-01'}),'fecha_grafica_invalida');
    codigo(()=>validar({desde:'2025-01-01',hasta:'2026-11-01'}),'periodo_grafica_invalido_o_excesivo');
    codigo(()=>construir({procedimiento:base.procedimiento,extraidos:[extraidos[0],extraidos[0]],periodo}),'procedimiento_o_evaluacion_grafica_duplicada');
    codigo(()=>construir({procedimiento:base.procedimiento,extraidos:[extraidos[0]],periodo:{desde:'2026-11-12',hasta:'2026-11-30'}}),'evaluacion_fuera_fecha_grafica');
    assert.throws(()=>extraer({...es[0],metricas:{...es[0].metricas,sigmaMetrico:999}}));
    console.log('CORRECTO: fechas, versiones, huella, duplicados, ceros, valores negativos, coordenadas mayores a 100 y no evaluables como null.');
    for(const t of tipos){
        const cfg=config(t,d);
        assert.equal(cfg.data.datasets.length,3);assert.ok(cfg.data.datasets.every(x=>x.showLine===false));
        assert.equal(cfg.options.spanGaps,false);assert.equal(cfg.options.scales.y.max,undefined);
        if(t==='opspecs'){
            assert.equal(cfg.options.scales.x.max,undefined);
            assert.equal(cfg.data.datasets.find(x=>x.label==='Nivel 2').data[0].y,500);
            assert.equal(cfg.data.datasets.find(x=>x.label==='Nivel 3').data[0].y,0);
        }else for(const x of cfg.data.datasets)assert.equal(x.data[3],null);
    }
    const vacio=construir({procedimiento:base.procedimiento,extraidos:[],periodo});
    const sin=construir({procedimiento:base.procedimiento,extraidos:[extraidos[3]],periodo});
    const cual=caso(5,{cualitativo:true}),dc=construir({procedimiento:cual.procedimiento,extraidos:[extraer(documento(cual,5))],periodo});
    assert.equal(dc.estado,'no_aplica_cualitativo');assert.equal(dc.registros[0].sigmaMetrico,null);assert.equal(sin.estado,'sin_puntos_evaluables');
    const arc=construir({procedimiento:base.procedimiento,extraidos:[extraidos[0]],modo:'evaluacion_archivada'});assert.equal(arc.modo,'evaluacion_archivada');
    const enorme=structuredClone(d);enorme.registros[0].sigmaMetrico=1e10;
    codigo(()=>config('sigma',enorme),'rango_no_representable_en_png_consultar_json');
    console.log('CORRECTO: escala sin recortar, series separadas por nivel, sin interpolacion, sin curvas de decision y casos vacios/cualitativos.');
    let salida=null;
    if(args.length){
        const dest=path.resolve(args[1]);assert.ok(fs.statSync(dest).isDirectory());salida=fs.mkdtempSync(path.join(dest,'CCE_V2_GRAFICAS_FICTICIAS_'));
    }
    const trabajos=[...tipos.map(t=>[t,d,t+'.png']),['sigma',vacio,'sigma-sin-datos.png'],['opspecs',dc,'opspecs-cualitativo.png'],['delta-escrit',arc,'delta-evaluacion-unica.png'],['sigma',sin,'sigma-no-evaluable.png']];
    for(const [t,j,n] of trabajos){
        const b=await png(t,j);verificarPNG(b);
        if(salida)fs.writeFileSync(path.join(salida,n),b,{flag:'wx'});
        console.log('CORRECTO: PNG',n,ANCHO+'x'+ALTO);
    }
    if(salida){fs.writeFileSync(path.join(salida,'datos-ficticios.json'),JSON.stringify(d,null,2),{flag:'wx'});console.log('GRAFICAS GUARDADAS EN:',salida);}
    console.log('PRUEBAS DE GRAFICAS DESEMPEÑO CCE V2 APROBADAS. Datos ficticios. Sin red ni MongoDB.');
}
main().catch(e=>{console.error('PRUEBA GRAFICAS FALLIDA:',e.message);process.exitCode=1;});
