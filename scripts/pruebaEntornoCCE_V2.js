'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { validarEntornoCCE_V2, BASE_CCE_V2 } = require('../config/entornoCCE_V2');
const base = {
    CCE_V2_ENABLED: 'true', CCE_ENABLED: 'false', CCI_V2_ENABLED: 'false',
    MODO_PRUEBAS: 'true', ENTORNO_DEMO: 'false', HOST: '127.0.0.1', PORT: '3001',
    FIREBASE_DEMO_ENABLED: 'true', DEMO_AUTH_ENABLED: 'false',
    FIREBASE_PROJECT_ID: 'abarcausuarios', FIREBASE_DEMO_ALLOWED_UIDS: 'uid-ficticio-1,uid-ficticio-2',
    GOOGLE_APPLICATION_CREDENTIALS: path.resolve('cuenta-ficticia.json'),
    MONGODB_URI_CCE_V2: 'mongodb://127.0.0.1:27017'
};
assert.equal(validarEntornoCCE_V2(base).base, BASE_CCE_V2);
for (const [k,v] of [
    ['CCI_V2_ENABLED','true'], ['CCE_ENABLED','true'], ['CCE_V2_ENABLED','false'],
    ['MODO_PRUEBAS','false'], ['HOST','0.0.0.0'], ['PORT','3000'], ['RENDER','true'],
    ['MONGODB_URI_CCI_V2','mongodb://localhost'], ['MONGODB_URI','mongodb://localhost'],
    ['MONGODB_URI_DEMO','mongodb://localhost'], ['MONGODB_URI_CCE_TEST','mongodb://localhost'],
    ['MONGODB_URI_CCE_V2',''], ['MONGODB_URI_CCE_V2','https://localhost'],
    ['FIREBASE_PROJECT_ID','incorrecto'], ['FIREBASE_AUTH_EMULATOR_HOST','localhost'],
    ['FIREBASE_DEMO_ALLOWED_UIDS','uid-a,uid-a'], ['FIREBASE_DEMO_ALLOWED_UIDS',''],
    ['GOOGLE_APPLICATION_CREDENTIALS','relative.json'], ['ENTORNO_DEMO','true']
]) {
    assert.throws(() => validarEntornoCCE_V2({...base,[k]:v}));
    console.log('CORRECTO: entorno incompatible rechazado:', k);
}
console.log('PRUEBAS DE AISLAMIENTO APROBADAS. Sin conexion a MongoDB.');
