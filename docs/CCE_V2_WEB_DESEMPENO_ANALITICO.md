# CCE V2 - 5.5 Interfaz de desempeño analítico
Requiere 5.1 a 5.4 en control-externo-v2. Extraer el ZIP sobre C:\Users\julio\levey-jennings-cce-v2.
No modifica servicios, modelos, política estadística, CCI, .env ni Render.
Ejecutar node .\scripts\pruebaDesempenoWebCCE_V2.js.
Reiniciar solamente node serverCCE_V2.js y ejecutar node .\scripts\pruebaHTTPDesempenoWebCCE_V2.js. Refrescar interfaz con Ctrl+F5.

## Uso
- Desempeño analítico: seleccionar la versión exacta del procedimiento, desde/hasta del procesamiento PEEC (máximo 366 días), Consultar desempeño.
- El API devuelve resultados, informe externo, última versión de evaluación e indicadores completos vigentes. No se promedian ni se sustituyen por versiones anteriores. Los datos parciales se ven en detalle de evaluación.
- Evaluar solo se habilita para resultados revisados. Se permite una evaluación exploratoria después del cierre documental. No modifica la ronda cerrada.
- Motivo y confirmación explícita. Para resultados cuantitativos, documentar únicamente las confirmaciones que correspondan al ensayo de pruebas: escala de razón, DE externa de evaluación, aplicabilidad del ETa. No introducir CV ni ETa manualmente.
- CCI opcional: seleccionar nivel y periodo anterior al día PEEC, mínimos de la política demo, justificación, escala y comparabilidad. La consulta usa el historial CCI de pruebas exclusivamente por GET. Si no se selecciona precisión o los datos son insuficientes, la evaluación queda parcial/no evaluable. Una falla de conexión no se disfraza como carencia de datos.
- El servidor elige ETa autorizado que ya estaba vigente al inicio del día PEEC; no autorizar retroactivamente ni cambiar fechas para producir indicadores.
- Ver última / Versiones: detalle de evidencia íntegra, datos PEEC y Z del proveedor vs Z calculado, precisión CCI (incluye mediciones archivadas cuando existen), fuente ETa, error total y Sigma/Delta/OPSpecs. Los indicadores parciales se conservan; no evaluable no equivale a cero ni rechazo.
- Gráficas: el navegador consulta JSON y PNG autenticado del servidor. No envía token por URL, no añade curvas de decisión, ni inventa puntos para los registros no evaluables. Versiones anteriores se consultan individualmente.
- Los resultados cualitativos se evalúan documentalmente sin métricas numéricas.
- Todo es exploratorio; no autoriza uso clínico ni aplica reglas CCI.

## Prueba con ronda ficticia de 5.3/5.4
Seleccionar procedimiento GLUCOSA de la matriz ficticia y un periodo que incluya el 23/12/2026.
Evaluar el resultado revisado. Motivo: "Evaluación exploratoria de prueba UI". Usar confirmaciones justificadas del ensayo ficticio. Para probar recuperación CCI de pruebas, si procede seleccionar Nivel 1, intervalo 08/11/2026 a 22/12/2026, mínimos 20 mediciones y 10 jornadas (política demo); confirmar escala y comparabilidad solo si se verificaron. Si no, dejar CCI sin seleccionar. No se inventan observaciones.
Consultar última evaluación, sus motivos, historial y las tres gráficas. Conservar evidencia para 5.6.
