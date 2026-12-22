# CCE V2 — 4.5 acciones correctivas

Registro de investigacion documental sobre resultados PEEC revisados. No crea
dictamenes clinicos, no determina causas automaticamente y no escribe en CCI.
Se conserva la base de pruebas CCE con 12 colecciones y 22 indices.

## API autenticada

- POST /api/cce/v2/acciones-correctivas/resultado/:id
  cuerpo: confirmar:true, motivo, responsableUid, informeId, informeVersion,
  evaluacionId (ID exacto de ultima evaluacion o null si no existe).
  El servicio recupera y verifica relaciones y originales de resultado, muestra,
  ronda, procedimiento, informe y, cuando existe, evaluacion. Puede investigar
  resultados de procedimientos retirados o rondas cerradas sin reabrirlas.
  Se admite cualquier resultado revisado con motivo humano; no se presume que
  un indicador sea un dictamen del proveedor. La instantanea de apertura es
  historica y no se sustituye aunque posteriormente cambie un informe.
- POST /api/cce/v2/acciones-correctivas/:id/plan
  cuerpo: confirmar:true, versionPlan, huellaOrigen, motivoEdicion, investigacion,
  causa, accion, fechaSeguimiento. Los cuatro ultimos campos aceptan null
  cuando el dato aun no esta disponible; al menos uno debe ser no nulo.
  Es una captura completa de la revision actual del plan, no un parche parcial.
  fechaSeguimiento es AAAA-MM-DD (hoy o posterior en la zona del laboratorio).
  Se almacena como fecha de calendario UTC a medianoche, no hora de cita.
  Cada guardado registra la version, UID, fecha, motivo y contenido completo
  en el historial del caso. Se verifica el encadenamiento SHA-256 y coincidencia
  del contenido actual. La auditoria conserva UID, version y huella.
- GET /api/cce/v2/acciones-correctivas/:id
- GET /api/cce/v2/acciones-correctivas?procedimientoId=...&resultadoId=...&responsableUid=...&estado=abierta&pagina=1&limite=50

Restricciones de esta implementacion: una accion sin cerrar por resultado
(control transaccional, no indice nuevo), hasta 30 versiones de plan, responsable
pertenece a la lista Firebase de pruebas; solo creador o responsable pueden
registrar avances. No se cambia responsable, motivo ni fuente de apertura,
no se elimina una accion y no se cierran casos en este punto. El esquema
conserva compatibilidad con pruebas antiguas sin instantanea, pero la API
no permite registrar acciones sin ella ni consultar su evidencia como valida.

La huella detecta alteraciones incoherentes, no es firma digital ni defensa
contra el administrador de MongoDB. En 4.6 se implementa inicio de seguimiento,
evidencia de ejecucion, evaluacion humana de eficacia y cierre condicionado.
No se configuran roles de produccion ni se utilizan datos clinicos reales.

## Pruebas
Integrar con scripts/integrarAccionesCorrectivasCCE_V2.js. Ejecutar
scripts/pruebaCriteriosAccionesCorrectivasCCE_V2.js y
scripts/pruebaAccionesCorrectivasCCE_V2.js --datos-ficticios en la base CCE
vacia. Los responsables son ficticios; no cambia Firebase ni .env.
Se prueban aperturas concurrentes, plan parcial/versionado, autorizaciones
de prueba, consultas y rutas sin token; limpieza exclusiva transaccional.
