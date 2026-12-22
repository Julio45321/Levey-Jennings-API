'use strict';
const { validarEntornoCCE_V2 } = require('../config/entornoCCE_V2');
const { verificarTokenFirebase } = require('../config/firebaseAdmin');
async function autenticarCCE_V2(req, res, next) {
    let autorizados;
    try {
        validarEntornoCCE_V2();
        autorizados = new Set(process.env.FIREBASE_DEMO_ALLOWED_UIDS.split(',').map(x => x.trim()));
    } catch { return res.status(503).json({ mensaje: 'CCE no disponible.' }); }
    const h = req.get('Authorization') || '';
    const token = h.length <= 16391 && /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(h);
    if (!token) return res.status(401).json({ mensaje: 'Acceso no autorizado.' });
    let identidad;
    try { identidad = await verificarTokenFirebase(token[1]); }
    catch { return res.status(401).json({ mensaje: 'Acceso no autorizado.' }); }
    if (!autorizados.has(identidad.uid)) return res.status(403).json({ mensaje: 'Usuario no autorizado para CCE.' });
    req.usuarioFirebase = { uid: identidad.uid };
    return next();
}
module.exports = { autenticarCCE_V2 };
