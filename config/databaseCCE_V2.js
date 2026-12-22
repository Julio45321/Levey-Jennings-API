'use strict';
const mongoose = require('mongoose');
const { BASE_CCE_V2, validarEntornoCCE_V2 } = require('./entornoCCE_V2');

let conexion = null;
let permisosVerificados = false;

// No usar la conexion mongoose por defecto. Solo se acepta la base CCE V2.
async function abrirConexionCCE_V2() {
    validarEntornoCCE_V2();
    if (mongoose.connection.readyState !== 0) {
        throw new Error('La conexion principal debe permanecer desconectada en el proceso CCE V2.');
    }
    if (conexion) {
        if (conexion.readyState !== 1 || conexion.name !== BASE_CCE_V2) throw new Error('Conexion CCE V2 no valida.');
        return conexion;
    }
    const candidata = mongoose.createConnection();
    try {
        await candidata.openUri(process.env.MONGODB_URI_CCE_V2, {
            dbName: BASE_CCE_V2,
            autoCreate: false,
            autoIndex: false,
            serverSelectionTimeoutMS: 10000
        });
        if (candidata.readyState !== 1 || candidata.name !== BASE_CCE_V2) {
            throw new Error('Conexion CCE V2 no valida.');
        }
        await candidata.db.command({ ping: 1 });
        conexion = candidata;
        return conexion;
    } catch (err) {
        await candidata.close().catch(() => {});
        throw err;
    }
}

async function diagnosticarPermisosCCE_V2(cn) {
    if (!cn || cn !== conexion || cn.readyState !== 1 || cn.name !== BASE_CCE_V2) {
        throw new Error('Conexion de diagnostico no valida.');
    }
    const hello = await cn.db.command({ hello: 1 });
    const status = await cn.db.command({ connectionStatus: 1 });
    const usuarios = status.authInfo?.authenticatedUsers || [];
    const roles = status.authInfo?.authenticatedUserRoles || [];
    const escrituraCCE = roles.some(r => r.db === BASE_CCE_V2 && r.role === 'readWrite');
    const exclusivamenteCCE = roles.length > 0 && roles.every(r =>
        r.db === BASE_CCE_V2 && ['read', 'readWrite'].includes(r.role));
    return {
        base: cn.name,
        topologia: hello.msg === 'isdbgrid' ? 'cluster fragmentado' : hello.setName ? 'replica set' : 'standalone',
        autenticacionVerificada: usuarios.length > 0,
        escrituraCCE,
        permisosExclusivosCCE: usuarios.length > 0 && escrituraCCE && exclusivamenteCCE
    };
}

// El futuro servidor CCE debe usar esta funcion y no la apertura de diagnostico.
async function conectarDBCCE_V2() {
    const cn = await abrirConexionCCE_V2();
    try {
        const diagnostico = await diagnosticarPermisosCCE_V2(cn);
        if (!diagnostico.permisosExclusivosCCE) {
            throw new Error('Se requiere un usuario MongoDB readWrite restringido a CCE V2.');
        }
        permisosVerificados = true;
        return cn;
    } catch (err) {
        await cerrarDBCCE_V2();
        throw err;
    }
}
function obtenerConexionCCE_V2() {
    validarEntornoCCE_V2();
    if (!permisosVerificados || !conexion || conexion.readyState !== 1 || conexion.name !== BASE_CCE_V2) {
        throw Object.assign(new Error('Conexion CCE V2 no disponible.'), { status: 503 });
    }
    return conexion;
}
async function cerrarDBCCE_V2() {
    const actual = conexion;
    conexion = null;
    permisosVerificados = false;
    if (actual) await actual.close();
}
module.exports = { abrirConexionCCE_V2, diagnosticarPermisosCCE_V2, conectarDBCCE_V2, obtenerConexionCCE_V2, cerrarDBCCE_V2 };
