'use strict';
const r=require('express').Router(),s=require('../services/estrategiasCCE_V2.service'),c=require('../services/comunesFlujoCCE_V2');
function sinQuery(req){if(Object.keys(req.query).length)throw c.error(400,'Filtros no permitidos.');}
r.get('/',async(req,res)=>res.json(await s.listar(req.query)));
const revision=require('../services/revisionEstrategiasCCE_V2.service').revision;
const permisos=require('../utils/revisionEstrategiaCCE_V2');
r.get('/permisos',async(req,res)=>{sinQuery(req);res.json({puedeAutorizarDocumental:permisos.autorizadores().includes(req.usuarioFirebase.uid),autorizaUsoClinico:false,aplicaReglasCCI:false});});
r.get('/:id',async(req,res)=>{sinQuery(req);res.json(await s.consultar(req.params.id));});
r.post('/procedimiento/:id/previsualizar',async(req,res)=>{sinQuery(req);res.json(await s.previsualizar(req.params.id,req.body));});
r.post('/procedimiento/:id',async(req,res)=>{sinQuery(req);res.status(201).json(await s.crear(req.params.id,req.body,req.usuarioFirebase.uid));});
r.post('/:id/enviar-revision',async(req,res)=>{sinQuery(req);res.json(await revision.enviarRevision(req.params.id,req.body,req.usuarioFirebase.uid));});
r.post('/:id/devolver',async(req,res)=>{sinQuery(req);res.json(await revision.devolver(req.params.id,req.body,req.usuarioFirebase.uid));});
r.post('/:id/autorizar',async(req,res)=>{sinQuery(req);res.json(await revision.autorizar(req.params.id,req.body,req.usuarioFirebase.uid));});
module.exports=r;
