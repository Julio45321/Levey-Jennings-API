'use strict';
const { obtenerConexionCCE_V2 } = require('../../config/databaseCCE_V2');
const esquemas = require('./esquemas');

// El registro no abre conexiones, crea colecciones ni sincroniza indices.
function obtenerModelosCCE_V2() {
    const conexion = obtenerConexionCCE_V2();
    const modelos = {};
    for (const [nombre, esquema] of Object.entries(esquemas)) {
        const existente = conexion.models[nombre];
        if (existente && existente.schema !== esquema) throw new Error('Modelo CCE V2 incompatible: ' + nombre);
        modelos[nombre] = existente || conexion.model(nombre, esquema);
    }
    return Object.freeze(modelos);
}
module.exports = { obtenerModelosCCE_V2 };
