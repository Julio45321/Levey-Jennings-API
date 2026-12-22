# CCE V2 – bloque 3.2: recuperación de precisión de CCI
Sólo DEMO. No modifica reglas ni datos del CCI. No habilita uso clínico.

## Interfaz técnica
`crearLectorPrecisionCCI(fetchImpl).consultar(procedimiento, solicitud, authorization)`.
El procedimiento se carga en el servidor desde CCE; no aceptar su identidad directamente del cliente.
Solicitud: nivelControl, periodo (inicio, fin, fechaProcesamientoPEEC), criterio (confirmaciones, mínimos y justificación) según el bloque 3.1.
En la futura integración HTTP, obtener fecha de procesamiento del resultado PEEC persistido, no de una fecha arbitraria enviada por el cliente.
La respuesta sólo contiene estadísticos si la evidencia recuperada satisface las verificaciones de la política y no hay bloqueos.
La media, DE muestral y CV se obtienen de valores observados, nunca de los objetivos Westgard o de los intervalos DIANA.

## Origen
Servidor CCI local 127.0.0.1:3000 y base cci_v2_integracion_test comprobados mediante API existente, Firebase Bearer.
- GET /api/sistema/estado y catálogos: identidad y entorno.
- GET /api/control/jornadas/rango: corridas, fechas, niveles, materiales e identificadores de mediciones.
- GET /api/control/corridas/:id: evidencia histórica almacenada de Westgard y mediciones; no recalcula.
- GET /api/control/parametros: versión validada y vinculada de cada parámetro objetivo.
- GET /api/control/jornadas/:id/usos-calibrador/:analitoId: eventos de calibración en el intervalo.

## Selección conservadora de esta demo
Sólo un nivel, un ciclo, una versión de parámetros y una condición analítica compatible. Se exige corrida de seguimiento aceptada, medición válida y Westgard completo sin alertas, fecha de evaluación antes del día PEEC, coherencia entre el resumen y el detalle, materiales completos y vigencia de parámetros. Si existen rechazos, advertencias, calibraciones, cambios incompatibles o evidencias insuficientes en el tramo, se bloquea el cálculo completo en lugar de eliminar selectivamente registros. No se sustituye por una DE de fabricante. Los resultados históricos sin la trazabilidad necesaria pueden no ser evaluables.
El intervalo puede tener hasta 366 días; límite operativo de 90 corridas del nivel por consulta de esta primera versión (no se recorta el intervalo silenciosamente). Si se excede, escoger un intervalo representativo con criterio documentado o revisar el límite técnico. No se infiere estabilidad por recuento.
El lector vuelve a consultar identidad, rango y calibraciones para detectar cambios concurrentes. Esto **no** es una instantánea atómica de MongoDB; antes de persistir evaluaciones, revisar la vigencia de la evidencia y conservar una copia versionada de los insumos. No hay rutas nuevas ni persistencia en este punto.

## Pruebas
- pruebaPrecisionCCI_CCE_V2.js: respuestas ficticias, comprueba el cálculo y los bloqueos.
- pruebaLecturaPrecisionRealCCE_V2.js: inicio Firebase con credenciales sólo por stdin, obtiene hasta tres analitos y revisa el nivel 1 en los últimos 45 días completos. No imprime credenciales, identificadores ni valores. El supuesto resultado PEEC y las confirmaciones son exclusivamente de diagnóstico. Si no hay historial o no cumple criterios, no fuerza métricas. No inicia una conexión MongoDB ni efectúa escrituras. El programa usa la API CCI existente que lee su base de pruebas.
