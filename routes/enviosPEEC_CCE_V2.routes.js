'use strict';
const express = require('express');
const s = require('../services/enviosPEEC_CCE_V2.service');
const r = express.Router();
r.get('/ronda/:rondaId', async (req, res) => res.json(await s.listar(req.params.rondaId)));
r.post('/ronda/:rondaId', async (req, res) => res.status(201).json(await s.registrar(req.params.rondaId, req.body, req.usuarioFirebase.uid)));
module.exports = r;
