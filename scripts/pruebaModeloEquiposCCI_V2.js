const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Equipo = require("../models/equipo");

// preparar datos ficticios sin conexion a mongodb
const datos = {
    departamentoId: new mongoose.Types.ObjectId(),
    nombre: "Analizador ficticio",
    codigo: " eq-test-01 ",
    numeroSerie: "SN-TEST-01",
    modelo: "Modelo ficticio",
    marca: "Marca ficticia",
    ubicacion: "Area ficticia",
    creadoPor: "usuario-ficticio"
};
let exitosas = 0;
let fallidas = 0;

async function prueba(nombre, ejecutar) {
    try {
        await ejecutar();
        exitosas++;
        console.log("Correcto:", nombre);
    } catch (error) {
        fallidas++;
        console.error("Fallido:", nombre, error.message);
    }
}

async function rechazar(campo, valor) {
    const equipo = new Equipo({ ...datos, [campo]: valor });
    await assert.rejects(equipo.validate(), error =>
        error.name === "ValidationError" && Boolean(error.errors[campo]));
}

async function ejecutar() {
    assert.equal(mongoose.connection.readyState, 0);
    await prueba("documento valido", async () => new Equipo(datos).validate());
    await prueba("codigo normalizado", () => assert.equal(new Equipo(datos).codigo, "EQ-TEST-01"));
    await prueba("activo por defecto", () => assert.equal(new Equipo(datos).activo, true));
    await prueba("descripcion por defecto", () => assert.equal(new Equipo(datos).descripcion, ""));
    await prueba("actualizadoPor por defecto", () => assert.equal(new Equipo(datos).actualizadoPor, null));
    await prueba("departamento obligatorio", () => rechazar("departamentoId", undefined));
    await prueba("departamento invalido", () => rechazar("departamentoId", "invalido"));
    for (const campo of ["nombre", "codigo", "numeroSerie", "modelo", "marca", "ubicacion", "creadoPor"]) {
        await prueba(`${campo} obligatorio`, () => rechazar(campo, " "));
    }
    await prueba("nombre demasiado corto", () => rechazar("nombre", "A"));
    await prueba("codigo con caracteres invalidos", () => rechazar("codigo", "EQ TEST!"));
    await prueba("codigo demasiado largo", () => rechazar("codigo", "A".repeat(31)));
    await prueba("serie demasiado larga", () => rechazar("numeroSerie", "A".repeat(101)));
    await prueba("ubicacion demasiado larga", () => rechazar("ubicacion", "A".repeat(201)));
    await prueba("descripcion demasiado larga", () => rechazar("descripcion", "A".repeat(501)));
    await prueba("campo desconocido rechazado", () => assert.throws(() => new Equipo({ ...datos, campoAjeno: true }), { name: "StrictModeError" }));
    await prueba("indice unico declarado", () => assert.ok(Equipo.schema.indexes().some(([campos, opciones]) => campos.codigo === 1 && opciones.unique === true)));
    await prueba("referencia a departamento", () => assert.equal(Equipo.schema.path("departamentoId").options.ref, "Departamento"));
    await prueba("coleccion correcta", () => assert.equal(Equipo.collection.name, "equipos"));
    await prueba("sin conexion a mongodb", () => assert.equal(mongoose.connection.readyState, 0));
    console.log("\nRESUMEN FINAL MODELO EQUIPOS CCI V2");
    console.log({ totalPruebas: exitosas + fallidas, pruebasExitosas: exitosas, pruebasFallidas: fallidas });
    if (fallidas) process.exitCode = 1;
}

ejecutar().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});