'use strict';
// Ajuste visual localizado del CCE. No altera datos, escalas logicas ni CCI.
const fs=require('node:fs'),path=require('node:path');
const p=path.join(__dirname,'..','utils','graficasDesempenoCCE_V2.js');
const raw=fs.readFileSync(p,'utf8'),salto=raw.includes('\r\n')?'\r\n':'\n';
let s=raw.replace(/\r\n/g,'\n');
const cambios=[
    ["pointRadius:5,pointHoverRadius:7,", "pointRadius:5,pointHoverRadius:7,clip:8,"],
    ["x:ops?{type:'linear',title:", "x:ops?{type:'linear',grace:'5%',title:"],
    ["{type:'category',title:", "{type:'category',offset:true,title:"],
    ["y:{type:'linear',...(ops?", "y:{type:'linear',grace:'5%',...(ops?"]
];
const incluidos=cambios.map(([,b])=>s.split(b).length===2);
if(incluidos.every(Boolean)){console.log('Margenes de graficas ya ajustados.');}
else{
    if(incluidos.some(Boolean)||cambios.some(([a])=>s.split(a).length!==2))throw new Error('Grafica CCE inesperada. No modificada.');
    for(const [a,b] of cambios)s=s.replace(a,b);
    fs.writeFileSync(p,s.replace(/\n/g,salto),'utf8');
    console.log('Margenes y simbolos ajustados. Coordenadas intactas. CCI sin cambios.');
}
