'use strict';
const { obtenerConexionCCE_V2 } = require('../../config/databaseCCE_V2');
const { obtenerModelosCCE_V2 } = require('./index');
const extra = require('./esquemasComplementarios');
function obtenerModelosCompletosCCE_V2() {
    const conexion = obtenerConexionCCE_V2();
    const modelos = { ...obtenerModelosCCE_V2() };
    for (const [nombre, esquema] of Object.entries(extra)) {
        const existente = conexion.models[nombre];
        if (existente && existente.schema !== esquema) throw new Error('Modelo CCE V2 incompatible: ' + nombre);
        modelos[nombre] = existente || conexion.model(nombre, esquema);
    }
    return Object.freeze(modelos);
}
module.exports = { obtenerModelosCompletosCCE_V2 };
