const assert = require("node:assert/strict");

const mongoose = require("mongoose");

const {

    prepararMedicionesActualesWestgard

} = require("../utils/historialWestgard");

// preparar los contadores de pruebas
let totalPruebas = 0;

let pruebasExitosas = 0;

let pruebasFallidas = 0;

// ejecutar una prueba individual
function ejecutarPrueba(nombre, prueba) {

    totalPruebas++;

    try {

        prueba();

        pruebasExitosas++;

        console.log(`CORRECTO: ${nombre}`);

    } catch (error) {

        pruebasFallidas++;

        console.error(`ERROR: ${nombre}`);

        console.error(error.message);
    }
}

// crear datos ficticios independientes para cada prueba
function crearDatosPrueba(totalNiveles = 2) {

    const corridaId =
        new mongoose.Types.ObjectId();

    const fechaCorrida = "2026-11-26";

    const parametrosPorNivel = [];

    const medicionesActuales = [];

    for (let i = 1; i <= totalNiveles; i++) {

        const parametroId =
            new mongoose.Types.ObjectId();

        parametrosPorNivel.push({

            parametroId: String(parametroId),

            prueba: "Glucosa Prueba Historial",

            nivelControl: `Nivel ${i}`,

            lote: "LOTE-HISTORIAL-001",

            equipo: "Analizador 01",

            version: 1,

            media: i * 100,

            desviacionEstandar: 2,

            estado: "validado",

            activo: true,

            fechaValidacion:
                new Date("2026-11-01T12:00:00Z"),

            fechaActivacion:
                new Date("2026-11-02T12:00:00Z"),

            validadoPor: "Responsable de prueba",

            activadoPor: "Responsable de prueba"

        });

        medicionesActuales.push({

            _id: new mongoose.Types.ObjectId(),

            corridaId,

            prueba: "Glucosa Prueba Historial",

            nivelControl: `Nivel ${i}`,

            lote: "LOTE-HISTORIAL-001",

            equipo: "Analizador 01",

            fecha:
                new Date(`${fechaCorrida}T12:00:00Z`),

            valor: i * 100 + 2,

            tipoMedicion: "seguimiento",

            estado: "valida"

        });
    }

    return {

        corridaId,

        fechaCorrida,

        parametrosPorNivel,

        medicionesActuales

    };
}

console.log(
    "\nBLOQUE A: PREPARACION DE MEDICIONES ACTUALES\n"
);

// prueba 1
ejecutarPrueba(
    "Preparar una medicion de seguimiento",
    () => {

        const datos = crearDatosPrueba(1);

        const resultado =
            prepararMedicionesActualesWestgard(datos);

        assert.equal(
            resultado.medicionesActualesPreparadas,
            true
        );

        assert.equal(resultado.totalNiveles, 1);

        assert.equal(resultado.totalMediciones, 1);

        assert.equal(resultado.mediciones[0].zScore, 1);
    }
);

// prueba 2
ejecutarPrueba(
    "Preparar dos niveles de control",
    () => {

        const datos = crearDatosPrueba(2);

        const resultado =
            prepararMedicionesActualesWestgard(datos);

        assert.equal(resultado.totalNiveles, 2);

        assert.equal(resultado.totalMediciones, 2);

        assert.deepEqual(
            resultado.nivelesControl,
            ["Nivel 1", "Nivel 2"]
        );
    }
);

// prueba 3
ejecutarPrueba(
    "Preparar tres niveles de control",
    () => {

        const datos = crearDatosPrueba(3);

        const resultado =
            prepararMedicionesActualesWestgard(datos);

        assert.equal(resultado.totalNiveles, 3);

        assert.equal(resultado.totalMediciones, 3);
    }
);

// prueba 4
ejecutarPrueba(
    "Calcular un z-score positivo",
    () => {

        const datos = crearDatosPrueba(1);

        datos.medicionesActuales[0].valor = 106;

        const resultado =
            prepararMedicionesActualesWestgard(datos);

        assert.equal(resultado.mediciones[0].zScore, 3);
    }
);

// prueba 5
ejecutarPrueba(
    "Calcular un z-score negativo",
    () => {

        const datos = crearDatosPrueba(1);

        datos.medicionesActuales[0].valor = 94;

        const resultado =
            prepararMedicionesActualesWestgard(datos);

        assert.equal(resultado.mediciones[0].zScore, -3);
    }
);

// prueba 6
ejecutarPrueba(
    "Calcular un z-score igual a cero",
    () => {

        const datos = crearDatosPrueba(1);

        datos.medicionesActuales[0].valor = 100;

        const resultado =
            prepararMedicionesActualesWestgard(datos);

        assert.equal(resultado.mediciones[0].zScore, 0);
    }
);

// prueba 7
ejecutarPrueba(
    "Calcular un z-score decimal sin redondeo a cuatro decimales",
    () => {

        const datos = crearDatosPrueba(1);

        datos.parametrosPorNivel[0]
            .desviacionEstandar = 3;

        datos.medicionesActuales[0].valor = 101;

        const resultado =
            prepararMedicionesActualesWestgard(datos);

        assert.equal(
            resultado.mediciones[0].zScore,
            1 / 3
        );
    }
);

// prueba 8
ejecutarPrueba(
    "Rechazar una corrida sin mediciones",
    () => {

        const datos = crearDatosPrueba(1);

        datos.medicionesActuales = [];

        assert.throws(

            () => prepararMedicionesActualesWestgard(datos),

            /entre una y seis mediciones/

        );
    }
);

// prueba 9
ejecutarPrueba(
    "Rechazar parametros insuficientes",
    () => {

        const datos = crearDatosPrueba(2);

        datos.parametrosPorNivel.pop();

        assert.throws(

            () => prepararMedicionesActualesWestgard(datos),

            /cantidad de parametros/

        );
    }
);

// prueba 10
ejecutarPrueba(
    "Rechazar parametros inactivos",
    () => {

        const datos = crearDatosPrueba(1);

        datos.parametrosPorNivel[0].activo = false;

        assert.throws(

            () => prepararMedicionesActualesWestgard(datos),

            /no estan vigentes/

        );
    }
);

// prueba 11
ejecutarPrueba(
    "Rechazar parametros pendientes de validacion",
    () => {

        const datos = crearDatosPrueba(1);

        datos.parametrosPorNivel[0].estado =
            "pendiente_validacion";

        assert.throws(

            () => prepararMedicionesActualesWestgard(datos),

            /no estan vigentes/

        );
    }
);

// prueba 12
ejecutarPrueba(
    "Rechazar una desviacion estandar igual a cero",
    () => {

        const datos = crearDatosPrueba(1);

        datos.parametrosPorNivel[0]
            .desviacionEstandar = 0;

        assert.throws(

            () => prepararMedicionesActualesWestgard(datos),

            /parametros estadisticos/

        );
    }
);

// prueba 13
ejecutarPrueba(
    "Rechazar una version de parametros invalida",
    () => {

        const datos = crearDatosPrueba(1);

        datos.parametrosPorNivel[0].version = 0;

        assert.throws(

            () => prepararMedicionesActualesWestgard(datos),

            /version de parametros/

        );
    }
);

// prueba 14
ejecutarPrueba(
    "Rechazar niveles de parametros duplicados",
    () => {

        const datos = crearDatosPrueba(2);

        datos.parametrosPorNivel[1].nivelControl =
            "Nivel 1";

        assert.throws(

            () => prepararMedicionesActualesWestgard(datos),

            /nivel de control duplicado/

        );
    }
);

// prueba 15
ejecutarPrueba(
    "Rechazar mediciones con identificadores duplicados",
    () => {

        const datos = crearDatosPrueba(2);

        datos.medicionesActuales[1]._id =
            datos.medicionesActuales[0]._id;

        assert.throws(

            () => prepararMedicionesActualesWestgard(datos),

            /medicion actual duplicada/

        );
    }
);

// prueba 16
ejecutarPrueba(
    "Rechazar una medicion de otra corrida",
    () => {

        const datos = crearDatosPrueba(1);

        datos.medicionesActuales[0].corridaId =
            new mongoose.Types.ObjectId();

        assert.throws(

            () => prepararMedicionesActualesWestgard(datos),

            /no pertenece a la corrida actual/

        );
    }
);

// prueba 17
ejecutarPrueba(
    "Rechazar una medicion de etapa inicial",
    () => {

        const datos = crearDatosPrueba(1);

        datos.medicionesActuales[0].tipoMedicion =
            "inicial";

        assert.throws(

            () => prepararMedicionesActualesWestgard(datos),

            /no pertenece a seguimiento/

        );
    }
);

// prueba 18
ejecutarPrueba(
    "Rechazar una medicion excluida",
    () => {

        const datos = crearDatosPrueba(1);

        datos.medicionesActuales[0].estado =
            "excluida";

        assert.throws(

            () => prepararMedicionesActualesWestgard(datos),

            /medicion actual no es valida/

        );
    }
);

// prueba 19
ejecutarPrueba(
    "Rechazar una medicion de otro lote",
    () => {

        const datos = crearDatosPrueba(1);

        datos.medicionesActuales[0].lote =
            "LOTE-DIFERENTE";

        assert.throws(

            () => prepararMedicionesActualesWestgard(datos),

            /campo lote no coincide/

        );
    }
);

// prueba 20
ejecutarPrueba(
    "Rechazar una medicion de otro equipo",
    () => {

        const datos = crearDatosPrueba(1);

        datos.medicionesActuales[0].equipo =
            "Analizador 02";

        assert.throws(

            () => prepararMedicionesActualesWestgard(datos),

            /campo equipo no coincide/

        );
    }
);

// prueba 21
ejecutarPrueba(
    "Rechazar una medicion con fecha diferente",
    () => {

        const datos = crearDatosPrueba(1);

        datos.medicionesActuales[0].fecha =
            new Date("2026-11-25T12:00:00Z");

        assert.throws(

            () => prepararMedicionesActualesWestgard(datos),

            /fecha de la medicion no coincide/

        );
    }
);

// prueba 22
ejecutarPrueba(
    "Rechazar una corrida con fecha futura",
    () => {

        const datos = crearDatosPrueba(1);

        datos.fechaCorrida = "2099-12-31";

        assert.throws(

            () => prepararMedicionesActualesWestgard(datos),

            /fechas futuras/

        );
    }
);

// prueba 23
ejecutarPrueba(
    "Rechazar parametros activados despues de la corrida",
    () => {

        const datos = crearDatosPrueba(1);

        datos.fechaCorrida = "2026-11-01";

        datos.medicionesActuales[0].fecha =
            new Date("2026-11-01T12:00:00Z");

        assert.throws(

            () => prepararMedicionesActualesWestgard(datos),

            /no estaban activos/

        );
    }
);

// prueba 24
ejecutarPrueba(
    "Rechazar un valor numerico infinito",
    () => {

        const datos = crearDatosPrueba(1);

        datos.medicionesActuales[0].valor = Infinity;

        assert.throws(

            () => prepararMedicionesActualesWestgard(datos),

            /valor de la medicion no es valido/

        );
    }
);

// prueba 25
ejecutarPrueba(
    "Conservar los identificadores y parametros utilizados",
    () => {

        const datos = crearDatosPrueba(1);

        const resultado =
            prepararMedicionesActualesWestgard(datos);

        const medicion = resultado.mediciones[0];

        assert.equal(

            medicion.medicionId,

            String(datos.medicionesActuales[0]._id)

        );

        assert.equal(

            medicion.corridaId,

            String(datos.corridaId)

        );

        assert.equal(

            medicion.parametroId,

            datos.parametrosPorNivel[0].parametroId

        );

        assert.equal(

            medicion.versionParametros,

            datos.parametrosPorNivel[0].parametroId

        );

        assert.equal(medicion.version, 1);

        assert.equal(medicion.mediaObjetivo, 100);

        assert.equal(
            medicion.desviacionEstandarObjetivo,
            2
        );

        assert.equal(medicion.esCorridaActual, true);
    }
);

// mostrar el resumen de las pruebas
console.log("\nRESUMEN DEL BLOQUE A\n");

console.log({

    totalPruebas,

    pruebasExitosas,

    pruebasFallidas,

    porcentajeExitoso:

        Number(

            (
                pruebasExitosas /
                totalPruebas * 100
            ).toFixed(2)

        ),

    pruebaExitosa:
        pruebasFallidas === 0

});

// establecer el codigo de salida
process.exitCode =
    pruebasFallidas === 0 ? 0 : 1;
