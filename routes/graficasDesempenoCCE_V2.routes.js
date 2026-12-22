'use strict';
const r=require('express').Router();
const s=require('../services/graficasDesempenoCCE_V2.service');
const g=require('../utils/graficasDesempenoCCE_V2');
const c=require('../services/comunesFlujoCCE_V2');
function sinQuery(req){if(Object.keys(req.query).length)throw c.error(400,'Filtros no permitidos.');}
function tipo(req){if(!g.tipos.includes(req.params.tipo))throw c.error(400,'Grafica no disponible.');return req.params.tipo;}
r.get('/procedimiento/:id',async(req,res)=>res.json(await s.historial(req.params.id,req.query)));
r.get('/procedimiento/:id/png/:tipo',async(req,res)=>{const t=tipo(req);res.type('png').send(await g.generarGraficaCCE(t,await s.historial(req.params.id,req.query)));});
r.get('/evaluacion/:id',async(req,res)=>{sinQuery(req);res.json(await s.archivada(req.params.id));});
r.get('/evaluacion/:id/png/:tipo',async(req,res)=>{sinQuery(req);const t=tipo(req);res.type('png').send(await g.generarGraficaCCE(t,await s.archivada(req.params.id)));});
module.exports=r;
