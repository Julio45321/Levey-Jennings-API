'use strict';
const fs=require('node:fs'),path=require('node:path'),base=path.join(__dirname,'..'),modelo='models/cceV2/esquemasComplementarios.js',server='serverCCE_V2.js';
const cambios=[
    [modelo,'const accion = new Schema({\n','const accion = new Schema({\n    origenJSON: { type: String, default: null, immutable: true, maxlength: 500000 },\n    huellaOrigen: { type: String, default: null, immutable: true, match: /^[a-f0-9]{64}$/ },\n    versionPlan: { type: Number, default: 0, min: 0, max: 30, validate: Number.isSafeInteger },\n    historialPlan: { type: [String], default: [], validate: v => Array.isArray(v) && v.length <= 30 },\n'],
    [modelo,"    if (this.fechaSeguimiento && this.fechaSeguimiento < this.fechaApertura) this.invalidate('fechaSeguimiento', 'Anterior a apertura.');",
        "    if (this.origenJSON !== null || this.huellaOrigen !== null || this.versionPlan !== 0 || this.historialPlan.length !== 0) {\n        try { require('../../utils/accionesCorrectivasCCE_V2').verificarAccion(this.toObject()); }\n        catch(e) { this.invalidate('origenJSON', 'Evidencia de accion incompatible.'); }\n    } else if (this.fechaSeguimiento && this.fechaSeguimiento < this.fechaApertura) this.invalidate('fechaSeguimiento', 'Anterior a apertura.');"],
    [server,"    app.use('/api/cce/v2/estrategias', require('./routes/estrategiasCCE_V2.routes'));",
        "    app.use('/api/cce/v2/estrategias', require('./routes/estrategiasCCE_V2.routes'));\n    app.use('/api/cce/v2/acciones-correctivas', require('./routes/accionesCorrectivasCCE_V2.routes'));"]
];
const mapa=new Map();
for(const [archivo,antes,despues] of cambios){
    const p=path.join(base,archivo);if(!mapa.has(p)){const raw=fs.readFileSync(p,'utf8');mapa.set(p,{raw,s:raw.replace(/\r\n/g,'\n')});}
    const o=mapa.get(p);
    if(archivo===server&&(!o.s.includes('app.use(autenticarCCE_V2);')||o.s.indexOf('app.use(autenticarCCE_V2);')>o.s.indexOf(antes)))throw new Error('Ruta sin autenticacion esperada.');
    if(o.s.split(despues).length===2)continue;
    if(o.s.split(antes).length!==2)throw new Error('Contenido inesperado, sin cambios: '+archivo);
    o.s=o.s.replace(antes,despues);
}
for(const [p,o] of mapa){const s=o.s.replace(/\n/g,o.raw.includes('\r\n')?'\r\n':'\n');if(s!==o.raw)fs.writeFileSync(p,s,'utf8');}
console.log('Acciones correctivas y rutas CCE integradas. Sin nuevas colecciones, indices ni cambios en CCI.');
