const { verificarServidor, solicitarSeguro } = require('./seguridadRegresionL987');
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { serialize } = mongoose.mongo.BSON;
const base = 'westgard_integracion_test';
const url = 'http://127.0.0.1:3000';
const colecciones = ['mediciones','analisis','parametrocontrols','corridasControl'];
const pruebas = ['Glucosa Prueba Web L975','Glucosa Prueba Web L98','Glucosa Empate L96','Glucosa Diario L98'];
let consultas = 0;

// obtener una firma del contenido bson de cada coleccion
async function captura() {
  const resultado = {};
  for (const nombre of colecciones) {
    const hash = createHash('sha256');
    let total = 0;
    for await (const doc of mongoose.connection.db.collection(nombre).find({}, { promoteValues: false }).sort({ _id: 1 })) {
      hash.update(serialize(doc));
      total++;
    }
    resultado[nombre] = { total, firma: hash.digest('hex') };
  }
  return resultado;
}

// consultar exclusivamente mediante get
async function consultar(ruta, png = false) {
  const r = await solicitarSeguro(url + ruta, { method: 'GET', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(60000) });
  assert.equal(r.status, 200, `${ruta}: http ${r.status}`);
  if (png) {
    assert.match(r.headers.get('content-type') || '', /^image\/png/);
    const b = Buffer.from(await r.arrayBuffer());
    assert.equal(b.subarray(0,8).toString('hex'), '89504e470d0a1a0a');
    consultas++;
    return;
  }
  const d = await r.json();
  consultas++;
  return d;
}

async function ejecutar() {
  await verificarServidor();
  assert.equal(process.env.MODO_PRUEBAS, 'true', 'activa modo pruebas antes de ejecutar');
  await mongoose.connect(process.env.MONGODB_URI, { dbName: base, autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10000 });
  assert.equal(mongoose.connection.name, base);
  console.log('Base de datos:', base);
  const db = mongoose.connection.db;
  const antes = await captura();
  console.log('ESTADO INICIAL'); console.table(antes);
  let fallo;
  const estados = new Set();
  let exclusiones = 0, reemplazos = 0, conservadas = 0, graficasIniciales = 0, graficasSeguimiento = 0;
  try {
    for (let vuelta = 1; vuelta <= 2; vuelta++) {
      for (const prueba of pruebas) {
        const ms = await db.collection('mediciones').find({ prueba }).toArray();
        assert.ok(ms.length, `faltan datos ficticios: ${prueba}`);
        const d = await consultar('/api/control/historial?' + new URLSearchParams({ prueba }));
        assert.deepEqual(d.mediciones.map(m => String(m._id)).sort(), ms.map(m => String(m._id)).sort(), 'historial no coincide con base de pruebas');
        const ids = [...new Set(ms.filter(m => m.corridaId).map(m => String(m.corridaId)))];
        for (const id of ids) {
          const c = await consultar('/api/control/corridas/' + id);
          assert.equal(String(c.corridaId), id);
          assert.equal(c.prueba, prueba);
          assert.equal(c.mediciones.length, c.N);
          estados.add(c.estado);
        }
        for (const id of new Set(ms.filter(m => m.analisisId).map(m => String(m.analisisId)))) {
          const a = await consultar('/api/control/analisis-guardado/' + id);
          assert.equal(String(a.analisis._id), id);
          assert.equal(a.analisis.prueba, prueba);
          assert.equal(a.resumen.totalRegistradas, a.mediciones.length);
          exclusiones += a.mediciones.filter(m => m.estado === 'excluida').length;
          reemplazos += a.mediciones.filter(m => m.reemplazaMedicionId).length;
          conservadas += a.mediciones.filter(m => m.decisionRevision === 'conservar').length;
          if (a.analisis.estado === 'completo') {
            await consultar('/api/control/analisis/' + id + '/grafica', true);
            graficasIniciales++;
          }
        }
        const versiones = new Set(ms.filter(m => m.tipoMedicion === 'seguimiento' && Number.isInteger(m.parametrosUtilizados?.version)).map(m => new URLSearchParams({ prueba, nivelControl: m.nivelControl, lote: m.lote, equipo: m.equipo, version: m.parametrosUtilizados.version }).toString()));
        for (const q of versiones) {
          await consultar('/api/control/grafica?' + q, true);
          graficasSeguimiento++;
        }
        console.log(`Vuelta ${vuelta}: ${prueba} — consultas correctas`);
      }
    }
    for (const estado of ['registrada','evaluacion_parcial','advertencia','rechazada','aceptada']) assert.ok(estados.has(estado), `falta cobertura: ${estado}`);
    assert.ok(exclusiones && reemplazos && conservadas && graficasIniciales && graficasSeguimiento, 'cobertura incompleta');
  } catch (e) { fallo = e; }
  const despues = await captura();
  console.log('ESTADO FINAL'); console.table(despues);
  const comparacion = colecciones.map(nombre => ({ coleccion: nombre, antes: antes[nombre].total, despues: despues[nombre].total, contenidoIdentico: antes[nombre].firma === despues[nombre].firma }));
  console.table(comparacion);
  const sinCambios = comparacion.every(c => c.antes === c.despues && c.contenidoIdentico);
  console.log('RESUMEN FINAL L9.8.6', { consultas, estados: [...estados], exclusiones, reemplazos, conservadas, graficasIniciales, graficasSeguimiento, coleccionesIdenticas: comparacion.filter(c => c.contenidoIdentico && c.antes === c.despues).length, sinCambios, validacionesExitosas: sinCambios && !fallo });
  if (fallo) throw fallo;
  assert.ok(sinCambios, 'se detectaron diferencias en mongodb');
}

ejecutar().catch(e => { console.error('PRUEBA NO SUPERADA:', e.message); process.exitCode = 1; }).finally(async () => { await mongoose.disconnect(); console.log('Conexion con MongoDB cerrada.'); });
