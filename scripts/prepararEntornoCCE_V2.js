'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const dotenv = require('dotenv');
const { validarEntornoCCE_V2 } = require('../config/entornoCCE_V2');

function git(root, args) { return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore','pipe','pipe'] }).trim(); }
function citar(valor) {
    if (typeof valor !== 'string' || /['\r\n\x00]/.test(valor)) {
        throw new Error('Valor de configuracion no representable; preparar .env manualmente.');
    }
    return "'" + valor + "'";
}
function ejecutar() {
    const root = path.resolve(__dirname, '..');
    const origen = process.argv[2];
    if (!origen) throw new Error('Proporcionar la ruta al proyecto CCI anterior.');
    if (git(root, ['branch','--show-current']) !== 'control-externo-v2') throw new Error('Rama de destino incorrecta.');
    const destino = path.join(root, '.env');
    if (fs.existsSync(destino)) throw new Error('El .env de destino ya existe. No sera sobrescrito.');
    git(root, ['check-ignore', '--', '.env']);
    if (git(root, ['ls-files', '--', '.env'])) throw new Error('El .env esta bajo seguimiento de Git.');
    const raizOrigen = path.resolve(origen);
    if (raizOrigen === root) throw new Error('Los proyectos deben encontrarse en directorios diferentes.');
    const original = dotenv.parse(fs.readFileSync(path.join(raizOrigen, '.env')));
    const uri = original.MONGODB_URI_CCE_TEST?.trim();
    if (!uri || ['MONGODB_URI','MONGODB_URI_DEMO','MONGODB_URI_CCI_V2'].some(k => original[k]?.trim() === uri)) {
        throw new Error('La URI anterior del CCE no es independiente.');
    }
    if (original.FIREBASE_PROJECT_ID !== 'abarcausuarios' || !original.GOOGLE_APPLICATION_CREDENTIALS ||
        original.FIREBASE_AUTH_EMULATOR_HOST !== undefined) {
        throw new Error('Configuracion Firebase de origen no valida.');
    }
    const credencial = path.resolve(raizOrigen, original.GOOGLE_APPLICATION_CREDENTIALS);
    if (!fs.existsSync(credencial) || !fs.statSync(credencial).isFile()) {
        throw new Error('No se encontro la credencial Firebase local. No se creo el .env.');
    }
    const datos = {
        CCE_V2_ENABLED: 'true',
        CCE_ENABLED: 'false',
        CCI_V2_ENABLED: 'false',
        MODO_PRUEBAS: 'true',
        ENTORNO_DEMO: 'false',
        HOST: '127.0.0.1',
        PORT: '3001',
        FIREBASE_DEMO_ENABLED: 'true',
        DEMO_AUTH_ENABLED: 'false',
        FIREBASE_PROJECT_ID: 'abarcausuarios',
        FIREBASE_DEMO_ALLOWED_UIDS: original.FIREBASE_DEMO_ALLOWED_UIDS,
        GOOGLE_APPLICATION_CREDENTIALS: credencial.replace(/\\/g, '/'),
        MONGODB_URI_CCE_V2: uri,
        ZONA_HORARIA_LABORATORIO: original.ZONA_HORARIA_LABORATORIO || 'America/Mexico_City'
    };
    const validacion = validarEntornoCCE_V2(datos);
    const contenido = '# Configuracion privada de pruebas CCE V2; no versionar.\n' +
        Object.entries(datos).map(([clave, valor]) => clave + '=' + citar(valor)).join('\n') + '\n';
    const reparseado = dotenv.parse(contenido);
    for (const [clave, valor] of Object.entries(datos)) {
        if (reparseado[clave] !== valor) throw new Error('Error de serializacion de configuracion.');
    }
    fs.writeFileSync(destino, contenido, { flag: 'wx', mode: 0o600 });
    console.log('CONFIGURACION CCE V2 CREADA SIN MOSTRAR CREDENCIALES');
    console.log('Base prevista:', validacion.base);
    console.log('Puerto:', validacion.puerto);
    console.log('Usuarios autorizados:', validacion.totalUsuarios);
    console.log('El archivo .env esta excluido de Git.');
}
try { ejecutar(); }
catch (err) {
    // Las excepciones del sistema pueden incluir rutas; nunca imprimir datos de configuracion.
    console.error('NO SE COMPLETO LA CONFIGURACION:', err.code ? String(err.code) : err.message);
    process.exitCode = 1;
}
