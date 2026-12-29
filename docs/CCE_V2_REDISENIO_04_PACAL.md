# CCE V2 · Bloque 04 · Registro documental PACAL

## Alcance

Exclusivo del CCE local, cce_v2_integracion_test en 127.0.0.1:3001. No modifica el CCI, Firebase, AppAbarcaLab ni Render. CCI sólo se consulta por GET para verificar la identidad analítica vigente al registrar un envío. Se preservan las rutas PEEC anteriores y el archivo preventivo.

### Envío e informe independientes

- Registrar ronda, muestra, fecha de procesamiento, fecha de envío, resultado original, unidad exacta y procedimiento cuantitativo compatible. Puede vincular un análisis preventivo archivado, con su huella, fecha, versión ETa, niveles, sesgo, CV, Sigma, error crítico y coordenadas. No se reescribe el análisis. Si el análisis no existe, el envío se puede archivar sin vínculo.
- El resultado enviado es inmutable. El mismo caso se identifica por los cuatro IDs de contexto, familia de procedimiento, año de procesamiento, ronda y muestra normalizados. Reintentos idénticos deduplicados. Si se requiere rectificar un envío archivado, se debe revisar antes de desarrollar un procedimiento de corrección; no se sobrescribe.
- Informe recibido: código, fecha de recepción, referencia documental, unidad, resultado del laboratorio según informe, asignado, DE, Z y PIV **si son informados**, clasificación literal, criterio y observaciones. Sin adjunto ni extracción automática; los campos numéricos no informados quedan nulos. Sin convertir unidades ni calcular dictamen, PIV o Z oficial.
- Una corrección de informe requiere la versión anterior exacta y motivo explícito; se preservan todas las versiones y su autoría. Máximo técnico: 30 versiones del informe. Se usan índices únicos para deduplicación y concurrencia. Cada POST persiste un único documento de forma atómica, sin cambios de otros registros. Un conflicto exhibe el mensaje de revisión, no reemplaza nada.
- La comparación local muestra diferencia envío−asignado, porcentaje si asignado > 0, y Z calculado si DE positiva. No son resultados oficiales. Si el valor transcrito del laboratorio en el informe difiere del envío se alerta sin modificar ninguno. La cronología de recepción tiene precisión de día; cuando coincide la fecha no se afirma orden temporal por hora. Se conserva la declaración sobre conocimiento del informe sin asumir predicción PACAL.
- La pestaña Historial muestra envíos e informes y enlace al análisis archivado, y permite lectura de versiones. El histórico completo, restauración de gráficas y visualización detallada de evidencia del método son el bloque 05 solicitado para el final. Las líneas de isosigma existentes no son curvas OPSpecs validadas.
- Los registros de la interfaz CCE anterior siguen disponibles y no se migran ni duplican.

## Colección

cce_v2_registros_pacal: colección nueva, estructura exigida antes de acceder, índices pacal_caso_tipo_version_unico y pacal_contexto_fecha. Contenido canónico, huella de contenido + registro, contexto, actor y fecha real de guardado. Modelo sin actualización/borrado y sin autoCreate/autoIndex. Inicialización explícita; sin tocar otras colecciones.

## UI

Nuevos paneles en Evaluación externa PACAL: "Registrar resultado enviado a PACAL" y "Envíos y evaluaciones externas PACAL". Captura manual, comparación lado a lado y análisis previo resumido. El informe se registra desde la fila del envío existente. Para los registros históricos, abrir detalle y sus versiones. Si la operación no queda verificada, actualizar registros antes de repetir.

## Pruebas

Simulaciones de servicio y DOM, más regresión de los bloques 01, 02B y 03. Integración Mongo CCE con CCI y autenticación simulados incluida pero requiere ejecución local. Validación visual real con el escenario ficticio 12436BAEF338 ya creado. No se ejecutaron escrituras reales en el ambiente de preparación.
