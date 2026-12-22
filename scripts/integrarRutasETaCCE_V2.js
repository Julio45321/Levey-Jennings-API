'use strict';
// Agrega una unica linea al servidor CCE; nunca modifica server.js.
const fs = require('node:fs'), path = require('node:path');
const p = path.join(__dirname, '..', 'serverCCE_V2.js');
const ancla = "    app.use('/api/cce/v2/catalogos', require('./routes/catalogosPEEC_CCE_V2.routes'));";
const linea = "    app.use('/api/cce/v2/especificaciones-eta', require('./routes/especificacionesETaCCE_V2.routes'));";
const s = fs.readFileSync(p, 'utf8');
if ((s.split(ancla).length - 1) !== 1 || !s.includes('app.use(autenticarCCE_V2);') || s.indexOf('app.use(autenticarCCE_V2);') > s.indexOf(ancla)) throw new Error('Servidor CCE inesperado. No modificado.');
if (s.includes(linea)) {
    if (s.split(linea).length !== 2 || s.indexOf(linea) < s.indexOf(ancla)) throw new Error('Ruta ETa inesperada. No modificado.');
    console.log('Ruta ETa ya integrada.');
} else {
    fs.writeFileSync(p, s.replace(ancla, ancla + (s.includes('\r\n') ? '\r\n' : '\n') + linea), 'utf8');
    console.log('Ruta ETa integrada en serverCCE_V2.js. CCI sin cambios.');
}
