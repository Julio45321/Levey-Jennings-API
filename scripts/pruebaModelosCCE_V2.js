'use strict';
// Pruebas de esquema exclusivamente en memoria. No cargar .env ni abrir MongoDB.
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const esquemas = require('../models/cceV2/esquemas');
const { obtenerModelosCCE_V2 } = require('../models/cceV2');
const oid = () => new mongoose.Types.ObjectId();
const d = dia => new Date(Date.UTC(2026, 11, dia));
const uid = 'usuario-ficticio';
async function main() {
    assert.equal(mongoose.connection.readyState, 0);
    assert.throws(() => obtenerModelosCCE_V2());
    const cn = mongoose.createConnection();
    try {
        const modelos = Object.fromEntries(Object.entries(esquemas).map(([nombre, esquema]) => {
            assert.equal(esquema.options.strict, 'throw');
            assert.equal(esquema.options.autoCreate, false);
            assert.equal(esquema.options.autoIndex, false);
            assert.match(esquema.options.collection, /^cce_v2_/);
            assert.ok(esquema.indexes().length > 0);
            return [nombre, cn.model(nombre, esquema)];
        }));
        assert.equal(new Set(Object.values(modelos).map(m => m.collection.name)).size, 7);
        const { ProcedimientoCCE_V2: P, ProveedorCCE_V2: V, ProgramaCCE_V2: G, RondaCCE_V2: R,
            MuestraCCE_V2: M, ResultadoCCE_V2: S, AuditoriaCCE_V2: A } = modelos;
        async function valido(modelo, datos) {
            const doc = new modelo(datos);
            await doc.validate();
            return doc;
        }
        async function invalido(modelo, datos, campo) {
            await assert.rejects(new modelo(datos).validate(), err => !!err.errors?.[campo], 'Debia rechazar: ' + campo);
        }
        const identidad = {
            ubicacionId: oid(), departamentoId: oid(), equipoId: oid(), analitoId: oid(),
            versionConfiguracionCCI: 1, laboratorio: 'Laboratorio ficticio', departamento: 'Quimica',
            equipo: 'Equipo ficticio', analito: 'Glucosa', numeroSerie: 'FICTICIO', metodoCCI: 'Metodo ficticio',
            unidadCCI: 'mg/dL'
        };
        const p = { identidadCCI: identidad, familiaId: oid(), version: 1, metodologia: 'Metodo ficticio',
            matriz: 'Suero', tipoResultado: 'cuantitativo', unidadMedida: 'mg/dL', fechaInicioVigencia: d(1), creadoPor: uid };
        const procedimiento = await valido(P, p);
        await invalido(P, { ...p, unidadMedida: null }, 'unidadMedida');
        await invalido(P, { ...p, identidadCCI: { ...identidad, equipoId: undefined } }, 'identidadCCI.equipoId');
        await invalido(P, { ...p, version: 2 }, 'versionAnteriorId');
        await invalido(P, { ...p, activo: false }, 'fechaFinVigencia');
        await valido(P, { ...p, version: 2, versionAnteriorId: procedimiento._id, fechaInicioVigencia: d(2) });
        console.log('CORRECTO: procedimiento versionado, identidad CCI y vigencia');
        const v = await valido(V, { nombre: 'Proveedor ficticio', codigo: 'PRUEBA', creadoPor: uid });
        await invalido(V, { nombre: 'Proveedor ficticio', creadoPor: uid }, 'codigo');
        assert.throws(() => new V({ campoDesconocido: 'no permitido' }));
        const g = await valido(G, { proveedorId: v._id, codigo: 'QUIM', nombre: 'Quimica', creadoPor: uid });
        await invalido(G, { nombre: 'Quimica', codigo: 'QUIM', creadoPor: uid }, 'proveedorId');
        console.log('CORRECTO: proveedor y programa PEEC');
        const r = { programaId: g._id, ubicacionId: identidad.ubicacionId, codigo: '01', periodo: '2026',
            nombreProveedor: v.nombre, nombrePrograma: g.nombre, nombreLaboratorio: identidad.laboratorio,
            fechaApertura: d(2), fechaLimiteEnvio: d(20), creadoPor: uid };
        const ronda = await valido(R, r);
        await invalido(R, { ...r, fechaLimiteEnvio: d(1) }, 'fechaLimiteEnvio');
        await invalido(R, { ...r, estado: 'cerrada' }, 'fechaCierre');
        const m = await valido(M, { rondaId: ronda._id, codigo: 'M-01', matriz: 'Suero', fechaRecepcion: d(3), creadoPor: uid });
        await invalido(M, { rondaId: ronda._id, matriz: 'Suero', fechaRecepcion: d(3), creadoPor: uid }, 'codigo');
        console.log('CORRECTO: rondas, muestras y fechas');
        const s = { muestraId: m._id, procedimientoId: procedimiento._id, familiaProcedimientoId: p.familiaId,
            procedimientoVersion: 1, tipoResultado: 'cuantitativo', unidadMedida: 'mg/dL', fechaProcesamiento: d(4),
            valorReportado: 100, creadoPor: uid };
        await valido(S, s); // La captura no requiere informe.
        await valido(S, { ...s, valorReportado: 0 });
        await invalido(S, { ...s, valorReportado: null }, 'valorReportado');
        await invalido(S, { ...s, valorAsignado: 102 }, 'valorAsignado');
        await invalido(S, { ...s, estado: 'enviado' }, 'fechaEnvio');
        await invalido(S, { ...s, estado: 'enviado', fechaEnvio: d(3) }, 'fechaEnvio');
        const enviado = { ...s, estado: 'enviado', fechaEnvio: d(5) };
        await valido(S, enviado);
        const informe = { ...enviado, estado: 'informe_recibido', fechaRecepcionInforme: d(10), valorAsignado: 102, desviacionEstandarPEEC: 2 };
        await valido(S, informe);
        await invalido(S, { ...informe, desviacionEstandarPEEC: 0 }, 'desviacionEstandarPEEC');
        await invalido(S, { ...informe, fechaRecepcionInforme: d(4) }, 'fechaRecepcionInforme');
        await invalido(S, { ...informe, estado: 'revisado' }, 'revisadoPor');
        await valido(S, { ...informe, estado: 'revisado', revisadoPor: uid, fechaRevision: d(11) });
        console.log('CORRECTO: captura cuantitativa, envio, informe y revision');
        const cualitativo = { ...s, tipoResultado: 'cualitativo', unidadMedida: null, valorReportado: null, resultadoReportado: 'Negativo' };
        await valido(S, cualitativo);
        await invalido(S, { ...cualitativo, valorReportado: 1 }, 'valorReportado');
        await invalido(S, { ...cualitativo, resultadoReportado: null }, 'resultadoReportado');
        console.log('CORRECTO: separacion de resultados cualitativos y cuantitativos');
        await valido(A, { entidad: 'resultado', entidadId: oid(), accion: 'captura', usuarioUid: uid, detalle: 'Prueba ficticia' });
        await invalido(A, { entidad: 'resultado', entidadId: oid(), accion: 'captura', detalle: 'Prueba ficticia' }, 'usuarioUid');
        assert.equal(cn.readyState, 0);
        assert.equal(mongoose.connection.readyState, 0);
        assert.equal(Object.keys(mongoose.connection.models).length, 0);
        console.log('CORRECTO: auditoria, indices declarados y modelos independientes');
        console.log('PRUEBAS DE MODELOS APROBADAS. Sin conexion ni escrituras en MongoDB.');
    } finally {
        await cn.destroy();
    }
}
main().catch(err => { console.error('PRUEBA FALLIDA:', err.message); process.exitCode = 1; });
