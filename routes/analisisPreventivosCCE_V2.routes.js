'use strict';
const r=require('express').Router(),{analisis:s}=require('../services/analisisPreventivosCCE_V2.service');
r.get('/',async(req,res)=>res.json(await s.listar(req.query)));
r.get('/:id',async(req,res)=>res.json(await s.detalle(req.params.id)));
r.post('/',async(req,res)=>{const d=await s.guardar(req.body,req.usuarioFirebase.uid,req.get('Authorization'));res.status(d.reutilizado?200:201).json(d);});
module.exports=r;
