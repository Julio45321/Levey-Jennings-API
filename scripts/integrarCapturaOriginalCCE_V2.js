'use strict';
const fs = require('node:fs'), path = require('node:path');
const p = path.join(__dirname, '..', 'models', 'cceV2', 'esquemas.js');
const raw = fs.readFileSync(p, 'utf8'), salto = raw.includes('\r\n') ? '\r\n' : '\n';
let s = raw.replace(/\r\n/g, '\n');
const campo = '    valorReportado: numero(), resultadoReportado: opcional(200),';
const valida = "        if (!Number.isFinite(this.valorReportado)) error('valorReportado', 'Valor requerido.');";
const cual = "for (const campo of ['unidadMedida', 'valorReportado', 'valorAsignado', 'desviacionEstandarPEEC', 'puntajeZProveedor'])";
const marca = 'valorReportadoOriginal: opcional(80)';
if (s.includes(marca)) {
    if (s.split(marca).length !== 2 || !s.includes("error('valorReportadoOriginal'")) throw new Error('Modelo inesperado. No modificado.');
    console.log('Captura original ya integrada.');
} else {
    for (const a of [campo, valida, cual]) if (s.split(a).length !== 2) throw new Error('Modelo de resultados inesperado. No modificado.');
    const v = `        if (this.valorReportadoOriginal !== null && (!/^[+-]?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(this.valorReportadoOriginal) || Number(this.valorReportadoOriginal) !== this.valorReportado)) error('valorReportadoOriginal', 'Valor original incompatible.');`;
    s = s.replace(campo, '    valorReportado: numero(), valorReportadoOriginal: opcional(80), resultadoReportado: opcional(200),')
        .replace(valida, valida + '\n' + v)
        .replace(cual, cual.replace("'valorReportado',", "'valorReportado', 'valorReportadoOriginal',"));
    fs.writeFileSync(p, s.replace(/\n/g, salto), 'utf8');
    console.log('Valor reportado original integrado al modelo CCE. CCI sin cambios.');
}
