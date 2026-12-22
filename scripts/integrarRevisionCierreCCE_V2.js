'use strict';
const fs=require('node:fs'),path=require('node:path');
const p=path.join(__dirname,'..','models','cceV2','esquemas.js');
const raw=fs.readFileSync(p,'utf8'), salto=raw.includes('\r\n')?'\r\n':'\n';
let s=raw.replace(/\r\n/g,'\n');
const reemplazos=[
    ['    fechaApertura: fecha(), fechaLimiteEnvio: fecha(), fechaCierre: fecha({ required: false, default: null }),',
    '    fechaApertura: fecha(), fechaLimiteEnvio: fecha(), fechaCierre: fecha({ required: false, default: null }),\n    cerradoPor: opcional(128), motivoCierreDocumental: opcional(1000),'],
    ["    if (this.estado !== 'cerrada' && this.fechaCierre) this.invalidate('fechaCierre', 'Fecha de cierre no aplicable.');",
    "    if (this.estado !== 'cerrada' && this.fechaCierre) this.invalidate('fechaCierre', 'Fecha de cierre no aplicable.');\n    if (Boolean(this.cerradoPor) !== Boolean(this.motivoCierreDocumental) || (this.cerradoPor && this.estado !== 'cerrada')) this.invalidate('cerradoPor', 'Trazabilidad de cierre incompatible.');"],
    ['    revisadoPor: opcional(128), fechaRevision: fecha({ required: false, default: null }),',
    '    revisadoPor: opcional(128), fechaRevision: fecha({ required: false, default: null }),\n    observacionesRevisionDocumental: opcional(1000),'],
    ["    if (this.estado !== 'revisado' && (this.revisadoPor || this.fechaRevision)) error('revisadoPor', 'Revision incompatible con estado.');",
    "    if (this.estado !== 'revisado' && (this.revisadoPor || this.fechaRevision)) error('revisadoPor', 'Revision incompatible con estado.');\n    if (this.observacionesRevisionDocumental && (this.estado !== 'revisado' || !this.informeId)) error('observacionesRevisionDocumental', 'Revision documental incompatible.');"]
];
const integrados=reemplazos.map(([,b])=>s.split(b).length===2);
if (integrados.every(Boolean)) console.log('Revision y cierre ya integrados.');
else {
    if (integrados.some(Boolean)||reemplazos.some(([a])=>s.split(a).length!==2)||!s.includes('informeVersion:')) throw new Error('Modelo inesperado. No modificado.');
    for (const [a,b] of reemplazos) s=s.replace(a,b);
    fs.writeFileSync(p,s.replace(/\n/g,salto),'utf8');
    console.log('Revision y cierre documentales integrados. CCI sin cambios.');
}
