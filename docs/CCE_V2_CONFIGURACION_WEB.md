# Bloque 5.2 — Configuración web CCE V2

La interfaz local del CCE (puerto 3001) adquiere gestión documental de catálogos.
No cambia servidores CCI, modelos, servicios de API, reglas de autenticación ni bases.

## Instalación
Requiere 5.1 integrado en serverCCE_V2.js. Extraer este ZIP en el worktree
control-externo-v2; sustituye seis archivos de interfaz (incluyendo el nuevo módulo)
y el módulo que publica los recursos explícitos. Reiniciar únicamente serverCCE_V2.js.
No reejecutar la integración 5.1 ni cambiar el .env.

- `node scripts/pruebaConfiguracionWebCCE_V2.js`: contrato local de formularios.
- `node scripts/pruebaHTTPConfiguracionWebCCE_V2.js`: recurso web y 15 rutas
  protegidas, con servidor local activo. No escribe documentos.
- Abrir http://127.0.0.1:3001/cce-v2/ con recarga completa e iniciar sesión.

## Flujo de prueba manual
1. Configuración → Proveedores PEEC: código FICTICIO-UI-20261222-P, nombre
   Proveedor ficticio UI. Editar contacto y consultar el registro.
2. Programas PEEC: seleccionar ese proveedor; código FICTICIO-UI-20261222-PROG;
   nombre Programa ficticio UI. Editar descripción y comprobar relación.
3. Procedimientos: seleccionar laboratorio/departamento/equipo/analito del CCI
   de pruebas, matriz FICTICIO-UI-20261222, tipo cuantitativo; el método y unidad
   se derivan de CCI (el método se solicita manualmente solo si no está informado).
   Guardar el snapshot CCE. Consultar compatibilidad por GET.
4. Especificaciones ETa: seleccionar ese procedimiento, fuente Otra, nombre
   Fuente ficticia UI, edición PRUEBA, referencia Documento ficticio UI, criterio
   Prueba de interfaz, justificación Solo ensayo no clínico. Introducir un límite
   arbitrario exclusivamente ficticio, p. ej. 18 % sin extremos. Guardar propuesta,
   ver detalle; opcionalmente editar y autorizar documentando "Solo ensayo ficticio".
   No es una recomendación de valor clínico.
5. Probar desactivación y reactivación, si se desea, con registros ficticios:
   desactivar programa antes del proveedor; reactivar proveedor antes del programa.
   La API conserva registros e historial. No se eliminan documentos desde la UI.

No se instala automáticamente ningún dato ni se hace una limpieza masiva.
Los datos UI ficticios pueden permanecer para los puntos 5.3–5.7. Identificarlos
antes de las pruebas finales que exigen base vacía. Cualquier retiro posterior
debe ser explícito y preservar datos ajenos.

No hay cambios de permisos de producción. La autorización ETa existente es
documental de pruebas, no habilita un criterio real. El control de estado/versión
y las transacciones se mantienen en la API. En decisiones, el cliente consulta
el registro otra vez antes de escribir; no supone bloqueo transaccional de edición
concurrente en navegador.
