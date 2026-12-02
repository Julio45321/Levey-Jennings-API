const assert = require('node:assert/strict');
const base = 'westgard_integracion_test';
const origen = 'http://127.0.0.1:3000';
let autorizado = false;
let interrupcion = null;

// verificar el servidor antes de preparar escenarios
async function verificarServidor() {
  autorizado = false;
  assert.equal(process.env.MODO_PRUEBAS, 'true');
  assert.equal(process.env.CONFIRMAR_SERVIDOR_PRUEBAS, base);
  const r = await fetch(origen + '/api/sistema/estado', {
    signal: AbortSignal.timeout(10000), redirect: 'error', cache: 'no-store'
  });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.estado, 'operativo');
  assert.equal(d.modoPruebas, true);
  assert.equal(d.baseDatos, base);
  assert.equal(d.mongoDBConectado, true);
  autorizado = true;
  console.log('Servidor de pruebas verificado:', base);
}

// consumir la respuesta completa dentro del tiempo autorizado
async function solicitarSeguro(direccion, opciones = {}) {
  if (interrupcion) throw interrupcion;
  assert.ok(autorizado, 'servidor no verificado');
  const url = new URL(direccion);
  assert.equal(url.origin, origen);
  assert.ok(url.pathname.startsWith('/api/control/'));
  assert.ok(!url.username && !url.password);
  const metodo = (opciones.method || 'GET').toUpperCase();
  const escritura = !['GET', 'HEAD'].includes(metodo);
  const inicio = Date.now();
  console.log('HTTP inicio:', metodo, url.pathname);
  try {
    const r = await fetch(url, {...opciones, redirect: 'error', cache: 'no-store',
      signal: AbortSignal.timeout(escritura ? 120000 : 60000)});
    const cuerpo = await r.arrayBuffer();
    // detectar respuestas json incompletas antes de continuar
    if ((r.headers.get('content-type') || '').includes('application/json')) {
      JSON.parse(Buffer.from(cuerpo).toString('utf8'));
    }
    console.log('HTTP fin:', metodo, url.pathname, '|', r.status, '|', Date.now()-inicio, 'ms');
    if (r.status >= 500) throw new Error('HTTP ' + r.status);
    return new Response([204,205,304].includes(r.status) ? null : cuerpo, {status:r.status,statusText:r.statusText,headers:r.headers});
  } catch (error) {
    interrupcion = new Error('Solicitud interrumpida: ' + metodo + ' ' + url.pathname, {cause:error});
    interrupcion.interrupcionHTTP = true;
    console.error(interrupcion.message, '|', Date.now()-inicio, 'ms', '|', error.message, error.cause?.code || error.cause?.message || '');
    if (escritura) console.error('Resultado de escritura incierto: consultar persistencia antes de repetir.');
    throw interrupcion;
  }
}
module.exports = { verificarServidor, solicitarSeguro };
