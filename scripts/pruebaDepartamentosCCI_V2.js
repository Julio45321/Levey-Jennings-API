require("dotenv").config({ quiet: true });

const mongoose = require("mongoose");
const conectarDB = require("../config/database");
const Departamento = require("../models/departamento");

const prefijo = "T-" + new mongoose.Types.ObjectId().toString();
const ids = [];

let correctas = 0;
let fallidas = 0;

function comprobar(nombre, condicion) {
    if (condicion) {
        correctas++;
        console.log("Correcto:", nombre);
    } else {
        fallidas++;
        console.error("Incorrecto:", nombre);
    }
}

function datosValidos() {
    return {
        nombre: "Departamento ficticio " + prefijo,
        codigo: prefijo,
        descripcion: "Departamento de pruebas CCI V2",
        orden: 1,
        activo: true,
        creadoPor: "usuario-prueba-cci-v2"
    };
}

async function comprobarDuplicado(nombre, datos) {
    const documento = new Departamento(datos);
    ids.push(documento._id);

    try {
        await documento.save();
        comprobar(nombre, false);
    } catch (error) {
        comprobar(nombre, error.code === 11000);
    }
}

// comprobar errores de validacion de un campo
async function tieneErrorValidacion(documento, campo) {
    try {
        await documento.validate();
        return false;
    } catch (error) {
        if (error.name !== "ValidationError") {
            throw error;
        }

        return Boolean(error.errors?.[campo]);
    }
}

async function ejecutar() {
    try {
        await conectarDB();

        if (mongoose.connection.name !== "cci_v2_integracion_test") {
            throw new Error("Base de datos incorrecta");
        }

        // comprobar los indices del modelo
        await Departamento.createIndexes();

        const indices = await Departamento.collection.indexes();

        comprobar(
            "Indice unico de codigo",
            indices.some(i => i.key.codigo === 1 && i.unique === true)
        );

        comprobar(
            "Indice unico de nombre",
            indices.some(i =>
                i.key.nombre === 1 &&
                i.unique === true &&
                i.collation?.strength === 2
            )
        );

        // validar los campos obligatorios
        const sinNombre = new Departamento({
            ...datosValidos(),
            nombre: ""
        });

        comprobar(
            "Rechaza nombre vacio",
            Boolean(sinNombre.validateSync()?.errors.nombre)
        );

        const sinCodigo = new Departamento({
            ...datosValidos(),
            codigo: ""
        });

        comprobar(
            "Rechaza codigo vacio",
            Boolean(sinCodigo.validateSync()?.errors.codigo)
        );

        const codigoInvalido = new Departamento({
            ...datosValidos(),
            codigo: "CODIGO INVALIDO!"
        });

        comprobar(
            "Rechaza codigo invalido",
            Boolean(codigoInvalido.validateSync()?.errors.codigo)
        );

        const sinResponsable = new Departamento({
            ...datosValidos(),
            creadoPor: ""
        });

        comprobar(
            "Rechaza registro sin responsable",
            Boolean(sinResponsable.validateSync()?.errors.creadoPor)
        );

        // validar el orden de visualizacion
        const ordenNegativo = new Departamento({
            ...datosValidos(),
            orden: -1
        });

        comprobar(
            "Rechaza orden negativo",
            Boolean(ordenNegativo.validateSync()?.errors.orden)
        );

        const ordenDecimal = new Departamento({
            ...datosValidos(),
            orden: 1.5
        });

        comprobar(
            "Rechaza orden decimal",
            Boolean(ordenDecimal.validateSync()?.errors.orden)
        );

        // comprobar la normalizacion del codigo
        const normalizado = new Departamento({
            ...datosValidos(),
            codigo: "  quimica-clinica  "
        });

        comprobar(
            "Normaliza codigo a mayusculas",
            normalizado.codigo === "QUIMICA-CLINICA"
        );

        // comprobar los valores predeterminados
        const predeterminado = new Departamento({
            nombre: "Departamento temporal",
            codigo: "TEMPORAL",
            creadoPor: "usuario-prueba"
        });

        comprobar(
            "Valores predeterminados correctos",
            predeterminado.activo === true &&
            predeterminado.orden === 0 &&
            predeterminado.descripcion === ""
        );

        // registrar un departamento ficticio
        const departamento = new Departamento(datosValidos());

        ids.push(departamento._id);

        await departamento.save();

        comprobar(
            "Registro correcto en mongodb",
            !departamento.isNew
        );

        const recuperado = await Departamento.findById(departamento._id);

        comprobar(
            "Recuperacion correcta del departamento",
            recuperado !== null &&
            recuperado.codigo === departamento.codigo
        );

        comprobar(
            "Fechas automaticas correctas",
            recuperado?.createdAt instanceof Date &&
            recuperado?.updatedAt instanceof Date
        );

        // comprobar la proteccion contra duplicados
        await comprobarDuplicado(
            "Rechaza codigo duplicado",
            {
                ...datosValidos(),
                nombre: "Otro departamento " + prefijo
            }
        );

        await comprobarDuplicado(
            "Rechaza nombre duplicado sin distinguir mayusculas",
            {
                ...datosValidos(),
                nombre: datosValidos().nombre.toUpperCase(),
                codigo: prefijo + "-2"
            }
        );

        // actualizar y desactivar sin eliminar
        departamento.activo = false;
        departamento.actualizadoPor = "usuario-prueba-actualizacion";

        await departamento.save();

        const actualizado = await Departamento.findById(
            departamento._id
        );

        comprobar(
            "Desactivacion correcta sin eliminar",
            actualizado !== null &&
            actualizado.activo === false
        );

        comprobar(
            "Responsable de actualizacion registrado",
            actualizado?.actualizadoPor ===
                "usuario-prueba-actualizacion"
        );

    } catch (error) {
        fallidas++;
        console.error("Error inesperado:", error.name, error.code ?? "");

    } finally {
        try {
            // eliminar exclusivamente los documentos de esta prueba
            if (mongoose.connection.readyState === 1 &&
                mongoose.connection.name === "cci_v2_integracion_test") {

                await Departamento.deleteMany({
                    _id: { $in: ids }
                });

                const restantes = await Departamento.countDocuments({
                    _id: { $in: ids }
                });

                comprobar(
                    "Limpieza de documentos ficticios",
                    restantes === 0
                );
            }

        } catch (error) {
            fallidas++;
            console.error("Error durante la limpieza:", error.name);
        }

        await mongoose.disconnect();

        console.log("\nRESUMEN FINAL CCI V2 DEPARTAMENTOS");

        console.log({
            totalPruebas: correctas + fallidas,
            pruebasExitosas: correctas,
            pruebasFallidas: fallidas
        });

        console.log("Conexion cerrada");

        if (fallidas > 0 || correctas !== 18) {
            process.exitCode = 1;
        }
    }
}

ejecutar();