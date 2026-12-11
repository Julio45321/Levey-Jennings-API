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
// simular consultas historicas sin conectar mongodb
const controles = ps => ps.map(p => ({nivelControl:p.nivelControl,loteControl:p.loteControl,cicloEstadisticoId:p.cicloEstadisticoId,claveEstadistica:p.claveEstadistica}));
const anterior = (ps, dia, n) => ({_id:id(n), departamentoId:id(1),analitoId:id(2),equipoId:id(3),versionConfiguracion:1,prueba:'Glucosa',equipo:'Equipo',fechaCorrida:new Date(dia+'T00:00:00Z'),controles:controles(ps),niveles:ps.map(p=>({nombre:p.nivelControl,tipoMedicion:'seguimiento',cantidadMediciones:1})),N:ps.length,numeroNiveles:ps.length,medicionesPorNivel:1,tipoCorrida:'seguimiento',estado:'aceptada',evaluacionWestgard:{estado:'sin_alertas'}});
const vieja = {...parametros[0], ...generarIdentidadEstadistica({esquema:'cci-v2-4',departamentoId:id(1),analitoId:id(2),equipoId:id(3),nivelControl:'Nivel 1',loteControl:'Lote anterior',versionConfiguracion:1,cicloEstadisticoId:id(99)}),lote:'Lote anterior',parametroId:id(98)};
let corridas = [], historicas = [];
function cargar(ps) {
 corridas = [anterior(ps,'2026-11-25',60)];
 historicas = ps.map((p,i)=>({...p,_id:id(70+i),corridaId:id(60),fecha:new Date('2026-11-25T00:00:00Z'),valor:p.media+1,zScore:0.5,tipoMedicion:'seguimiento',estado:'valida',numeroMedicion:1,ordenAnalitico:i+1,parametrosUtilizados:{parametroId:p.parametroId,version:p.version,media:p.media,desviacionEstandar:p.desviacionEstandar}}));
}
function consulta(datos) { const q={sort:()=>q,limit:()=>q,lean:()=>q,session:s=>{assert.equal(s,session);return q;},exec:async()=>[...datos],then:(ok,fail)=>Promise.resolve([...datos]).then(ok,fail)};return q; }
async function main(){
 const m=Medicion.find,c=Corrida.find;
 Medicion.find=f=>consulta(historicas.filter(h=>h.claveEstadistica===f.claveEstadistica && h.nivelControl===f.nivelControl && h.lote===f.lote));
 Corrida.find=f=>consulta(f._id ? corridas.filter(r=>f._id.$in.some(x=>String(x)===r._id)) : corridas);
 let exitosas=0;
 const prueba=(nombre,fn)=>{fn();exitosas++;console.log('CORRECTO: '+nombre);};
 try {
  cargar(parametros);
  let r=await ejecutar();
  prueba('recuperacion de ambos niveles',()=>assert.equal(r.resumenHistorial.medicionesHistoricas,2));
  prueba('evidencia historica con lotes propios',()=>{for(const p of parametros) assert.ok(r.evaluacionParaGuardar.medicionesEvaluadas.some(m=>!m.esCorridaActual&&m.nivelControl===p.nivelControl&&m.lote===p.lote));});
  cargar([vieja,parametros[1]]);
  r=await ejecutar();
  prueba('cambio de ciclo interrumpe nivel 1',()=>assert.ok(r.resumenHistorial.interrupcionesIndividuales.some(i=>i.nivelControl==='Nivel 1')));
  prueba('nivel 2 conserva historial',()=>assert.equal(r.resumenHistorial.medicionesHistoricas,1));
  prueba('no combina historial de ciclo anterior',()=>assert.equal(r.resumenHistorial.medicionesCombinadas,2));
  const mixta={...clasificacion,tipoCorrida:'mixta',totalNivelesSeguimiento:1,totalMedicionesSeguimiento:1,niveles:[{...niveles[0],tipoMedicion:'inicial'},niveles[1]],parametrosPorNivel:[parametros[1]]};
  r=await ejecutar({clasificacion:mixta,medicionesActuales:[{...mediciones[0],tipoMedicion:'inicial'},mediciones[1]]});
  prueba('corrida mixta conserva seguimiento',()=>{assert.equal(r.resumenHistorial.medicionesHistoricas,1);assert.equal(r.evaluacionParaGuardar.parametrosUtilizados.length,1);});
  console.log({totalPruebas:6,pruebasExitosas:exitosas,persistenciaRealizada:false});
 }finally{Medicion.find=m;Corrida.find=c;}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
