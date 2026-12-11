const assert = require('node:assert/strict');
const { generarIdentidadEstadistica } = require('../utils/identidadEstadisticaCCI_V2');
const Medicion = require('../models/medicion');
const Corrida = require('../models/corridaControl');
const { ejecutarEvaluacionWestgard } = require('../utils/integracionWestgard');
const id = n => n.toString(16).padStart(24, '0');
const fechaCorrida = '2026-11-26';
const session = { inTransaction: () => true };
const parametros = [1, 2].map(n => ({ ...generarIdentidadEstadistica({ esquema:'cci-v2-4', departamentoId:id(1), analitoId:id(2), equipoId:id(3), nivelControl:`Nivel ${n}`, loteControl:`Lote ${n}`, versionConfiguracion:1, cicloEstadisticoId:id(10+n) }), prueba:'Glucosa', equipo:'Equipo', lote:`Lote ${n}`, parametroId:id(20+n), version:1, media:100*n, desviacionEstandar:2, estado:'validado', activo:true, fechaActivacion:new Date('2026-11-01T12:00:00Z') }));
const niveles = parametros.map(p => ({ nombre:p.nivelControl, tipoMedicion:'seguimiento', cantidadMediciones:1 }));
const clasificacion = { clasificacionCompleta:true, identidadPorNivel:true, aplicaWestgard:true, tipoCorrida:'seguimiento', totalNivelesSeguimiento:2, totalMedicionesSeguimiento:2, niveles, parametrosPorNivel:parametros };
const mediciones = parametros.map((p,i) => ({ ...p, _id:id(40+i), corridaId:id(50), fecha:new Date(fechaCorrida+'T12:00:00Z'), valor:p.media, tipoMedicion:'seguimiento', estado:'valida', numeroMedicion:1, ordenAnalitico:i+1 }));
const ejecutar = (cambios={}) => ejecutarEvaluacionWestgard({ corridaId:id(50), fechaCorrida, clasificacion, medicionesActuales:mediciones, session, ...cambios });
let consultas = 0;
const consulta = () => { consultas++; const q = { sort:()=>q, limit:()=>q, lean:()=>q, session:s=>{assert.equal(s,session);return q;}, exec:async()=>[], then:(ok,fail)=>Promise.resolve([]).then(ok,fail) }; return q; };
async function main() {
 const m = Medicion.find, c = Corrida.find;
 Medicion.find = consulta; Corrida.find = consulta;
 let exitosas=0;
 try {
  await assert.rejects(ejecutar({session:null}), /transaccion activa/); exitosas++;
  assert.equal(consultas,0); exitosas++;
  await assert.rejects(ejecutar({medicionesActuales:[mediciones[0],{...mediciones[1],lote:'Lote 1'}]}), /lote/); exitosas++;
  const r = await ejecutar(); assert.equal(r.aplicaWestgard,true); assert.equal(r.evaluacionParaGuardar.parametrosUtilizados[1].lote,'Lote 2'); exitosas++;
  assert.equal(r.evaluacionParaGuardar.medicionesEvaluadas.length,2); exitosas++;
  assert.equal(r.resumenHistorial.medicionesHistoricas,0); exitosas++;
  console.log({totalPruebas:6,pruebasExitosas:exitosas,persistenciaRealizada:false});
 } finally { Medicion.find=m; Corrida.find=c; }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
