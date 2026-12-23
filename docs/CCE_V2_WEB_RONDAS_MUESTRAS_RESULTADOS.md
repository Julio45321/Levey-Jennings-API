# CCE V2 – Bloque 5.3: interfaz PEEC
## Instalación en la rama control-externo-v2
Extraer sobre C:\Users\julio\levey-jennings-cce-v2 (requiere 5.1 y 5.2).
Los archivos del paquete son exclusivos de la interfaz CCE, sus pruebas y documentación.
No se modifica el API CCI, su servidor o sus documentos. No se modifica .env ni la lógica de los servicios CCE.
Ejecutar:
- node .\scripts\pruebaRondasWebCCE_V2.js
- Reiniciar solamente serverCCE_V2.js y ejecutar node .\scripts\pruebaHTTPRondasWebCCE_V2.js
- Abrir http://127.0.0.1:3001/cce-v2/ y actualizar con Ctrl+F5.

## Flujo
Rondas PEEC > Nueva ronda: proveedor, programa y laboratorio activos; código, periodo, apertura y plazo.
Ver ronda > Nueva muestra: código, matriz, recepción, observaciones y procedimientos CCE activos del mismo laboratorio y matriz.
Ver muestra > Capturar: fecha de procesamiento, resultado original y observaciones. La unidad, el método y el analito proceden del plan.
El resultado cuantitativo se envía como texto decimal original; el servidor valida representabilidad. No se capturan valores asignados, Z ni dictámenes en esta fase.
Ver y corregir resultados capturados; el motivo de corrección es obligatorio.
Edición o anulación de muestra sin resultados; cancelación de ronda sin muestras. El servidor conserva el registro y aplica sus validaciones y auditoría.
Los bloqueos definitivos y la verificación de compatibilidad CCI corresponden al servidor. Las consultas de detalle se cancelan al cambiar de pantalla.

## Ensayo manual
Utilizar solo los catálogos ficticios del 5.2. Abrir una ronda y una muestra ficticias, seleccionar el procedimiento de glucosa de pruebas y capturar un valor ficticio de 102.00.
Elegir fechas compatibles con la vigencia del procedimiento, nunca anteriores a la apertura ni posteriores a hoy para recepción y procesamiento.
Verificar valor original, progreso, consulta de detalle y corrección auditada antes del envío. Conservar los datos ficticios para 5.4.
No realizar envíos reales ni validar decisiones clínicas. La interfaz sigue siendo independiente hasta la integración prevista.
