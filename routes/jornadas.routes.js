const express = require('express');
const jornadas = require('../services/registrosDiarios.service');
const { registrarCapturaTransaccional } = require('../services/capturaRegistroDiario.service');
const router = express.Router();
const calibradores = require('../services/usoCalibradores.service');

router.use((req, res, next) => {
    if (typeof req.usuarioFirebase?.uid !== 'string' || !req.usuarioFirebase.uid.trim()) {
        return res.status(401).json({ mensaje: 'Usuario no autenticado.' });
    }
    next();
});

// limitar la simulacion a solicitudes autenticadas de la base local de pruebas
router.use((req, res, next) => {
    const fecha = req.get('X-CCI-Fecha-Prueba');
    if (fecha === undefined) return next();
    const fechas = require('../utils/fechasLaboratorio');
    const mongoose = require('mongoose');
    try {
        const base = require('../config/entornoCCI_V2').validarEntornoCCI_V2();
        if (base !== 'cci_v2_integracion_test' || mongoose.connection.readyState !== 1 || mongoose.connection.name !== base) throw new Error('entorno invalido');
    } catch { return res.status(503).json({mensaje:'Simulacion no disponible.'}); }
    if (!fechas.validarFechaCalendario(fecha)) return res.status(400).json({mensaje:'Fecha de prueba invalida.'});
    if (fecha < fechas.obtenerFechaLaboratorio(new Date()) && !['GET','HEAD'].includes(req.method) && req.path !== '/abrir') return res.status(409).json({mensaje:'Jornada pasada: solo consulta.'});
    return fechas.contextoFechaPrueba.run(fecha, next);
});
router.get('/fecha-prueba', (req,res) => res.json({fecha:require('../utils/fechasLaboratorio').obtenerFechaLaboratorio(new Date())}));

const objeto = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const idValido = v => typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v);
const invalido = res => res.status(400).json({ mensaje: 'Solicitud invalida.' });

function manejarError(res, error) {
    if (error.hasErrorLabel?.('UnknownTransactionCommitResult')) {
        return res.status(503).json({ codigo: 'RESULTADO_TRANSACCION_INCIERTO', mensaje: 'Consulte la jornada antes de repetir la solicitud.' });
    }
    if (error.code === 11000 || error.code === 112 || error.name === 'VersionError') {
        return res.status(409).json({ mensaje: 'Conflicto de registro. Consulte nuevamente.' });
    }
    if ([400, 401, 403, 404, 409, 503].includes(error.status)) {
        const respuesta = { mensaje: error.message };
        if (typeof error.codigo === 'string') respuesta.codigo = error.codigo;
        if (error.codigo === 'CONFIRMAR_INICIO_SEGUIMIENTO') respuesta.candidatos = error.candidatos;
        return res.status(error.status).json(respuesta);
    }
    console.error('Error en jornadas:', error.name);
    return res.status(500).json({ mensaje: 'Error interno del servidor.' });
}

router.post('/abrir', async (req, res) => {
    if (!objeto(req.body) || Object.keys(req.body).length !== 1 || !idValido(req.body.departamentoId)) return invalido(res);
    try {
        const fechas = require('../utils/fechasLaboratorio');
        const seleccion = fechas.obtenerFechaLaboratorio();
        const jornada = seleccion < fechas.obtenerFechaLaboratorio(new Date()) ? await jornadas.consultarRegistroDiario(req.body.departamentoId, seleccion) : await jornadas.abrirRegistroDiario(req.body.departamentoId, req.usuarioFirebase.uid);
        return res.json({ mensaje: 'Jornada recuperada correctamente.', jornada });
    } catch (error) { return manejarError(res, error); }
});

router.get('/', async (req, res) => {
    const { departamentoId, fecha } = req.query;
    if (Object.keys(req.query).length !== 2 || !idValido(departamentoId) || typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return invalido(res);
    try {
        const jornada = await jornadas.consultarRegistroDiario(departamentoId, fecha);
        return res.json({ mensaje: 'Jornada consultada correctamente.', jornada });
    } catch (error) { return manejarError(res, error); }
});

// consultar corridas del intervalo sin modificar registros
router.get('/rango', async (req,res) => {
    const { departamentoId, analitoId, desde, hasta } = req.query;
    const { validarFechaCalendario } = require('../utils/fechasLaboratorio');
    if (Object.keys(req.query).length !== 4 || !idValido(departamentoId) || !idValido(analitoId) || !validarFechaCalendario(desde) || !validarFechaCalendario(hasta) || desde > hasta) return invalido(res);
    const inicio = new Date(desde+'T00:00:00.000Z'), fin = new Date(hasta+'T00:00:00.000Z');
    if ((fin-inicio)/86400000 > 365) return res.status(400).json({mensaje:'El intervalo admite hasta 366 dias.'});
    fin.setUTCDate(fin.getUTCDate()+1);
    try {
        const mongoose = require('mongoose');
        const base = require('../config/entornoCCI_V2').validarEntornoCCI_V2();
        if (mongoose.connection.readyState !== 1 || mongoose.connection.name !== base) return res.status(503).json({mensaje:'Base no disponible.'});
        const corridas = await require('../models/corridaControl').find({departamentoId,analitoId,fechaCorrida:{$gte:inicio,$lt:fin},registroDiarioId:{$ne:null}}).select('fechaCorrida equipo equipoId materialesPorNivel registroDiarioId estado').sort({fechaCorrida:1,_id:1}).lean();
        const mediciones = await require('../models/medicion').find({departamentoId,analitoId,corridaId:{$in:corridas.map(c=>c._id)}}).select('corridaId nivelControl valor numeroMedicion estado').sort({numeroMedicion:1,_id:1}).lean();
        const porCorrida = new Map();
        for (const m of mediciones) { const k=String(m.corridaId); if(!porCorrida.has(k)) porCorrida.set(k,[]); porCorrida.get(k).push(m); }
        return res.json({corridas:corridas.map(c=>({...c,mediciones:porCorrida.get(String(c._id))||[]}))});
    } catch(error) { return manejarError(res,error); }
});

router.get('/:id/contexto/:analitoId', async (req,res) => {
    if (!idValido(req.params.id) || !idValido(req.params.analitoId) || Object.keys(req.query).length) return invalido(res);
    try {
        const jornada = await require('../models/registroDiario').findById(req.params.id).lean();
        const fila = jornada?.analitos.find(a=>String(a.analitoId)===req.params.analitoId);
        if (!fila || jornada.estado !== 'abierto' || fila.estado !== 'pendiente') return res.status(409).json({mensaje:'Captura no disponible.'});
        const ciclos = await require('../models/cicloEstadistico').find({departamentoId:jornada.departamentoId,analitoId:fila.analitoId,equipoId:fila.equipoId,versionConfiguracion:fila.versionConfiguracion,activo:true,nivelControl:{$in:['Nivel 1','Nivel 2','Nivel 3']}}).select('_id').lean();
        const controles = await require('../models/parametroDiana').find({cicloEstadisticoId:{$in:ciclos.map(c=>c._id)},activo:true}).select('cicloEstadisticoId loteControl nivelControl minimo media maximo desviacionEstandarDiana fechaCaducidad -_id').lean();
        return res.json({controles});
    } catch(error) {return manejarError(res,error);}
});

// consultar materiales de la ultima corrida de cada nivel
router.get('/:id/materiales/:analitoId', async (req,res) => {
    if (!idValido(req.params.id) || !idValido(req.params.analitoId) || Object.keys(req.query).length) return invalido(res);
    try {
        const mongoose = require('mongoose');
        const base = require('../config/entornoCCI_V2').validarEntornoCCI_V2();
        if (mongoose.connection.readyState !== 1 || mongoose.connection.name !== base) return res.status(503).json({mensaje:'Base no disponible.'});
        const jornada = await require('../models/registroDiario').findById(req.params.id).lean();
        const fila = jornada?.analitos.find(a=>String(a.analitoId)===req.params.analitoId.toLowerCase());
        if (!fila || jornada.estado !== 'abierto' || fila.estado !== 'pendiente' || jornada.fechaRegistro.toISOString().slice(0,10) !== require('../utils/fechasLaboratorio').obtenerFechaLaboratorio()) return res.status(409).json({mensaje:'Captura no disponible.'});
        const identidad = {departamentoId:jornada.departamentoId,analitoId:fila.analitoId,equipoId:fila.equipoId};
        const niveles = await Promise.all(fila.nivelesControl.map(async ({nivelControl})=>{
            const corrida = await require('../models/corridaControl').findOne({...identidad,versionConfiguracion:fila.versionConfiguracion,fechaCorrida:{$lt:jornada.fechaRegistro},'controles.nivelControl':nivelControl}).sort({fechaCorrida:-1,createdAt:-1,_id:-1}).lean();
            const materiales = corrida?.materialesPorNivel?.find(m=>m.control.nivelControl===nivelControl) || null;
            const eventos = materiales ? await require('../models/eventoMaterial').find({...identidad,nivelControl,corridaOrigenId:corrida._id,tipo:'lote'}).select('material -_id').lean() : [];
            const cantidad = corrida?.niveles?.find(n=>n.nombre===nivelControl)?.cantidadMediciones ?? corrida?.medicionesPorNivel ?? null;
            if(corrida && ![1,2].includes(cantidad)) throw new Error("Cantidad diaria anterior invalida.");
            return {nivelControl,materiales,finalizados:eventos.map(e=>e.material),cantidadDiaria:cantidad};
        }));
        return res.json({niveles});
    } catch(error) { return manejarError(res,error); }
});

router.patch('/:id/finalizar-material', async (req,res) => {
    if (!idValido(req.params.id) || !objeto(req.body) || Object.keys(req.body).length !== 4 || !idValido(req.body.analitoId) || !['Nivel 1','Nivel 2','Nivel 3'].includes(req.body.nivelControl) || !['control','calibrador','reactivo'].includes(req.body.material) || !['vial','lote'].includes(req.body.tipo)) return invalido(res);
    try {
        const evento = await require('../services/finalizacionMateriales.service').finalizarMaterial({jornadaId:req.params.id,...req.body,uid:req.usuarioFirebase.uid});
        return res.json({mensaje:'Material finalizado correctamente.',evento});
    } catch(error) { return manejarError(res,error); }
});

router.patch('/:id/finalizar-lote', async (req,res) => {
    if (!idValido(req.params.id) || !objeto(req.body) || Object.keys(req.body).length !== 2 || !idValido(req.body.analitoId) || !idValido(req.body.cicloId)) return invalido(res);
    try {
        const ciclo = await require('../services/ciclosEstadisticos.service').finalizarLote({jornadaId:req.params.id, ...req.body, uid:req.usuarioFirebase.uid});
        return res.json({mensaje:'Lote finalizado correctamente.', ciclo});
    } catch(error) { return manejarError(res,error); }
});

router.post('/:id/capturar', async (req, res) => {
    if (!idValido(req.params.id) || !objeto(req.body) || Object.hasOwn(req.body, 'registroDiarioId')) return invalido(res);
    try {
        const resultado = await registrarCapturaTransaccional({ datos: { ...req.body, registroDiarioId: req.params.id }, uid: req.usuarioFirebase.uid });
        return res.status(201).json({ mensaje: 'Captura registrada correctamente.', ...resultado });
    } catch (error) { return manejarError(res, error); }
});

router.patch('/:id/cerrar', async (req, res) => {
    if (!idValido(req.params.id) || (req.body !== undefined && (!objeto(req.body) || Object.keys(req.body).length !== 0))) return invalido(res);
    try {
        const jornada = await jornadas.cerrarRegistroDiario(req.params.id, req.usuarioFirebase.uid);
        return res.json({ mensaje: 'Jornada cerrada correctamente.', jornada });
    } catch (error) { return manejarError(res, error); }
});

// consultar evidencia persistida por jornada y analito sin modificar registros
router.get('/:id/historial/:analitoId', async (req,res) => {
    if (!idValido(req.params.id) || !idValido(req.params.analitoId) || Object.keys(req.query).length) return invalido(res);
    try {
        const mongoose = require('mongoose');
        const base = require('../config/entornoCCI_V2').validarEntornoCCI_V2();
        if (mongoose.connection.readyState !== 1 || mongoose.connection.name !== base) return res.status(503).json({mensaje:'Base no disponible.'});
        const jornada = await require('../models/registroDiario').findById(req.params.id).lean();
        const fila = jornada?.analitos.find(f=>String(f.analitoId)===req.params.analitoId && f.estado==='registrado');
        if (!fila) return res.status(404).json({mensaje:'Registro no encontrado.'});
        const identidad = {departamentoId:jornada.departamentoId,analitoId:fila.analitoId,equipoId:fila.equipoId,versionConfiguracion:fila.versionConfiguracion};
        const corrida = await require('../models/corridaControl').findOne({...identidad,_id:fila.corridaId,registroDiarioId:jornada._id}).lean();
        if (!corrida) return res.status(409).json({mensaje:'Corrida no encontrada.'});
        const controles = await Promise.all((fila.controles || []).map(async c=>{
            const filtro = {...identidad,cicloEstadisticoId:c.cicloEstadisticoId,claveEstadistica:c.claveEstadistica,nivelControl:c.nivelControl,lote:c.loteControl};
            const mediciones = await require('../models/medicion').find(filtro).select('fecha valor estado tipoMedicion numeroMedicion corridaId evaluacionDiana parametrosUtilizados zScore analisisId exclusion investigacion reemplazaMedicionId').sort({fecha:1,ordenAnalitico:1,_id:1}).lean();
            const analisis = await require('../models/analisis').find(filtro).select('estado media desviacionEstandar coeficienteVariacion totalMedicionesValidas medicionesRequeridas analisisGrubbs').sort({createdAt:-1}).lean();
            return {nivel:c.nivelControl,lote:c.loteControl,mediciones,analisis};
        }));
        return res.json({corridaId:String(corrida._id),tipoCorrida:corrida.tipoCorrida,codigoReactivo:corrida.codigoReactivo || fila.codigoReactivo || null,westgardInicial:corrida.evaluacionWestgardInicial ?? null,westgard:corrida.evaluacionWestgard,controles});
    } catch(error) {return manejarError(res,error);}
});

router.get('/graficas/:cicloEstadisticoId', async (req, res) => {
    const { corridaId, etapa, formato } = req.query;
    if (!idValido(req.params.cicloEstadisticoId) || Object.keys(req.query).some(k=>!['corridaId','etapa','formato'].includes(k)) || (formato !== undefined && formato !== 'interactivo') || (etapa !== undefined && !['preliminar','seguimiento','diana'].includes(etapa)) || (corridaId !== undefined && !idValido(corridaId))) return invalido(res);
    try {
        const { generarGraficaCiclo } = require('../services/graficasCCI_V2.service');
        const {imagen,total,marcasCalibrador} = await generarGraficaCiclo(req.params.cicloEstadisticoId,corridaId,etapa);
        if(formato==='interactivo'){
            return res.set('Cache-Control','no-store').json({imagen:imagen.toString('base64'),total,marcasCalibrador});
        }
        res.set({'Cache-Control':'no-store','Content-Type':'image/png','X-Total-Mediciones':String(total)});
        return res.send(imagen);
    } catch (error) { return manejarError(res,error); }
});

// catalogo de calibradores independiente por departamento
router.get('/calibradores/:departamentoId', async (req, res) => {
    try {
        const datos = await calibradores.listarCalibradores(req.params.departamentoId);
        return res.json({ calibradores: datos });
    } catch (error) {
        return res.status(error.status || 500).json({ mensaje: error.message || 'Error al consultar calibradores.' });
    }
});

router.post('/calibradores', async (req, res) => {
    try {
        const dato = await calibradores.crearCalibrador(req.body || {}, req.usuarioFirebase.uid);
        return res.status(201).json({ calibrador: dato });
    } catch (error) {
        return res.status(error.status || 500).json({ mensaje: error.message || 'Error al crear calibrador.' });
    }
});

router.patch('/calibradores/:calibradorId/estado', async (req, res) => {
    if (!idValido(req.params.calibradorId) || !objeto(req.body) ||
        Object.keys(req.body).length !== 2 || !idValido(req.body.departamentoId) ||
        req.body.activo !== false) return invalido(res);
    try {
        const dato = await calibradores.desactivarCalibrador({
            departamentoId: req.body.departamentoId,
            calibradorId: req.params.calibradorId
        }, req.usuarioFirebase.uid);
        return res.json({ calibrador: dato });
    } catch (error) {
        return manejarError(res, error);
    }
});

router.post('/:id/usos-calibrador', async (req, res) => {
    try {
        const dato = await calibradores.registrarUsoCalibrador({
            ...(req.body || {}),
            registroDiarioId: req.params.id
        }, req.usuarioFirebase.uid);
        return res.status(201).json({ uso: dato });
    } catch (error) {
        return res.status(error.status || 500).json({ mensaje: error.message || 'Error al registrar uso de calibrador.' });
    }
});

router.get('/:id/usos-calibrador/:analitoId', async (req, res) => {
    try {
        const dato = await calibradores.listarUsosCalibrador({
            departamentoId: req.query.departamentoId,
            analitoId: req.params.analitoId,
            equipoId: req.query.equipoId,
            desde: req.query.desde,
            hasta: req.query.hasta
        });
        return res.json({ usos: dato });
    } catch (error) {
        return res.status(error.status || 500).json({ mensaje: error.message || 'Error al consultar usos de calibrador.' });
    }
});

module.exports = router;
