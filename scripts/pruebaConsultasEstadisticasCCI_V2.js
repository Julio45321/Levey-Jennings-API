
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const {
    generarIdentidadEstadistica
} = require("../utils/identidadEstadisticaCCI_V2");

const {
    construirConsultaEstadistica
} = require("../utils/consultasEstadisticasCCI_V2");

// conservar la configuracion original

const entornoAnterior = process.env.CCI_V2_ENABLED;

process.env.CCI_V2_ENABLED = "true";

// definir los identificadores de prueba

const ids = {

    departamento: "111111111111111111111111",

    analito: "222222222222222222222222",

    equipo: "333333333333333333333333",

    reactivoA: "444444444444444444444444",

    reactivoB: "555555555555555555555555",

    cicloA: "666666666666666666666666",

    cicloB: "777777777777777777777777",

    cicloC: "888888888888888888888888"
};

// inicializar los contadores

let totalPruebas = 0;
let pruebasExitosas = 0;
let pruebasFallidas = 0;

// construir los datos de prueba

function crearIdentidad(cambios = {}) {

    const datos = {

        departamentoId: ids.departamento,

        analitoId: ids.analito,

        equipoId: ids.equipo,

        reactivoIds: [ids.reactivoA],

        loteControl: "CONTROL-001",

        versionConfiguracion: 1,

        cicloEstadisticoId: ids.cicloA,

        ...cambios
    };

    const identidad =
        generarIdentidadEstadistica(datos);

    return {

        prueba: "Glucosa",

        equipo: "Analizador demo",

        lote: datos.loteControl,

        nivelControl: "Nivel 1",

        ...datos,

        claveEstadistica:
            identidad.claveEstadistica
    };
}

// construir una identificacion anterior

function crearIdentidadAnterior() {

    return {

        prueba: "Glucosa",

        equipo: "Analizador demo",

        lote: "CONTROL-001",

        nivelControl: "Nivel 1"
    };
}

// ejecutar una prueba individual

function probar(nombre, funcion) {

    totalPruebas++;

    try {

        funcion();

        pruebasExitosas++;

        console.log(
            `CORRECTO ${totalPruebas}: ${nombre}`
        );

    } catch (error) {

        pruebasFallidas++;

        console.error(
            `ERROR ${totalPruebas}: ${nombre}`
        );

        console.error(error.message);
    }
}

// comprobar el rechazo de una consulta

function comprobarRechazo(datos, opciones) {

    assert.throws(

        () => construirConsultaEstadistica(
            datos,
            opciones
        ),

        error => error.status === 400
    );
}

// comprobar la ausencia de conexion

assert.equal(
    mongoose.connection.readyState,
    0
);

try {

    console.log(
        "\nBLOQUE A: CONSTRUCCION DE CONSULTAS\n"
    );

    probar("Construir consulta completa por nivel", () => {

        const datos = crearIdentidad();

        const filtro =
            construirConsultaEstadistica(datos);

        assert.deepEqual(filtro, {

            claveEstadistica:
                datos.claveEstadistica,

            cicloEstadisticoId: ids.cicloA,

            departamentoId: ids.departamento,

            analitoId: ids.analito,

            equipoId: ids.equipo,

            versionConfiguracion: 1,

            nivelControl: "Nivel 1"
        });
    });

    probar("Construir consulta sin nivel", () => {

        const filtro =
            construirConsultaEstadistica(

                crearIdentidad(),

                { porNivel: false }
            );

        assert.equal(
            Object.hasOwn(filtro, "nivelControl"),
            false
        );

        assert.equal(
            Object.keys(filtro).length,
            6
        );
    });

    probar("Aceptar identificadores ObjectId", () => {

        const datos = crearIdentidad();

        for (const campo of [

            "departamentoId",

            "analitoId",

            "equipoId",

            "cicloEstadisticoId"
        ]) {

            datos[campo] =
                new mongoose.Types.ObjectId(
                    datos[campo]
                );
        }

        datos.reactivoIds =
            datos.reactivoIds.map(
                id => new mongoose.Types.ObjectId(id)
            );

        const filtro =
            construirConsultaEstadistica(datos);

        assert.equal(
            filtro.cicloEstadisticoId,
            ids.cicloA
        );
    });

    probar("Normalizar espacios del nivel", () => {

        const datos = crearIdentidad();

        datos.nivelControl = "  Nivel 1  ";

        const filtro =
            construirConsultaEstadistica(datos);

        assert.equal(
            filtro.nivelControl,
            "Nivel 1"
        );
    });

    probar("No depender de los nombres anteriores", () => {

        const datos = crearIdentidad();

        delete datos.prueba;
        delete datos.equipo;
        delete datos.lote;

        const filtro =
            construirConsultaEstadistica(datos);

        assert.equal(
            filtro.analitoId,
            ids.analito
        );

        for (const campo of [

            "prueba",

            "equipo",

            "lote"
        ]) {

            assert.equal(
                Object.hasOwn(filtro, campo),
                false
            );
        }
    });

    probar("No modificar los datos originales", () => {

        const datos = crearIdentidad();

        const copia = structuredClone(datos);

        construirConsultaEstadistica(datos);

        assert.deepEqual(datos, copia);
    });

    probar("No incorporar operadores adicionales", () => {

        const datos = {

            ...crearIdentidad(),

            $or: [{}],

            $where: "true",

            estado: { $ne: null }
        };

        const filtro =
            construirConsultaEstadistica(datos);

        for (const campo of [

            "$or",

            "$where",

            "estado"
        ]) {

            assert.equal(
                Object.hasOwn(filtro, campo),
                false
            );
        }
    });

    probar("Generar consultas deterministas", () => {

        const datos = crearIdentidad();

        assert.deepEqual(

            construirConsultaEstadistica(datos),

            construirConsultaEstadistica(datos)
        );
    });

    console.log(
        "\nBLOQUE B: SEPARACION ESTADISTICA\n"
    );

    probar("Separar ciclos con los mismos reactivos", () => {

        const a = construirConsultaEstadistica(
            crearIdentidad()
        );

        const b = construirConsultaEstadistica(
            crearIdentidad({
                cicloEstadisticoId: ids.cicloB
            })
        );

        assert.notEqual(
            a.claveEstadistica,
            b.claveEstadistica
        );

        assert.notEqual(
            a.cicloEstadisticoId,
            b.cicloEstadisticoId
        );
    });

    probar("Separar cambios de reactivo", () => {

        const a = construirConsultaEstadistica(
            crearIdentidad()
        );

        const b = construirConsultaEstadistica(
            crearIdentidad({

                reactivoIds: [ids.reactivoB],

                cicloEstadisticoId: ids.cicloB
            })
        );

        assert.notEqual(
            a.claveEstadistica,
            b.claveEstadistica
        );
    });

    probar("Separar cambios de lote de control", () => {

        const a = construirConsultaEstadistica(
            crearIdentidad()
        );

        const b = construirConsultaEstadistica(
            crearIdentidad({

                loteControl: "CONTROL-002",

                cicloEstadisticoId: ids.cicloB
            })
        );

        assert.notEqual(
            a.claveEstadistica,
            b.claveEstadistica
        );
    });

    probar("Separar cambios de configuracion", () => {

        const a = construirConsultaEstadistica(
            crearIdentidad()
        );

        const b = construirConsultaEstadistica(
            crearIdentidad({

                versionConfiguracion: 2,

                cicloEstadisticoId: ids.cicloB
            })
        );

        assert.notEqual(
            a.claveEstadistica,
            b.claveEstadistica
        );

        assert.equal(
            b.versionConfiguracion,
            2
        );
    });

    probar("Separar retorno al reactivo anterior A-B-A", () => {

        const a = construirConsultaEstadistica(
            crearIdentidad()
        );

        const b = construirConsultaEstadistica(
            crearIdentidad({

                reactivoIds: [ids.reactivoB],

                cicloEstadisticoId: ids.cicloB
            })
        );

        const c = construirConsultaEstadistica(
            crearIdentidad({

                reactivoIds: [ids.reactivoA],

                cicloEstadisticoId: ids.cicloC
            })
        );

        assert.equal(

            new Set([

                a.claveEstadistica,

                b.claveEstadistica,

                c.claveEstadistica
            ]).size,

            3
        );
    });

    probar("Separar niveles del mismo ciclo", () => {

        const datos = crearIdentidad();

        const a =
            construirConsultaEstadistica(datos);

        const b =
            construirConsultaEstadistica({

                ...datos,

                nivelControl: "Nivel 2"
            });

        assert.equal(
            a.claveEstadistica,
            b.claveEstadistica
        );

        assert.notEqual(
            a.nivelControl,
            b.nivelControl
        );
    });

    probar("Conservar identidad al reordenar reactivos", () => {

        const datos = crearIdentidad({

            reactivoIds: [
                ids.reactivoA,
                ids.reactivoB
            ]
        });

        const a =
            construirConsultaEstadistica(datos);

        datos.reactivoIds.reverse();

        const b =
            construirConsultaEstadistica(datos);

        assert.deepEqual(a, b);
    });

    console.log(
        "\nBLOQUE C: VALIDACIONES Y PROTECCIONES\n"
    );

    probar("Rechazar datos nulos", () => {

        comprobarRechazo(null);
    });

    probar("Rechazar arreglos", () => {

        comprobarRechazo([]);
    });

    probar("Rechazar identificacion anterior en CCI V2", () => {

        comprobarRechazo(
            crearIdentidadAnterior()
        );
    });

    probar("Rechazar identidad sin ciclo", () => {

        const datos = crearIdentidad();

        delete datos.cicloEstadisticoId;

        comprobarRechazo(datos);
    });

    probar("Rechazar identidad sin clave", () => {

        const datos = crearIdentidad();

        delete datos.claveEstadistica;

        comprobarRechazo(datos);
    });

    probar("Rechazar clave estadistica incorrecta", () => {

        comprobarRechazo({

            ...crearIdentidad(),

            claveEstadistica: "a".repeat(64)
        });
    });

    probar("Rechazar operador como identificador", () => {

        comprobarRechazo({

            ...crearIdentidad(),

            analitoId: { $ne: null }
        });
    });

    probar("Rechazar cambio de ciclo sin actualizar clave", () => {

        comprobarRechazo({

            ...crearIdentidad(),

            cicloEstadisticoId: ids.cicloB
        });
    });

    probar("Rechazar nivel ausente", () => {

        const datos = crearIdentidad();

        delete datos.nivelControl;

        comprobarRechazo(datos);
    });

    probar("Rechazar nivel vacio u operador", () => {

        comprobarRechazo({

            ...crearIdentidad(),

            nivelControl: "   "
        });

        comprobarRechazo({

            ...crearIdentidad(),

            nivelControl: { $ne: null }
        });
    });

    console.log(
        "\nBLOQUE D: COMPATIBILIDAD ANTERIOR\n"
    );

    process.env.CCI_V2_ENABLED = "false";

    probar("Construir consulta anterior aislada", () => {

        const datos =
            crearIdentidadAnterior();

        assert.deepEqual(

            construirConsultaEstadistica(datos),

            {

                prueba: "Glucosa",

                lote: "CONTROL-001",

                equipo: "Analizador demo",

                claveEstadistica: null,

                nivelControl: "Nivel 1"
            }
        );
    });

    probar("Construir consulta anterior sin nivel", () => {

        const filtro =
            construirConsultaEstadistica(

                crearIdentidadAnterior(),

                { porNivel: false }
            );

        assert.equal(
            Object.hasOwn(filtro, "nivelControl"),
            false
        );

        assert.equal(
            filtro.claveEstadistica,
            null
        );
    });

    probar("Rechazar identificacion anterior incompleta", () => {

        const datos =
            crearIdentidadAnterior();

        delete datos.equipo;

        comprobarRechazo(datos);
    });

    probar("Mantener filtro V2 con entorno deshabilitado", () => {

        const datos = crearIdentidad();

        const filtro =
            construirConsultaEstadistica(datos);

        assert.equal(
            filtro.claveEstadistica,
            datos.claveEstadistica
        );

        assert.equal(
            filtro.cicloEstadisticoId,
            ids.cicloA
        );
    });

    probar("Rechazar identidad parcial en modo anterior", () => {

        comprobarRechazo({

            ...crearIdentidadAnterior(),

            cicloEstadisticoId: ids.cicloA
        });
    });

} finally {

    // restaurar la configuracion original

    if (entornoAnterior === undefined) {

        delete process.env.CCI_V2_ENABLED;

    } else {

        process.env.CCI_V2_ENABLED =
            entornoAnterior;
    }
}

// mostrar el resumen final

console.log("\n====================================");
console.log("RESUMEN FINAL CONSULTAS ESTADISTICAS CCI V2");
console.log("====================================\n");

console.log({

    totalPruebas,

    pruebasExitosas,

    pruebasFallidas,

    porcentajeExito: Number(
        (
            pruebasExitosas /
            totalPruebas * 100
        ).toFixed(2)
    ),

    conexionMongoDB:
        mongoose.connection.readyState,

    persistenciaRealizada: false
});

if (pruebasFallidas > 0) {

    process.exitCode = 1;
}
