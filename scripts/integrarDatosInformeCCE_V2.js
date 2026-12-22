'use strict';
const fs = require('node:fs'), path = require('node:path');
const base = path.join(__dirname,'..','models','cceV2');
const cambios = [
    { nombre:'esquemas.js', reemplazos:[
        ['    fechaRecepcionInforme: fecha({ required: false, default: null }),',
         '    fechaRecepcionInforme: fecha({ required: false, default: null }),\n    informeId: id({ required: false, default: null }), informeVersion: { type: Number, default: null, min: 1, validate: v => v === null || Number.isSafeInteger(v) },'],
        ["    if (informe && !this.fechaRecepcionInforme) error('fechaRecepcionInforme', 'Recepcion requerida.');",
         "    if (informe && !this.fechaRecepcionInforme) error('fechaRecepcionInforme', 'Recepcion requerida.');\n    if (Boolean(this.informeId) !== (this.informeVersion !== null) || (this.informeId && !informe)) error('informeId', 'Referencia de informe incompatible.');"]
    ]},
    { nombre:'esquemasComplementarios.js', reemplazos:[
        ['    puntajeZProveedor: numeroOpcional()',
         '    puntajeZProveedor: numeroOpcional(),\n    valorAsignadoOriginal: opt(80), desviacionEstandarPEECOriginal: opt(80), puntajeZProveedorOriginal: opt(80)'],
        ["    if (this.desviacionEstandarPEEC !== null && !(this.desviacionEstandarPEEC > 0)) this.invalidate('desviacionEstandarPEEC', 'DE positiva requerida.');",
         "    if (this.desviacionEstandarPEEC !== null && !(this.desviacionEstandarPEEC > 0)) this.invalidate('desviacionEstandarPEEC', 'DE positiva requerida.');\n    for (const k of ['valorAsignado','desviacionEstandarPEEC','puntajeZProveedor']) {\n        const original = this[k + 'Original'];\n        if (original !== null && (this[k] === null || !/^[+-]?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(original) || Number(original) !== this[k])) this.invalidate(k + 'Original', 'Valor original incompatible.');\n    }"],
        ['    referenciaDocumento: opt(500), observaciones: opt(5000), creadoPor: uid()',
         '    referenciaDocumento: opt(500), observaciones: opt(5000), motivoCorreccion: opt(1000), creadoPor: uid()']
    ]}
];
const pendientes = [];
for (const {nombre,reemplazos} of cambios) {
    const p = path.join(base,nombre), raw = fs.readFileSync(p,'utf8'), salto = raw.includes('\r\n')?'\r\n':'\n';
    let s = raw.replace(/\r\n/g,'\n');
    const integrados = reemplazos.map(([,b]) => s.split(b).length === 2);
    if (integrados.every(Boolean)) continue;
    if (integrados.some(Boolean) || reemplazos.some(([a]) => s.split(a).length !== 2)) throw new Error('Modelo inesperado: ' + nombre + '. No modificado.');
    for (const [a,b] of reemplazos) s = s.replace(a,b);
    pendientes.push([p,s.replace(/\n/g,salto)]);
}
for (const [p,s] of pendientes) fs.writeFileSync(p,s,'utf8');
console.log(pendientes.length?'Trazabilidad de informes integrada. CCI sin cambios.':'Trazabilidad de informes ya integrada.');
