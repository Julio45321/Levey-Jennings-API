'use strict';
const r = require('express').Router();
const s = require('../services/informesPEEC_CCE_V2.service');
r.get('/ronda/:rondaId', async (req,res) => res.json(await s.listar(req.params.rondaId,req.query)));
r.post('/ronda/:rondaId', async (req,res) => res.status(201).json(await s.registrar(req.params.rondaId,req.body,req.usuarioFirebase.uid)));
r.post('/ronda/:rondaId/version/:informeId', async (req,res) => res.status(201).json(await s.corregir(req.params.rondaId,req.params.informeId,req.body,req.usuarioFirebase.uid)));
r.get('/:informeId', async (req,res) => res.json(await s.consultar(req.params.informeId)));
module.exports = r;
