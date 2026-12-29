# Ajuste 02 · Guardado e interfaz CCE
Se aplica sobre bloque 05 y Ajuste 01 Cartas OPSpecs.

- Reemplaza la etiqueta de referencia de evaluación por «Nombre del guardado» y su placeholder. El nombre es obligatorio en el cliente (1–120 caracteres no blancos); usa el campo compatible existente referenciaEvaluacion. No hay cambio de esquema ni migración. Los valores anteriores se conservan y se muestran bajo la nueva etiqueta.
- «Confirmar guardado» habilita el botón sólo con nombre válido, evidencia y ETa listos según las reglas existentes, y sin guardado en curso o incierto. Cambiar el nombre, referencia, evidencia o ETa invalida esta confirmación. El diálogo de confirmación anterior conserva la advertencia de niveles pendientes y no dictamen PACAL.
- La casilla ya no constituye una declaración de desconocimiento del informe PACAL. Los nuevos registros del rediseño envían declaracionPreInforme:false, confirmación de guardado explícita independiente; los registros anteriores, sus huellas y declaraciones no se modifican. En comparativas de nuevos registros se conserva 'sin_declaracion_pre_informe', no se acredita desconocimiento del informe.
- La leyenda «Análisis listo para ser guardado» se muestra sólo cuando realmente se habilita Guardar análisis. Los estados de progreso, error y guardado anterior permanecen.
- Se eliminan los enlaces de navegación hacia la interfaz anterior del rediseño, incluidos los de Datos y PACAL. No se borran la implementación anterior, rutas ni datos PEEC históricos. Pie: «Control externo de la calidad (CCE) · Entorno de pruebas».
- Se mantienen las ocho cartas OPSpecs, los cálculos y las políticas de autorización. No se altera CCI, Firebase, MongoDB, .env, GitHub ni Render.
