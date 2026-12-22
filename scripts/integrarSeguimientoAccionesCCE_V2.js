'use strict';
const fs=require('node:fs'),path=require('node:path'),base=path.join(__dirname,'..');
const modelo='models/cceV2/esquemasComplementarios.js',rutas='routes/accionesCorrectivasCCE_V2.routes.js',servicio='services/accionesCorrectivasCCE_V2.service.js';
const cambios=[
    [modelo,"    historialPlan: { type: [String], default: [], validate: v => Array.isArray(v) && v.length <= 30 },",
        "    historialPlan: { type: [String], default: [], validate: v => Array.isArray(v) && v.length <= 30 },\n    versionSeguimiento: { type: Number, default: 0, min: 0, max: 100, validate: Number.isSafeInteger },\n    historialSeguimiento: { type: [String], default: [], validate: v => Array.isArray(v) && v.length <= 100 },"],
    [modelo,"        try { require('../../utils/accionesCorrectivasCCE_V2').verificarAccion(this.toObject()); }",
        "        try { require('../../utils/seguimientoAccionesCCE_V2').verificarSeguimiento(this.toObject()); }"],
    [modelo,"this.historialPlan.length !== 0) {","this.historialPlan.length !== 0 || this.versionSeguimiento !== 0 || this.historialSeguimiento.length !== 0) {"],
    [servicio,"const ver=p.verificarAccion(doc),{origenJSON,historialPlan,...r}=doc;\n    return {...r,...ver,autorizaUsoClinico:false,aplicaReglasCCI:false};",
        "const ver=p.verificarAccion(doc),seguimiento=require('../utils/seguimientoAccionesCCE_V2').verificarSeguimiento(doc),{origenJSON,historialPlan,historialSeguimiento,...r}=doc;\n    return {...r,...ver,seguimiento,huellaSeguimiento:seguimiento.huellaSeguimiento,autorizaUsoClinico:false,aplicaReglasCCI:false};"],
    [servicio,".select('-origenJSON -historialPlan')",".select('-origenJSON -historialPlan -historialSeguimiento')"],
    [rutas,"module.exports=r;",
        "const seg=require('../services/seguimientoAccionesCCE_V2.service').seguimiento;\nfor(const [ruta,tipo] of [['iniciar-seguimiento','inicio'],['ejecucion','ejecucion'],['verificar-eficacia','verificacion'],['replanificar','replanificacion'],['cerrar','cierre']]){\n    r.post('/:id/'+ruta,async(req,res)=>{sinQuery(req);res.json(await seg.registrar(req.params.id,tipo,req.body,req.usuarioFirebase.uid));});\n}\nmodule.exports=r;"]
];
const mapa=new Map();
for(const [archivo,antes,despues] of cambios){
    const p=path.join(base,archivo);if(!mapa.has(p)){const raw=fs.readFileSync(p,'utf8');mapa.set(p,{raw,s:raw.replace(/\r\n/g,'\n')});}
    const o=mapa.get(p);if(o.s.split(despues).length===2)continue;
    if(o.s.split(antes).length!==2)throw new Error('Contenido inesperado, sin cambios: '+archivo);
    o.s=o.s.replace(antes,despues);
}
for(const [p,o] of mapa){const s=o.s.replace(/\n/g,o.raw.includes('\r\n')?'\r\n':'\n');if(s!==o.raw)fs.writeFileSync(p,s,'utf8');}
console.log('Seguimiento, eficacia y cierre integrados. CCI sin cambios.');
