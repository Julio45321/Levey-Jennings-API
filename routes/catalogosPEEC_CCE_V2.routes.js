'use strict';
const express = require('express');
const { proveedores, programas } = require('../services/catalogosPEEC_CCE_V2.service');
const router = express.Router();
for (const [ruta, servicio] of [['proveedores', proveedores], ['programas', programas]]) {
    router.get('/' + ruta, async (req, res) => res.json(await servicio.listar(req.query)));
    router.get('/' + ruta + '/:id', async (req, res) => res.json(await servicio.consultar(req.params.id)));
    router.post('/' + ruta, async (req, res) => res.status(201).json(await servicio.crear(req.body, req.usuarioFirebase.uid)));
    router.patch('/' + ruta + '/:id', async (req, res) => res.json(await servicio.editar(req.params.id, req.body, req.usuarioFirebase.uid)));
    router.patch('/' + ruta + '/:id/estado', async (req, res) => res.json(await servicio.cambiarEstado(req.params.id, req.body, req.usuarioFirebase.uid)));
}
module.exports = router;
