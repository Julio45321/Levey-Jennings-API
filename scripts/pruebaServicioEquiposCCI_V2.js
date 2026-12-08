const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const servicio = require('../services/equipos.service');
const Equipo = require('../models/equipo');
const Departamento = require('../models/departamento');
const id = '507f1f77bcf86cd799439011';
const datos = { departamentoId: id, nombre: 'Analizador', codigo: 'EQ-01', numeroSerie: 'SN-01', modelo: 'M1', marca: 'Marca', ubicacion: 'Area 1' };
const cambios = [];
let exitosas = 0, fallidas = 0;
function simular(obj, clave, valor) {
    const descriptor = Object.getOwnPropertyDescriptor(obj, clave);
    Object.defineProperty(obj, clave, { configurable: true, writable: true, value: valor });
    cambios.push(() => descriptor ? Object.defineProperty(obj, clave, descriptor) : delete obj[clave]);
}
async function prueba(nombre, fn) {
    try { await fn(); exitosas++; console.log('Correcto:', nombre); }
    catch (e) { fallidas++; console.error('Fallido:', nombre, e.message); }
}
const rechazo = (fn, status) => assert.rejects(fn, e => e.status === status);
async function main() {
    // simular consultas sin abrir ninguna conexion
    assert.equal(mongoose.connection.readyState, 0);
    const entorno = { CCI_V2_ENABLED:'true', MODO_PRUEBAS:'true', ENTORNO_DEMO:'false', HOST:'127.0.0.1', FIREBASE_DEMO_ENABLED:'true', DEMO_AUTH_ENABLED:'false' };
    const anterior = Object.fromEntries([...Object.keys(entorno), 'RENDER'].map(k => [k, process.env[k]]));
    try {
        Object.assign(process.env, entorno); delete process.env.RENDER;
        await prueba('sin conexion rechaza consulta', () => rechazo(() => servicio.listarEquipos(), 503));
        simular(mongoose.connection, 'readyState', 1);
        simular(mongoose.connection, 'name', 'cci_v2_integracion_test');
        let departamento = { activo: true }, equipo = { _id:id, departamentoId:id, activo:true }, filtro, escritura, errorCrear;
        simular(Departamento, 'findById', () => ({ select: () => ({ lean: async () => departamento }) }));
        simular(Equipo, 'create', async d => { if(errorCrear) throw errorCrear; escritura=d; return d; });
        simular(Equipo, 'find', f => { filtro=f; return { sort: () => ({ lean: async () => [equipo] }) }; });
        simular(Equipo, 'findById', () => ({ lean: async () => equipo }));
        simular(Equipo, 'findByIdAndUpdate', async (i,u,o) => { escritura={i,u,o}; return equipo; });
        simular(Equipo, 'findOneAndUpdate', async (f,u,o) => { escritura={f,u,o}; return equipo; });
        await prueba('registro y responsable', async () => { await servicio.registrarEquipo(datos,' uid '); assert.equal(escritura.creadoPor,'uid'); assert.equal(escritura.activo,true); });
        await prueba('uid obligatorio', () => rechazo(() => servicio.registrarEquipo(datos,''),401));
        await prueba('campos de auditoria protegidos', () => rechazo(() => servicio.registrarEquipo({...datos,creadoPor:'otro'},'uid'),400));
        await prueba('campo obligatorio ausente', () => rechazo(() => servicio.registrarEquipo({...datos,nombre:''},'uid'),400));
        await prueba('tipo invalido', () => rechazo(() => servicio.registrarEquipo({...datos,modelo:123},'uid'),400));
        await prueba('departamento id invalido', () => rechazo(() => servicio.registrarEquipo({...datos,departamentoId:'x'},'uid'),400));
        await prueba('departamento inexistente', async () => { departamento=null; await rechazo(() => servicio.registrarEquipo(datos,'uid'),404); });
        await prueba('departamento inactivo', async () => { departamento={activo:false}; await rechazo(() => servicio.registrarEquipo(datos,'uid'),409); departamento={activo:true}; });
        await prueba('duplicado simulado', async () => { errorCrear={code:11000}; try { await rechazo(() => servicio.registrarEquipo(datos,'uid'),409); } finally { errorCrear=null; } });
        await prueba('listado activos', async () => { await servicio.listarEquipos(); assert.deepEqual(filtro,{activo:true}); });
        await prueba('listado todos por departamento', async () => { await servicio.listarEquipos({departamentoId:id,incluirInactivos:true}); assert.deepEqual(filtro,{departamentoId:id}); });
        await prueba('filtro booleano estricto', () => rechazo(() => servicio.listarEquipos({incluirInactivos:'true'}),400));
        await prueba('consulta por id', async () => assert.equal(await servicio.consultarEquipo(id),equipo));
        await prueba('consulta id invalido', () => rechazo(() => servicio.consultarEquipo('x'),400));
        await prueba('actualizacion y auditoria', async () => { await servicio.actualizarEquipo(id,{nombre:' Nuevo '},'uid'); assert.deepEqual(escritura.u.$set,{nombre:'Nuevo',actualizadoPor:'uid'}); assert.equal(escritura.o.runValidators,true); });
        await prueba('reasignacion a departamento inactivo', async () => { departamento={activo:false}; await rechazo(() => servicio.actualizarEquipo(id,{departamentoId:id},'uid'),409); departamento={activo:true}; });
        await prueba('desactivacion', async () => { await servicio.cambiarEstadoEquipo(id,false,'uid'); assert.equal(escritura.u.$set.activo,false); });
        await prueba('activacion', async () => { await servicio.cambiarEstadoEquipo(id,true,'uid'); assert.equal(escritura.u.$set.activo,true); });
        await prueba('estado invalido', () => rechazo(() => servicio.cambiarEstadoEquipo(id,'true','uid'),400));
        await prueba('equipo inexistente', async () => { equipo=null; await rechazo(() => servicio.consultarEquipo(id),404); });
    } finally {
        cambios.reverse().forEach(fn => fn());
        for (const [k,v] of Object.entries(anterior)) { if(v===undefined) delete process.env[k]; else process.env[k]=v; }
    }
    console.log('RESUMEN FINAL SERVICIO EQUIPOS CCI V2 (SIMULADO)');
    console.log({totalPruebas:exitosas+fallidas,pruebasExitosas:exitosas,pruebasFallidas:fallidas});
    if(fallidas) process.exitCode=1;
}
main().catch(e => { console.error(e); process.exitCode=1; });