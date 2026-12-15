const { AsyncLocalStorage } = require("node:async_hooks");
const contextoFechaPrueba = new AsyncLocalStorage();

const ZONA_HORARIA_LABORATORIO =
    process.env.ZONA_HORARIA_LABORATORIO ||
    "America/Mexico_City";

// obtener la fecha local del laboratorio

function obtenerFechaLaboratorio(fecha) {
    if (fecha === undefined) {
        const simulada = contextoFechaPrueba.getStore();
        if (simulada) return simulada;
        fecha = new Date();
    }

    if (
        !(fecha instanceof Date) ||
        !Number.isFinite(fecha.getTime())
    ) {

        throw new Error("La fecha proporcionada no es valida.");

    }

    const partes = new Intl.DateTimeFormat("en-CA", {

        timeZone: ZONA_HORARIA_LABORATORIO,

        year: "numeric",

        month: "2-digit",

        day: "2-digit"

    }).formatToParts(fecha);

    const valores = Object.fromEntries(

        partes.map(
            parte => [parte.type, parte.value]
        )

    );

    return `${valores.year}-${valores.month}-${valores.day}`;

}

// validar una fecha de calendario

function validarFechaCalendario(fecha) {

    if (
        typeof fecha !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(fecha)
    ) {

        return false;

    }

    const fechaNormalizada =
        new Date(`${fecha}T12:00:00.000Z`);

    return (
        Number.isFinite(fechaNormalizada.getTime()) &&
        fechaNormalizada.toISOString().slice(0, 10) === fecha
    );

}

// normalizar una fecha para almacenarla en mongodb

function normalizarFechaLaboratorio(fecha) {

    if (!validarFechaCalendario(fecha)) {

        throw new Error("La fecha de calendario no es valida.");

    }

    return new Date(`${fecha}T12:00:00.000Z`);

}

// comprobar si una fecha es posterior a la fecha local

function esFechaFuturaLaboratorio(fecha) {

    if (!validarFechaCalendario(fecha)) {

        throw new Error("La fecha de calendario no es valida.");

    }

    return fecha > obtenerFechaLaboratorio();

}

module.exports = {

    contextoFechaPrueba,
    ZONA_HORARIA_LABORATORIO,

    obtenerFechaLaboratorio,

    validarFechaCalendario,

    normalizarFechaLaboratorio,

    esFechaFuturaLaboratorio

};
