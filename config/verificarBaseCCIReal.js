"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { BASE, ARCHIVOS, crearPlan, inspeccionarEstructuraReal } = require("../scripts/estructuraCCIReal");
const huellas = require("../scripts/huellasModelosCCIReal.json");
const { verificarRolReal } = require("./politicaLecturaCCIReal");

async function verificarBaseCCIReal(conexion, escrituras = false) {
    if (conexion.readyState !== 1 || conexion.name !== BASE || conexion.db.databaseName !== BASE) {
        throw new Error("Destino real no disponible.");
    }
    const estado = await conexion.db.command({ connectionStatus: 1 });
    verificarRolReal(estado, escrituras);
    for (const [archivo, hash] of Object.entries(huellas)) {
        const texto = fs.readFileSync(path.join(__dirname,"../models",archivo),"utf8").replace(/\r\n/g,"\n");
        if (crypto.createHash("sha256").update(texto).digest("hex") !== hash) throw new Error("Modelo CCI no coincide con la estructura aprobada.");
    }
    const plan = crearPlan(ARCHIVOS.map(nombre => require("../models/" + nombre)));
    const resultado = await inspeccionarEstructuraReal(conexion.db, plan);
    if (resultado.length !== 15 || plan.reduce((n,p)=>n+p.indices.length,0)!==46 ||
        resultado.some(x=>x.crear || x.faltantes.length)) {
        throw new Error("Estructura real incompleta; no se inicia el servidor.");
    }
    console.log("CORRECTO: rol exclusivo " + (escrituras ? "readWrite" : "read") + ", 15 colecciones y 46 indices declarados. Estructura comprobada sin escrituras.");
}
module.exports = { verificarBaseCCIReal };
