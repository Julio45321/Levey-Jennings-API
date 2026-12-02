const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const base = 'westgard_integracion_test';
const raiz = path.resolve(__dirname, '..');
const bloques = {
  A: [['probarRegresionGrubbs',33],['probarModeloMedicion',20],['probarModeloCorridaControlC',25]],
  B: [['probarIntegracionWestgardA',10],['pruebaWestgardIntegracionB',10],['pruebaWestgardIntegracionC',12],['pruebaWestgardIntegracionD',12],['pruebaWestgardIntegracionF',16],['probarWestgardJ7',12]],
  C: [['probarGrubbsAutomaticoH9',3],['probarParametrosGrubbsH9',17],['probarRevisionReemplazoH9',16],['probarResolucionEmpateI6',18],['probarGrubbsRegistroCompletoL6',9]],
  D: [['probarRegistroInicialJ7',14],['probarSeguimientoJ7',20],['probarGrubbsRepetidasJ7',8],['probarRegistroCompletoL5',14],['probarGraficasJ6',12],['probarGraficasJ7',17],['probarGraficasRegistroCompletoL7',18],['probarWestgardRegistroCompletoL8',14],['probarEquivalenciaL86',12]],
  E: [['probarConsultaCorridasI8',30],['probarHistorialL986',null]]
};
const plan = Object.entries(bloques).flatMap(([bloque, casos]) => casos.map(([nombre,esperadas]) => ({bloque,nombre,esperadas,estado:'no ejecutado'})));
let prefijoL6;
let prefijoSeguimiento;
let prefijoGrubbs;
let carpeta;
// verificar el servidor real antes de cada script
async function verificarServidor() {
  for (const host of ['127.0.0.1','localhost']) {
    const r = await fetch(`http://${host}:3000/api/sistema/estado`, {signal:AbortSignal.timeout(10000),cache:'no-store',redirect:'error'});
    assert.equal(r.status,200);
    const d = await r.json();
    assert.equal(d.estado,'operativo');
    assert.equal(d.modoPruebas,true);
    assert.equal(d.baseDatos,base);
    assert.equal(d.mongoDBConectado,true);
  }
}
// recuperar los contadores de los formatos de resumen existentes
function contador(s, nombres) {
  for (const n of nombres) {
    const re = new RegExp('(?:^|[\\s│])'+n+'\\s*(?:[:│])\\s*(\\d+)','gim');
    const m = [...s.matchAll(re)];
    if (m.length) return Number(m.at(-1)[1]);
  }
  return null;
}
function evaluar(item,s) {
  if (item.esperadas === null) {
    assert.match(s,/coleccionesIdenticas:\s*4\b/);
    assert.match(s,/sinCambios:\s*true\b/);
    assert.match(s,/validacionesExitosas:\s*true\b/);
    assert.ok(contador(s,['consultas']) >= 214,'cobertura de historial insuficiente');
    return;
  }
  const total = contador(s,['totalPruebas','pruebasPlanificadas','total de pruebas']);
  const exitosas = contador(s,['pruebasExitosas','pruebas exitosas','exitosas']);
  const fallidas = contador(s,['pruebasFallidas','pruebas fallidas','fallidas']);
  const omitidas = contador(s,['pruebasOmitidas']) ?? 0;
  const noEjecutadas = contador(s,['pruebasNoEjecutadas']) ?? 0;
  Object.assign(item,{total,exitosas,fallidas,omitidas,noEjecutadas});
  assert.equal(total,item.esperadas,'total inesperado o resumen no reconocido');
  assert.equal(exitosas,item.esperadas,'pruebas exitosas insuficientes');
  assert.equal(fallidas,0,'fallos o resumen no reconocido');
  assert.equal(omitidas,0,'pruebas omitidas');
  assert.equal(noEjecutadas,0,'pruebas no ejecutadas');
  if (item.nombre === 'probarSeguimientoJ7') {
    prefijoSeguimiento = s.match(/prefijo:\s*['"](J7-SEGUIMIENTO-\d+)['"]/)?.[1];
    assert.ok(prefijoSeguimiento, 'falta prefijo de seguimiento');
  }
  if (item.nombre === 'probarGrubbsRepetidasJ7') {
    prefijoGrubbs = s.match(/prefijo:\s*['"](J7-GRUBBS-\d+)['"]/)?.[1];
    assert.ok(prefijoGrubbs, 'falta prefijo de grubbs');
  }
  if (item.nombre === 'probarGrubbsRegistroCompletoL6') {
    prefijoL6 = s.match(/prefijo:\s*['"](L6-FICTICIO-\d+-[a-f0-9]{8})['"]/)?.[1];
    assert.ok(prefijoL6,'no se recupero el prefijo nuevo de l6');
  }
}
// ejecutar un proceso a la vez y conservar su salida
async function ejecutar(item) {
  const inicio = Date.now();
  const args = [path.join(__dirname,item.nombre+'.js')];
  if (item.nombre === 'probarGraficasJ7') {
    assert.ok(prefijoSeguimiento && prefijoGrubbs, 'faltan escenarios nuevos de j7');
    args.push(prefijoSeguimiento, prefijoGrubbs);
  }
  if (item.nombre === 'probarGraficasRegistroCompletoL7') {
    assert.ok(prefijoL6,'falta el escenario nuevo de l6');
    args.push(prefijoL6);
  }
  const archivo = path.join(carpeta,item.nombre+'.log');
  let salida = '';
  const fd = fs.openSync(archivo,'w');
  try {
    const resultado = await new Promise((resolve,reject) => {
      const hijo = spawn(process.execPath,['--dns-result-order=ipv4first',...args],{cwd:raiz,env:{...process.env,MODO_PRUEBAS:'true',CONFIRMAR_SERVIDOR_PRUEBAS:base},stdio:['ignore','pipe','pipe']});
      for (const canal of [hijo.stdout,hijo.stderr]) {
        canal.setEncoding('utf8');
        canal.on('data',d=>{salida+=d;fs.writeSync(fd,d);process.stdout.write(d);});
      }
      hijo.once('error',reject);
      hijo.once('close',(codigo,senal)=>resolve({codigo,senal}));
    });
    Object.assign(item,resultado);
    assert.equal(resultado.codigo,0,'codigo de salida distinto de cero');
    evaluar(item,salida);
    item.estado='correcto';
  } catch(e) {
    item.estado='fallido';item.error=e.message;
    throw e;
  } finally {fs.closeSync(fd);item.segundos=(Date.now()-inicio)/1000;}
}
async function main() {
  assert.equal(process.env.MODO_PRUEBAS,'true','activa modo pruebas');
  await verificarServidor();
  for (const item of plan) assert.ok(fs.existsSync(path.join(__dirname,item.nombre+'.js')),`falta ${item.nombre}`);
  carpeta=path.join(raiz,'resultadosL987',String(Date.now()));
  fs.mkdirSync(carpeta,{recursive:true});
  const inicio=Date.now();
  try {
    for (const item of plan) {
      await verificarServidor();
      console.log(`\n=== bloque ${item.bloque}: ${item.nombre} ===`);
      await ejecutar(item);
    }
  } catch(e) {console.error('regresion detenida:',e.message);process.exitCode=1;}
  finally {
    const exitosos=plan.filter(x=>x.estado==='correcto').length;
    const resumen={scripts:plan.length,exitosos,fallidos:plan.filter(x=>x.estado==='fallido').length,noEjecutados:plan.filter(x=>x.estado==='no ejecutado').length,porcentaje:100*exitosos/plan.length,segundos:(Date.now()-inicio)/1000,carpeta};
    console.table(plan);console.log('RESUMEN FINAL L9.8.7',resumen);
    fs.writeFileSync(path.join(carpeta,'resumen.json'),JSON.stringify({resumen,plan},null,2));
    if(exitosos!==plan.length)process.exitCode=1;
  }
}
main().catch(e=>{console.error('ejecucion cancelada:',e.message);process.exitCode=1;});
