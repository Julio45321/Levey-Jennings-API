# CCE V2 — Ajuste 04: depuración de interfaz

- Retirado el panel «Registros PEEC anteriores» de Evaluación externa PACAL.
- Retirado el panel «Comparativa de informes PEEC anteriores» de Historial.
- Retirado el desplegable «Trazabilidad y contenido técnico original (JSON)» del detalle histórico, sin alterar la instantánea canónica, sus comprobaciones de integridad ni la evidencia almacenada.
- Retirado el acceso «Registros PEEC anteriores» de la navegación de Historial. Se conservan Análisis y gráficas, Comparativa PACAL y Versiones ETa.
- Se retira el código de consulta y presentación de ambos paneles PEEC anteriores en la interfaz nueva. No se retiran las rutas del servidor ni los registros existentes.
- No se modifica la captura PACAL actual, las versiones de informes, los cálculos, las ocho cartas OPSpecs, los niveles, las mediciones conservadas ni las reglas de CCI. No se altera .env, autenticación ni bases de datos.
- Instalación únicamente sobre la versión verificada del Ajuste 03; respaldo local automático y restauración en caso de fallo de escritura.
