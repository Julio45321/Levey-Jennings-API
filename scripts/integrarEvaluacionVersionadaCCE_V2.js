'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const base=path.join(__dirname,'..');
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const cambios=[
{"archivo": "models/cceV2/esquemasComplementarios.js", "inicio": "const medicion = new Schema({ medicionId:", "fin": "// Planificacion en CCE:", "sha": "05f8d30a7f8d8106cd9cb3053ed303471a14478c76709bbf7f0d4393468f6b76", "nuevo": "// EVALUACION VERSIONADA CCE V2 - BLOQUE 3.7\nconst { schema: evaluacion } = require('./evaluacionVersionada');\n\n", "req": ["valorAsignadoOriginal: opt(80)", "motivoCorreccion: opt(1000)"]},
{"archivo": "scripts/pruebaModelosComplementariosCCE_V2.js", "inicio": "        const cci = {", "fin": "        const p = { procedimientoId, version: 1", "sha": "9678693744229196726e7cb1b75973b105a1628804056c905bad632c59dfe066", "nuevo": "        const {fixture,metadatos}=require('./fixtures/evaluacionCCE_V2');\n        const {crearDocumentoEvaluacionCCE}=require('../utils/instantaneaEvaluacionCCE_V2');\n        const e=crearDocumentoEvaluacionCCE(fixture(),metadatos());\n        const ev=await ok(E,e);\n        await no(E,{...e,metricas:{...e.metricas,sigmaMetrico:999}},'evidenciaJSON');\n        const omitida=crearDocumentoEvaluacionCCE(fixture({positivoCCI:false}),metadatos());\n        await ok(E,omitida);\n        await no(E,{...omitida,metricas:e.metricas},'evidenciaJSON');\n        console.log('CORRECTO: trazabilidad CCI, PEEC, ETa y evaluaciones versionadas no evaluables');\n", "req": ["CORRECTO: informes versionados y referencia de evidencia"]}
];
const pendientes=[];
for(const c of cambios){
    const p=path.join(base,c.archivo),raw=fs.readFileSync(p,'utf8'),salto=raw.includes('\r\n')?'\r\n':'\n';
    let s=raw.replace(/\r\n/g,'\n');
    if(c.req.some(k=>!s.includes(k)))throw new Error('Faltan cambios previos: '+c.archivo);
    if(s.split(c.nuevo).length===2)continue;
    const a=s.indexOf(c.inicio),b=s.indexOf(c.fin,a);
    if(a<0||b<=a||hash(s.slice(a,b))!==c.sha)throw new Error('Contenido inesperado, sin cambios: '+c.archivo);
    s=s.slice(0,a)+c.nuevo+s.slice(b);
    if(c.archivo.startsWith('scripts/')){
        const ant='const p = { procedimientoId, version: 1, evaluacionesIds: [ev._id]';
        if(s.split(ant).length!==2)throw new Error('Prueba de estrategia inesperada.');
        s=s.replace(ant,'const p = { procedimientoId: ev.procedimientoId, version: 1, evaluacionesIds: [ev._id]');
    }
    pendientes.push([p,s.replace(/\n/g,salto)]);
}
for(const [p,s] of pendientes)fs.writeFileSync(p,s,'utf8');
console.log(pendientes.length?'Evaluacion versionada integrada. Sin cambios en CCI ni MongoDB.':'Evaluacion versionada ya integrada.');
