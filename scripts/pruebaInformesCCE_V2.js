'use strict';
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const { cargarEntornoCCE_V2, BASE_CCE_V2 } = require('../config/entornoCCE_V2');
const db = require('../config/databaseCCE_V2');
const { obtenerModelosCompletosCCE_V2 } = require('../models/cceV2/registroCompleto');
const { proveedores, programas } = require('../services/catalogosPEEC_CCE_V2.service');
const { crearServicioRondas } = require('../services/rondasPEEC_CCE_V2.service');
const muestras = require('../services/muestrasPEEC_CCE_V2.service');
const { crearServicioResultados } = require('../services/resultadosPEEC_CCE_V2.service');
const E = require('../services/enviosPEEC_CCE_V2.service');
const I = require('../services/informesPEEC_CCE_V2.service');
const c = require('../services/comunesFlujoCCE_V2');
const oid = () => new mongoose.Types.ObjectId();
const no = (f, status) => assert.rejects(f, e => e.esErrorCCE && e.status === status);
async function main() {
    if (process.argv.slice(2).join(' ') !== '--datos-ficticios') throw new Error('Se requiere --datos-ficticios.');
    const marca = randomUUID(), usuario = 'prueba-informes-' + marca, ubicacion = String(oid());
    const mapa = new Map();
    const R = crearServicioRondas({ ubicaciones: async () => [{ _id: ubicacion, nombre: 'Laboratorio ficticio', activo: true }] });
    const S = crearServicioResultados({ identidad: async id => { const x = mapa.get(id); if (!x) throw c.error(404, 'No encontrado.'); return { ...x }; } });
    let M, permitido = false, server;
    try {
        cargarEntornoCCE_V2(); const cn = await db.conectarDBCCE_V2(); assert.equal(cn.name, BASE_CCE_V2);
        M = obtenerModelosCompletosCCE_V2(); assert.ok(M.ResultadoCCE_V2.schema.path('informeId'), 'Falta integrar modelo de informe.');
        for (const n of ['ProveedorCCE_V2', 'ProgramaCCE_V2', 'RondaCCE_V2', 'MuestraCCE_V2', 'ProcedimientoCCE_V2', 'ResultadoCCE_V2','InformeCCE_V2'])
            assert.equal(await M[n].countDocuments({ creadoPor: usuario }), 0);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({ usuarioUid: usuario }), 0);
        permitido = true;
        const hoy = c.hoyLaboratorio(), desplazado = n => new Date(hoy.getTime() + n * 86400000);
        const inicio = desplazado(-4), recepcion = desplazado(-3), proceso = desplazado(-2), plazo = desplazado(-1);
        const v = await proveedores.crear({ nombre: 'Proveedor ficticio', codigo: 'FICTICIO-' + marca }, usuario);
        const g = await programas.crear({ proveedorId: String(v._id), nombre: 'Programa ficticio', codigo: 'FICTICIO-' + marca }, usuario);
        const r = await R.crear({ programaId: String(g._id), ubicacionId: ubicacion, codigo: 'RONDA-' + marca, periodo: 'PRUEBA',
            fechaApertura: c.dia(inicio), fechaLimiteEnvio: c.dia(plazo) }, usuario, 'ficticio');
        const rid = String(r._id);
        async function procedimiento(tipo = "cuantitativo") {
            const p = await M.ProcedimientoCCE_V2.create({ identidadCCI: { ubicacionId: ubicacion, departamentoId: oid(), equipoId: oid(), analitoId: oid(), versionConfiguracionCCI: 1,
                laboratorio: 'Ficticio', departamento: 'Ficticio', equipo: 'Ficticio', analito: 'Ficticio', numeroSerie: marca, metodoCCI: 'Ficticio', unidadCCI: 'unidad ficticia' },
                familiaId: oid(), version: 1, metodologia: 'Ficticio', matriz: 'Suero ficticio', tipoResultado: tipo,
                unidadMedida: tipo === 'cuantitativo' ? 'unidad ficticia' : null, fechaInicioVigencia: inicio, creadoPor: usuario });
            mapa.set(String(p.identidadCCI.analitoId), p.identidadCCI.toObject()); return p;
        }
        const p1 = await procedimiento(), p2 = await procedimiento("cualitativo");
        const m = await muestras.crear(rid, { codigo: 'FICTICIO-' + marca, matriz: 'Suero ficticio', fechaRecepcion: c.dia(recepcion), procedimientosIds: [String(p1._id), String(p2._id)] }, usuario);
        const mid = String(m._id);
        const cap = p => ({ procedimientoId: String(p._id), fechaProcesamiento: c.dia(proceso), valorReportado: '100.00' });
        const q1 = await S.crear(mid, cap(p1), usuario, 'ficticio'), q1id = String(q1._id);
        const q2 = await S.crear(mid, { procedimientoId:String(p2._id), fechaProcesamiento:c.dia(proceso), resultadoReportado:'Positivo ficticio' }, usuario, 'ficticio'), q2id = String(q2._id);
        const fila = { resultadoId:q1id, unidadMedida:'unidad ficticia', valorAsignado:'99.00', desviacionEstandarPEEC:'2.50', puntajeZProveedor:'-0.40', clasificacionProveedor:'Texto ficticio' };
        const f2 = { resultadoId:q2id, resultadoEsperado:'Positivo ficticio', clasificacionProveedor:'Texto ficticio' };
        const informe = { codigo:'INF-' + marca, fechaRecepcion:c.dia(hoy), confirmar:true, origen:'transcripcion_pdf', referenciaDocumento:'PDF ficticio', filas:[fila] };
        await no(() => I.registrar(rid,informe,usuario),409);
        await E.registrar(rid,{modo:'parcial',resultadoIds:[q1id],fechaEnvio:c.dia(plazo),confirmar:true},usuario);
        await no(() => I.registrar(rid,{...informe,filas:[fila,f2]},usuario),409);
        assert.equal((await S.consultar(q1id)).estado,'enviado');
        await no(() => I.registrar(rid,{...informe,confirmar:false},usuario),400);
        await no(() => I.registrar(rid,{...informe,fechaRecepcion:c.dia(proceso)},usuario),400);
        await no(() => I.registrar(rid,{...informe,fechaRecepcion:c.dia(desplazado(1))},usuario),400);
        await no(() => I.registrar(rid,{...informe,referenciaDocumento:null},usuario),400);
        await no(() => I.registrar(rid,{...informe,filas:[fila,fila]},usuario),400);
        await no(() => I.registrar(rid,{...informe,filas:[{...fila,unidadMedida:'diferente'}]},usuario),400);
        await no(() => I.registrar(rid,{...informe,filas:[{...fila,desviacionEstandarPEEC:'0'}]},usuario),400);
        await no(() => I.registrar(rid,{...informe,filas:[{...fila,valorAsignado:'0.123456789123456789'}]},usuario),400);
        const i1 = await I.registrar(rid,informe,usuario), i1id = String(i1._id);
        assert.equal(i1.version,1); assert.equal(i1.filas[0].valorAsignadoOriginal,'99.00'); assert.equal(i1.filas[0].puntajeZProveedorOriginal,'-0.40');
        const q = await S.consultar(q1id); assert.equal(q.estado,'informe_recibido'); assert.equal(q.valorReportadoOriginal,'100.00');
        assert.equal(q.valorAsignado,99); assert.equal(String(q.informeId),i1id);
        await no(() => I.registrar(rid,informe,usuario),409);
        await no(() => I.registrar(rid,{...informe,codigo:'OTRO'},usuario),409);
        console.log('CORRECTO: informe de resultados enviados, fechas, unidad, datos originales, confirmacion y duplicados');
        await E.registrar(rid,{modo:'completo',fechaEnvio:c.dia(plazo),confirmar:true},usuario);
        const b2 = {...informe,codigo:'INF-CUAL-' + marca,origen:'captura_manual',referenciaDocumento:null,filas:[f2]};
        await no(() => I.registrar(rid,{...b2,filas:[{...f2,valorAsignado:'1'}]},usuario),400);
        const i2 = await I.registrar(rid,b2,usuario);
        assert.equal(i2.filas[0].valorAsignado,null);
        assert.equal((await S.consultar(q2id)).resultadoReportado,'Positivo ficticio');
        const revision = {...informe,motivoCorreccion:'Correccion ficticia',filas:[{...fila,valorAsignado:null,desviacionEstandarPEEC:null,puntajeZProveedor:null}]};
        await no(() => I.corregir(rid,i1id,{...revision,motivoCorreccion:null},usuario),400);
        await no(() => I.corregir(rid,i1id,{...revision,filas:[f2]},usuario),409);
        const i3 = await I.corregir(rid,i1id,revision,usuario);
        assert.equal(i3.version,2); assert.equal(String(i3.anteriorId),i1id); assert.equal(i3.motivoCorreccion,'Correccion ficticia');
        assert.equal((await I.consultar(i1id)).filas[0].valorAsignado,99);
        assert.equal((await S.consultar(q1id)).valorAsignado,null);
        assert.equal((await S.consultar(q1id)).valorReportadoOriginal,'100.00');
        await no(() => I.corregir(rid,i1id,revision,usuario),409);
        const historico = await I.listar(rid,{}); assert.equal(historico.total,3);
        assert.equal(historico.registros[0].filas,undefined);
        // Simular una revision futura sobre nuestro unico fixture, sin ruta de revision aun.
        const revisado = await M.ResultadoCCE_V2.findOne({_id:q1id,creadoPor:usuario});
        revisado.estado='revisado'; revisado.revisadoPor=usuario; revisado.fechaRevision=new Date(); await revisado.save();
        await no(() => I.corregir(rid,String(i3._id),revision,usuario),409);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({usuarioUid:usuario,accion:{$in:['informe_recibido','informe_resultado_recibido','informe_corregido','informe_resultado_corregido']}}),6);
        console.log('CORRECTO: cualitativo, datos ausentes, versiones inmutables, historial, bloqueo de revision y 6 eventos de auditoria');
        const app = require('../serverCCE_V2').crearAppCCE_V2();
        server = await new Promise((resolve, reject) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); s.once('error', reject); });
        const url = 'http://127.0.0.1:' + server.address().port + '/api/cce/v2/informes/ronda/' + rid;
        for (const opt of [{}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }]) {
            const res = await fetch(url, opt); assert.equal(res.status, 401); await res.json();
        }
        for (const [ruta,metodo] of [[url+'/version/'+i1id,'POST'],['http://127.0.0.1:'+server.address().port+'/api/cce/v2/informes/'+i1id,'GET']]) {
            const res = await fetch(ruta,{method:metodo}); assert.equal(res.status,401);
        }
        console.log('CORRECTO: rutas de informes protegidas sin token');
    } finally {
        try {
            if (server) await new Promise((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
            if (permitido) {
                for (const n of ['InformeCCE_V2','ResultadoCCE_V2', 'MuestraCCE_V2', 'RondaCCE_V2', 'ProcedimientoCCE_V2', 'ProgramaCCE_V2', 'ProveedorCCE_V2']) {
                    await M[n].deleteMany({ creadoPor: usuario }); assert.equal(await M[n].countDocuments({ creadoPor: usuario }), 0);
                }
                await M.AuditoriaCCE_V2.deleteMany({ usuarioUid: usuario }); assert.equal(await M.AuditoriaCCE_V2.countDocuments({ usuarioUid: usuario }), 0);
                console.log('LIMPIEZA FICTICIA VERIFICADA.');
            }
        } finally { await db.cerrarDBCCE_V2(); }
    }
    console.log('PRUEBAS DE INFORMES APROBADAS. Sin escribir en CCI.');
}
main().catch(e => { console.error('PRUEBA DE INFORMES NO COMPLETADA:', e.name, 'codigo:', typeof e.code === 'number' ? e.code : 'no disponible'); if (e.name === 'AssertionError' || e.esErrorCCE) console.error(e.message); process.exitCode = 1; });
