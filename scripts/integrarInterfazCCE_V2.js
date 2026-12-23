'use strict';
const fs=require('node:fs'),path=require('node:path'),base=path.join(__dirname,'..');
const {archivos,configuracionPublica}=require('../web/interfazCCE_V2');
configuracionPublica();
for(const f of Object.values(archivos))if(!fs.statSync(path.join(base,f)).isFile())throw new Error('Falta un recurso web: '+f);
const archivo=path.join(base,'serverCCE_V2.js'),raw=fs.readFileSync(archivo,'utf8');
const eol=raw.includes('\r\n')?'\r\n':'\n',s=raw.replace(/\r\n/g,'\n');
const ancla='    app.use(autenticarCCE_V2);',linea="    require('./web/interfazCCE_V2').montarInterfazCCE_V2(app);";
if(s.split(ancla).length!==2||!s.includes("app.use('/api/cce/v2/desempeno'"))throw new Error('Servidor CCE inesperado. Sin cambios.');
if(s.includes(linea)){
    if(s.split(linea).length!==2||!s.includes(linea+'\n'+ancla))throw new Error('Integracion inesperada. Sin cambios.');
    console.log('Interfaz CCE ya integrada.');
}else{
    fs.writeFileSync(archivo,s.replace(ancla,linea+'\n'+ancla).replace(/\n/g,eol),'utf8');
    console.log('Interfaz CCE integrada. API protegida sin cambios. CCI sin cambios.');
}
