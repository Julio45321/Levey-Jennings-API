# CCE V2 · Bloque 05 · Historial completo

## Objetivo

Seleccionar laboratorio, departamento, equipo y analito en Historial para recuperar los
análisis existentes y las evaluaciones PACAL archivadas. Se abre automáticamente el
análisis más reciente de la página y la comparación del envío más reciente de la página.
Los botones permiten cambiar a otro análisis, envío o versión del informe. Las dos listas
son independientes; la comparación PACAL incluye el análisis exacto vinculado a ese envío
(ID y huella), no necesariamente el análisis más reciente del analito.

## Alcance de la recuperación
- Identidad analítica y versiones históricas, matriz, método, unidad, equipo/serie,
  criterio de selección, fechas, declaración previa al informe y autoría.
- ETa autorizado original, fuente, referencia, versión y vigencia al guardar.
- Por nivel: media, DE, CV, objetivo DIANA, lote, referencia independiente/documento,
  sesgo firmado, Sigma, error sistemático crítico, coordenadas normalizadas, recuentos
  y motivos pendientes. Los valores ausentes se muestran como no disponibles.
- Plano normalizado reproducido con las coordenadas originales archivadas y líneas de
  isosigma de la vista de análisis; tabla original de indicadores y barras visuales
  de los valores Sigma y error sistemático crítico guardados. No son curvas de reglas
  OPSpecs validadas ni un dictamen oficial.
- Serie descriptiva de las mediciones archivadas, con media y objetivo cuando existen.
  No es una gráfica Levey-Jennings ni se recalculan reglas de CCI.
- Tabla de mediciones con trazabilidad, ciclos, parámetros, materiales, exclusiones,
  calibraciones, suficiencia, valores de precisión original y contenido técnico original.
- Comparativa PACAL lado a lado, diferencia, porcentaje y Z local archivados, datos
  oficiales transcritos, cronología y versiones previas del informe. El análisis completo
  vinculado se recupera por ID y huella y se verifica frente a la instantánea del envío.
- Se mantienen las vistas ETa y PEEC anteriores, separadas; no se migran registros.
- Historial requiere IDs de contexto seleccionados en los catálogos CCI. Los registros
  históricos no dependen de la configuración vigente del método una vez seleccionado el
  contexto. Los analitos no disponibles en los catálogos actuales no aparecen en esos
  selectores; recuperar analitos retirados requeriría una ampliación separada.

## Protección
Cambios exclusivamente de lectura en Historial y presentación; las funciones previas
de captura siguen intactas. Sin nueva colección, índice, migración, modificación de
modelos, algoritmos de cálculo, .env, CCI, Firebase, Render o AppAbarcaLab.
Las peticiones del historial son GET hacia CCE con el mecanismo de sesión existente.
El servidor continúa verificando las huellas y el contenido canónico. El cliente verifica
identidad, fechas de archivo, huella y datos contra el resumen, y aborta resultados
obsoletos si se cambia selección o sesión. No consulta mediciones actuales para construir
gráficas. El recurso web se enumera explícitamente bajo la misma CSP.

## Validación
Prueba de instantáneas reales (con repositorio y DOM simulados), dos análisis del mismo
analito con ETa distinto, vínculo del envío con el análisis anterior, nivel pendiente,
valores no imputados, coordenadas originales, 24 puntos de medición, correcciones
versionadas, contexto ajeno, huella incompatible y cancelación. Se prueban nuevamente
01, 02B, 03 y 04B. Validación visual y HTTP autenticado en el navegador local pendientes.
