# CCE V2 — 4.6 seguimiento, eficacia y cierre

Flujo documental de demostracion, sin clasificacion clinica automatica.
No se consulta ni se escribe en CCI, ni se modifica un informe PEEC o una
evaluacion ya archivada. Se mantiene la base CCE de 12 colecciones/22 indices.

## API

Todas las rutas requieren token Firebase. Base /api/cce/v2/acciones-correctivas/:id.
POST en cada una de las siguientes rutas; cuerpo comun:
confirmar:true, versionPlan, huellaPlan, versionSeguimiento, huellaSeguimiento,
motivo. Los valores de version y huella provienen de la consulta del detalle.

- /iniciar-seguimiento: exige plan completo (investigacion, causa, accion,
  fechaSeguimiento) y una nueva version desde el ultimo ciclo iniciado.
- /ejecucion: fechaEjecucion en AAAA-MM-DD, evidenciaEjecucion y
  referenciaEvidencia (texto, folio o referencia de documento). Fecha no
  posterior a hoy ni anterior al inicio del seguimiento en el laboratorio.
- /verificar-eficacia: eficacia eficaz/no_eficaz; criterioEficacia,
  evidenciaEficacia y referenciaEvidencia. El revisor documenta la decision
  humana; no se comprobara automaticamente un documento o un resultado real.
- /replanificar: solo tras verificacion no eficaz; vuelve a abierta y
  restablece la eficacia actual a pendiente. Conserva cada evento anterior
  en el historial. Exige un cambio del plan para volver a iniciar.
- /cerrar: solo tras verificacion eficaz documentada. No es una autorizacion
  de uso clinico. La accion cerrada queda bloqueada para nuevos cambios.

Inicio, ejecucion y replanificacion: creador o responsable del caso. Verificacion
y cierre: se reutiliza la lista local opcional CCE_V2_ESTRATEGIA_AUTORIZADORES_UIDS
del punto 4.4; el usuario debe ser distinto del creador y del responsable.
La lista vacia impide decidir eficacia/cerrar. No configurar permisos ni cuentas
reales automaticamente. No se implementan firmas digitales, roles de
produccion, carga de archivos ni verificacion automatica de referencias.
La fecha programada de seguimiento no obliga a esperar si existe evidencia
real documentada antes de la fecha prevista.

Cada evento se conserva como JSON canonico con UID, fecha, version del plan,
huella de esa version, version del evento y huella anterior. Se reconstruye
el estado desde el historial y se comprueba que coincida con los campos
actuales. Guardado y auditoria se realizan en la misma transaccion.
Limite de 100 eventos por caso y 30 versiones de plan ya definido en 4.5;
son limites tecnicos de esta demo (no limites normativos).
El listado no retorna todas las instantaneas. El detalle devuelve el historial
completo, el estado documental y las huellas para la siguiente operacion.
Las huellas detectan inconsistencias, no impiden que un administrador altere
la totalidad de una cadena dentro de MongoDB.

## Pruebas

Ejecutar scripts/integrarSeguimientoAccionesCCE_V2.js, luego
scripts/pruebaCriteriosSeguimientoAccionesCCE_V2.js y
scripts/pruebaSeguimientoAccionesCCE_V2.js --datos-ficticios.
Prueba privada con responsables y revisor simulados e inyectados al servicio.
No cambia .env, no cambia la lista de Firebase y no consulta CCI. Requiere
base de pruebas vacia. Verifica ciclos, concurrentes, 12 eventos auditados,
cinco rutas sin token y limpieza de documentos exclusivamente ficticios.
