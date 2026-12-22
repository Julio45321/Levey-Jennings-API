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
const H = require('../services/seguimientoPEEC_CCE_V2.service');
const oid = () => new mongoose.Types.ObjectId();
const no = (f, status) => assert.rejects(f, e => e.esErrorCCE && e.status === status);
async function main() {
    if (process.argv.slice(2).join(' ') !== '--datos-ficticios') throw new Error('Se requiere --datos-ficticios.');
    const marca = randomUUID(), usuario = 'prueba-cierre-' + marca, ubicacion = String(oid());
    const mapa = new Map();
    const R = crearServicioRondas({ ubicaciones: async () => [{ _id: ubicacion, nombre: 'Laboratorio ficticio', activo: true }] });
    const S = crearServicioResultados({ identidad: async id => { const x = mapa.get(id); if (!x) throw c.error(404, 'No encontrado.'); return { ...x }; } });
    let M, permitido = false, server;
    try {
        cargarEntornoCCE_V2(); const cn = await db.conectarDBCCE_V2(); assert.equal(cn.name, BASE_CCE_V2);
        M = obtenerModelosCompletosCCE_V2(); assert.ok(M.ResultadoCCE_V2.schema.path('observacionesRevisionDocumental'), 'Falta integrar modelo de revision.');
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
        const otra=await R.crear({programaId:String(g._id),ubicacionId:ubicacion,codigo:'OTRA-'+marca,periodo:'PRUEBA',fechaApertura:c.dia(inicio),fechaLimiteEnvio:c.dia(plazo)},usuario,'ficticio');
        const otroId=String(otra._id);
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
        const cierre = {confirmar:true,motivo:'Cierre documental ficticio'};
        await no(()=>H.cerrar(rid,cierre,usuario),409);
        let resumen = await H.resumen(rid);
        assert.equal(resumen.procedimientosPrevistos,2); assert.equal(resumen.estados.pendiente,2); assert.equal(resumen.puedeCerrar,false);
        assert.equal((await H.resultados(rid,{estado:'pendiente',limite:'1'})).total,2);
        assert.equal((await H.resultados(rid,{estado:'pendiente',limite:'1'})).registros.length,1);
        assert.equal((await H.resultados(rid,{estado:'pendiente',limite:'1',pagina:'2'})).registros.length,1);
        await no(()=>H.resultados(rid,{estado:'aprobado'}),400);
        await no(()=>H.resultados(rid,{muestraId:String(oid())}),404);
        const anulada = await muestras.crear(rid,{codigo:'ANULADA-'+marca,matriz:'Suero ficticio',fechaRecepcion:c.dia(recepcion),procedimientosIds:[String(p1._id)]},usuario);
        await muestras.anular(String(anulada._id),{confirmar:true,motivo:'Anulacion ficticia'},usuario);
        assert.equal((await H.resumen(rid)).muestrasAnuladas,1);
        const q1 = await S.crear(mid, cap(p1), usuario, 'ficticio'), q1id = String(q1._id);
        const q2 = await S.crear(mid, { procedimientoId:String(p2._id), fechaProcesamiento:c.dia(proceso), resultadoReportado:'Positivo ficticio' }, usuario, 'ficticio'), q2id = String(q2._id);
        assert.equal((await H.resumen(rid)).estados.capturado,2);
        await no(()=>H.cerrar(rid,cierre,usuario),409);
        await E.registrar(rid,{modo:'completo',fechaEnvio:c.dia(plazo),confirmar:true},usuario);
        assert.equal((await H.resumen(rid)).estados.enviado,2);
        await no(()=>H.cerrar(rid,cierre,usuario),409);
        const fila = { resultadoId:q1id, unidadMedida:'unidad ficticia', valorAsignado:'99.00', desviacionEstandarPEEC:'2.50', puntajeZProveedor:'-0.40', clasificacionProveedor:'Texto ficticio' };
        const f2 = { resultadoId:q2id, resultadoEsperado:'Positivo ficticio', clasificacionProveedor:'Texto ficticio' };
        const informe = { codigo:'INF-' + marca, fechaRecepcion:c.dia(hoy), confirmar:true, origen:'transcripcion_pdf', referenciaDocumento:'PDF ficticio', filas:[fila,f2] };
        await no(()=>H.revisar(rid,q1id,{confirmar:true,informeId:String(oid()),informeVersion:1,observaciones:'Ficticio'},usuario),409);
        const i1=await I.registrar(rid,informe,usuario), i1id=String(i1._id);
        const correccion={...informe,filas:[{...fila,valorAsignado:'98.00'},f2],motivoCorreccion:'Correccion ficticia'};
        const i2=await I.corregir(rid,i1id,correccion,usuario), i2id=String(i2._id);
        resumen=await H.resumen(rid);
        assert.equal(resumen.estados.informe_recibido,2); assert.equal(resumen.totalVersionesInformes,2); assert.equal(resumen.inconsistencias.length,0);
        assert.equal(resumen.resultadosConDatosProveedorNoInformados,2);
        const detalle=await H.resultados(rid,{estado:'informe_recibido',muestraId:mid});
        assert.equal(detalle.total,2); assert.equal(String(detalle.registros[0].informe._id),i2id);
        await no(()=>H.cerrar(rid,cierre,usuario),409);
        console.log('CORRECTO: resumen por estado, filtros, paginacion, muestra anulada e informes vigentes');
        const revision={confirmar:true,informeId:i2id,informeVersion:2,observaciones:'Verificado documento ficticio; criterio no informado por proveedor.'};
        await no(()=>H.revisar(rid,q1id,{...revision,informeId:i1id,informeVersion:1},usuario),409);
        await no(()=>H.revisar(otroId,q1id,revision,usuario),409);
        await no(()=>H.revisar(rid,q1id,{...revision,confirmar:false},usuario),400);
        await no(()=>H.revisar(rid,q1id,{...revision,observaciones:''},usuario),400);
        await no(()=>H.revisar(rid,q1id,{...revision,dictamen:'aprobado'},usuario),400);
        const r1=await H.revisar(rid,q1id,revision,usuario);
        assert.equal(r1.estado,'revisado'); assert.equal(r1.revisadoPor,usuario); assert.equal(r1.valorReportadoOriginal,'100.00');
        assert.equal(r1.valorAsignado,98); assert.equal(r1.clasificacionProveedor,'Texto ficticio');
        await no(()=>H.revisar(rid,q1id,revision,usuario),409);
        await no(()=>I.corregir(rid,i2id,correccion,usuario),409);
        await no(()=>H.cerrar(rid,cierre,usuario),409);
        await H.revisar(rid,q2id,revision,usuario);
        resumen=await H.resumen(rid); assert.equal(resumen.puedeCerrar,true); assert.equal(resumen.estados.revisado,2); assert.equal(resumen.alcance,'documental_no_clinico');
        // Corrupcion simulada exclusivamente en un fixture propio: el cierre debe detectar divergencia.
        const alterado=await M.ResultadoCCE_V2.findOne({_id:q1id,creadoPor:usuario});
        alterado.valorAsignado=97; await alterado.save();
        assert.equal((await H.resumen(rid)).inconsistencias.length,1);
        await no(()=>H.cerrar(rid,cierre,usuario),409);
        alterado.valorAsignado=98; await alterado.save();
        await no(()=>H.cerrar(rid,{...cierre,confirmar:false},usuario),400);
        const cerrada=await H.cerrar(rid,cierre,usuario);
        assert.equal(cerrada.estado,'cerrada'); assert.equal(cerrada.cerradoPor,usuario); assert.equal(cerrada.motivoCierreDocumental,cierre.motivo);
        assert.equal((await H.resumen(rid)).puedeCerrar,false);
        await no(()=>H.cerrar(rid,cierre,usuario),409);
        await no(()=>H.revisar(rid,q2id,revision,usuario),409);
        await no(()=>I.corregir(rid,i2id,correccion,usuario),409);
        await no(()=>R.cambiarPlazo(rid,{fechaLimiteEnvio:c.dia(hoy),motivo:'Ficticio'},usuario),409);
        await no(()=>muestras.crear(rid,{codigo:'NO-'+marca,matriz:'Suero ficticio',fechaRecepcion:c.dia(recepcion),procedimientosIds:[String(p1._id)]},usuario),409);
        console.log('CORRECTO: revision documental, version obsoleta, cierre condicionado y bloqueo de escrituras posteriores');
        const audit=await H.auditoria(rid,{limite:'100'});
        assert.equal(audit.registros.filter(x=>x.accion==='revision_documental').length,2);
        assert.equal(audit.registros.filter(x=>x.accion==='cierre_documental').length,1);
        assert.ok(audit.registros.every(x=>x.usuarioUid===usuario&&!['proveedor','programa','procedimiento'].includes(x.entidad)&&String(x.entidadId)!==otroId));
        assert.equal((await H.auditoria(otroId,{})).total,1);
        assert.equal((await H.auditoria(rid,{entidad:'informe'})).total,2);
        assert.equal((await H.auditoria(rid,{limite:'1',pagina:'2'})).registros.length,1);
        assert.equal(await M.EvaluacionCCE_V2.countDocuments({resultadoId:{$in:[q1id,q2id]}}),0);
        console.log('CORRECTO: historial y auditoria acotados a la ronda; sin dictamen clinico automatico');
        const app = require('../serverCCE_V2').crearAppCCE_V2();
        server = await new Promise((resolve, reject) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); s.once('error', reject); });
        const url = 'http://127.0.0.1:' + server.address().port + '/api/cce/v2/seguimiento/ronda/' + rid;
        for (const [ruta,metodo] of [[url,'GET'],[url+'/resultados','GET'],[url+'/auditoria','GET'],[url+'/resultados/'+q1id+'/revisar','POST'],[url+'/cerrar','POST']]) {
            const res=await fetch(ruta,{method:metodo}); assert.equal(res.status,401); await res.json();
        }
        console.log('CORRECTO: rutas de seguimiento protegidas sin token');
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
    console.log('PRUEBAS DE SEGUIMIENTO APROBADAS. Sin escribir en CCI.');
}
main().catch(e => { console.error('PRUEBA DE SEGUIMIENTO NO COMPLETADA:', e.name, 'codigo:', typeof e.code === 'number' ? e.code : 'no disponible'); if (e.name === 'AssertionError' || e.esErrorCCE) console.error(e.message); process.exitCode = 1; });
