'use strict';
// Amplia el modelo CCE conservando la compatibilidad con los ensayos base, sin tocar modelos CCI.
const fs = require('node:fs'), path = require('node:path');
const p = path.join(__dirname, '..', 'models', 'cceV2', 'esquemas.js');
const raw = fs.readFileSync(p, 'utf8');
const salto = raw.includes('\r\n') ? '\r\n' : '\n';
let s = raw.replace(/\r\n/g, '\n');
const marca = '// PLAN DE PROCEDIMIENTOS CCE V2 - BLOQUE 2.3';
const ancla = 'const muestra = new Schema({';
const campo = '    fechaRecepcion: fecha(), observaciones: opcional(2000), creadoPor: uid()';
const indice = "muestra.index({ rondaId: 1, codigo: 1 }, { unique: true, collation: sinCaso, name: 'muestra_ronda_unica' });";
if (s.includes(marca)) {
    if (s.split(marca).length !== 2 || !s.includes('procedimientosPrevistos: {') || !s.includes("muestra.pre('validate'")) throw new Error('Modelo de muestras inesperado. No modificado.');
    console.log('Plan de muestras ya integrado.');
} else {
    for (const a of [ancla, campo, indice]) if (s.split(a).length !== 2) throw new Error('Modelo de muestras inesperado. No modificado.');
    const submodelo = `// PLAN DE PROCEDIMIENTOS CCE V2 - BLOQUE 2.3
const procedimientoPrevistoCCE = new Schema({
    procedimientoId: id(), familiaProcedimientoId: id(), procedimientoVersion: version(),
    analito: texto(100), equipo: texto(100), metodologia: texto(200),
    tipoResultado: { type: String, enum: ['cuantitativo', 'cualitativo'], required: true },
    unidadMedida: opcional(80)
}, sub);
procedimientoPrevistoCCE.pre('validate', function () {
    if (this.tipoResultado === 'cuantitativo' && !this.unidadMedida) this.invalidate('unidadMedida', 'Unidad requerida.');
    if (this.tipoResultado === 'cualitativo' && this.unidadMedida !== null) this.invalidate('unidadMedida', 'Unidad no aplicable.');
});
`;
    const campos = `    fechaRecepcion: fecha(), observaciones: opcional(2000), creadoPor: uid(),
    // La API de muestras exige al menos uno. El valor vacio permite validar los fixtures base anteriores.
    procedimientosPrevistos: { type: [procedimientoPrevistoCCE], default: [],
        validate: v => Array.isArray(v) && v.length <= 200 && v.every(x => x && x.procedimientoId && x.familiaProcedimientoId) &&
            new Set(v.map(x => String(x.procedimientoId))).size === v.length &&
            new Set(v.map(x => String(x.familiaProcedimientoId))).size === v.length },
    estado: { type: String, required: true, enum: ['activa', 'anulada'], default: 'activa' },
    anuladoPor: opcional(128), motivoAnulacion: opcional(1000),
    fechaAnulacion: fecha({ required: false, default: null })`;
    const validacion = `muestra.pre('validate', function () {
    if (this.estado === 'anulada' && (!this.anuladoPor || !this.motivoAnulacion || !this.fechaAnulacion))
        this.invalidate('estado', 'Falta trazabilidad de anulacion.');
    if (this.estado === 'activa' && (this.anuladoPor || this.motivoAnulacion || this.fechaAnulacion))
        this.invalidate('estado', 'Anulacion incompatible con muestra activa.');
});
`;
    s = s.replace(ancla, submodelo + ancla).replace(campo, campos).replace(indice, validacion + indice);
    fs.writeFileSync(p, s.replace(/\n/g, salto), 'utf8');
    console.log('Modelo de muestras CCE ampliado. Sin crear colecciones adicionales ni modificar CCI.');
}
