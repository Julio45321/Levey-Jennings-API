'use strict';
const fs = require('node:fs');
const path = require('node:path');

const BASE_CCE_V2 = 'cce_v2_integracion_test';
const PROYECTO_FIREBASE = 'abarcausuarios';
const PROHIBIDAS = [
    'MONGODB_URI', 'MONGODB_URI_DEMO', 'MONGODB_URI_CCI_V2',
    'MONGODB_URI_CCE_TEST', 'RENDER', 'FIREBASE_AUTH_EMULATOR_HOST'
];
function error(mensaje) { return new Error(mensaje); }

function validarEntornoCCE_V2(env = process.env) {
    const esperadas = {
        CCE_V2_ENABLED: 'true', CCE_ENABLED: 'false', CCI_V2_ENABLED: 'false',
        MODO_PRUEBAS: 'true', ENTORNO_DEMO: 'false',
        HOST: '127.0.0.1', PORT: '3001',
        FIREBASE_DEMO_ENABLED: 'true', DEMO_AUTH_ENABLED: 'false',
        FIREBASE_PROJECT_ID: PROYECTO_FIREBASE
    };
    for (const [clave, valor] of Object.entries(esperadas)) {
        if (env[clave] !== valor) throw error('Configuracion CCE V2 invalida: ' + clave);
    }
    for (const clave of PROHIBIDAS) {
        if (env[clave] !== undefined) throw error('Variable incompatible con el entorno CCE V2: ' + clave);
    }
    const uri = env.MONGODB_URI_CCE_V2;
    if (typeof uri !== 'string' || uri !== uri.trim() || !/^mongodb(?:\+srv)?:\/\/[^\s]+$/.test(uri)) {
        throw error('Falta una URI MongoDB valida y exclusiva para CCE V2.');
    }
    const autorizados = (env.FIREBASE_DEMO_ALLOWED_UIDS || '').split(',').map(x => x.trim());
    if (autorizados.some(x => !x || x.length > 128 || /\s/.test(x) || x === 'TU_UID_DE_FIREBASE') ||
        new Set(autorizados).size !== autorizados.length) {
        throw error('Lista Firebase CCE V2 invalida.');
    }
    if (!env.GOOGLE_APPLICATION_CREDENTIALS || !path.isAbsolute(env.GOOGLE_APPLICATION_CREDENTIALS)) {
        throw error('Se requiere una ruta absoluta local de credenciales Firebase.');
    }
    return Object.freeze({ base: BASE_CCE_V2, host: '127.0.0.1', puerto: 3001, totalUsuarios: autorizados.length });
}

// Cargar solo el .env del proyecto CCE y no resolver conflictos silenciosamente.
function cargarEntornoCCE_V2() {
    const archivo = path.resolve(__dirname, '..', '.env');
    const dotenv = require('dotenv');
    const datos = dotenv.parse(fs.readFileSync(archivo));
    validarEntornoCCE_V2(datos);
    for (const clave of PROHIBIDAS) {
        if (process.env[clave] !== undefined) throw error('Variable heredada incompatible: ' + clave);
    }
    for (const [clave, valor] of Object.entries(datos)) {
        if (process.env[clave] !== undefined && process.env[clave] !== valor) {
            throw error('Variable heredada en conflicto: ' + clave);
        }
    }
    for (const [clave, valor] of Object.entries(datos)) process.env[clave] = valor;
    validarEntornoCCE_V2();
    return datos;
}
module.exports = { BASE_CCE_V2, PROYECTO_FIREBASE, validarEntornoCCE_V2, cargarEntornoCCE_V2 };
