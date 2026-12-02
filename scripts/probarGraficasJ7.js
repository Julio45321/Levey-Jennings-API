const { verificarServidor, solicitarSeguro } = require('./seguridadRegresionL987');
require('dotenv').config();
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const fs = require('node:fs');
const path = require('node:path');
const Medicion = require('../models/medicion');
const Corrida = require('../models/corridaControl');
const Analisis = require('../models/analisis');
const base = 'http://127.0.0.1:3000';
const prefijoSeguimiento = process.argv[2];
const prefijoGrubbs = process.argv[3];
const carpeta = path.join(__dirname, 'graficasJ7', String(Date.now()));
async function grafica(url, nombre, tipo, encabezados = {}) {
    const r = await solicitarSeguro(base + url);
    assert.equal(r.status, 200, r.status === 200 ? '' : await r.text());
    assert.match(r.headers.get('content-type'), /^image\/png/);
    assert.equal(r.headers.get('x-tipo-grafica'), tipo);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    for (const [k,v] of Object.entries(encabezados)) assert.equal(r.headers.get(k), String(v), k);
    const b = Buffer.from(await r.arrayBuffer());
    assert.ok(b.length > 24);
    assert.equal(b.subarray(0,8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(b.readUInt32BE(16), 1200);
    assert.equal(b.readUInt32BE(20), 650);
    fs.writeFileSync(path.join(carpeta,nombre+'.png'),b);
}
async function main() {
  await verificarServidor();
    assert.equal(process.env.MODO_PRUEBAS,'true');
    assert.equal(process.env.CONFIRMAR_SERVIDOR_PRUEBAS,'westgard_integracion_test');
    await mongoose.connect(process.env.MONGODB_URI,{dbName:'westgard_integracion_test',autoIndex:false,autoCreate:false});
    assert.equal(mongoose.connection.name,'westgard_integracion_test');
    fs.mkdirSync(carpeta,{recursive:true});
    const resultados=[];
    async function probar(nombre,fn){
        try { await fn(); resultados.push({nombre,estado:'correcto'}); }
        catch(e){
    if (e?.interrupcionHTTP) throw e;
 console.error(nombre,e); resultados.push({nombre,estado:'fallido',error:e.message}); }
    }
    // reutilizar exclusivamente los escenarios ficticios confirmados
    assert.match(prefijoSeguimiento || '', /^J7-SEGUIMIENTO-\d+$/);
    assert.match(prefijoGrubbs || '', /^J7-GRUBBS-\d+$/);
    const prefijo = prefijoSeguimiento;
    for(const i of [2,3,8,9,10,11]) {
        const niveles=i>=10?3:i>=8?2:1;
        for(let l=1;l<=niveles;l++) await probar(`seguimiento-${i}-nivel-${l}`,async()=>{
            const corrida=await Corrida.findOne({prueba:prefijo+'-'+i}).lean();
            assert.ok(corrida,'corrida ficticia no encontrada');
            const ms=await Medicion.find({corridaId:corrida._id,nivelControl:'Nivel '+l}).sort({ordenAnalitico:1}).lean();
            assert.equal(ms.length,2);
            assert.deepEqual(ms.map(m=>m.numeroMedicion),[1,2]);
            const p=ms[0].parametrosUtilizados;
            const fecha=new Date(corrida.fechaCorrida).toISOString().slice(0,10);
            const q=new URLSearchParams({prueba:corrida.prueba,lote:corrida.lote,equipo:corrida.equipo,nivelControl:ms[0].nivelControl,version:String(p.version),fechaDesde:fecha,fechaHasta:fecha});
            await grafica('/api/control/grafica?'+q,`seguimiento-${i}-nivel-${l}`,'seguimiento',{'x-total-mediciones':2,'x-total-corridas-parciales':corrida.evaluacionWestgard.evaluacionCompleta===true?0:1,'x-version-parametros':p.version,'x-parametro-control-id':p.parametroId});
            assert.deepEqual(await Medicion.find({corridaId:corrida._id,nivelControl:'Nivel '+l}).sort({ordenAnalitico:1}).lean(),ms);
            assert.deepEqual(await Corrida.findById(corrida._id).lean(),corrida);
        });
    }
    for(const i of [0,1,2,3,4]) await probar('preliminar-'+i,async()=>{
        const a=await Analisis.findOne({prueba:prefijoGrubbs+'-'+i,nivelControl:'Nivel 1',estado:'completo'}).lean();
        assert.ok(a,'analisis ficticio no encontrado');
        const ms=await Medicion.find({analisisId:a._id}).sort({fecha:1,ordenAnalitico:1,_id:1}).lean();
        assert.equal(ms.length,20);
        assert.equal(String(ms[18].corridaId),String(ms[19].corridaId));
        await grafica('/api/control/analisis/'+a._id+'/grafica','preliminar-'+i,'preliminar');
        assert.deepEqual(await Analisis.findById(a._id).lean(),a);
        assert.deepEqual(await Medicion.find({analisisId:a._id}).sort({fecha:1,ordenAnalitico:1,_id:1}).lean(),ms);
    });
    console.table(resultados);
    const exitosas=resultados.filter(r=>r.estado==='correcto').length;
    console.log({totalPruebas:resultados.length,pruebasExitosas:exitosas,pruebasFallidas:resultados.length-exitosas,carpeta});
    if(exitosas!==resultados.length)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>mongoose.disconnect());
