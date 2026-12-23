# CCE V2 — punto 5.7: Registros guardados
Requiere interfaz 5.1–5.6 y backend de bloques 1–4.
Actualización de la interfaz independiente de CCE, sin cambios de datos, modelos, rutas API, configuración ni servidor de CCI.

## Uso
- Entrar en Registros guardados. Elegir tipo de registro; filtrar por estado, periodo exacto de la ronda o procedimiento cuando corresponda. Consultar y recorrer páginas de 15 registros; el total responde al filtro del servidor.
- Rondas: abrir una ronda, consultar muestras (incluidas anuladas) y su plan/resultados; el seguimiento muestra resultados, lotes de envío, informes versionados y auditoría de esa ronda.
- Evaluaciones: todas las versiones disponibles y sus gráficas archivadas.
- Estrategias: versiones documentales; consulta no revalida vigencia de evidencia ni autoriza reglas.
- Acciones: detalle, evidencia, plan e historial de ejecución/verificación.
- Procedimientos, proveedores y programas: activos e históricos (filtro opcional solo activos).
- ETa: todas las versiones, fuente, vigencia y tramos.
Los nombres relacionados se consultan en los documentos CCE archivados. Si no están disponibles, se muestra el identificador y no se inventa la relación.
No existe una consulta global de auditoría para todos los módulos en el backend actual; se ofrece la auditoría documental acotada a cada ronda y los historiales propios de las demás entidades.
Los filtros por procedimiento cargan hasta 1000 registros del catálogo; si el catálogo es mayor puede consultarse sin ese filtro. Sin descarga/exportación ni escritura en esta pestaña.

## Seguridad
El archivo usa GET. El contexto soloLectura deshabilita las opciones de modificación en ronda, muestra, flujo documental y estrategia/acción; el editor común también bloquea formularios de escritura y solicitudes de envío. No afecta permisos de los otros módulos. Las rutas siguen protegidas por Firebase.

## Instalación
Extraer el ZIP con -Force en C:\Users\julio\levey-jennings-cce-v2 (rama control-externo-v2).
Ejecutar node .\scripts\pruebaArchivoWebCCE_V2.js y reiniciar solo node serverCCE_V2.js.
En otra terminal ejecutar node .\scripts\pruebaHTTPArchivoWebCCE_V2.js.
Recargar /cce-v2/ con Ctrl+F5.

## Validación
Pruebas de contrato del archivo, protecciones de solo lectura y regresiones de 5.5 y 5.6 aprobadas en entorno local ensamblado sin MongoDB ni red. La prueba visual automatizada no pudo ejecutarse por ausencia del binario Chromium en ese entorno. Pendientes: prueba HTTP en el servidor del usuario y recorrido visual autenticado de consulta.
