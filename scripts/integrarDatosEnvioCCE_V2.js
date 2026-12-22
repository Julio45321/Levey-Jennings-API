'use strict';
const fs = require('node:fs'), path = require('node:path');
const p = path.join(__dirname, '..', 'models', 'cceV2', 'esquemas.js');
const raw = fs.readFileSync(p, 'utf8'), salto = raw.includes('\r\n') ? '\r\n' : '\n';
let s = raw.replace(/\r\n/g, '\n');
const campo = '    fechaEnvio: fecha({ required: false, default: null }),';
const ancla = "    if (this.estado === 'capturado' && this.fechaEnvio) error('fechaEnvio', 'Envio incompatible con captura.');";
const marca = 'loteEnvioId: id({ required: false, default: null })';
if (s.includes(marca)) {
    if (s.split(marca).length !== 2 || !s.includes('Datos del lote de envio incompletos.')) throw new Error('Modelo inesperado. No modificado.');
    console.log('Datos de envio ya integrados.');
} else {
    for (const a of [campo, ancla]) if (s.split(a).length !== 2) throw new Error('Modelo inesperado. No modificado.');
    const campos = `    fechaEnvio: fecha({ required: false, default: null }),
    loteEnvioId: id({ required: false, default: null }), enviadoPor: opcional(128),
    referenciaEnvio: opcional(200), fechaLimiteEnvioRegistro: fecha({ required: false, default: null }),
    fueraPlazo: { type: Boolean, default: null }, motivoEnvioTardio: opcional(1000),`;
    const validacion = `
    // Los fixtures anteriores conservan compatibilidad; la API de envio siempre registra el lote completo.
    if (this.loteEnvioId) {
        if (!this.fechaEnvio || !this.enviadoPor || !this.fechaLimiteEnvioRegistro || typeof this.fueraPlazo !== 'boolean') error('loteEnvioId', 'Datos del lote de envio incompletos.');
        if (this.fechaEnvio && this.fechaLimiteEnvioRegistro && this.fueraPlazo !== (this.fechaEnvio > this.fechaLimiteEnvioRegistro)) error('fueraPlazo', 'Plazo de envio incompatible.');
        if (this.fueraPlazo === true && !this.motivoEnvioTardio || this.fueraPlazo === false && this.motivoEnvioTardio) error('motivoEnvioTardio', 'Motivo de envio tardio incompatible.');
    } else {
        for (const campo of ['enviadoPor', 'referenciaEnvio', 'fechaLimiteEnvioRegistro', 'fueraPlazo', 'motivoEnvioTardio']) if (this[campo] !== null) error(campo, 'Falta el lote de envio.');
    }`;
    s = s.replace(campo, campos).replace(ancla, ancla + validacion);
    fs.writeFileSync(p, s.replace(/\n/g, salto), 'utf8');
    console.log('Datos de envio integrados al modelo CCE. Sin nuevas colecciones ni cambios en CCI.');
}
