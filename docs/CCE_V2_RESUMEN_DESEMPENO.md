# CCE V2 — 4.7 historial y resumen de desempeno

GET autenticado /api/cce/v2/desempeno/procedimiento/:id?desde=AAAA-MM-DD&hasta=AAAA-MM-DD

Consulta de solo lectura, con sesion transaccional consistente en CCE.
No toca CCI, no recalcula precision CCI ni genera dictamenes. No agrega
colecciones ni indices. Los filtros de fechas se aplican exclusivamente a la
fecha de procesamiento PEEC (dias inclusivos), y a un ID/version de procedimiento
concreto, incluidos procedimientos retirados. Los estados reflejan el momento
de consulta, no una reconstruccion de un corte al final del periodo.

Devuelve:
- Identidad del procedimiento, periodo y alcance.
- Resultados, estado de procesamiento, muestra/ronda, originales del resultado,
  informe y datos/dictamen del proveedor separados.
- Ultima evaluacion por resultado, total de versiones, motivos, nivel,
  ETa, metricas y decimales archivados. Si esta ausente, no evaluable o
  desactualizada, no sustituye con una evaluacion previa ni inventa ceros.
  Si la evidencia no concuerda con la version vigente del resultado/informe,
  conserva referencia a la ultima evaluacion, marca desactualizada y no publica
  sus metricas como actuales. Una inconsistencia estructural bloquea la consulta.
- Todas las versiones de estrategias del procedimiento (independientemente del
  intervalo PEEC), incluida la autorizada documentalmente. Revalida las fuentes
  archivadas de esa estrategia aun si quedan fuera del periodo; evidencia
  desactualizada no cambia su estado documental ni implica un dictamen clinico.
- Acciones correctivas asociadas a los resultados del intervalo, estado actual,
  seguimiento pendiente/vencido y si su informe de origen coincide con el
  informe vigente. Vencido significa fecha programada anterior al dia local y
  accion no cerrada. No cambia el estado de ninguna accion.
- Recuentos por estado, comparacion ETa exclusivamente entre evaluaciones
  completas vigentes, sin porcentaje o promedio agregado de Sigma/sesgo/CV.
  El recuento ETa no es dictamen del PEEC ni clasificacion automatica.

Los detalles completos y versiones anteriores se consultan con las rutas de
evaluaciones, graficas, estrategias y acciones ya desarrolladas. Este resumen
no sustituye sus instantaneas ni el historial de auditoria. No se muestra
ninguna tasa inventada para datos faltantes ni un cero como ausencia.
Limites tecnicos: 366 dias, 120 resultados, 250 acciones vinculadas al periodo y
500 versiones de estrategia; ante exceso devuelve error en lugar de truncar.
No son limites normativos. Se debe reducir el periodo para resultados/acciones.

## Verificacion
Integrar con scripts/integrarResumenDesempenoCCE_V2.js.
Ejecutar scripts/pruebaCriteriosResumenDesempenoCCE_V2.js y
scripts/pruebaResumenDesempenoCCE_V2.js --datos-ficticios. Requiere base vacia.
La prueba integra propuestas, autorizacion y acciones con responsables
ficticios, sin alterar permisos Firebase ni .env. Verifica datos ausentes,
versiones, evidencia desactualizada, filtros y ausencia de escrituras
por las consultas. El ensayo elimina unicamente sus datos ficticios.
