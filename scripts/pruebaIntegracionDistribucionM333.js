const assert = require('node:assert/strict');
const { generarIdentidadEstadistica } = require('../utils/identidadEstadisticaCCI_V2');
const Medicion = require('../models/medicion');
const Corrida = require('../models/corridaControl');
const { ejecutarEvaluacionWestgard } = require('../utils/integracionWestgard');
const id=n=>n.toString(16).padStart(24,'0');
const fechaCorrida='2026-11-26';
const session={inTransaction:()=>true};
const parametros=[1,2,3].map(n=>({
  ...generarIdentidadEstadistica({esquema:'cci-v2-4',departamentoId:id(1),analitoId:id(2),equipoId:id(3),
    nivelControl:`Nivel ${n}`,loteControl:`Lote ${n}`,versionConfiguracion:1,cicloEstadisticoId:id(10+n)}),
  prueba:'Glucosa',equipo:'Equipo',lote:`Lote ${n}`,parametroId:id(20+n),version:1,media:100*n,
  desviacionEstandar:2,estado:'validado',activo:true,fechaActivacion:new Date('2026-11-01T12:00:00Z')
}));
function caso(cantidades, iniciales=[]) {
  let orden=0;
  const niveles=cantidades.map((cantidad,i)=>({nombre:parametros[i].nivelControl,cantidadMediciones:cantidad,
    tipoMedicion:iniciales.includes(i)?'inicial':'seguimiento'}));
  const ps=parametros.slice(0,cantidades.length).filter((_,i)=>!iniciales.includes(i));
  const mediciones=cantidades.flatMap((cantidad,i)=>Array.from({length:cantidad},(_,j)=>({
    ...parametros[i],_id:id(40+(++orden)),corridaId:id(50),fecha:new Date(fechaCorrida+'T12:00:00Z'),
    valor:parametros[i].media,tipoMedicion:niveles[i].tipoMedicion,estado:'valida',numeroMedicion:j+1,ordenAnalitico:orden
  })));
  const clasificacion={clasificacionCompleta:true,identidadPorNivel:true,aplicaWestgard:true,tipoCorrida:iniciales.length?'mixta':'seguimiento',
    totalNivelesSeguimiento:ps.length,totalMedicionesSeguimiento:mediciones.filter(m=>m.tipoMedicion==='seguimiento').length,niveles,parametrosPorNivel:ps};
  return {corridaId:id(50),fechaCorrida,clasificacion,medicionesActuales:mediciones,session};
}
let consultas=0,total=0,exitos=0;
const consulta=()=>{consultas++;const q={sort:()=>q,limit:()=>q,lean:()=>q,session:s=>{assert.equal(s,session);return q;},exec:async()=>[],then:(ok,fail)=>Promise.resolve([]).then(ok,fail)};return q;};
async function prueba(nombre,fn){total++;try{await fn();exitos++;console.log('CORRECTO:',nombre);}catch(e){console.error('ERROR:',nombre,e.message);process.exitCode=1;}}
async function main(){
  const m=Medicion.find,c=Corrida.find;Medicion.find=consulta;Corrida.find=consulta;
  try{
    for(const [cantidades,iniciales] of [[[2,1],[]],[[1,2],[]],[[2,1,2],[]],[[2,1,1],[1]],[[1,2],[1]],[[2,1,2],[0]]]){
      await prueba('integracion '+cantidades.join('+')+' iniciales '+iniciales.join(','),async()=>{
        const entrada=caso(cantidades,iniciales),r=await ejecutarEvaluacionWestgard(entrada);
        assert.equal(r.aplicaWestgard,true);
        const evidencia=r.evaluacionParaGuardar.medicionesEvaluadas;
        const esperadas=entrada.medicionesActuales.filter(m=>m.tipoMedicion==='seguimiento');
        assert.equal(evidencia.length,esperadas.length);
        assert.deepEqual(evidencia.map(m=>String(m.medicionId)).sort(),esperadas.map(m=>String(m._id)).sort());
        assert.equal(new Set(evidencia.map(m=>String(m.medicionId))).size,evidencia.length);
        assert.equal(r.evaluacionParaGuardar.parametrosUtilizados.length,entrada.clasificacion.totalNivelesSeguimiento);
      });
    }
    await prueba('rechazo cantidad declarada alterada antes de consultas',async()=>{
      const entrada=caso([2,1]);entrada.clasificacion.niveles[0].cantidadMediciones=1;
      const antes=consultas;await assert.rejects(()=>ejecutarEvaluacionWestgard(entrada),/cantidades de seguimiento/);
      assert.equal(consultas,antes);
    });
    await prueba('requiere transaccion activa',async()=>{
      const entrada=caso([2,1]);entrada.session=null;
      await assert.rejects(()=>ejecutarEvaluacionWestgard(entrada),/transaccion activa/);
    });
  }finally{Medicion.find=m;Corrida.find=c;console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:total-exitos,persistenciaRealizada:false});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
