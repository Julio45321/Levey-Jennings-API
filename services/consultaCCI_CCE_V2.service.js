'use strict';
// No importar modelos, conexiones ni servicios de escritura del CCI.
const BASE = 'http://127.0.0.1:3000';
const BASE_CCI = 'cci_v2_integracion_test';
const singular = Object.freeze({ ubicaciones: 'ubicacion', departamentos: 'departamento', equipos: 'equipo', analitos: 'analito' });
const error = (status, mensaje) => Object.assign(new Error(mensaje), { status, esErrorCCE: true });
function id(v) { if (typeof v !== 'string' || !/^[a-f0-9]{24}$/i.test(v)) throw error(400, 'Identificador CCI invalido.'); return v.toLowerCase(); }
function idOrigen(v) { try { return id(v); } catch { throw error(502, 'Identidad CCI incompleta.'); } }
function texto(v, max, opcional = false) {
    if (opcional && (v === undefined || v === null || v === '')) return null;
    if (typeof v !== 'string' || !v.trim() || v.trim().length > max) throw error(502, 'Catalogo CCI incompatible.');
    return v.trim();
}
function cabecera(v) {
    if (typeof v !== 'string' || v.length > 16391 || !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(v)) throw error(401, 'Token de acceso CCI no disponible.');
    return v;
}
function proyectar(tipo, x) {
    if (!x || typeof x !== 'object' || Array.isArray(x) || typeof x.activo !== 'boolean') throw error(502, 'Catalogo CCI incompatible.');
    const out = { _id: idOrigen(x._id), nombre: texto(x.nombre, 100), activo: x.activo };
    if (tipo === 'departamentos') { out.ubicacionId = x.ubicacionId == null ? null : idOrigen(x.ubicacionId); out.codigo = texto(x.codigo, 30); }
    if (tipo === 'equipos') Object.assign(out, { departamentoId: idOrigen(x.departamentoId), codigo: texto(x.codigo, 30), numeroSerie: texto(x.numeroSerie, 100), modelo: texto(x.modelo, 100), marca: texto(x.marca, 100) });
    if (tipo === 'analitos') {
        if (!Number.isSafeInteger(x.versionConfiguracion) || x.versionConfiguracion < 1) throw error(502, 'Version CCI invalida.');
        Object.assign(out, { departamentoId: idOrigen(x.departamentoId), equipoId: idOrigen(x.equipoId), codigo: texto(x.codigo, 30),
            unidadMedida: texto(x.unidadMedida, 50), metodo: texto(x.metodo, 200, true), versionConfiguracion: x.versionConfiguracion });
        if (x.nivelesControl !== undefined) {
            const ns = x.nivelesControl;
            if (!Array.isArray(ns) || ns.length < 1 || ns.length > 3 ||
                ns.some(n => !n || !['Nivel 1','Nivel 2','Nivel 3'].includes(n.nivelControl) || !['bajo','normal','alto'].includes(n.tipoNivel)) ||
                new Set(ns.map(n => n.nivelControl)).size !== ns.length || ![1,2].includes(x.medicionesPorNivel))
                throw error(502, 'Niveles de control CCI incompatibles.');
            out.nivelesControl = ns.map(n => ({ nivelControl: n.nivelControl, tipoNivel: n.tipoNivel }));
            out.medicionesPorNivel = x.medicionesPorNivel;
        }
    }
    return out;
}
function activo(x) { if (!x.activo) throw error(409, 'Registro CCI inactivo.'); return x; }
async function jsonLimitado(r) {
    const max = 5 * 1024 * 1024;
    if (!(r.headers.get('content-type') || '').toLowerCase().includes('application/json') || Number(r.headers.get('content-length') || 0) > max || !r.body) throw error(502, 'Respuesta CCI incompatible.');
    const lector = r.body.getReader(); const partes = []; let cantidad = 0;
    try {
        while (true) {
            const { done, value } = await lector.read(); if (done) break;
            cantidad += value.byteLength;
            if (cantidad > max) { await lector.cancel(); throw error(502, 'Respuesta CCI demasiado grande.'); }
            partes.push(Buffer.from(value));
        }
        return JSON.parse(Buffer.concat(partes).toString('utf8'));
    } catch (e) { if (e.esErrorCCE) throw e; throw error(502, 'Respuesta CCI invalida.'); }
    finally { lector.releaseLock(); }
}
function crearConsultaCCI(fetchImpl = globalThis.fetch) {
    if (typeof fetchImpl !== 'function') throw new Error('Fetch no disponible.');
    async function get(path, auth) {
        // Las rutas se construyen solo con constantes e identificadores validados, nunca URLs del cliente.
        cabecera(auth);
        let r;
        try {
            r = await fetchImpl(BASE + path, {
                method: 'GET', headers: { Authorization: auth, Accept: 'application/json' },
                credentials: 'omit', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000)
            });
        } catch { throw error(503, 'CCI local no disponible.'); }
        if (!r.ok) {
            await r.body?.cancel().catch(() => {});
            if ([401, 403].includes(r.status)) throw error(r.status, 'Acceso al CCI no autorizado.');
            if (r.status === 404) throw error(404, 'Registro CCI no encontrado.');
            throw error(503, 'CCI local no disponible.');
        }
        return jsonLimitado(r);
    }
    async function verificar(auth) {
        const e = await get('/api/sistema/estado', auth);
        if (!e || e.estado !== 'operativo' || e.modoPruebas !== true || e.mongoDBConectado !== true || e.baseDatos !== BASE_CCI)
            throw error(503, 'CCI de pruebas incompatible.');
        return { base: BASE_CCI, soloLectura: true };
    }
    async function uno(tipo, identificador, auth) {
        const clave = id(identificador);
        const r = await get('/api/' + tipo + '/' + clave, auth);
        const x = proyectar(tipo, r?.[singular[tipo]]);
        if (x._id !== clave) throw error(502, 'Identidad CCI incompatible.');
        return x;
    }
    async function lista(tipo, auth, q = '') {
        const r = await get('/api/' + tipo + '?incluirInactivos=false' + q, auth);
        if (!Array.isArray(r?.[tipo]) || r[tipo].length > 20000 || r.total !== r[tipo].length) throw error(502, 'Listado CCI incompatible.');
        const xs = r[tipo].map(x => proyectar(tipo, x));
        if (new Set(xs.map(x => x._id)).size !== xs.length) throw error(502, 'Identidades CCI duplicadas.');
        return xs.filter(x => x.activo);
    }
    async function ubicaciones(auth) { await verificar(auth); return lista('ubicaciones', auth); }
    async function departamentos(ubicacionId, auth) {
        const clave = id(ubicacionId);
        await verificar(auth); activo(await uno('ubicaciones', clave, auth));
        return (await lista('departamentos', auth)).filter(x => x.ubicacionId === clave);
    }
    async function equipos(departamentoId, auth) {
        const clave = id(departamentoId);
        await verificar(auth);
        const d = activo(await uno('departamentos', clave, auth));
        if (!d.ubicacionId) throw error(409, 'Departamento sin laboratorio asociado.');
        activo(await uno('ubicaciones', d.ubicacionId, auth));
        return (await lista('equipos', auth, '&departamentoId=' + clave)).filter(x => x.departamentoId === clave);
    }
    async function analitos(equipoId, auth) {
        const clave = id(equipoId);
        await verificar(auth);
        const e = activo(await uno('equipos', clave, auth));
        const d = activo(await uno('departamentos', e.departamentoId, auth));
        if (!d.ubicacionId) throw error(409, 'Departamento sin laboratorio asociado.');
        activo(await uno('ubicaciones', d.ubicacionId, auth));
        return (await lista('analitos', auth, '&equipoId=' + clave + '&departamentoId=' + d._id)).filter(x => x.equipoId === clave && x.departamentoId === d._id);
    }
    async function identidad(analitoId, auth) {
        const clave = id(analitoId);
        await verificar(auth);
        const a = activo(await uno('analitos', clave, auth));
        const e = activo(await uno('equipos', a.equipoId, auth));
        const d = activo(await uno('departamentos', a.departamentoId, auth));
        if (e.departamentoId !== d._id || !d.ubicacionId) throw error(409, 'Relaciones de catalogo CCI incompatibles.');
        const u = activo(await uno('ubicaciones', d.ubicacionId, auth));
        // Segunda lectura para detectar cambios durante la consulta de la identidad.
        const actual = activo(await uno('analitos', clave, auth));
        if (JSON.stringify(a) !== JSON.stringify(actual)) throw error(409, 'La configuracion del analito cambio. Repita la consulta.');
        return { ubicacionId: u._id, departamentoId: d._id, equipoId: e._id, analitoId: a._id,
            versionConfiguracionCCI: a.versionConfiguracion, laboratorio: u.nombre, departamento: d.nombre,
            equipo: e.nombre, analito: a.nombre, numeroSerie: e.numeroSerie, metodoCCI: a.metodo, unidadCCI: a.unidadMedida };
    }
    async function configuracion(analitoId, auth) {
        const info = await identidad(analitoId, auth);
        const a = activo(await uno('analitos', info.analitoId, auth));
        if (a.versionConfiguracion !== info.versionConfiguracionCCI || a.departamentoId !== info.departamentoId ||
            a.equipoId !== info.equipoId || a.unidadMedida !== info.unidadCCI || a.metodo !== info.metodoCCI || a.nombre !== info.analito)
            throw error(409, 'La configuracion del analito cambio. Repita la consulta.');
        if (!a.nivelesControl) throw error(409, 'El analito no tiene niveles de control disponibles.');
        return { identidadCCI: info, nivelesControl: a.nivelesControl, medicionesPorNivel: a.medicionesPorNivel };
    }
    return Object.freeze({ verificar, ubicaciones, departamentos, equipos, analitos, identidad, configuracion });
}
module.exports = { crearConsultaCCI, consultaCCI: crearConsultaCCI() };
