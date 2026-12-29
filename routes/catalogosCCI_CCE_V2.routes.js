'use strict';
const express = require('express');
const { consultaCCI } = require('../services/consultaCCI_CCE_V2.service');
const { procedimientos } = require('../services/procedimientosCCI_CCE_V2.service');
const { preventivo } = require('../services/preventivoCCE_V2.service');
const router = express.Router();
const auth = req => req.get('Authorization');
function consulta(req, claves) {
    if (Object.keys(req.query).some(k => !claves.includes(k))) throw Object.assign(new Error('Filtro no permitido.'), { status: 400, esErrorCCE: true });
}
router.get('/estado', async (req, res) => { consulta(req, []); res.json(await consultaCCI.verificar(auth(req))); });
router.get('/ubicaciones', async (req, res) => { consulta(req, []); res.json({ registros: await consultaCCI.ubicaciones(auth(req)) }); });
router.get('/departamentos', async (req, res) => { consulta(req, ['ubicacionId']); res.json({ registros: await consultaCCI.departamentos(req.query.ubicacionId, auth(req)) }); });
router.get('/equipos', async (req, res) => { consulta(req, ['departamentoId']); res.json({ registros: await consultaCCI.equipos(req.query.departamentoId, auth(req)) }); });
router.get('/analitos', async (req, res) => { consulta(req, ['equipoId']); res.json({ registros: await consultaCCI.analitos(req.query.equipoId, auth(req)) }); });
router.get('/analitos/:id/identidad', async (req, res) => { consulta(req, []); res.json(await consultaCCI.identidad(req.params.id, auth(req))); });
router.get('/analitos/:id/configuracion', async (req,res) => { consulta(req, []); res.json(await consultaCCI.configuracion(req.params.id, auth(req))); });
router.get('/analitos/:id/preventivo', async (req,res) => res.json(await preventivo.consultar(req.params.id, req.query, auth(req))));
router.get('/procedimientos', async (req, res) => res.json(await procedimientos.listar(req.query)));
router.get('/procedimientos/:id', async (req, res) => res.json(await procedimientos.consultar(req.params.id)));
router.get('/procedimientos/:id/compatibilidad', async (req, res) => res.json(await procedimientos.compatibilidad(req.params.id, auth(req))));
router.post('/procedimientos', async (req, res) => res.status(201).json(await procedimientos.crear(req.body, req.usuarioFirebase.uid, auth(req))));
router.post('/procedimientos/:id/retirar', async (req, res) => res.json(await procedimientos.retirar(req.params.id, req.body, req.usuarioFirebase.uid)));
module.exports = router;
