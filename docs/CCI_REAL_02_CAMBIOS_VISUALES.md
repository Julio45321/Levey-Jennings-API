# CCI V2 — piloto real: paso 2, tres ajustes solicitados

**Rama:** control-interno-v2. Carpeta existente: C:\Users\julio\levey-jennings-api. Base de origen de los archivos: bfbd3aa (huellas normalizadas LF).
No cambiar CCE, el portal integrado, gráficas, motor estadístico, reglas, modelos, autenticación, configuración del entorno ni las conexiones a las bases.

## Cambios
1. Encabezado: «Introducción de datos de material de prueba».
2. En la captura por nivel: 1. Calibrador (abierto inicialmente), 2. Control, 3. Reactivo. Los campos, sus nombres, validaciones, recuperación de lotes y carga útil se conservan.
3. En el selector de calibradores del diálogo «Registrar uso de calibrador», botón de papelera al final de cada nombre. Requiere confirmación; retira el calibrador del catálogo **del departamento completo**, no solo del analito seleccionado. No elimina documentos ni usos históricos, ni altera gráficas archivadas. Las selecciones aún no guardadas del calibrador retirado se quitan de las filas. Si se agrega de nuevo el mismo nombre, se reactiva el documento anterior con su ID y autor originales. Los cambios de estado usan activo, actualizadoPor y updatedAt ya existentes. La nueva ruta PATCH está protegida por la autenticación y el entorno CCI existentes. Si no se puede verificar una respuesta, se bloquean nuevas escrituras desde el diálogo hasta cerrarlo y volver a consultar.

## Instalación controlada
Extraer el ZIP **fuera del repositorio** y ejecutar desde PowerShell:
```powershell
$destino = Join-Path $env:TEMP "CCI_REAL_02"
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\CCI_V2_PILOTO_REAL_02_CAMBIOS_VISUALES.zip" -DestinationPath $destino -Force
cd C:\Users\julio\levey-jennings-api
git branch --show-current
node "$destino\instalarCambiosCCIReal02.js" .
node .\scripts\pruebaCambiosVisualesCCIReal02.js
git diff --stat
```
El instalador verifica la rama exacta, las huellas de los cinco archivos originales y las de entrega antes de copiar; acepta archivos ya instalados idénticos. Ante cualquier discrepancia se detiene sin empezar a sustituir archivos. No usar git add . (existen respaldos sin seguimiento). El script de prueba no conecta a MongoDB, Firebase o red.

## Verificación local pendiente (en base de pruebas)
Reiniciar el CCI local con su configuración previa de pruebas y acceder directamente a http://127.0.0.1:3000/; recargar con Ctrl+F5. No iniciar el portal integrado (3002) para esta fase: sus huellas del CCI anterior deberán revisarse cuando se retome CCE. La base real cci_v2_laboratorio_real debe permanecer vacía y desconectada de la aplicación.
- Abrir captura de mediciones; comprobar título, orden y que Calibrador aparece abierto.
- En una jornada ficticia y un departamento de pruebas, abrir Registrar uso de calibrador. Agregar un calibrador dedicado a esta comprobación (por ejemplo FICTICIO-RETIRO-CCI02); no retirar materiales de uso real.
- Seleccionarlo en uno o varios analitos, tocar la papelera, cancelar: comprobar que sigue disponible y seleccionado.
- Repetir y confirmar: comprobar que desaparece de las opciones y de las selecciones no guardadas. Los usos registrados permanecen visibles. Si se intenta seleccionar un calibrador retirado desde otro cliente desactualizado, el servidor bloquea su registro.
- Volver a agregar exactamente el mismo nombre, comprobar que vuelve a aparecer. Verificar que todavía se puede registrar un uso ficticio y que los registros anteriores siguen consultables.
- Comprobar visualmente el diálogo en el navegador y, posteriormente, en la tableta.
Las pruebas realizadas aquí son simuladas, no constituyen validación clínica, no validan el renderizado real del navegador ni el funcionamiento con Atlas o Firebase reales. Paso 3 (conexión a base real) solo después de aprobar los ajustes y preparar el modo real aislado, el acceso y sus pruebas.
