# API de evaluaciones CCE V2 (3.8)

Todas las rutas quedan detras del middleware Firebase CCE existente. Solo
en entorno local de demostracion y base cce_v2_integracion_test.

- GET /api/cce/v2/evaluaciones : lista resumida de registros guardados.
  Filtros opcionales resultadoId, procedimientoId, rondaId, estado, pagina,
  limite. Devuelve todas las versiones que coincidan, no solo la ultima.
- GET /api/cce/v2/evaluaciones/resultado/:resultadoId : historial por version
  descendente y versionActual (0 si no hay registros). pagina, limite.
- GET /api/cce/v2/evaluaciones/:id : detalle y evidencia reproducida con
  verificacion de huella. No consulta de nuevo CCI.
- POST /api/cce/v2/evaluaciones/resultado/:resultadoId : crea una version.

Ejemplo de solicitud (valores de demostracion, no limites clinicos):

```json
{
  "confirmar": true,
  "motivo": "Evaluacion exploratoria",
  "informeId": "000000000000000000000004",
  "informeVersion": 1,
  "versionAnterior": 0,
  "precisionCCI": {
    "nivelControl": "Nivel 1",
    "inicio": "2026-11-01",
    "fin": "2026-11-10",
    "criterio": {
      "minMediciones": 20,
      "minJornadas": 10,
      "justificacion": "Comparabilidad documentada para el ensayo",
      "escalaRazonConfirmada": true,
      "comparabilidadConfirmada": true
    }
  },
  "confirmacionesPEEC": {
    "escalaRazonConfirmada": true,
    "justificacionEscala": "Escala del mensurando documentada"
  },
  "criterioETa": {
    "aplicabilidadConfirmada": true,
    "justificacionAplicabilidad": "Aplicabilidad documentada para el ensayo"
  }
}
```

El usuario selecciona el nivel y el periodo anterior al procesamiento, pero
no suministra fecha PEEC, mediciones, CV, ETa, sigma ni identidad del analito.
Estos se obtienen del procedimiento, resultado revisado, informe vigente,
historia ETa y servicio CCI GET. El UID proviene del middleware. Los datos
cuantitativos incompletos quedan registrados como no_evaluable y se conservan
calculos parciales en evidencia. precisionCCI:null permite registrar que
no se ha seleccionado evidencia de precision. Para cualitativos, omitir
criterios numericos y precision; el resultado sera no_aplica_cualitativo.
No se modifica el resultado ni el dictamen del proveedor.

Para una nueva evaluacion enviar la versionActual del GET de historial en
versionAnterior. Una version desactualizada o discrepancia de fuentes
devuelve 409. No se reintenta automaticamente desde el cliente. El servicio
prelee fuentes, realiza GET CCI fuera de la transaccion, y despues vuelve
a leer y comprobar fuentes CCE bajo la transaccion. Adquiere los mismos
bloqueos de ronda abierta y procedimiento usados por el flujo CCE. La ronda
cerrada no se actualiza. La evaluacion y su auditoria se insertan juntas.
La lectura GET CCI no constituye una instantanea transaccional entre bases.
Una falla de transporte no se convierte en carencia de datos ni se guarda.
La evidencia archivada registra lo que se recupero durante la consulta.

La lista resumida no recalcula cada instantanea; el detalle si verifica.
No hay ruta de edicion o borrado. La verificacion no sustituye control de
acceso de produccion. Aun no se habilitan permisos diferenciados ni
dictamenes clinicos. El ensayo con --datos-ficticios usa CCI simulado
y persistencia real solo en la base de pruebas vacia; retira exclusivamente
los registros propios marcados, incluyendo las evaluaciones inmutables
mediante una excepcion de limpieza interna que no se expone por HTTP.
