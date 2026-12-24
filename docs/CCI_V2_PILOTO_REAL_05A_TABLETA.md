# CCI real 05A — integración Android de AppAbarcaLab

El servicio Render f54c999 ya está desplegado en captura real y la prueba HTTP sin credenciales fue aprobada. El usuario inició sesión en navegador. El APK existente mostró ERR_BLOCKED_BY_RESPONSE. La fuente entregada confirma que el componente usa iframe, que Capacitor Android tiene hostname localhost y androidScheme https, y que el padre filtra tanto source como origin antes de responder al hijo con un token Firebase.

## Alcance
Se mantiene el diseño original del CCI, el proyecto Firebase, la lista de UID reales, las rutas de lectura/captura, los modelos, las 15 colecciones y 46 índices, la URL, los datos y las ramas demo/CCE. No se cambia MongoDB y no se añaden mediciones. No se habilita CORS general ni se permite cualquier iframe. El origen https://localhost no identifica por sí solo una APK particular; el servidor continúa requiriendo un token válido del proyecto y UID autorizado en cada API. Una APK no autorizada no obtiene permisos por tener el mismo origen.

- Bandera explícita CCI_REAL_TABLETA_ORIGEN=https://localhost únicamente en Render real-captura; valores distintos y cualquier otro modo rechazan la configuración. Por defecto el real continúa con frame-ancestors 'none'.
- Solo el documento principal (GET/HEAD / o /index.html) permite incrustación desde https://localhost. API y otros recursos conservan la política de bloqueo.
- El puente real del hijo solo acepta window.parent y el origen exacto, con identificador pendiente; no usa '*' ni transmite tokens a URL distintas de la API del mismo origen. Antes de mostrar la interfaz consulta /api/sistema/estado autenticada y verifica base, modo, fecha y permiso de captura. El cierre o el rechazo oculta los datos y cancela solicitudes. Los modos directos y demo conservan su mecanismo.
- Compatible con el APK anterior: recibe la misma petición QC_SOLICITAR_TOKEN con un campo adicional, que la versión existente ignora. Se añade QC_ESTADO_REAL para la etapa 05B.
- El APK actualizado (carpeta tableta del paquete) conserva el diseño y la URL, no envía tokens a la aplicación web demo y presenta el aviso real únicamente tras confirmación del servidor. No se cambia capacitor.config.ts, estilos, otras pantallas ni AuthService.

## Instalar primero el servidor
Extraer el ZIP fuera de ambos repositorios. Ejecutar desde la raíz de levey-jennings-api en rama control-interno-v2:
```powershell
$destino = Join-Path $env:TEMP "CCI_REAL_05"
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\CCI_V2_PILOTO_REAL_05_TABLETA.zip" -DestinationPath $destino -Force
cd C:\Users\julio\levey-jennings-api
node "$destino\servidor\instalarCCIReal05A.js" .
if ($LASTEXITCODE -ne 0) { throw "Instalacion detenida" }
foreach ($prueba in @("pruebaCCIRealTableta05A.js","pruebaCCIRealRender04A.js","pruebaCCIRealCaptura03B.js","pruebaCCIRealLectura03A.js","pruebaCambiosVisualesCCIReal02.js","pruebaEstructuraCCIReal.js")) {
    node ".\scripts\$prueba"
    if ($LASTEXITCODE -ne 0) { throw "Prueba detenida: $prueba" }
}
git status --short --branch
git diff --stat
```
Antes de commit revisar el estado. Solo se deben seleccionar config/entornoCCI_V2.js, server.js, public/autenticacion.js, scripts/pruebaCCIRealTableta05A.js, scripts/pruebaHTTPCCIRealRender.js y docs/CCI_V2_PILOTO_REAL_05A_TABLETA.md; no usar git add . No subir archivos de AppAbarcaLab al repositorio CCI.

## Desplegar tras confirmar las pruebas
En mismo servicio Render de la rama control-interno-v2 mantener todas las variables actuales, añadir solo CCI_REAL_TABLETA_ORIGEN=https://localhost; Save only. Actualizar Build Command a:
```text
npm ci --include=dev && node scripts/construirFirebaseCCIRealRender.js && node scripts/pruebaCCIRealRender04A.js && node scripts/pruebaCCIRealTableta05A.js
```
Start Command y health path sin cambios. Desplegar último commit manualmente después de push. Si falla el nuevo despliegue, no quitar protecciones ni cambiar la base. Quitar la bandera para revertir la autorización de iframe.
```powershell
node .\scripts\pruebaHTTPCCIRealRender.js https://abarca-control-calidad.onrender.com captura tableta
```
Comprobar navegador y tablet actual. El APK anterior puede conservar aviso de pruebas; no utilizarlo para mediciones reales. Si funciona, pasar al paso 05B. Si no, revisar error del cliente y versión Android WebView; no habilitar comodines.

## 05B — actualización AppAbarcaLab
Después de probar 05A, instalar la carpeta tableta desde la raíz del proyecto. El instalador valida fuentes y configuración actuales, no incluye credenciales ni altera otras pantallas.
```powershell
cd C:\Users\julio\Desktop\AppAbarcaLab
node "$destino\tableta\instalarAppAbarcaLab05B.js" .
node .\scripts\pruebaIntegracionCCIRealTableta.js
```
Confirmar que apiControlCalidad de producción mantiene exactamente la URL https://abarca-control-calidad.onrender.com/ (sin query ni ruta). No subir tokens o .env. Usar el mismo proceso de build y firma de APK de la aplicación existente; revisar angular.json y el directorio webDir antes de ejecutar sincronización Capacitor. La generación de APK, TypeScript/Angular reales y la instalación Android no se han ejecutado aquí. No desinstalar la aplicación ni borrar sus datos para actualizar.
Comprobar que la nueva APK entra sin segundo login con UID autorizado, que el aviso aparece real solamente si la API confirma, que al salir y reentrar se recupera la sesión y que un usuario sin permiso no accede. Sin mediciones ficticias en la base real.
## Pendientes antes de uso operativo
La corrección de dependencias npm audit (7 avisos de producción informados por el usuario), el respaldo recuperable, las pruebas de captura/calculadoras en base de pruebas y la validación analítica del laboratorio siguen pendientes. No activar mediciones operativas hasta resolverlos. El piloto técnico no otorga validación clínica.
