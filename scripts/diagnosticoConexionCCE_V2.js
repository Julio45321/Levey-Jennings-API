'use strict';
const { cargarEntornoCCE_V2 } = require('../config/entornoCCE_V2');
async function ejecutar() {
    let db;
    try {
        cargarEntornoCCE_V2();
        db = require('../config/databaseCCE_V2');
        const cn = await db.abrirConexionCCE_V2();
        const d = await db.diagnosticarPermisosCCE_V2(cn);
        console.log('CONEXION DE DIAGNOSTICO:', d.base);
        console.log('Topologia:', d.topologia);
        console.log('Usuario autenticado:', d.autenticacionVerificada);
        console.log('Rol readWrite en CCE V2:', d.escrituraCCE);
        console.log('Roles exclusivos de CCE V2:', d.permisosExclusivosCCE);
        console.log('No se escribieron documentos ni se crearon colecciones.');
        if (!d.permisosExclusivosCCE) {
            console.log('BLOQUEADO: configurar usuario dedicado a cce_v2_integracion_test antes de habilitar escrituras.');
            process.exitCode = 2;
        }
    } catch (err) {
        // El driver puede incluir datos sensibles en sus mensajes; solo reportar el tipo.
        console.error('DIAGNOSTICO NO COMPLETADO:', err.name, 'codigo:', typeof err.code === 'number' ? err.code : 'no disponible');
        process.exitCode = 1;
    } finally {
        if (db) await db.cerrarDBCCE_V2().catch(() => {});
    }
}
ejecutar();
