'use strict';
const express = require('express');
const s = require('../services/especificacionesETaCCE_V2.service');
const r = express.Router();
r.get('/', async (req, res) => res.json(await s.listar(req.query)));
r.get('/vigente/:procedimientoId', async (req, res) => res.json(await s.vigente(req.params.procedimientoId)));
r.get('/:id', async (req, res) => res.json(await s.consultar(req.params.id)));
r.post('/version-simple', async (req, res) => res.status(201).json(await s.guardarVersionSimple(req.body, req.usuarioFirebase.uid, req.get('Authorization'))));
r.post('/', async (req, res) => res.status(201).json(await s.crear(req.body, req.usuarioFirebase.uid)));
r.patch('/:id', async (req, res) => res.json(await s.editar(req.params.id, req.body, req.usuarioFirebase.uid)));
for (const accion of ['autorizar', 'retirar', 'descartar'])
    r.post('/:id/' + accion, async (req, res) => res.json(await s[accion](req.params.id, req.body, req.usuarioFirebase.uid)));
module.exports = r;
