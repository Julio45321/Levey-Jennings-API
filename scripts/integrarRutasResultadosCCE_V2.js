'use strict';
const fs = require('node:fs'), path = require('node:path');
const p = path.join(__dirname, '..', 'serverCCE_V2.js');
const ancla = "    app.use('/api/cce/v2/muestras', require('./routes/muestrasPEEC_CCE_V2.routes'));";
const linea = "    app.use('/api/cce/v2/resultados', require('./routes/resultadosPEEC_CCE_V2.routes'));";
const s = fs.readFileSync(p, 'utf8');
if (s.split(ancla).length !== 2 || !s.includes('app.use(autenticarCCE_V2);') || s.indexOf('app.use(autenticarCCE_V2);') > s.indexOf(ancla)) throw new Error('Servidor CCE inesperado. No modificado.');
if (s.includes(linea)) {
    if (s.split(linea).length !== 2 || s.indexOf(linea) < s.indexOf(ancla)) throw new Error('Ruta de resultados inesperada. No modificado.');
    console.log('Ruta de resultados ya integrada.');
} else {
    fs.writeFileSync(p, s.replace(ancla, ancla + (s.includes('\r\n') ? '\r\n' : '\n') + linea), 'utf8');
    console.log('Ruta de resultados PEEC integrada en serverCCE_V2.js. CCI sin cambios.');
}
