'use strict';
const r=require('express').Router(),s=require('../services/resumenDesempenoCCE_V2.service');
r.get('/procedimiento/:id',async(req,res)=>res.json(await s.resumen(req.params.id,req.query)));
module.exports=r;
