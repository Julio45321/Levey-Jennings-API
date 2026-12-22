# CCE V2 - Graficas Sigma, Delta EScrit y OPSpecs (4.2)

El servidor CCE separado reutiliza Chart.js / chartjs-node-canvas ya
instalado (no cambia package.json, CCI ni MongoDB). PNG 1200x660 y datos JSON
para una futura interfaz interactiva. Cada punto conserva ID de evaluacion,
version, resultado, informe, fecha PEEC, nivel, ETa, huella y decimales de
trabajo de los indicadores. El JSON de la grafica no incluye toda la
instantanea de mediciones; para ello consultar la evaluacion guardada.

Rutas GET autenticadas (prefijo /api/cce/v2/graficas):
- /procedimiento/:id?desde=AAAA-MM-DD&hasta=AAAA-MM-DD
- /procedimiento/:id/png/:tipo?desde=AAAA-MM-DD&hasta=AAAA-MM-DD
- /evaluacion/:id
- /evaluacion/:id/png/:tipo
Tipos PNG: sigma, delta-escrit, opspecs.

Historial: cada resultado revisado en el periodo aporta solamente la
ultima version de su evaluacion, aun si esa ultima version no es evaluable.
No recuperar una version anterior favorable para ocultar la ausencia.
Las versiones anteriores se consultan por su ID de evaluacion.
Fecha usada: fecha de procesamiento PEEC, no fecha del recalcule.
Orden por fecha y resultadoId; si varios tienen la misma fecha, etiqueta
con ordinal. Las fechas son categorias, no distancias temporales iguales a
dias reales. No hay lineas entre puntos (son observaciones PEEC, no una
corrida continua de CCI); color y simbolo por nivel CCI.
Los puntos OPSpecs pueden coincidir geometricamente; el JSON mantiene
cada identidad, sin desplazar valores. Los registros no evaluables quedan
en JSON con null y motivos y no se dibujan como ceros; los cualitativos
no reciben indicadores numericos.

OPSpecs: se trazan exclusivamente coordenadas normalizadas verificadas.
El 100% es valor sugerido del eje, no tope ni linea de decision. No hay
curvas de potencia, clasificaciones normativas ni probabilidades inventadas.
Sigma/Delta negativos y coordenadas >100 se conservan. Para evitar
desbordamiento grafico, PNG rechaza magnitudes superiores a 1e9 con HTTP
422 (JSON conserva las cifras exactas). El limite es tecnico, no clinico.
En una serie vacia o cualitativa se muestra un mensaje, no datos simulados.
Sin escrituras CCI ni CCE en rutas de graficas.

Para acotar recursos, historiales requieren fechas, maximo 366 dias y
120 resultados revisados. Si se excede, solicitar un periodo menor;
no se truncan resultados. El servicio agrupa IDs/versiones y lee las
instantaneas elegidas en cursor, bajo lectura consistente CCE.

Pruebas:
- pruebaGraficasDesempenoCCE_V2.js --salida RUTA_EXISTENTE: valida PNG
  con datos ficticios y guarda ejemplos y JSON en NUEVA subcarpeta unica;
  sin red ni MongoDB. Sin --salida no escribe archivos.
- pruebaConsultaGraficasCCE_V2.js --datos-ficticios: requiere base CCE de
  ensayos vacia; siembra fixtures identificados, comprueba la consulta de
  ultima version y archivada, renderizado y rutas sin token, y limpia solo
  sus datos de prueba. La excepcion interna de limpieza de evaluaciones
  inmutables no esta expuesta en HTTP. No consulta ni modifica CCI.
