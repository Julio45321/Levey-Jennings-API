const assert = require('node:assert/strict');
const {validarDatosDiana,registrarParametrosDiana,obtenerParametrosDiana} = require('../services/parametrosDiana.service');
const base = {nivelControl:'Nivel 1',minimo:90,media:100,maximo:110,fechaCaducidad:'2099-12-31'};
async function main(){
    let exitosas=0, fallidas=0;
    async function probar(nombre,fn){try{await fn();exitosas++;console.log('CORRECTO:',nombre);}catch(e){fallidas++;console.error('ERROR:',nombre,e.message);}}
    await probar('datos validos',()=>assert.equal(validarDatosDiana(base).media,100));
    for(const cambios of [{minimo:'90'},{media:null},{maximo:Infinity},{minimo:110},{media:111},{nivelControl:'Nivel 4'},{fechaCaducidad:'2026-02-30'},{fechaCaducidad:'2026-2-01'},{activo:true},{version:2},{creadoPor:'otro'}]) await probar('rechazar '+JSON.stringify(cambios),()=>assert.throws(()=>validarDatosDiana({...base,...cambios}),{status:400}));
    for(const campo of Object.keys(base)) await probar('campo obligatorio '+campo,()=>{const datos={...base};delete datos[campo];assert.throws(()=>validarDatosDiana(datos),{status:400});});
    await probar('limites asimetricos',()=>assert.equal(validarDatosDiana({...base,media:91}).media,91));
    await probar('fecha bisiesta',()=>assert.equal(validarDatosDiana({...base,fechaCaducidad:'2028-02-29'}).fechaCaducidad.toISOString(),'2028-02-29T00:00:00.000Z'));
    await probar('registro sin conexion rechazado',()=>assert.rejects(registrarParametrosDiana({}),{status:503}));
    await probar('consulta sin conexion rechazada',()=>assert.rejects(obtenerParametrosDiana({}),{status:503}));
    console.log({totalPruebas:exitosas+fallidas,pruebasExitosas:exitosas,pruebasFallidas:fallidas,conexionMongoDB:0});process.exitCode=fallidas?1:0;
}
main().catch(e=>{console.error(e);process.exitCode=1;});
