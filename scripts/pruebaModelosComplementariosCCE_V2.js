'use strict';
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const base = require('../models/cceV2/esquemas');
const extra = require('../models/cceV2/esquemasComplementarios');
const { obtenerModelosCompletosCCE_V2 } = require('../models/cceV2/registroCompleto');
const oid = () => new mongoose.Types.ObjectId();
const d = dia => new Date(Date.UTC(2026, 11, dia));
const creadoPor = 'usuario-ficticio';
async function main() {
    assert.throws(() => obtenerModelosCompletosCCE_V2());
    const cn = mongoose.createConnection();
    try {
        const modelos = Object.fromEntries(Object.entries({ ...base, ...extra }).map(([nombre, esquema]) => {
            assert.equal(esquema.options.strict, 'throw');
            assert.equal(esquema.options.autoCreate, false);
            assert.equal(esquema.options.autoIndex, false);
            assert.match(esquema.options.collection, /^cce_v2_/);
            return [nombre, cn.model(nombre, esquema)];
        }));
        assert.equal(Object.keys(modelos).length, 11);
        assert.equal(new Set(Object.values(modelos).map(m => m.collection.name)).size, 11);
        const { InformeCCE_V2: I, EvaluacionCCE_V2: E, EstrategiaCCE_V2: P, AccionCorrectivaCCE_V2: A } = modelos;
        const ok = async (M, data) => { const doc = new M(data); await doc.validate(); return doc; };
        const no = async (M, data, campo) => assert.rejects(new M(data).validate(), err => !!err.errors?.[campo], 'Debia rechazar: ' + campo);
        const resultadoId = oid(), procedimientoId = oid();
        const i = { rondaId: oid(), codigo: 'FI-01', version: 1, fechaRecepcion: d(10), resultadosIds: [resultadoId], filas: [{ resultadoId, tipoResultado: 'cuantitativo', unidadMedida: 'mg/dL', valorAsignado: 100 }], origen: 'captura_manual', creadoPor };
        const inf = await ok(I, i);
        await no(I, { ...i, resultadosIds: [resultadoId, resultadoId] }, 'resultadosIds');
        await no(I, { ...i, filas: [{ ...i.filas[0], resultadoId: oid() }] }, 'filas');
        await no(I, { ...i, version: 2 }, 'anteriorId');
        await no(I, { ...i, origen: 'transcripcion_pdf' }, 'referenciaDocumento');
        await ok(I, { ...i, version: 2, anteriorId: inf._id, origen: 'transcripcion_pdf', referenciaDocumento: 'Documento ficticio' });
        console.log('CORRECTO: informes versionados y referencia de evidencia');
        const {fixture,metadatos}=require('./fixtures/evaluacionCCE_V2');
        const {crearDocumentoEvaluacionCCE}=require('../utils/instantaneaEvaluacionCCE_V2');
        const e=crearDocumentoEvaluacionCCE(fixture(),metadatos());
        const ev=await ok(E,e);
        await no(E,{...e,metricas:{...e.metricas,sigmaMetrico:999}},'evidenciaJSON');
        const omitida=crearDocumentoEvaluacionCCE(fixture({positivoCCI:false}),metadatos());
        await ok(E,omitida);
        await no(E,{...omitida,metricas:e.metricas},'evidenciaJSON');
        console.log('CORRECTO: trazabilidad CCI, PEEC, ETa y evaluaciones versionadas no evaluables');
        const p = { procedimientoId: ev.procedimientoId, version: 1, evaluacionesIds: [ev._id], numeroMediciones: 2,
            reglasPropuestas: ['1-3s'], metodoSeleccion: 'revision_tecnica', referencia: 'FICTICIA', justificacion: 'Prueba', creadoPor };
        await ok(P, p);
        await no(P, { ...p, reglasPropuestas: [] }, 'reglasPropuestas');
        await no(P, { ...p, estado: 'autorizada' }, 'autorizadoPor');
        const p2 = { ...p, estado: 'autorizada', autorizadoPor: 'revisor-ficticio', fechaAutorizacion: d(11) };
        await ok(P, p2);
        await no(P, { ...p2, estado: 'sustituida', fechaSustitucion: d(10) }, 'fechaSustitucion');
        console.log('CORRECTO: estrategia propuesta, autorizacion y sustitucion');
        const a = { procedimientoId, resultadoId, motivo: 'Prueba ficticia', responsableUid: creadoPor, fechaApertura: d(11), creadoPor };
        await ok(A, a);
        await no(A, { ...a, estado: 'cerrada' }, 'estado');
        await no(A, { ...a, eficacia: 'eficaz' }, 'eficacia');
        await ok(A, { ...a, estado: 'cerrada', investigacion: 'Ficticia', causa: 'Ficticia', accion: 'Ficticia',
            eficacia: 'eficaz', evidenciaEficacia: 'Ficticia', verificadoPor: 'revisor-ficticio',
            fechaVerificacion: d(12), cerradoPor: 'revisor-ficticio', fechaCierre: d(13) });
        console.log('CORRECTO: acciones correctivas, evidencia y cierre');
        assert.equal(cn.readyState, 0);
        assert.equal(mongoose.connection.readyState, 0);
        assert.equal(Object.keys(mongoose.connection.models).length, 0);
        console.log('CORRECTO: 11 modelos independientes. No se conecto a MongoDB.');
        console.log('PRUEBAS COMPLEMENTARIAS APROBADAS.');
    } finally { await cn.destroy(); }
}
main().catch(err => { console.error('PRUEBA FALLIDA:', err.message); process.exitCode = 1; });
