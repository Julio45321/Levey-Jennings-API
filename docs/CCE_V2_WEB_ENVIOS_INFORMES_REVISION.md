# CCE V2: Bloque 5.4 - Envíos, informes y revisión documental
## Instalación
Requiere 5.1, 5.2 y 5.3 ya instalados. No reemplazar .env ni modificar el CCI o Render.
Extraer el ZIP sobre la rama control-externo-v2 en C:\Users\julio\levey-jennings-cce-v2.
Ejecutar node .\scripts\pruebaFlujoPEECWebCCE_V2.js.
Reiniciar únicamente node serverCCE_V2.js, ejecutar node .\scripts\pruebaHTTPFlujoPEECWebCCE_V2.js y refrescar http://127.0.0.1:3001/cce-v2/ (Ctrl+F5).

## Flujo de trabajo
1. Rondas PEEC > Ver ronda > Seguimiento documental PEEC (debajo del listado de muestras). Se muestra la distribución por estado desde el servidor.
2. Registrar envío: archivo/folio opcional, fecha, modo completo o selección parcial, confirmación, motivo si fuera de plazo. Registra el acto externo ya realizado o simulado; no transmite nada. Después del envío se bloquea la corrección de la captura original.
3. Registrar informe: código, fecha, origen, referencia al documento, observaciones y selección de resultados enviados. Introducir los datos originales del proveedor. La unidad cuantitativa debe coincidir exactamente con la enviada. Los datos ausentes se dejan vacíos y se conservan como nulos; un resultado cualitativo no contiene métricas numéricas. Se guarda la referencia documental, no un archivo PDF adjunto.
4. Informes y versiones: consultar el informe o registrar una nueva versión si aún no fue revisada o evaluada. La versión anterior permanece consultable, con el mismo código y exactamente los mismos resultados.
5. Resultados y revisión > Revisar: revisar la transcripción del informe vigente, unidad, clasificación y datos ausentes; escribir observaciones y confirmar explícitamente. No se calcula ni emite dictamen clínico.
6. Cerrar ronda documental: solo se habilita cuando el servidor informa que todos los resultados previstos están revisados y no existen inconsistencias. Requiere motivo y confirmación.
7. Historial y revisión: filtro por estado, acceso a rondas de todos los estados y los mismos apartados documentales, sin crear muestras desde historial.
8. Auditoría: consulta los eventos de la ronda, no los de otras rondas.

## Prueba de interfaz
Continuar con la ronda y muestra ficticias de 5.3. Registrar un envío simulado con fecha del 23/12/2026 (o la fecha real del ensayo, siempre compatible con procesamiento y no futura), folio FICTICIO-ENVIO-01. El resultado queda Enviado.
Registrar informe FICTICIO-UI-INFORME-01, fecha del ensayo, origen transcripción PDF, referencia FICTICIO-PEEC-01.pdf (no es un archivo real), unidad mg/dL, asignado ficticio 100.00, DE ficticia 5.00, Z del proveedor ficticio 0.40, clasificación Satisfactorio ficticio y criterio Simulación documental. Los valores sirven solo para ejercitar el software.
Consultar informe v1; opcionalmente registrar v2 con un motivo ficticio y datos idénticos (simulación de nueva versión). Después, revisar con observación "Transcripción ficticia verificada para prueba de interfaz." Confirmar cierre documental con motivo ficticio. Conservar los datos para 5.5.
La selección y los bloqueos transaccionales definitivos corresponden a los servicios ya implementados. No se cambian esquemas, servicios, credenciales, CCI ni ambiente de despliegue.
