const { verificarServidor, solicitarSeguro } = require('./seguridadRegresionL987');
require('dotenv').config();
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Medicion = require('../models/medicion');
const Corrida = require('../models/corridaControl');
const Parametro = require('../models/parametroControl');
const { obtenerFechaLaboratorio } = require('../utils/fechasLaboratorio');

async function main() {
  await verificarServidor();
    assert.equal(process.env.MODO_PRUEBAS, 'true');
    assert.equal(process.env.CONFIRMAR_SERVIDOR_PRUEBAS, 'westgard_integracion_test');
    await mongoose.connect(process.env.MONGODB_URI, {dbName:'westgard_integracion_test',autoIndex:false,autoCreate:false});
    assert.equal(mongoose.connection.name,'westgard_integracion_test');
    const fecha = obtenerFechaLaboratorio();
    const anterior = new Date(Date.parse(fecha+'T12:00:00Z')-86400000);
    const prefijo = 'J7-SEGUIMIENTO-'+Date.now();
    const uniformes = [[1],[2],[1,1],[1,1,1],[2,2],[2,2,2]];
    const mixtas = [[2,1],[1,2],[2,1,1],[1,2,1],[1,1,2],[2,2,1],[2,1,2],[1,2,2]];
    const casos = [...uniformes.flatMap(d=>[0,4].map(z=>({d,z,bloqueado:false}))),...mixtas.map(d=>({d,z:0,bloqueado:true}))];
    const resultados = [];
    for(const [i,c] of casos.entries()) {
        const {d,z,bloqueado} = c;
        const identidad = {prueba:prefijo+'-'+i,lote:'LOTE-FICTICIO-J7',equipo:'EQUIPO-FICTICIO-J7'};
        try {
            // crear parametros ficticios exclusivos de la base de pruebas
            const parametros = d.map((_,j)=>({_id:new mongoose.Types.ObjectId(),...identidad,nivelControl:'Nivel '+(j+1),media:100*(j+1),desviacionEstandar:2,version:1,estado:'validado',activo:true,fechaValidacion:anterior,validadoPor:'prueba automatizada',fechaActivacion:anterior,activadoPor:'prueba automatizada',fechaDesactivacion:null,desactivadoPor:null,createdAt:new Date(),updatedAt:new Date()}));
            await Parametro.collection.insertMany(parametros);
            const mediciones = d.flatMap((cantidad,j)=>Array.from({length:cantidad},(_,k)=>({nivelControl:'Nivel '+(j+1),tipoNivel:['bajo','normal','alto'][j],numeroMedicion:k+1,fecha,valor:100*(j+1)+(j===0&&k===0?2*z:0)})));
            const N=mediciones.length;
            const body={...identidad,fechaCorrida:fecha,numeroNiveles:d.length,medicionesPorNivel:bloqueado?null:d[0],N,mediciones};
            const r=await solicitarSeguro('http://127.0.0.1:3000/api/control/registrar-corrida',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
            const datos=await r.json();
            if(bloqueado){
                assert.equal(r.status,409,JSON.stringify(datos));
                assert.equal(datos.codigo,'WESTGARD_DISTRIBUCION_NO_UNIFORME');
                assert.equal(await Corrida.countDocuments(identidad),0);
                assert.equal(await Medicion.countDocuments(identidad),0);
            } else {
                assert.equal(r.status,201,JSON.stringify(datos));
                assert.equal(datos.tipoCorrida,'seguimiento');
                assert.equal(datos.aplicaWestgard,true);
                const corrida=await Corrida.findById(datos.corridaId).lean();
                assert.ok(corrida);
                assert.equal(corrida.N,N);
                const ev=corrida.evaluacionWestgard;
                assert.ok(ev);
                if(z===4){assert.equal(corrida.estado,'rechazada');assert.ok(ev.alertas.some(a=>a.regla==='1-3s'));}
                else {assert.equal(ev.totalRechazos,0);assert.equal(corrida.estado,'evaluacion_parcial');}
                const guardadas=await Medicion.find({corridaId:corrida._id}).sort({ordenAnalitico:1}).lean();
                assert.equal(guardadas.length,N);
                for(const [j,m] of guardadas.entries()){
                    const original=mediciones[j];
                    const p=parametros.find(p=>p.nivelControl===original.nivelControl);
                    assert.equal(m.tipoMedicion,'seguimiento');
                    assert.equal(m.nivelControl,original.nivelControl);
                    assert.equal(m.numeroMedicion,original.numeroMedicion);
                    assert.equal(m.ordenAnalitico,j+1);
                    assert.equal(m.valor,original.valor);
                    assert.equal(String(m.parametrosUtilizados.parametroId),String(p._id));
                    assert.equal(m.parametrosUtilizados.version,1);
                    assert.equal(m.zScore,(m.valor-p.media)/2);
                    assert.ok(ev.medicionesEvaluadas.some(e=>String(e.medicionId)===String(m._id)&&e.esCorridaActual===true));
                }
                const consulta=await solicitarSeguro('http://127.0.0.1:3000/api/control/corridas/'+datos.corridaId);
                assert.equal(consulta.status,200);
                assert.equal((await consulta.json()).mediciones.length,N);
                const duplicada=await solicitarSeguro('http://127.0.0.1:3000/api/control/registrar-corrida',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
                assert.equal(duplicada.status,409);
                assert.equal(await Corrida.countDocuments(identidad),1);
                assert.equal(await Medicion.countDocuments(identidad),N);
            }
            resultados.push({distribucion:d.join('+'),escenario:bloqueado?'bloqueo':z?'rechazo':'parcial',estado:'correcto'});
        }catch(e){
    if (e?.interrupcionHTTP) throw e;
resultados.push({distribucion:d.join('+'),escenario:bloqueado?'bloqueo':z?'rechazo':'parcial',estado:'fallido',error:e.message});console.error(e);}
    }
    console.table(resultados);
    const exitosas=resultados.filter(r=>r.estado==='correcto').length;
    console.log({totalPruebas:casos.length,pruebasExitosas:exitosas,pruebasFallidas:casos.length-exitosas,prefijo});
    if(exitosas!==casos.length)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>mongoose.disconnect());
