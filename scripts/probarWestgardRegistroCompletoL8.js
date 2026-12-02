const { verificarServidor, solicitarSeguro } = require('./seguridadRegresionL987');
require('dotenv').config({quiet:true});
const assert=require('node:assert/strict');
const mongoose=require('mongoose');
const Corrida=require('../models/corridaControl');
const Medicion=require('../models/medicion');
const Parametro=require('../models/parametroControl');
const Analisis=require('../models/analisis');
const {obtenerFechaLaboratorio}=require('../utils/fechasLaboratorio');
const prefijo='L8-FICTICIO-'+Date.now();
const resultados=[];
const fecha=(dias)=>new Date(Date.parse(obtenerFechaLaboratorio()+'T12:00:00Z')+dias*86400000).toISOString().slice(0,10);
async function enviar(b){
 const r=await solicitarSeguro('http://127.0.0.1:3000/api/control/registrar-completo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});
 return {status:r.status,datos:await r.json()};
}
async function caso(nombre,n,c,z,regla,opciones={}){
 try{
  const identidad={prueba:prefijo+'-'+nombre,lote:'LOTE-L8',equipo:'EQUIPO-L8'};
  const activacion=new Date(fecha(opciones.noVigente?-5:-30)+'T12:00:00Z');
  const parametros=Array.from({length:opciones.mixta?1:n},(_,i)=>({_id:new mongoose.Types.ObjectId(),...identidad,nivelControl:'Nivel '+(i+1),media:100*(i+1),desviacionEstandar:2,version:1,estado:'validado',activo:true,fechaValidacion:activacion,validadoPor:'prueba automatizada',fechaActivacion:activacion,activadoPor:'prueba automatizada',fechaDesactivacion:null,desactivadoPor:null,createdAt:new Date(),updatedAt:new Date()}));
  await Parametro.collection.insertMany(parametros);
  const b={...identidad,niveles:Array.from({length:n},(_,i)=>({nombre:'Nivel '+(i+1),tipo:['bajo','normal','alto'][i],mediciones:Array.from({length:20},(_,j)=>({fecha:fecha(-25+Math.floor(j/c)),valor:100*(i+1)+2*z(i,j)}))}))};
  const r=await enviar(b);
  if(opciones.noVigente){
   assert.equal(r.status,409,JSON.stringify(r.datos));
   assert.equal(r.datos.codigo,'PARAMETROS_NO_VIGENTES_EN_FECHA');
   assert.equal(await Corrida.countDocuments(identidad),0);
   assert.equal(await Medicion.countDocuments(identidad),0);
   assert.equal(await Analisis.countDocuments(identidad),0);
  }else{
   assert.equal(r.status,201,JSON.stringify(r.datos));
   const cs=await Corrida.find(identidad).sort({fechaCorrida:1}).lean();
   const ms=await Medicion.find(identidad).sort({fecha:1,ordenAnalitico:1}).lean();
   assert.equal(cs.length,20/c);assert.equal(ms.length,20*n);
   assert.equal(await Analisis.countDocuments(identidad),opciones.mixta?n-1:0);
   const porId=new Map(ms.map(m=>[String(m._id),m]));
   for(const [j,co] of cs.entries()){
    assert.equal(co.fechaCorrida.toISOString().slice(0,10),fecha(-25+j));
    assert.equal(co.tipoCorrida,opciones.mixta?'mixta':'seguimiento');
    const ev=co.evaluacionWestgard;assert.ok(ev);
    const actuales=ms.filter(m=>String(m.corridaId)===String(co._id));
    assert.equal(actuales.length,n*c);
    for(const m of actuales){
     const p=parametros.find(p=>p.nivelControl===m.nivelControl);
     if(!p){assert.equal(m.tipoMedicion,'inicial');continue;}
     assert.equal(m.tipoMedicion,'seguimiento');assert.equal(String(m.parametrosUtilizados.parametroId),String(p._id));
     assert.equal(m.zScore,(m.valor-p.media)/2);
     assert.ok(ev.medicionesEvaluadas.some(e=>String(e.medicionId)===String(m._id)&&e.esCorridaActual===true));
    }
    for(const e of ev.medicionesEvaluadas){const m=porId.get(String(e.medicionId));assert.ok(m);assert.ok(m.fecha<=co.fechaCorrida);assert.equal(e.esCorridaActual,String(m.corridaId)===String(co._id));}
    if(j===0&&opciones.normal)assert.equal(co.estado,'evaluacion_parcial');
    if(opciones.normal)assert.equal(ev.totalRechazos,0);
   }
   if(opciones.normal&&!opciones.mixta){assert.equal(cs.at(-1).estado,'aceptada');assert.equal(cs.at(-1).evaluacionWestgard.evaluacionCompleta,true);}
  // validar la deteccion y evidencia de las reglas westgard
if (regla) {
  const configuraciones = {
    "historica-10x": {
      dia: 9,
      total: 10,
      origen: "historico_por_nivel",
      z: 0.5
    },
    "historica-4-1s": {
      dia: 3,
      total: 4,
      origen: "historico_por_nivel",
      z: 1.5
    },
    "historica-2-2s": {
      dia: 1,
      total: 2,
      origen: "historico_por_nivel",
      z: 2.5
    },
    "combinada-10x": {
      dia: 4,
      total: 10,
      origen: "combinado",
      z: 0.5
    }
  };

  const detectadas = cs.filter(co =>
    co.evaluacionWestgard.alertas.some(
      a => a.regla === regla
    )
  );

  assert.ok(
    detectadas.length,
    `no se detecto ${regla}`
  );

  const primera = detectadas[0];
  const fechaDeteccion = primera.fechaCorrida
    .toISOString()
    .slice(0, 10);

  const configuracion = configuraciones[nombre];

  // comprobar la fecha exacta de la primera deteccion
  assert.equal(
    fechaDeteccion,
    fecha(-25 + (configuracion?.dia ?? 0))
  );

  if (opciones.historica) {
    assert.ok(configuracion);

    const alerta = primera.evaluacionWestgard.alertas.find(
      a =>
        a.regla === regla &&
        a.origen === configuracion.origen
    );

    assert.ok(alerta);
    assert.equal(alerta.tipo, "rechazo");
    assert.equal(primera.estado, "rechazada");

    // recuperar la evidencia historica de la alerta
    const evidencia = alerta.evidencia.mediciones;

    assert.ok(Array.isArray(evidencia));
    assert.equal(evidencia.length, configuracion.total);

    const ids = new Set(
      evidencia.map(e => String(e.medicionId))
    );

    assert.equal(ids.size, configuracion.total);

    const historicas = evidencia.filter(
      e => e.esCorridaActual === false
    );

    const actuales = evidencia.filter(
      e => e.esCorridaActual === true
    );

    assert.equal(actuales.length, n * c);

    assert.equal(
      historicas.length,
      configuracion.total - n * c
    );

    // comprobar la correspondencia con mongodb
    for (const e of evidencia) {
      const m = porId.get(String(e.medicionId));

      assert.ok(m, "medicion de evidencia inexistente");

      assert.equal(
        String(e.corridaId),
        String(m.corridaId)
      );

      assert.equal(e.nivelControl, m.nivelControl);
      assert.equal(e.valor, m.valor);
      assert.equal(e.zScore, m.zScore);
      assert.equal(e.zScore, configuracion.z);

      assert.equal(
        new Date(e.fecha).getTime(),
        m.fecha.getTime()
      );

      assert.equal(
        String(e.parametroId),
        String(m.parametrosUtilizados.parametroId)
      );

      assert.equal(
        e.esCorridaActual,
        String(m.corridaId) === String(primera._id)
      );

      assert.ok(m.fecha <= primera.fechaCorrida);
    }

    // comprobar la continuidad cronologica
    const fechasEsperadas = Array.from(
      { length: configuracion.total },
      (_, i) => fecha(-25 + Math.floor(i / (n * c)))
    );

    const fechasEvidencia = evidencia.map(
      e => new Date(e.fecha).toISOString().slice(0, 10)
    );

    assert.deepEqual(
      fechasEvidencia,
      fechasEsperadas
    );

    // comprobar la participacion de ambos niveles
    if (nombre === "combinada-10x") {
      assert.equal(
        new Set(evidencia.map(e => e.nivelControl)).size,
        2
      );

      assert.equal(
        new Set(evidencia.map(e => String(e.corridaId))).size,
        5
      );
    }

    console.log("Evidencia historica verificada:", {
      caso: nombre,
      regla,
      fechaDeteccion,
      origen: alerta.origen,
      totalMediciones: evidencia.length,
      medicionesHistoricas: historicas.length,
      medicionesActuales: actuales.length
    });
  }

  // comprobar el estado de las alertas individuales
  if (nombre === "rechazo-1-3s") {
    assert.equal(primera.estado, "rechazada");
  }

  if (nombre === "advertencia-1-2s") {
    assert.equal(primera.estado, "advertencia");
  }

  console.log(nombre, "primera alerta", fechaDeteccion);
}
   const repetida=await enviar(b);assert.equal(repetida.status,409);assert.equal(await Corrida.countDocuments(identidad),cs.length);assert.equal(await Medicion.countDocuments(identidad),ms.length);
  }
  resultados.push({nombre,estado:'correcto'});
 }catch(e){
    if (e?.interrupcionHTTP) throw e;
console.error(nombre,e);resultados.push({nombre,estado:'fallido',error:e.message});}
}
async function main(){
  await verificarServidor();
 assert.equal(process.env.MODO_PRUEBAS,'true');assert.equal(process.env.CONFIRMAR_SERVIDOR_PRUEBAS,'westgard_integracion_test');
 await mongoose.connect(process.env.MONGODB_URI,{dbName:'westgard_integracion_test',autoIndex:false,autoCreate:false});assert.equal(mongoose.connection.name,'westgard_integracion_test');
 console.log('Base de datos:',mongoose.connection.name);
 for(const [n,c] of [[1,1],[1,2],[2,1],[2,2],[3,1],[3,2]])await caso(`normal-${n}-${c}`,n,c,()=>0,null,{normal:true});
 await caso('historica-10x',1,1,()=>0.5,'10x',{historica:true});
 await caso('historica-4-1s',1,1,()=>1.5,'4-1s',{historica:true});
 await caso('historica-2-2s',1,1,()=>2.5,'2-2s',{historica:true});
 await caso('combinada-10x',2,1,()=>0.5,'10x',{historica:true});
 await caso('rechazo-1-3s',1,1,(_,j)=>j===0?4:0,'1-3s');
 await caso('advertencia-1-2s',1,1,(_,j)=>j===0?2.5:0,'1-2s');
 await caso('mixta',2,1,(i,j)=>i?(j%2?0.5:-0.5):0,null,{mixta:true,normal:true});
 await caso('parametros-no-vigentes',1,1,()=>0,null,{noVigente:true});
 console.table(resultados);const exitosas=resultados.filter(r=>r.estado==='correcto').length;
 console.log('RESUMEN FINAL L8',{totalPruebas:resultados.length,pruebasExitosas:exitosas,pruebasFallidas:resultados.length-exitosas,prefijo});if(exitosas!==resultados.length)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>mongoose.disconnect());
