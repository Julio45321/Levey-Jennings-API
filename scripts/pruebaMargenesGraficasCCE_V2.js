'use strict';
const assert=require('node:assert/strict');
const {caso,documento}=require('./fixtures/graficasCCE_V2');
const {extraerPuntoGraficaCCE:extraer,construirDatosGraficasCCE:construir}=require('../utils/datosGraficasCCE_V2');
const {opcionesGraficaCCE:config,generarGraficaCCE:png}=require('../utils/graficasDesempenoCCE_V2');
async function main(){
    const x=caso(1,{meta:18}),y=caso(2,{meta:1,reportado:'105'},'Nivel 2'),z=caso(3,{meta:6,reportado:'100'},'Nivel 3');
    const d=construir({procedimiento:x.procedimiento,extraidos:[x,y,z].map((a,i)=>extraer(documento(a,i+1))),periodo:{desde:'2026-11-01',hasta:'2026-11-30'}});
    const original=JSON.stringify(d);
    for(const t of ['sigma','delta-escrit','opspecs']){
        const c=config(t,d);assert.equal(c.options.scales.y.grace,'5%');
        assert.ok(c.data.datasets.every(x=>x.clip===8&&x.showLine===false));
        if(t==='opspecs'){
            assert.equal(c.options.scales.x.grace,'5%');assert.equal(c.options.scales.x.min,0);assert.equal(c.options.scales.y.min,0);
            assert.equal(c.data.datasets.find(x=>x.label==='Nivel 2').data[0].y,500);
            assert.equal(c.data.datasets.find(x=>x.label==='Nivel 3').data[0].y,0);
        }else assert.equal(c.options.scales.x.offset,true);
        const b=await png(t,d);assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    }
    assert.equal(JSON.stringify(d),original);
    console.log('CORRECTO: margen de simbolos, espacio en extremos, cero y coordenadas intactas.');
    console.log('PRUEBAS DE MARGENES GRAFICAS CCE V2 APROBADAS. Sin red ni MongoDB.');
}
main().catch(e=>{console.error('PRUEBA MARGENES FALLIDA:',e.message);process.exitCode=1;});
