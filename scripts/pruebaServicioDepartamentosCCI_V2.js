require("dotenv").config({ quiet: true });
const mongoose = require("mongoose");
const conectarDB = require("../config/database");
const Departamento = require("../models/departamento");
const { registrarDepartamento, listarDepartamentos, consultarDepartamento,
    actualizarDepartamento, cambiarEstadoDepartamento } = require("../services/departamentos.service");
const assert = require("node:assert/strict");
const prefijo = "T-" + new mongoose.Types.ObjectId().toString();
const codigos = [prefijo + "-1", prefijo + "-2", prefijo + "-3"].map(x => x.toUpperCase());
const uid = "usuario-ficticio-cci-v2";
const editor = "editor-ficticio-cci-v2";
let correctas = 0, fallidas = 0;
async function prueba(nombre, fn) {
    try { await fn(); correctas++; console.log("Correcto:", nombre); }
    catch (error) { fallidas++; console.error("Incorrecto:", nombre, error.name, error.status ?? ""); }
}
async function rechazo(fn, status) {
    await assert.rejects(fn, error => error.status === status);
}
async function ejecutar() {
    try {
        await prueba("Rechaza consulta sin conexion", () => rechazo(() => listarDepartamentos(), 503));
        await conectarDB();
        if (mongoose.connection.name !== "cci_v2_integracion_test") throw new Error("Base incorrecta");
        await Departamento.createIndexes();
        const datos = { nombre: "Departamento ficticio " + prefijo, codigo: codigos[0].toLowerCase(), orden: 2 };
        let a, b;
        await prueba("Registro correcto", async () => { a = await registrarDepartamento(datos, uid); assert.ok(a._id); });
        if (!a) throw new Error("Registro base fallido");
        const id = String(a._id);
        await prueba("Codigo normalizado", () => assert.equal(a.codigo, codigos[0]));
        await prueba("Responsable y estado inicial", () => { assert.equal(a.creadoPor, uid); assert.equal(a.activo, true); });
        await prueba("Segundo registro", async () => { b = await registrarDepartamento({ nombre: datos.nombre + " B", codigo: codigos[1], orden: 1 }, uid); assert.ok(b._id); });
        if (!b) throw new Error("Segundo registro fallido");
        await prueba("Consulta por id", async () => assert.equal((await consultarDepartamento(id)).codigo, codigos[0]));
        await prueba("Listado ordenado", async () => { const lista = (await listarDepartamentos()).filter(x => codigos.includes(x.codigo)); assert.deepEqual(lista.map(x => x.codigo), [codigos[1], codigos[0]]); });
        await prueba("Actualizacion y trazabilidad", async () => { const x = await actualizarDepartamento(id, { descripcion: "Actualizado", orden: 3 }, editor); assert.equal(x.descripcion, "Actualizado"); assert.equal(x.orden, 3); assert.equal(x.creadoPor, uid); assert.equal(x.actualizadoPor, editor); });
        await prueba("Desactivacion", async () => assert.equal((await cambiarEstadoDepartamento(id, false, editor)).activo, false));
        await prueba("Listado activo excluye inactivo", async () => assert.ok(!(await listarDepartamentos()).some(x => String(x._id) === id)));
        await prueba("Listado completo incluye inactivo", async () => assert.ok((await listarDepartamentos(true)).some(x => String(x._id) === id && !x.activo)));
        await prueba("Reactivacion", async () => assert.equal((await cambiarEstadoDepartamento(id, true, editor)).activo, true));
        await prueba("Codigo duplicado 409", () => rechazo(() => registrarDepartamento({ ...datos, nombre: datos.nombre + " C" }, uid), 409));
        await prueba("Nombre duplicado 409", () => rechazo(() => registrarDepartamento({ ...datos, nombre: datos.nombre.toUpperCase(), codigo: codigos[2] }, uid), 409));
        await prueba("Actualizacion duplicada 409", () => rechazo(() => actualizarDepartamento(id, { codigo: codigos[1] }, editor), 409));
        await prueba("Registro sin responsable 401", () => rechazo(() => registrarDepartamento(datos, ""), 401));
        await prueba("Edicion sin responsable 401", () => rechazo(() => actualizarDepartamento(id, { orden: 1 }, ""), 401));
        await prueba("Estado sin responsable 401", () => rechazo(() => cambiarEstadoDepartamento(id, false, ""), 401));
        await prueba("Rechaza auditoria enviada por cliente", () => rechazo(() => registrarDepartamento({ ...datos, creadoPor: "otro" }, uid), 400));
        await prueba("Rechaza cambio directo de estado", () => rechazo(() => actualizarDepartamento(id, { activo: false }, editor), 400));
        await prueba("Rechaza orden de tipo incorrecto", () => rechazo(() => actualizarDepartamento(id, { orden: "2" }, editor), 400));
        await prueba("Rechaza nombre vacio", () => rechazo(() => actualizarDepartamento(id, { nombre: "" }, editor), 400));
        await prueba("Rechaza estado no booleano", () => rechazo(() => cambiarEstadoDepartamento(id, "false", editor), 400));
        await prueba("Rechaza filtro invalido", () => rechazo(() => listarDepartamentos("true"), 400));
        await prueba("Rechaza id invalido", () => rechazo(() => consultarDepartamento("invalido"), 400));
        await prueba("Id inexistente 404", () => rechazo(() => consultarDepartamento(String(new mongoose.Types.ObjectId())), 404));
        await prueba("Conserva datos tras rechazos", async () => { const x = await consultarDepartamento(id); assert.equal(x.codigo, codigos[0]); assert.equal(x.activo, true); assert.equal(x.creadoPor, uid); assert.equal(x.orden, 3); });
    } catch (error) { fallidas++; console.error("Error inesperado:", error.name, error.code ?? ""); }
    finally {
        if (mongoose.connection.readyState === 1 && mongoose.connection.name === "cci_v2_integracion_test") {
            await prueba("Limpieza de documentos ficticios", async () => {
                await Departamento.deleteMany({ codigo: { $in: codigos }, creadoPor: uid });
                assert.equal(await Departamento.countDocuments({ codigo: { $in: codigos }, creadoPor: uid }), 0);
            });
        }
        await mongoose.disconnect();
        console.log("\nRESUMEN FINAL SERVICIO DEPARTAMENTOS CCI V2");
        console.log({ totalPruebas: correctas + fallidas, pruebasExitosas: correctas, pruebasFallidas: fallidas });
        console.log("Conexion cerrada");
        if (fallidas || correctas !== 28) process.exitCode = 1;
    }
}
ejecutar().catch(error => { console.error(error.name); process.exitCode = 1; });