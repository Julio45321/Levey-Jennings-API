# Bloque 5.1 — Interfaz local del CCE V2

Punto de entrada: http://127.0.0.1:3001/cce-v2/
No es la URL de Render; no modifica CCI ni Ionic. Puerto 3001 sigue limitado a loopback.
No se abren nuevos roles ni se cambian credenciales, .env, modelos o colecciones.

## Integración
- Requiere el bundle Firebase existente y versionado en public/firebase-web.bundle.js.
- Se leen exclusivamente seis campos públicos de Firebase de public/autenticacion.js.
- Ejecutar `node scripts/integrarInterfazCCE_V2.js` y reiniciar exclusivamente serverCCE_V2.js.
- Ejecutar `node scripts/pruebaClienteInterfazCCE_V2.js` sin red y `node scripts/pruebaInterfazCCE_V2.js` con ese servicio activo.
- Abrir la URL, iniciar sesión con una cuenta de pruebas autorizada, verificar las siete secciones y
  el estado CCI mediante el botón. Cerrar sesión y verificar que no quede información visible.
- Las tablas iniciales son lecturas HTTP paginadas; el estado vacío no contiene ejemplos.
- El JWT solo se añade a solicitudes del mismo origen y prefijo /api/cce/v2/. La API mantiene
  el middleware de Firebase. La persistencia es de sesión de Firebase; no se crean almacenes propios
  para tokens. No se imprime ni guarda la contraseña. Cerrar sesión cancela solicitudes y limpia la vista.
- Solo se publican ocho recursos explícitos (incluyendo configuración pública); CSP separada para interfaz.
  No se publica una carpeta estática general ni se modifica la protección de la API.
- CCI se consulta exclusivamente por GET a su estado de pruebas; la interfaz no escribe en CCI.
- La aplicación todavía no ofrece captura ni edición, gráficas o detalle de expedientes: se añadirán
  por etapas 5.2–5.7. No desplegar en Render hasta revisar el alcance y los permisos.
