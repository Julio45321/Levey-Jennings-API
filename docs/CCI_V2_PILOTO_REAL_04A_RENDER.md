# CCI V2 — 04A: preparación del servicio independiente Render

El piloto local 03B permitió registrar catálogos reales. No se han comunicado mediciones reales. Esta entrega conserva sin cambios los modelos, interfaz, servicios de captura, cálculo, reglas, rutas, Firebase cliente y CCE. No cambia Atlas ni Render desde el instalador.

## 1. Instalar y probar en el repositorio actual
Detener el servidor local real antes de instalar. Descargar y extraer el paquete fuera del repositorio.
```powershell
$destino = Join-Path $env:TEMP "CCI_REAL_04A"
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\CCI_V2_PILOTO_REAL_04A_RENDER.zip" -DestinationPath $destino -Force
cd C:\Users\julio\levey-jennings-api
node "$destino\instalarCCIReal04A.js" .
if ($LASTEXITCODE -ne 0) { throw "Instalacion detenida" }
foreach ($prueba in @("pruebaCCIRealRender04A.js","pruebaCCIRealCaptura03B.js","pruebaCCIRealLectura03A.js","pruebaCambiosVisualesCCIReal02.js","pruebaEstructuraCCIReal.js")) {
    node ".\scripts\$prueba"
    if ($LASTEXITCODE -ne 0) { throw "Prueba detenida: $prueba" }
}
git status --short --branch
git diff --stat
git ls-files -- package.json package-lock.json public/firebase-web.bundle.js
```
No usar `git add .`, no introducir credenciales a Git. Revisar la lista exacta de archivos antes de commit/push. Comprobar que los datos locales persisten al reiniciar la lectura (03A), usando la cuenta de lectura. No volver a ejecutar el preparador de base vacía.

## 2. Nuevo Web Service (después de commit y push confirmados)
Crear un servicio distinto del demo, por ejemplo `abarca-cci-real`, apuntando al repositorio Levey-Jennings-API y rama `control-interno-v2`. No editar el servicio anterior. Runtime Node, rama indicada, raíz del repositorio. Desactivar Auto-Deploy para pilotar los cambios manualmente. Elegir región/plan conforme a disponibilidad y autorización de costos; consultar la capacidad y dependencia nativa de canvas del servicio demo. Para trabajo operativo es recomendable un servicio sin suspensión por inactividad, respaldos y un plan de contingencia.
- Build Command: `npm ci --include=dev && node scripts/construirFirebaseCCIRealRender.js && node scripts/pruebaCCIRealRender04A.js`
- Start Command: `node server.js`
- Health Check Path: `/salud-cci-real`
- Node: usar la versión 24.x LTS que esté comprobada para el proyecto, preferentemente la versión probada localmente y que Render soporte. Firebase Admin bloqueado en el package-lock requiere Node >=22. El build de dependencias nativas se debe comprobar en el servicio.
- HTTPS: utilizar la URL que Render asigna, no HTTP.
No subir archivos secretos ni usar la rama de demostración.

## 3. Variables del servicio nuevo: inicialmente SOLO LECTURA
Render proporciona automáticamente RENDER=true y PORT (no configurarlos a mano).
```text
CCI_V2_MODO=real
CCI_REAL_RENDER=true
CCI_V2_ENABLED=true
CCI_REAL_ESCRITURAS=false
MODO_PRUEBAS=false
ENTORNO_DEMO=false
DEMO_AUTH_ENABLED=false
FIREBASE_DEMO_ENABLED=false
FIREBASE_REAL_ENABLED=true
FIREBASE_PROJECT_ID=abarcausuarios
HOST=0.0.0.0
ZONA_HORARIA_LABORATORIO=America/Mexico_City
GOOGLE_APPLICATION_CREDENTIALS=/etc/secrets/cci-firebase-admin.json
```
Configurar además, directamente en el panel de entorno de Render:
- `MONGODB_URI_CCI_REAL`: URI con cuenta Atlas exclusiva read de `cci_v2_laboratorio_real`, el mismo clúster autorizado, contraseña codificada; no usar la cuenta de captura en esta fase.
- `FIREBASE_REAL_ALLOWED_UIDS`: solo los UID expresamente autorizados (por ahora el administrador que ya ingresó en local).
- Secret File llamado `cci-firebase-admin.json`: credencial de servicio JSON de Firebase Admin, proyecto abarcausuarios, de una cuenta de servicio autorizada para verificar tokens y revocación. No compartir ni guardar la clave en el repositorio. El archivo se lee desde /etc/secrets. No reutilizar inadvertidamente un proyecto distinto ni una cuenta global.
- No incluir `CCI_REAL_CONFIRMACION`, `MONGODB_URI_CCI_V2`, `FIREBASE_DEMO_ALLOWED_UIDS`, emulador ni .env en el servicio. No incluir las credenciales de escritura en el primer despliegue.

En Render copiar los rangos de IP saliente reales de su servicio (Connect / Outbound o IP dedicada, si se dispone). En Atlas comprobar que se autoricen solo los rangos necesarios y los usuarios tengan el mínimo alcance. No abrir 0.0.0.0/0 por comodidad. Si hay una regla amplia anterior, revisar el impacto de retirarla sobre otros servicios antes de tocarla. No alterar permisos ni redes del demo sin revisar.
Comprobar que hay un respaldo recuperable de la base real antes de activar las escrituras.

## 4. Pruebas después del despliegue de lectura
Verificar en los logs el nombre de base exacto, rol read, 15 colecciones y 46 índices, ningún autoCreate/autoIndex; log CCI REAL RENDER - SOLO LECTURA. El endpoint público de salud solo da OK o NO DISPONIBLE; no cuenta ni expone documentos. Las demás rutas mantienen autenticación y autorización.
```powershell
node .\scripts\pruebaHTTPCCIRealRender.js https://NOMBRE-REAL.onrender.com lectura
```
Sustituir por la URL auténtica del nuevo servicio. Abrir en el navegador y autenticar con Firebase. Confirmar que los catálogos reales existentes coinciden con el local y no se permiten altas ni mediciones; verificar acceso denegado para cuenta no autorizada (si se cuenta con una cuenta legítima de prueba), salida y sesión. Revisar configuración de Firebase web (dominios autorizados si la configuración los requiere). No insertar datos ficticios en la base real.

## 5. Captura Render: no habilitar todavía
Una vez aprobada la lectura, la configuración de captura exige cambio conjunto de CCI_V2_MODO a real-captura, CCI_REAL_ESCRITURAS=true, CCI_REAL_CONFIRMACION=cci_v2_laboratorio_real y una URI diferente con rol exclusivo readWrite sobre esa base. Mantener las demás protecciones. Es preferible una cuenta dedicada al servicio Render, revocable independientemente de la local. Detener la captura en local antes de habilitarla en Render. El equipo responsable debe aprobar pruebas de flujo/calculadoras en base de pruebas, respaldo/restauración y validación para el uso operativo; el piloto técnico no es una validación analítica. No hacer mediciones ficticias en la base real. Probar captura real desde la tableta una vez configurada y autorizada. El CSP real continúa con frame-ancestors 'none'; la integración AppAbarcaLab y los cambios de origen/SSO se harán por separado.

## Reversión
Si falla el primer despliegue: detener o suspender solo el servicio nuevo; no cambiar la base, el modo demo ni las credenciales del piloto local. Si se activa captura y luego se requiere bloquear: detener servicio primero, revocar o restringir su credencial exclusiva de escritura y redes dedicadas si procede; después restaurar el modo de lectura con la cuenta read. No restaurar una copia de datos por un error de despliegue sin procedimiento autorizado.

## Referencias
- https://render.com/docs/web-services
- https://render.com/docs/outbound-ip-addresses
- https://render.com/docs/health-checks
- https://render.com/docs/tls
- https://render.com/docs/node-version
- https://www.mongodb.com/docs/atlas/security/ip-access-list/

## Pruebas y limitaciones
Cinco contratos simulados y análisis de sintaxis aprobados en entorno de desarrollo, usando fuentes 03B. El build real de npm/esbuild y canvas, la configuración de Render, el acceso Atlas desde Render y Firebase real están pendientes; no hubo conexión a esos servicios ni escritura de documentos. El build del SDK genera un bundle público con la misma versión 11.8.1; no cambia código de interfaz ni estilos.
