'use strict';
// proteger campos historicos en operaciones de mongoose
function protegerTrazabilidadDiana(schema, campos) {
    const protegidos = new Set([...campos, '_id', 'createdAt']);
    const prohibido = ruta => protegidos.has(ruta.split('.')[0]);
    function error() {
        const e = new Error('Operacion incompatible con la trazabilidad historica DIANA.');
        e.codigo = 'TRAZABILIDAD_DIANA_INMUTABLE';
        return e;
    }
    function revisar(update, opciones = {}) {
        if (!update || Array.isArray(update) || opciones.upsert || opciones.overwrite) throw error();
        for (const [op, contenido] of Object.entries(update)) {
            if (!op.startsWith('$')) { if (prohibido(op)) throw error(); continue; }
            if (!['$set','$unset','$inc','$mul','$min','$max','$currentDate','$rename','$push','$pull','$pullAll','$addToSet','$pop','$bit','$setOnInsert'].includes(op) || !contenido || typeof contenido !== 'object' || Array.isArray(contenido)) throw error();
            for (const [ruta, valor] of Object.entries(contenido)) {
                if (prohibido(ruta) || (op === '$rename' && (typeof valor !== 'string' || prohibido(valor)))) throw error();
            }
        }
    }
    schema.pre(['updateOne','updateMany','findOneAndUpdate'], function () { revisar(this.getUpdate(), this.getOptions()); });
    schema.pre(['replaceOne','findOneAndReplace'], function () { throw error(); });
    schema.pre('bulkWrite', function () { throw error(); });
    schema.pre('save', function () {
        if (!this.isNew && this.modifiedPaths().some(prohibido)) throw error();
    });
}
module.exports = { protegerTrazabilidadDiana };
