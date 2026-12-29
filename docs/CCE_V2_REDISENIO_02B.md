# Rediseño CCE V2 — 02B: ETa simplificado
Fecha: 28/12/2026. Rama control-externo-v2, commit 38a38de.
Compatible con bloque 01B, con o sin 02A instalado. No modifica el CCI ni la app Android.

## Cambios
* Datos: tabla de ETa por analito/equipo/procedimiento (método y matriz), con unidades, fuente, versión y acción.
* Si hay varios procedimientos verificados, se muestran por separado; no se elige uno arbitrariamente.
* Si falta un procedimiento, registrarlo explícitamente, indicando matriz y método. Nunca se crea por una consulta.
* Configurar/Editar permite guardar un porcentaje uniforme con fuente, versión/año, referencia, motivo y confirmación.
* Se utiliza el mismo modelo de especificaciones y auditoría. Una nueva ruta autenticada,
  POST /api/cce/v2/especificaciones-eta/version-simple, comprueba compatibilidad CCI antes de la transacción,
  verifica IDs de última versión y versión vigente bajo bloqueo del procedimiento y guarda nueva versión autorizada.
  Sustituye la anterior, sin alterar sus tramos ni referencia, dentro de la misma transacción.
  Rechaza propuestas pendientes, criterios absolutos/por tramos y versiones obsoletas.
  En caso de conflicto se debe consultar nuevamente; no se reintenta desde el cliente.
* Análisis: lectura automática del ETa autorizado vigente, sin campos manuales por nivel.
  No se utiliza ETa sin verificar. Los resultados son exploratorios; ningún ETa de demostración se precarga.
* Historial: lista de versiones por procedimiento seleccionado.
* Se conservan los niveles reales, cálculo de CV/sesgo/Sigma/delta, módulo PACAL anterior, autenticación,
  rutas anteriores, configuración anterior y separación de bases. No se modifica el esquema ni el índice.
* La consulta es de la especificación vigente ahora, no una reconstrucción retroactiva.
  El guardado de instantáneas del análisis previo a PACAL aún está pendiente.

## Validación
Las cinco pruebas sin red mencionadas en LEEME.txt se ejecutaron sobre una copia del código.
La prueba de integración opcional utiliza exclusivamente cce_v2_integracion_test y un procedimiento
ficticio con identificador único. Simula la compatibilidad CCI solo en el proceso de la prueba;
ejecuta el servicio, índices y transacción reales. Limpia sus propios documentos y eventos de auditoría.
Debe aprobarse antes de probar el guardado vía interfaz. Si falla, no continuar con registros ni publicar.
Las pruebas de 02A son históricas y no corresponden al nuevo flujo de 02B.
La comprobación HTTP sin credenciales y la prueba visual real quedan pendientes.
