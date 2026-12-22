# Cierre técnico del bloque 4 — CCE V2

En la rama control-externo-v2. Sin modificar CCI ni Render.

## Pruebas
1. `node scripts/pruebaRegresionBloque4CCE_V2.js`: 17 pruebas sin base de datos.
2. `node scripts/pruebaFinalBloque4CCE_V2.js`: verifica 12 colecciones, 22 índices declarados y ausencia de documentos. Solo lectura.
3. Con CCI de pruebas local en el puerto 3000 y credenciales Firebase por stdin, ejecutar
   `node scripts/pruebaFinalBloque4CCE_V2.js --datos-ficticios`.
   Exige base CCE de pruebas vacía. Usa un servidor HTTP efímero local.
   Lee únicamente el estado de CCI; siembra evidencia inequívocamente ficticia en CCE.
   Prueba gráficas, propuesta manual, revisión, rechazo de autoautorización,
   acción, planificación, ejecución, rechazo de verificación propia y cierre,
   resumen y cambio de versión de evaluación. Verifica el UID real, 22 rutas sin token
   y siete eventos de auditoría. En caso de fallo, intenta limpiar únicamente el árbol del
   ensayo identificado por su marca y relaciones, en una transacción.
   Si hay documentos no identificados, bloquea la limpieza.
4. Tras aprobar, confirmar la rama y respaldar los archivos explícitos en GitHub.

## Alcance
Las pruebas individuales anteriores verificaron el flujo positivo de autorización independiente,
sustitución, devolución, eficacia y cierre con identidades ficticias. La prueba final
usa una sola cuenta Firebase real y no modifica permisos ni configura un segundo revisor.
La autorización es documental de pruebas: no activa reglas CCI, no valida el uso clínico
ni permite afirmar que una estrategia sea apta para pacientes. Pendiente interfaz del bloque 5,
validación profesional, permisos de producción y pruebas reales controladas.
