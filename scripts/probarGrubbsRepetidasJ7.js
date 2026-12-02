const { verificarServidor, solicitarSeguro } = require('./seguridadRegresionL987');
require('dotenv').config();
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Medicion = require('../models/medicion');
const Corrida = require('../models/corridaControl');
const Analisis = require('../models/analisis');
const { obtenerFechaLaboratorio } = require('../utils/fechasLaboratorio');

async function main() {
  await verificarServidor();
    assert.equal(process.env.MODO_PRUEBAS, 'true');
    assert.equal(process.env.CONFIRMAR_SERVIDOR_PRUEBAS, 'westgard_integracion_test');
    await mongoose.connect(process.env.MONGODB_URI, {dbName:'westgard_integracion_test',autoIndex:false,autoCreate:false});
    assert.equal(mongoose.connection.name,'westgard_integracion_test');
    const fecha = obtenerFechaLaboratorio();
    const prefijo = 'J7-GRUBBS-' + Date.now();
    const casos = [
        {d:[2],modo:'normal'}, {d:[2,2],modo:'normal'}, {d:[2,2,2],modo:'normal'},
        {d:[2,1],modo:'normal'}, {d:[2,2,1],modo:'normal'},
        {d:[2],modo:'atipico'}, {d:[2],modo:'empate'}, {d:[2],modo:'exceso'}
    ];
    const resultados = [];
    for (const [i,c] of casos.entries()) {
        const identidad = {prueba:prefijo+'-'+i,lote:'LOTE-FICTICIO-J7',equipo:'EQUIPO-FICTICIO-J7'};
        const tipos = ['bajo','normal','alto'];
        const valor = (nivel,j) => 100*(nivel+1)+(j%2===0?-1:1);
        try {
            // preparar historial ficticio directamente en la base aislada
            const dias = c.modo==='exceso'?19:Math.max(...c.d.map(n=>20-n));
            const previas = c.d.map(n=>c.modo==='exceso'?19:20-n);
            for(let k=0;k<dias;k++) {
                const f = new Date(fecha+'T12:00:00.000Z');
                f.setUTCDate(f.getUTCDate()-dias+k);
                const niveles = c.d.flatMap((n,l)=>{
                    const restantes = previas[l]-k;
                    return restantes>0?[{nombre:'Nivel '+(l+1),tipo:tipos[l],tipoMedicion:'inicial',cantidadMediciones:1}]:[];
                });
                if(!niveles.length) continue;
                const corrida = await Corrida.create({...identidad,fechaCorrida:f,tipoCorrida:'inicial',estado:'registrada',numeroNiveles:niveles.length,medicionesPorNivel:1,N:niveles.length,niveles});
                await Medicion.insertMany(niveles.map((n,j)=>({...identidad,corridaId:corrida._id,nivelControl:n.nombre,tipoMedicion:'inicial',estado:'valida',fecha:f,numeroMedicion:1,ordenAnalitico:j+1,valor:c.modo==='empate'?100:valor(Number(n.nombre.slice(-1))-1,k)})));
            }
            const mediciones = c.d.flatMap((n,l)=>Array.from({length:n},(_,j)=>({nivelControl:'Nivel '+(l+1),tipoNivel:tipos[l],numeroMedicion:j+1,fecha,valor:c.modo==='atipico'&&j===1?150:c.modo==='empate'?(j===0?50:150):valor(l,j)})));
            const N=mediciones.length;
            const body={...identidad,fechaCorrida:fecha,numeroNiveles:c.d.length,medicionesPorNivel:c.d.every(n=>n===c.d[0])?c.d[0]:null,N,mediciones};
            const antes=await Medicion.countDocuments(identidad);
            const r=await solicitarSeguro('http://127.0.0.1:3000/api/control/registrar-corrida',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
            const datos=await r.json();
            if(c.modo==='exceso') {
                assert.equal(r.status,409,JSON.stringify(datos));
                assert.equal(datos.codigo,'CONJUNTO_GRUBBS_COMPLETO');
                assert.equal(await Medicion.countDocuments(identidad),antes);
                assert.equal(await Analisis.countDocuments(identidad),0);
                assert.equal(await Corrida.countDocuments({...identidad,fechaCorrida:new Date(fecha+'T12:00:00.000Z')}),0);
            } else {
                assert.equal(r.status,201,JSON.stringify(datos));
                assert.equal(await Medicion.countDocuments(identidad),antes+N);
                assert.equal(await Analisis.countDocuments(identidad),c.d.length);
                for(let l=0;l<c.d.length;l++) {
                    const nivelControl='Nivel '+(l+1);
                    const progreso=datos.progresoGrubbsPorNivel.find(p=>p.nivelControl===nivelControl);
                    assert.equal(progreso.medicionesAcumuladas,20);
                    assert.equal(progreso.analisisAutomatico.creado,true);
                    const a=await Analisis.findById(progreso.analisisAutomatico.analisisId).lean();
                    assert.ok(a);
                    assert.equal(a.nivelControl,nivelControl);
                    assert.equal(a.totalMediciones,20);
                    assert.equal(a.mediciones.length,20);
                    assert.equal(a.estado,c.modo==='atipico'?'pendiente_revision':c.modo==='empate'?'requiere_revision_empate':'completo');
                    assert.equal(a.totalMedicionesValidas,c.modo==='atipico'?19:c.modo==='empate'?0:20);
                    const vinculadas=await Medicion.find({analisisId:a._id}).sort({fecha:1,ordenAnalitico:1,_id:1}).lean();
                    assert.equal(vinculadas.length,20);
                    assert.deepEqual(a.mediciones.map(m=>m.valor),vinculadas.map(m=>m.valor));
                    assert.equal(vinculadas.filter(m=>m.estado==='pendiente_revision').length,c.modo==='atipico'?1:0);
                    if(c.modo==='atipico') assert.equal(vinculadas.find(m=>m.estado==='pendiente_revision').valor,150);
                    if(c.modo==='normal') assert.ok(Number.isFinite(a.media)&&a.desviacionEstandar>0);
                }
            }
            resultados.push({distribucion:c.d.join('+'),modo:c.modo,estado:'correcto'});
        } catch(e) {
    if (e?.interrupcionHTTP) throw e;
console.error(e);resultados.push({distribucion:c.d.join('+'),modo:c.modo,estado:'fallido',error:e.message});}
    }
    console.table(resultados);
    const exitosas=resultados.filter(r=>r.estado==='correcto').length;
    console.log({totalPruebas:resultados.length,pruebasExitosas:exitosas,pruebasFallidas:resultados.length-exitosas,prefijo});
    if(exitosas!==resultados.length) process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>mongoose.disconnect());
