require('dotenv').config();
const assert=require('node:assert/strict');
const mongoose=require('mongoose');
const {randomBytes}=require('node:crypto');
const {validarEntornoCCI_V2}=require('../config/entornoCCI_V2');
const Ubicacion=require('../models/ubicacion');
const Departamento=require('../models/departamento');
const Equipo=require('../models/equipo');
const Analito=require('../models/analito');
const Reactivo=require('../models/reactivo');
const Jornada=require('../models/registroDiario');
const Ciclo=require('../models/cicloEstadistico');
const Evento=require('../models/eventoMaterial');
const Diana=require('../models/parametroDiana');
const Corrida=require('../models/corridaControl');
const Medicion=require('../models/medicion');
const Analisis=require('../models/analisis');
const Parametro=require('../models/parametroControl');
const fechas=require('../utils/fechasLaboratorio');
const original=fechas.obtenerFechaLaboratorio;
const hoy=original();
let fecha=hoy;
fechas.obtenerFechaLaboratorio=f=>f===undefined?fecha:original(f);
const {abrirRegistroDiario,cerrarRegistroDiario}=require('../services/registrosDiarios.service');
const {registrarCapturaTransaccional:capturar}=require('../services/capturaRegistroDiario.service');
const ids=Object.fromEntries(['ubicacion','departamento','equipo','analito','reactivo'].map(k=>[k,new mongoose.Types.ObjectId()]));
const marca=randomBytes(6).toString('hex').toUpperCase();
const uid='prueba-m36-'+marca;
const filtro={departamentoId:ids.departamento,analitoId:ids.analito,equipoId:ids.equipo};
const niveles=['Nivel 1','Nivel 2','Nivel 3'];
const cantidad=[2,1,2];
const caducidad=new Date(Date.now()+365*86400000).toISOString().slice(0,10);
const ref={referencia:'REF-PRUEBA',fechaCaducidad:caducidad};
const materiales=niveles.map((nivelControl,i)=>({
  control:{...ref,lote:'CONTROL-'+(i+1),nivelControl,minimo:(i+1)*90,media:(i+1)*100,maximo:(i+1)*110},
  calibrador:{...ref,lote:'CAL-'+(i+1),valorAsignado:(i+1)*100},
  reactivo:{...ref,lote:'REACT-'+(i+1)}
}));

const errSeguro=e=>String(e.message).replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[uri oculta]');
let limpiar=false,total=0,exitos=0,fallos=0,jornada,ps;
const corridasVerificadas=new Map();
const reglasVistas=new Set();
async function prueba(nombre,fn){
  total++;
  try{await fn();exitos++;console.log('CORRECTO:',nombre);}
  catch(e){fallos++;console.error('ERROR:',nombre,e.name,errSeguro(e));throw e;}
}
async function abrir(d){
  fecha=new Date(Date.parse(hoy+'T12:00:00Z')+(d-20)*86400000).toISOString().slice(0,10);
  jornada=await abrirRegistroDiario(String(ids.departamento),uid);
  assert.equal(jornada.totalRegistrados,0);
}
function solicitud(valores){
  return {
    registroDiarioId:String(jornada._id),analitoId:String(ids.analito),
    controles:niveles.flatMap((nivelControl,i)=>valores[i]===null?[]:[{nivelControl,loteControl:materiales[i].control.lote,cantidadMediciones:valores[i].length}]),
    materialesPorNivel:structuredClone(materiales.filter((_,i)=>valores[i]!==null)),
    mediciones:niveles.flatMap((nivelControl,i)=>(valores[i]??[]).map((valor,j)=>({nivelControl,numeroMedicion:j+1,valor})))
  };
}
const iniciales=i=>{const d=[-1,0,1,0,1,-1,0,1,-1,0][i%10];return [[99+d,101+d],[200+d],[299+d,301+d]];};
const valoresZ=zs=>zs.map((vs,i)=>vs===null?null:vs.map(z=>ps[i].media+z*ps[i].desviacionEstandar));
const ordenados=vs=>[...vs].sort();
const unicos=vs=>[...new Set(vs)];
function regla(c,nombre,origen){
  const a=c.evaluacionWestgard.alertas.find(a=>a.regla===nombre&&(!origen||a.origen===origen));
  assert.ok(a,'alerta faltante: '+nombre+' '+(origen??''));
  return a;
}
function ventana(c,nombre,longitud){
  const a=regla(c,nombre,'combinado');
  const ms=a.evidencia.mediciones;
  assert.ok(Array.isArray(ms));
  assert.equal(ms.length,longitud);
  assert.equal(new Set(ms.map(m=>String(m.medicionId))).size,longitud);
  assert.ok(ms.some(m=>m.esCorridaActual===true&&String(m.corridaId)===String(c._id)));
}
async function estado(){
  const r={};
  for(const m of [Ciclo,Evento,Diana,Corrida,Medicion,Analisis,Parametro])r[m.modelName]=await m.find(filtro).sort({_id:1}).lean();
  r.jornadas=await Jornada.find({departamentoId:ids.departamento}).sort({_id:1}).lean();
  return r;
}
async function captura(valores,tipo,zEsperados){
  const r=await capturar({datos:solicitud(valores),uid});
  assert.equal(r.tipoCorrida,tipo);
  const c=await Corrida.findById(r.corridaId).lean();
  assert.ok(c);assert.equal(c.tipoCorrida,tipo);
  const seleccionados=niveles.filter((_,i)=>valores[i]!==null);
  const n=valores.reduce((s,v)=>s+(v?.length??0),0);
  assert.equal(c.N,n);
  const ms=await Medicion.find({...filtro,corridaId:c._id}).lean();
  assert.equal(ms.length,n);
  const w=c.evaluacionWestgard;
  assert.equal(c.evaluacionWestgardInicial??null,null);
  if(tipo==='inicial'){
    assert.equal(w?.fechaEvaluacion??null,null);
    assert.equal(w?.alertas?.length??0,0);
    assert.equal(w?.medicionesEvaluadas?.length??0,0);
    for(const m of ms){
      assert.equal(m.tipoMedicion,'inicial');
      assert.equal(m.zScore??null,null);
      assert.equal(m.parametrosUtilizados??null,null);
    }
  } else {
    assert.ok(w.fechaEvaluacion);
    assert.deepEqual(ordenados(w.parametrosUtilizados.map(p=>p.nivelControl)),seleccionados);
    const evidencia=w.medicionesEvaluadas;
    assert.deepEqual(ordenados(evidencia.filter(m=>m.esCorridaActual).map(m=>String(m.medicionId))),ordenados(ms.map(m=>String(m._id))));
    assert.equal(new Set(evidencia.map(m=>String(m.medicionId))).size,evidencia.length);
    const docs=await Medicion.find({...filtro,_id:{$in:evidencia.map(m=>m.medicionId)}}).lean();
    assert.equal(docs.length,evidencia.length);
    const porId=new Map(docs.map(m=>[String(m._id),m]));
    for(const e of evidencia){
      const m=porId.get(String(e.medicionId));assert.ok(m);
      const i=niveles.indexOf(m.nivelControl);const p=ps[i];
      assert.ok(seleccionados.includes(m.nivelControl));
      assert.equal(m.tipoMedicion,'seguimiento');
      assert.equal(String(m.cicloEstadisticoId),String(p.cicloEstadisticoId));
      assert.equal(String(m.parametrosUtilizados.parametroId),String(p._id));
      assert.equal(String(e.parametroId),String(p._id));
      assert.equal(String(e.corridaId),String(m.corridaId));
      assert.equal(e.esCorridaActual,String(m.corridaId)===String(c._id));
      assert.equal(e.valor,m.valor);
      assert.ok(Math.abs(e.zScore-m.zScore)<1e-6);
      if(e.esCorridaActual)assert.ok(Math.abs(m.zScore-zEsperados[i][m.numeroMedicion-1])<1e-6);
    }
    assert.equal(w.totalAlertas,w.alertas.length);
    assert.equal(w.totalRechazos,w.alertas.filter(a=>a.tipo==='rechazo').length);
    assert.equal(w.totalAdvertencias,w.alertas.filter(a=>a.tipo==='advertencia').length);
    assert.deepEqual(ordenados(w.reglasDetectadas),ordenados(unicos(w.alertas.map(a=>a.regla))));
    for(const a of w.alertas){
      assert.ok(w.reglasConfiguradas.includes(a.regla));
      reglasVistas.add(a.regla);
      if(Array.isArray(a.evidencia.mediciones)){
        const es=a.evidencia.mediciones.filter(e=>e.medicionId);
        for(const e of es){
          const m=porId.get(String(e.medicionId));assert.ok(m);
          assert.equal(String(e.corridaId),String(m.corridaId));
          assert.equal(e.valor,m.valor);
        }
      }
    }
    assert.equal(c.estado,{rechazo:'rechazada',advertencia:'advertencia',evaluacion_parcial:'evaluacion_parcial',sin_alertas:'aceptada'}[w.estado]);
  }
  await cerrarRegistroDiario(String(jornada._id),uid);
  corridasVerificadas.set(String(c._id),c);
  return c;
}
async function seguimiento(d,zs){
  await abrir(d);return captura(valoresZ(zs),'seguimiento',zs);
}
async function main(){
  assert.equal(process.argv.slice(2).join(' '),'--confirmar-m36','Se requiere confirmacion explicita.');
  const base=validarEntornoCCI_V2();assert.equal(base,'cci_v2_integracion_test');assert.ok(process.env.MONGODB_URI_CCI_V2);
  try{
    await mongoose.connect(process.env.MONGODB_URI_CCI_V2,{dbName:base,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000});
    assert.equal(mongoose.connection.name,base);limpiar=true;
    console.log('Identificador de prueba:',marca);
    await prueba('catalogos ficticios y tres niveles independientes',async()=>{
      await Ubicacion.create({_id:ids.ubicacion,nombre:'Prueba M36 '+marca,creadoPor:uid});
      await Departamento.create({_id:ids.departamento,ubicacionId:ids.ubicacion,nombre:'Quimica M36 '+marca,codigo:'M36-'+marca,creadoPor:uid});
      await Equipo.create({_id:ids.equipo,departamentoId:ids.departamento,nombre:'Analizador ficticio',codigo:'E-'+marca,numeroSerie:marca,modelo:'Prueba',marca:'Ficticia',ubicacion:'Pruebas',creadoPor:uid});
      await Analito.create({_id:ids.analito,departamentoId:ids.departamento,equipoId:ids.equipo,nombre:'Glucosa ficticia M36',codigo:'A-'+marca,unidadMedida:'mg/dL',nivelesControl:niveles.map((nivelControl,i)=>({nivelControl,tipoNivel:['bajo','normal','alto'][i]})),medicionesPorNivel:2,versionConfiguracion:1,creadoPor:uid});
      await Reactivo.create({_id:ids.reactivo,analitoId:ids.analito,nombre:'Reactivo ficticio',codigoReactivo:'R-'+marca,fechaCaducidad:new Date(caducidad+'T12:00:00Z'),activo:true,fechaActivacion:new Date(),creadoPor:uid});
    });

    await prueba('veinte dias iniciales sin aplicar westgard',async()=>{
      for(let i=0;i<20;i++){
        await abrir(i);await captura(iniciales(i),'inicial');
        if(i%5===4)console.log('  dias iniciales:',i+1,'/ 20');
      }
      assert.equal(await Medicion.countDocuments(filtro),100);
    });
    await prueba('parametros automaticos fijos de 40, 20 y 40 mediciones',async()=>{
      ps=await Parametro.find({...filtro,activo:true}).sort({nivelControl:1}).lean();
      assert.equal(ps.length,3);
      for(let i=0;i<3;i++){
        const p=ps[i];
        const a=await Analisis.findById(p.analisisOrigenId).lean();
        assert.equal(a.estado,'completo');
        assert.equal(a.medicionesRequeridas,20*cantidad[i]);
        assert.equal(a.totalMedicionesValidas,20*cantidad[i]);
        assert.equal(p.media,a.media);
        assert.equal(p.desviacionEstandar,a.desviacionEstandar);
        assert.ok(p.desviacionEstandar>0);
        assert.equal(p.media,100*(i+1));
      }
    });
    const fijos=await Parametro.find(filtro).sort({_id:1}).lean();
    const inicial=await Medicion.find({...filtro,tipoMedicion:'inicial'}).sort({_id:1}).lean();
    await prueba('evaluacion parcial sin historial suficiente no inventa alertas',async()=>{
      const c=await seguimiento(20,[[0,0],[0],[0,0]]);
      assert.equal(c.estado,'evaluacion_parcial');
      assert.equal(c.evaluacionWestgard.evaluacionCompleta,false);
      assert.equal(c.evaluacionWestgard.totalAlertas,0);
      assert.ok(c.evaluacionWestgard.reglasPendientes.includes('12x'));
    });
    await prueba('reglas 1-2s, 2de3-2s y r-4s persisten en corrida 2+1+2',async()=>{
      const c=await seguimiento(21,[[2.4,2.6],[0],[-2.4,0]]);
      regla(c,'1-2s');regla(c,'2de3-2s');regla(c,'R-4s');
      assert.ok(!c.evaluacionWestgard.reglasDetectadas.includes('1-3s'));
      assert.equal(c.estado,'rechazada');
    });
    await prueba('advertencia 1-2s sin rechazo en nivel unico',async()=>{
      const c=await seguimiento(22,[null,[2.5],null]);
      assert.equal(c.estado,'advertencia');
      assert.deepEqual(c.evaluacionWestgard.reglasDetectadas,['1-2s']);
      assert.equal(c.evaluacionWestgard.totalRechazos,0);
    });
    await prueba('regla 1-3s y prioridad de rechazo sobre advertencia',async()=>{
      const c=await seguimiento(23,[[3.5,0],null,null]);
      regla(c,'1-3s');regla(c,'1-2s');
      assert.equal(c.estado,'rechazada');
    });
    await prueba('regla 2-2s en corrida de dos niveles con 2+1 mediciones',async()=>{
      const c=await seguimiento(24,[[2.5,2.5],[0],null]);
      regla(c,'2-2s','intracorrida');
      assert.equal(c.estado,'rechazada');
    });
    await prueba('4-1s y 10x con historias combinadas de puntos reales',async()=>{
      let c;
      for(let d=25;d<=29;d++)c=await seguimiento(d,[[1.5,1.5],[1.5],null]);
      ventana(c,'4-1s',4);ventana(c,'10x',10);
      assert.equal(c.estado,'rechazada');
    });
    await prueba('cambio de seleccion de niveles no arrastra ventana combinada anterior',async()=>{
      const c=await seguimiento(30,[[-1.5,-1.5],[-1.5],[-1.5,-1.5]]);
      assert.ok(!c.evaluacionWestgard.alertas.some(a=>a.regla==='12x'&&a.origen==='combinado'));
      assert.ok(c.evaluacionWestgard.reglasPendientes.includes('12x'));
    });
    await prueba('3-1s y 12x con nuevas ventanas combinadas',async()=>{
      let c;
      for(let d=31;d<=33;d++)c=await seguimiento(d,[[-1.5,-1.5],[-1.5],[-1.5,-1.5]]);
      ventana(c,'3-1s',3);ventana(c,'12x',12);
      assert.equal(c.estado,'rechazada');
    });
    await prueba('corrida aceptada cuando las evaluaciones completas no detectan alertas',async()=>{
      let c;
      for(let d=34;d<=38;d++){
        c=await seguimiento(d,[[0,0],null,null]);
        assert.equal(c.evaluacionWestgard.totalAlertas,0);
        if(c.estado==='aceptada')break;
      }
      assert.equal(c.estado,'aceptada');
      assert.equal(c.evaluacionWestgard.evaluacionCompleta,true);
      assert.equal(c.evaluacionWestgard.estado,'sin_alertas');
    });
    await prueba('cantidad incompatible bloqueada sin escrituras de seguimiento',async()=>{
      await abrir(39);
      const antes=await estado();
      await assert.rejects(()=>capturar({datos:solicitud(valoresZ([[0],[0],[0,0]])),uid}),e=>e.status===409&&/cantidad/i.test(e.message));
      assert.deepEqual(await estado(),antes);
    });
    await prueba('captura repetida bloqueada sin duplicar corrida ni evidencias',async()=>{
      const zs=[[0,0],[0],[0,0]];
      await captura(valoresZ(zs),'seguimiento',zs);
      const antes=await estado();
      await assert.rejects(()=>capturar({datos:solicitud(valoresZ(zs)),uid}),{status:409});
      assert.deepEqual(await estado(),antes);
    });
    await prueba('nueve reglas verificadas en persistencia y proteccion del historial',async()=>{
      assert.deepEqual(ordenados(reglasVistas),ordenados(['1-2s','1-3s','2-2s','2de3-2s','R-4s','4-1s','10x','3-1s','12x']));
      const guardadas=await Corrida.find(filtro).lean();
      assert.equal(guardadas.length,corridasVerificadas.size);
      for(const c of guardadas)assert.deepEqual(c,corridasVerificadas.get(String(c._id)));
      assert.deepEqual(await Parametro.find(filtro).sort({_id:1}).lean(),fijos);
      assert.deepEqual(await Medicion.find({...filtro,tipoMedicion:'inicial'}).sort({_id:1}).lean(),inicial);
    });
  }finally{
    try{if(limpiar&&mongoose.connection.name===base){
      for(const m of [Evento,Medicion,Corrida,Analisis,Parametro,Diana,Ciclo])await m.collection.deleteMany(filtro);
      await Jornada.deleteMany({departamentoId:ids.departamento,creadoPor:uid});
      await Reactivo.deleteOne({_id:ids.reactivo,creadoPor:uid});
      await Analito.deleteOne({_id:ids.analito,creadoPor:uid});
      await Equipo.deleteOne({_id:ids.equipo,creadoPor:uid});
      await Departamento.deleteOne({_id:ids.departamento,creadoPor:uid});
      await Ubicacion.deleteOne({_id:ids.ubicacion,creadoPor:uid});
      for(const m of [Evento,Medicion,Corrida,Analisis,Parametro,Diana,Ciclo])assert.equal(await m.countDocuments(filtro),0);
      assert.equal(await Jornada.countDocuments({departamentoId:ids.departamento}),0);
      console.log('Limpieza de datos propios completada');
    }}finally{
      fechas.obtenerFechaLaboratorio=original;await mongoose.disconnect();
      console.log('Conexion cerrada:',mongoose.connection.readyState===0);
      console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:fallos});
    }
  }
}
main().catch(e=>{console.error('Prueba detenida:',e.name,e.code??'',errSeguro(e));process.exitCode=1;});
