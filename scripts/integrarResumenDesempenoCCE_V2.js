'use strict';
const fs=require('node:fs'),path=require('node:path');
const p=path.join(__dirname,'..','serverCCE_V2.js'),s=fs.readFileSync(p,'utf8');
const ancla="    app.use('/api/cce/v2/acciones-correctivas', require('./routes/accionesCorrectivasCCE_V2.routes'));",linea="    app.use('/api/cce/v2/desempeno', require('./routes/resumenDesempenoCCE_V2.routes'));",auth='app.use(autenticarCCE_V2);';
if(s.split(ancla).length!==2||s.split(auth).length!==2||s.indexOf(auth)>s.indexOf(ancla))throw new Error('Servidor CCE inesperado. No modificado.');
if(s.includes(linea)){if(s.split(linea).length!==2||s.indexOf(linea)<s.indexOf(ancla))throw new Error('Ruta inesperada.');}
else fs.writeFileSync(p,s.replace(ancla,ancla+(s.includes('\r\n')?'\r\n':'\n')+linea),'utf8');
console.log('Resumen de desempeno integrado. Sin nuevas colecciones ni cambios en CCI.');
