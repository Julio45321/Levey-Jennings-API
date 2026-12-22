'use strict';
const router=require('express').Router();
const s=require('../services/seguimientoPEEC_CCE_V2.service');
router.get('/ronda/:rondaId',async(req,res)=>res.json(await s.resumen(req.params.rondaId)));
router.get('/ronda/:rondaId/resultados',async(req,res)=>res.json(await s.resultados(req.params.rondaId,req.query)));
router.get('/ronda/:rondaId/auditoria',async(req,res)=>res.json(await s.auditoria(req.params.rondaId,req.query)));
router.post('/ronda/:rondaId/resultados/:resultadoId/revisar',async(req,res)=>res.json(await s.revisar(req.params.rondaId,req.params.resultadoId,req.body,req.usuarioFirebase.uid)));
router.post('/ronda/:rondaId/cerrar',async(req,res)=>res.json(await s.cerrar(req.params.rondaId,req.body,req.usuarioFirebase.uid)));
module.exports=router;
