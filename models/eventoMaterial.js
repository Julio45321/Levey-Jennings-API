
const mongoose = require('mongoose');

const {
    controlSchema,
    calibradorSchema,
    reactivoSchema
} = require('./materialesCorrida');

const id = ref => ({
    type: mongoose.Schema.Types.ObjectId,
    ref,
    required: true,
    immutable: true
});

const snapshot = new mongoose.Schema({
    control: controlSchema,
    calibrador: calibradorSchema,
    reactivo: reactivoSchema
}, {
    _id: false,
    strict: 'throw'
});

const schema = new mongoose.Schema({

    departamentoId: id('Departamento'),

    analitoId: id('Analito'),

    equipoId: id('Equipo'),

    corridaOrigenId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'CorridaControl',
        immutable: true
    },

    nivelControl: {
        type: String,
        enum: ['Nivel 1', 'Nivel 2', 'Nivel 3'],
        default: null,
        immutable: true
    },

    material: {
        type: String,
        enum: ['control', 'calibrador', 'reactivo'],
        required: true,
        immutable: true
    },

    tipo: {
        type: String,
        enum: ['vial', 'lote'],
        required: true,
        immutable: true
    },

    anterior: {
        type: snapshot,
        required: true,
        immutable: true
    },

    nuevo: {
        type: snapshot,
        required: function () {
            return this.tipo === 'vial';
        },
        immutable: true
    },

    fechaEvento: {
        type: Date,
        required: true,
        immutable: true
    },

    registradoPor: {
        type: String,
        required: true,
        trim: true,
        maxlength: 128,
        immutable: true
    }

}, {
    collection: 'eventosMaterial',
    timestamps: true,
    strict: 'throw',
    autoCreate: false,
    autoIndex: false
});

// validar la consistencia de los materiales

schema.pre('validate', function () {

    for (const lado of ['anterior', 'nuevo']) {

        const datos = this[lado];

        if (
            lado === 'nuevo' &&
            this.tipo === 'lote' &&
            datos == null
        ) {
            continue;
        }

        if (
            !datos ||
            !datos[this.material] ||
            ['control', 'calibrador', 'reactivo'].some(
                m => m !== this.material && datos[m] != null
            )
        ) {
            this.invalidate(
                lado,
                'Debe contener exclusivamente el material seleccionado.'
            );
        }
    }

    const a = this.anterior?.[this.material];
    const n = this.nuevo?.[this.material];

    if (
        this.material === 'control' &&
        (
            !this.nivelControl ||
            a?.nivelControl !== this.nivelControl ||
            (n && n.nivelControl !== this.nivelControl)
        )
    ) {
        this.invalidate(
            'nivelControl',
            'Nivel de control inconsistente.'
        );
    }

    if (
        a &&
        n &&
        this.tipo === 'vial' &&
        JSON.stringify(a.toObject()) !==
        JSON.stringify(n.toObject())
    ) {
        this.invalidate(
            'nuevo',
            'Un cambio de vial conserva los datos.'
        );
    }

    if (
        a &&
        n &&
        this.tipo === 'lote' &&
        a.lote === n.lote
    ) {
        this.invalidate(
            'nuevo',
            'El nuevo lote debe ser diferente.'
        );
    }
});

// facilitar las consultas historicas de materiales

schema.index(
    {
        analitoId: 1,
        equipoId: 1,
        fechaEvento: -1
    },
    {
        name: 'historial_eventos_material'
    }
);

// impedir finalizaciones duplicadas de lote por corrida y nivel

schema.index(
    {
        departamentoId: 1,
        analitoId: 1,
        equipoId: 1,
        nivelControl: 1,
        material: 1,
        corridaOrigenId: 1
    },
    {
        name: 'cci_v2_finalizacion_lote_unica',
        unique: true,
        partialFilterExpression: {
            tipo: 'lote',
            corridaOrigenId: {
                $type: 'objectId'
            }
        }
    }
);

// proteger la trazabilidad historica de los eventos

require('../utils/protegerTrazabilidadDiana')
    .protegerTrazabilidadDiana(schema, [
        'departamentoId',
        'analitoId',
        'equipoId',
        'corridaOrigenId',
        'nivelControl',
        'material',
        'tipo',
        'anterior',
        'nuevo',
        'fechaEvento',
        'registradoPor'
    ]);

module.exports = mongoose.model('EventoMaterial', schema);
