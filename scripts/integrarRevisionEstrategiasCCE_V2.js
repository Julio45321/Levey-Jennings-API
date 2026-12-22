'use strict';
const fs=require('node:fs'),path=require('node:path'),base=path.join(__dirname,'..');
const modelo='models/cceV2/esquemasComplementarios.js',rutas='routes/estrategiasCCE_V2.routes.js',servicio='services/estrategiasCCE_V2.service.js';
const cambios=[
    [servicio,'function detalle(d){const planificacion=p.verificarPropuesta(d);','function detalle(d){const planificacion=p.verificarPropuesta(d);require(\'../utils/revisionEstrategiaCCE_V2\').validarEstadoDocumental(d);'],
    [modelo,"    huellaPlanificacion: { type: String, default: null, immutable: true, match: /^[a-f0-9]{64}$/ },",
        "    huellaPlanificacion: { type: String, default: null, immutable: true, match: /^[a-f0-9]{64}$/ },\n    solicitadoRevisionPor: opt(128), fechaSolicitudRevision: fecha(false), motivoSolicitudRevision: opt(1000),\n    motivoAutorizacion: opt(1000), sustituidaPorId: { type: Schema.Types.ObjectId, default: null },\n    sustituidaPorUid: opt(128), motivoSustitucion: opt(1000),"],
    [modelo,"        try { require('../../utils/propuestasEstrategiaCCE_V2').verificarPropuesta(this.toObject()); }",
        "        try {\n            require('../../utils/propuestasEstrategiaCCE_V2').verificarPropuesta(this.toObject());\n            require('../../utils/revisionEstrategiaCCE_V2').validarEstadoDocumental(this.toObject());\n        }"],
    [rutas,"r.get('/:id',async(req,res)=>{sinQuery(req);res.json(await s.consultar(req.params.id));});",
        "const revision=require('../services/revisionEstrategiasCCE_V2.service').revision;\nconst permisos=require('../utils/revisionEstrategiaCCE_V2');\nr.get('/permisos',async(req,res)=>{sinQuery(req);res.json({puedeAutorizarDocumental:permisos.autorizadores().includes(req.usuarioFirebase.uid),autorizaUsoClinico:false,aplicaReglasCCI:false});});\nr.get('/:id',async(req,res)=>{sinQuery(req);res.json(await s.consultar(req.params.id));});"],
    [rutas,"module.exports=r;","r.post('/:id/enviar-revision',async(req,res)=>{sinQuery(req);res.json(await revision.enviarRevision(req.params.id,req.body,req.usuarioFirebase.uid));});\nr.post('/:id/devolver',async(req,res)=>{sinQuery(req);res.json(await revision.devolver(req.params.id,req.body,req.usuarioFirebase.uid));});\nr.post('/:id/autorizar',async(req,res)=>{sinQuery(req);res.json(await revision.autorizar(req.params.id,req.body,req.usuarioFirebase.uid));});\nmodule.exports=r;"]
];
const mapa=new Map();
for(const [archivo,antes,despues] of cambios){
    const p=path.join(base,archivo);if(!mapa.has(p)){const raw=fs.readFileSync(p,'utf8');mapa.set(p,{raw,s:raw.replace(/\r\n/g,'\n')});}
    const o=mapa.get(p);if(o.s.split(despues).length===2)continue;
    if(o.s.split(antes).length!==2)throw new Error('Contenido inesperado, sin cambios: '+archivo);
    o.s=o.s.replace(antes,despues);
}
for(const [p,o] of mapa){const s=o.s.replace(/\n/g,o.raw.includes('\r\n')?'\r\n':'\n');if(s!==o.raw)fs.writeFileSync(p,s,'utf8');}
console.log('Revision y autorizacion documental integradas. Sin nuevas colecciones, indices ni cambios en CCI.');
