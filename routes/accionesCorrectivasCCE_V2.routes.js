'use strict';
const r=require('express').Router(),s=require('../services/accionesCorrectivasCCE_V2.service'),c=require('../services/comunesFlujoCCE_V2');
function sinQuery(req){if(Object.keys(req.query).length)throw c.error(400,'Filtros no permitidos.');}
r.get('/',async(req,res)=>res.json(await s.listar(req.query)));
r.get('/:id',async(req,res)=>{sinQuery(req);res.json(await s.consultar(req.params.id));});
r.post('/resultado/:id',async(req,res)=>{sinQuery(req);res.status(201).json(await s.acciones.abrir(req.params.id,req.body,req.usuarioFirebase.uid));});
r.post('/:id/plan',async(req,res)=>{sinQuery(req);res.json(await s.acciones.guardarPlan(req.params.id,req.body,req.usuarioFirebase.uid));});
const seg=require('../services/seguimientoAccionesCCE_V2.service').seguimiento;
for(const [ruta,tipo] of [['iniciar-seguimiento','inicio'],['ejecucion','ejecucion'],['verificar-eficacia','verificacion'],['replanificar','replanificacion'],['cerrar','cierre']]){
    r.post('/:id/'+ruta,async(req,res)=>{sinQuery(req);res.json(await seg.registrar(req.params.id,tipo,req.body,req.usuarioFirebase.uid));});
}
module.exports=r;
