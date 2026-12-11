const { validarIdentidadesPorNivel } = require("../utils/identidadesCorridaPorNivel");
const { evaluarMedicionDiana } = require('./parametrosDiana.service');
const { validarIdentidadEstadisticaCCI_V2 } = require('../utils/validarIdentidadEstadisticaCCI_V2');

// preparar evaluaciones sin modificar ni guardar los documentos de origen
async function prepararTrazabilidadDiana({ corrida, mediciones, session } = {}) {
    if (!session || !session.inTransaction()) throw new Error('Se requiere una transaccion activa.');
    const independientes = corrida.controles?.length ? validarIdentidadesPorNivel(corrida, corrida.niveles.map(n => n.nombre)) : null;
    const identidad = independientes ? null : validarIdentidadEstadisticaCCI_V2(corrida);
    if (!Array.isArray(mediciones) || !Array.isArray(corrida.niveles) || !Number.isSafeInteger(corrida.N) || corrida.N < 1 || corrida.N > 6 || mediciones.length !== corrida.N) throw new Error('Cantidad de mediciones invalida.');
    const niveles = new Map();
    for (const n of corrida.niveles) {
        const cantidad = n.cantidadMediciones ?? corrida.medicionesPorNivel;
        if (!['Nivel 1','Nivel 2','Nivel 3'].includes(n.nombre) || niveles.has(n.nombre) || ![1,2].includes(cantidad)) throw new Error('Configuracion de niveles invalida.');
        niveles.set(n.nombre, cantidad);
    }
    const vistos = new Set();
    const ids = new Set();
    const fecha = d => { if (!(d instanceof Date) || !Number.isFinite(d.getTime())) throw new Error('Fecha invalida.'); return d.toISOString().slice(0,10); };
    const dia = fecha(corrida.fechaCorrida);
    for (const m of mediciones) {
        const i = validarIdentidadEstadisticaCCI_V2(m);
        const clave = `${m.nivelControl}:${m.numeroMedicion}`;
        if (i.claveEstadistica !== (independientes ? independientes.get(m.nivelControl)?.claveEstadistica : identidad.claveEstadistica) || !corrida._id || String(m.corridaId) !== String(corrida._id) || !m._id || ids.has(String(m._id)) || fecha(m.fecha) !== dia || !Number.isFinite(m.valor) || !niveles.has(m.nivelControl) || !Number.isSafeInteger(m.numeroMedicion) || m.numeroMedicion < 1 || m.numeroMedicion > niveles.get(m.nivelControl) || vistos.has(clave) || m.evaluacionDiana != null) throw new Error('Medicion incompatible o duplicada.');
        vistos.add(clave); ids.add(String(m._id));
    }
    if ([...niveles.values()].reduce((a,b)=>a+b,0) !== mediciones.length || corrida.resumenDiana != null) throw new Error('Corrida incompleta o previamente evaluada.');
    const fechaEvaluacion = new Date();
    const resumenDiana = {totalMediciones:mediciones.length,dentroRango:0,debajoRango:0,encimaRango:0,estado:'dentro_rango',fechaEvaluacion};
    const evaluaciones = [];
    for (const m of mediciones) {
        const identidadNivel = independientes ? independientes.get(m.nivelControl) : identidad;
        const resultado = await evaluarMedicionDiana({valor:m.valor,cicloId:identidadNivel.cicloEstadisticoId,nivelControl:m.nivelControl,session});
        if (resultado.claveEstadistica !== identidadNivel.claveEstadistica || resultado.nivelControl !== m.nivelControl || resultado.valor !== m.valor) throw new Error('Evaluacion DIANA incompatible.');
        const contador = {dentro_rango:'dentroRango',debajo_rango:'debajoRango',encima_rango:'encimaRango'}[resultado.estado];
        if (!contador) throw new Error('Estado DIANA invalido.');
        resumenDiana[contador]++;
        evaluaciones.push({medicionId:String(m._id),evaluacionDiana:{...resultado,fechaEvaluacion}});
    }
    if (resumenDiana.debajoRango + resumenDiana.encimaRango > 0) resumenDiana.estado = 'fuera_rango';
    return {evaluaciones,resumenDiana};
}
module.exports = { prepararTrazabilidadDiana };
