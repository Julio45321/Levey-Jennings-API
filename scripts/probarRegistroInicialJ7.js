const { verificarServidor, solicitarSeguro } = require('./seguridadRegresionL987');
require('dotenv').config();
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Medicion = require('../models/medicion');
const Corrida = require('../models/corridaControl');
const { obtenerFechaLaboratorio } = require('../utils/fechasLaboratorio');

async function main() {
  await verificarServidor();
    assert.equal(process.env.MODO_PRUEBAS, 'true');
    assert.equal(process.env.CONFIRMAR_SERVIDOR_PRUEBAS, 'westgard_integracion_test');
    await mongoose.connect(process.env.MONGODB_URI, { dbName: 'westgard_integracion_test', autoIndex: false, autoCreate: false });
    assert.equal(mongoose.connection.name, 'westgard_integracion_test');
    const fecha = obtenerFechaLaboratorio();
    const prefijo = 'J7-INICIAL-' + Date.now();
    const distribuciones = [[1],[2],[1,1],[2,1],[1,2],[1,1,1],[2,2],[2,1,1],[1,2,1],[1,1,2],[2,2,1],[2,1,2],[1,2,2],[2,2,2]];
    const resultados = [];
    for (const [i, d] of distribuciones.entries()) {
        const prueba = prefijo + '-' + i;
        const identidad = { prueba, lote: 'LOTE-FICTICIO-J7', equipo: 'EQUIPO-FICTICIO-J7' };
        const mediciones = d.flatMap((cantidad, nivel) => Array.from({length:cantidad}, (_, j) => ({nivelControl: 'Nivel ' + (nivel+1), tipoNivel: ['bajo','normal','alto'][nivel], numeroMedicion:j+1, fecha, valor:100*(nivel+1)+j})));
        const N = mediciones.length;
        const uniforme = d.every(x => x === d[0]);
        const body = {...identidad, fechaCorrida:fecha, numeroNiveles:d.length, medicionesPorNivel:uniforme?d[0]:null, N, mediciones};
        try {
            const r = await solicitarSeguro('http://127.0.0.1:3000/api/control/registrar-corrida', {method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
            const datos = await r.json();
            assert.equal(r.status,201,JSON.stringify(datos));
            assert.equal(datos.totalMedicionesGuardadas,N);
            assert.equal(datos.tipoCorrida,'inicial');
            assert.equal(datos.aplicaWestgard,false);
            const corrida = await Corrida.findById(datos.corridaId).lean();
            assert.ok(corrida,'corrida no encontrada en base de pruebas');
            assert.equal(corrida.N,N);
            assert.equal(corrida.medicionesPorNivel,body.medicionesPorNivel);
            const guardadas = await Medicion.find({corridaId:corrida._id}).sort({ordenAnalitico:1}).lean();
            assert.equal(guardadas.length,N);
            for (const [j,m] of guardadas.entries()) {
                assert.equal(m.ordenAnalitico,j+1);
                assert.equal(m.numeroMedicion,mediciones[j].numeroMedicion);
                assert.equal(m.nivelControl,mediciones[j].nivelControl);
                assert.equal(m.valor,mediciones[j].valor);
                assert.equal(m.tipoMedicion,'inicial');
            }
            for (const [j,cantidad] of d.entries()) {
                const nombre = 'Nivel '+(j+1);
                assert.equal(corrida.niveles.find(n=>n.nombre===nombre)?.cantidadMediciones,cantidad);
                assert.equal(datos.progresoGrubbsPorNivel.find(n=>n.nivelControl===nombre)?.medicionesAcumuladas,cantidad);
            }
            const consulta = await solicitarSeguro('http://127.0.0.1:3000/api/control/corridas/'+datos.corridaId);
            assert.equal(consulta.status,200);
            assert.equal((await consulta.json()).mediciones.length,N);
            const duplicada = await solicitarSeguro('http://127.0.0.1:3000/api/control/registrar-corrida',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
            assert.equal(duplicada.status,409);
            assert.equal(await Corrida.countDocuments(identidad),1);
            assert.equal(await Medicion.countDocuments(identidad),N);
            resultados.push({distribucion:d.join('+'),N,estado:'correcto'});
        } catch(e) {
    if (e?.interrupcionHTTP) throw e;

            resultados.push({distribucion:d.join('+'),N,estado:'fallido',error:e.message});
            console.error(e);
        }
    }
    console.table(resultados);
    const exitosas = resultados.filter(r=>r.estado==='correcto').length;
    console.log({totalPruebas:resultados.length,pruebasExitosas:exitosas,pruebasFallidas:resultados.length-exitosas,prefijo});
    if(exitosas!==resultados.length) process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>mongoose.disconnect());
