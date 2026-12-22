'use strict';
const fs=require('node:fs'),path=require('node:path');
const p=path.join(__dirname,'..','serverCCE_V2.js'),s=fs.readFileSync(p,'utf8');
const ancla="    app.use('/api/cce/v2/seguimiento', require('./routes/seguimientoPEEC_CCE_V2.routes'));";
const linea="    app.use('/api/cce/v2/evaluaciones', require('./routes/evaluacionesCCE_V2.routes'));";
const auth='app.use(autenticarCCE_V2);';
if(s.split(ancla).length!==2||s.split(auth).length!==2||s.indexOf(auth)>s.indexOf(ancla))throw new Error('Servidor CCE inesperado. No modificado.');
if(s.includes(linea)){
    if(s.split(linea).length!==2||s.indexOf(linea)<s.indexOf(ancla))throw new Error('Ruta inesperada. No modificado.');
    console.log('Ruta de evaluaciones ya integrada.');
}else{
    fs.writeFileSync(p,s.replace(ancla,ancla+(s.includes('\r\n')?'\r\n':'\n')+linea),'utf8');
    console.log('Ruta de evaluaciones CCE integrada en serverCCE_V2.js. CCI sin cambios.');
}
