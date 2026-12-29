'use strict';
// Proceso independiente. No importar server.js, config/database.js ni rutas CCI.
const express = require('express');
const { cargarEntornoCCE_V2, validarEntornoCCE_V2 } = require('./config/entornoCCE_V2');
const db = require('./config/databaseCCE_V2');
const { autenticarCCE_V2 } = require('./middleware/autenticacionCCE_V2');
const { obtenerModelosCompletosCCE_V2 } = require('./models/cceV2/registroCompleto');
function crearAppCCE_V2() {
    validarEntornoCCE_V2();
    const app = express();
    app.disable('x-powered-by');
    app.use((req, res, next) => {
        res.set('Cache-Control', 'no-store');
        res.set('X-Content-Type-Options', 'nosniff');
        res.set('Referrer-Policy', 'no-referrer');
        res.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
        next();
    });
    require('./web/interfazCCE_V2').montarInterfazCCE_V2(app);
    app.use(autenticarCCE_V2);
    app.use(express.json({ limit: '32kb', strict: true }));
    app.get('/api/cce/v2/sistema/estado', (req, res) => {
        const conexion = db.obtenerConexionCCE_V2();
        res.json({ base: conexion.name, modo: 'PRUEBAS CCE V2 LOCAL', conectado: true });
    });
    app.use('/api/cce/v2/catalogos', require('./routes/catalogosPEEC_CCE_V2.routes'));
    app.use('/api/cce/v2/especificaciones-eta', require('./routes/especificacionesETaCCE_V2.routes'));
    app.use('/api/cce/v2/pacal', require('./routes/registrosPACALCCE_V2.routes'));
    app.use('/api/cce/v2/analisis-preventivos', require('./routes/analisisPreventivosCCE_V2.routes'));
    app.use('/api/cce/v2/cci', require('./routes/catalogosCCI_CCE_V2.routes'));
    app.use('/api/cce/v2/rondas', require('./routes/rondasPEEC_CCE_V2.routes'));
    app.use('/api/cce/v2/muestras', require('./routes/muestrasPEEC_CCE_V2.routes'));
    app.use('/api/cce/v2/resultados', require('./routes/resultadosPEEC_CCE_V2.routes'));
    app.use('/api/cce/v2/envios', require('./routes/enviosPEEC_CCE_V2.routes'));
    app.use('/api/cce/v2/informes', require('./routes/informesPEEC_CCE_V2.routes'));
    app.use('/api/cce/v2/seguimiento', require('./routes/seguimientoPEEC_CCE_V2.routes'));
    app.use('/api/cce/v2/evaluaciones', require('./routes/evaluacionesCCE_V2.routes'));
    app.use('/api/cce/v2/graficas', require('./routes/graficasDesempenoCCE_V2.routes'));
    app.use('/api/cce/v2/estrategias', require('./routes/estrategiasCCE_V2.routes'));
    app.use('/api/cce/v2/acciones-correctivas', require('./routes/accionesCorrectivasCCE_V2.routes'));
    app.use('/api/cce/v2/desempeno', require('./routes/resumenDesempenoCCE_V2.routes'));
    app.use((req, res) => res.status(404).json({ mensaje: 'Ruta no encontrada.' }));
    app.use((err, req, res, next) => {
        if (res.headersSent) return next(err);
        if (err.esErrorCCE) return res.status(err.status).json({ mensaje: err.message });
        if (err.type === 'entity.too.large') return res.status(413).json({ mensaje: 'Solicitud demasiado grande.' });
        if (err.type === 'entity.parse.failed') return res.status(400).json({ mensaje: 'JSON invalido.' });
        if (err.status === 503) return res.status(503).json({ mensaje: 'CCE no disponible.' });
        console.error('ERROR CCE:', err.name, 'codigo:', typeof err.code === 'number' ? err.code : 'no disponible');
        return res.status(500).json({ mensaje: 'No fue posible completar la solicitud.' });
    });
    return app;
}
async function main() {
    cargarEntornoCCE_V2();
    const entorno = validarEntornoCCE_V2();
    await db.conectarDBCCE_V2();
    obtenerModelosCompletosCCE_V2();
    const app = crearAppCCE_V2();
    const server = await new Promise((resolve, reject) => {
        const s = app.listen(entorno.puerto, entorno.host, () => resolve(s));
        s.once('error', reject);
    });
    console.log('MongoDB CCE conectado:', entorno.base);
    console.log('Modo: PRUEBAS CCE V2 LOCAL');
    console.log('API CCE escuchando en http://' + entorno.host + ':' + entorno.puerto);
    let cerrando = false;
    const cerrar = () => {
        if (cerrando) return;
        cerrando = true;
        server.close(() => db.cerrarDBCCE_V2().catch(() => { process.exitCode = 1; }));
    };
    process.once('SIGINT', cerrar);
    process.once('SIGTERM', cerrar);
}
if (require.main === module) main().catch(async err => {
    console.error('INICIO CCE BLOQUEADO:', err.name, 'codigo:', typeof err.code === 'number' ? err.code : 'no disponible');
    await db.cerrarDBCCE_V2().catch(() => {});
    process.exitCode = 1;
});
module.exports = { crearAppCCE_V2 };
