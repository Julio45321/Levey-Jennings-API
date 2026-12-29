'use strict';
const r=require('express').Router(),{registros:s}=require('../services/registrosPACALCCE_V2.service');
r.get('/',async(req,res)=>res.json(await s.listar(req.query)));
r.get('/:id',async(req,res)=>res.json(await s.detalle(req.params.id,req.query)));
r.post('/envios',async(req,res)=>{const d=await s.guardarEnvio(req.body,req.usuarioFirebase.uid,req.get('Authorization'));res.status(d.reutilizado?200:201).json(d);});
r.post('/:id/informes',async(req,res)=>{const d=await s.guardarInforme(req.params.id,req.body,req.usuarioFirebase.uid);res.status(d.reutilizado?200:201).json(d);});
module.exports=r;
