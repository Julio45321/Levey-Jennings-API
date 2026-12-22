'use strict';
const r=require('express').Router();
const s=require('../services/evaluacionesCCE_V2.service').evaluaciones;
function sinQuery(req){
    if(Object.keys(req.query).length)throw Object.assign(new Error('Filtros no permitidos.'),{status:400,esErrorCCE:true});
}
r.get('/',async(req,res)=>res.json(await s.listar(req.query)));
r.get('/resultado/:resultadoId',async(req,res)=>res.json(await s.historial(req.params.resultadoId,req.query)));
r.get('/:id',async(req,res)=>{sinQuery(req);res.json(await s.consultar(req.params.id));});
r.post('/resultado/:resultadoId',async(req,res)=>{
    sinQuery(req);
    res.status(201).json(await s.crear(req.params.resultadoId,req.body,req.usuarioFirebase.uid,req.get('Authorization')));
});
module.exports=r;
