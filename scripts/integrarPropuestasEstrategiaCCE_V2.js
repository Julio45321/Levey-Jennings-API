'use strict';
const fs=require('node:fs'),path=require('node:path'),base=path.join(__dirname,'..');
const cambios=[
    ['models/cceV2/esquemasComplementarios.js','const estrategia = new Schema({\n','const estrategia = new Schema({\n    anteriorId: { type: Schema.Types.ObjectId, default: null, immutable: true },\n    planificacionJSON: { type: String, default: null, immutable: true, maxlength: 2097152 },\n    huellaPlanificacion: { type: String, default: null, immutable: true, match: /^[a-f0-9]{64}$/ },\n'],
    ['models/cceV2/esquemasComplementarios.js',"estrategia.pre('validate', function () {","estrategia.pre('validate', function () {\n    // Los esquemas historicos sin instantanea se conservan solo para compatibilidad de pruebas previas.\n    // El servicio nuevo exige siempre la instantanea y no admite autorizacion de registros legados.\n    if (this.planificacionJSON !== null || this.huellaPlanificacion !== null || this.anteriorId !== null) {\n        try { require('../../utils/propuestasEstrategiaCCE_V2').verificarPropuesta(this.toObject()); }\n        catch (e) { this.invalidate('planificacionJSON', 'Evidencia de propuesta incompatible.'); }\n    }"],
    ['serverCCE_V2.js',"    app.use('/api/cce/v2/graficas', require('./routes/graficasDesempenoCCE_V2.routes'));","    app.use('/api/cce/v2/graficas', require('./routes/graficasDesempenoCCE_V2.routes'));\n    app.use('/api/cce/v2/estrategias', require('./routes/estrategiasCCE_V2.routes'));"]
];
const mapa=new Map();
for(const [archivo,antes,despues] of cambios){
    const p=path.join(base,archivo);if(!mapa.has(p)){const raw=fs.readFileSync(p,'utf8');mapa.set(p,{raw,s:raw.replace(/\r\n/g,'\n')});}
    const o=mapa.get(p);
    if(archivo==='serverCCE_V2.js'&&(!o.s.includes('app.use(autenticarCCE_V2);')||o.s.indexOf('app.use(autenticarCCE_V2);')>o.s.indexOf(antes)))throw new Error('Ruta sin autenticacion esperada.');
    if(o.s.split(despues).length===2)continue;
    if(o.s.split(antes).length!==2)throw new Error('Contenido inesperado, sin cambios: '+archivo);
    o.s=o.s.replace(antes,despues);
}
for(const [p,o] of mapa){const s=o.s.replace(/\n/g,o.raw.includes('\r\n')?'\r\n':'\n');if(s!==o.raw)fs.writeFileSync(p,s,'utf8');}
console.log('Propuestas y rutas CCE integradas. Sin nuevas colecciones, indices ni cambios en CCI.');
