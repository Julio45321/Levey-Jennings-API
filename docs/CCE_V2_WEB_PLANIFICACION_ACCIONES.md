# CCE V2 — punto 5.6
Actualización exclusiva de la interfaz independiente de CCE de pruebas. Requiere los puntos 5.1–5.5 instalados y las rutas de los bloques 1–4.
No modifica modelos, backend, colecciones, configuración, credenciales, servidor CCI ni despliegue.

## Instalación
Desde C:\Users\julio\levey-jennings-cce-v2, en rama control-externo-v2, extraer el ZIP con -Force. Ejecutar node .\scripts\pruebaPlanificacionWebCCE_V2.js. Reiniciar únicamente serverCCE_V2.js, y con el servicio en 3001 ejecutar node .\scripts\pruebaHTTPPlanificacionWebCCE_V2.js. Recargar /cce-v2/ con Ctrl+F5.

## Planificación CCI
Filtrar por procedimiento versionado y fecha de procesamiento PEEC. Solo se pueden seleccionar evaluaciones completas y vigentes, con evidencia en los niveles declarados. La previsualización no escribe. El servidor determina si hay opciones documentales; la persona selecciona manualmente, documenta referencia y motivo. No hay extrapolación de tablas, ni probabilidades calculadas, ni reglas aplicadas al CCI. Revisión y autorización documental exigen permisos del backend y separación entre personas. La sustitución identifica explícitamente la autorización previa.

## Acciones correctivas
Desde un resultado revisado con informe vigente (inclusive no evaluable), abrir acción con motivo, UID autorizado y referencia de la última evaluación, si existe. Se propone el UID de la sesión; el servidor vuelve a comprobar la cuenta. No se abre otra acción mientras haya una no cerrada para ese resultado. El plan admite avances parciales; debe ser completo y versionado para iniciar seguimiento. Registrar ejecución, fecha, referencia y evidencia. Una persona autorizada distinta del autor, responsable y ejecutor verifica eficacia y cierra únicamente si fue eficaz; si no, el responsable puede replanificar y registrar una nueva versión. Historial conservado. No se suben archivos en este punto: se registran referencias documentales.

## Pruebas
Contrato del cliente ejecutado en entorno ensamblado local, sin red ni MongoDB; prueba de regresión de 5.5 aprobada. La prueba HTTP y recorrido real deben ejecutarse en el servidor del usuario. Los permisos siguen cerrados por defecto: no habilitar autorizadores solo para simular un cierre. No usar datos clínicos ni metas reales en esta etapa.
