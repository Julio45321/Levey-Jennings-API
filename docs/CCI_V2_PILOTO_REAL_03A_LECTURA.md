# CCI V2 — Paso 3A: conexión a Atlas de solo lectura

Rama: `control-interno-v2`. Base: `cci_v2_laboratorio_real`. No se permite Render, AppAbarcaLab ni portal integrado en este paso.
El CCI anterior sigue admitiendo la configuración de pruebas sin modificar .env.
La aplicación real se sirve solo en 127.0.0.1:3010, con una cuenta Atlas exclusiva de lectura y lista Firebase independiente. No se copian registros. No se permite habilitar escrituras con variables de entorno en esta entrega. Los modelos, estilos, cálculos, gráficas, rutas de captura de origen, autenticación de cliente y CCE no se alteran.

## 1. Preparar acceso de lectura
En MongoDB Atlas, Database Access / Database Users, crear usuario de base (por ejemplo cci_real_lectura) con contraseña propia. Seleccionar exclusivamente el privilegio `read` sobre `cci_v2_laboratorio_real`, sin rol global ni otro privilegio. Si aparece un rol global por defecto, retirarlo antes de guardar. Limitar al clúster autorizado. Conservar el usuario readWrite exclusivo que se preparó en el paso 1, sin utilizarlo todavía. El servidor comprueba el rol autenticado, rechaza readWrite y cualquier rol adicional; no se hacen escrituras de prueba para verificar permisos. No desactivar TLS ni ampliar innecesariamente el acceso de red.
En Firebase Authentication, consultar el UID de la cuenta del administrador autorizado (admin@abarcalab.com.mx) en el proyecto abarcausuarios. No compartirlo junto con contraseñas ni copiar toda la lista de pruebas.
Fuentes: https://www.mongodb.com/docs/atlas/security-add-mongodb-users/ y https://www.mongodb.com/docs/manual/reference/command/connectionStatus/.

## 2. Instalar desde ZIP
Extraer fuera del repositorio y ejecutar:
```powershell
$destino = Join-Path $env:TEMP "CCI_REAL_03A"
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\CCI_V2_PILOTO_REAL_03A_LECTURA.zip" -DestinationPath $destino -Force
cd C:\Users\julio\levey-jennings-api
node "$destino\instalarCCIReal03A.js" .
node .\scripts\pruebaCCIRealLectura03A.js
node .\scripts\pruebaCambiosVisualesCCIReal02.js
node .\scripts\pruebaEstructuraCCIReal.js
```
Si aparece una discrepancia de archivos, detenerse. No copiar manualmente ni usar git add . Los tres scripts anteriores son simulados.
El instalador verifica todos los archivos fuente que va a sustituir, los componentes imprescindibles de los pasos 1 y 2 y los 16 modelos antes de copiar.

## 3. Arrancar el proceso local real de lectura
Usar una terminal PowerShell en la carpeta CCI:
```powershell
$usuario = Read-Host "Usuario Atlas de lectura"
$secreto = Read-Host "Contrasena Atlas de lectura" -AsSecureString
$uid = Read-Host "UID Firebase del administrador autorizado"
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secreto)
try {
    $u = [uri]::EscapeDataString($usuario)
    $p = [uri]::EscapeDataString([Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr))
    $env:MONGODB_URI_CCI_REAL = "mongodb+srv://${u}:${p}@clusterleveyjennings.qsjldwx.mongodb.net/cci_v2_laboratorio_real?retryWrites=true&w=majority"
    $env:FIREBASE_REAL_ALLOWED_UIDS = $uid
    node .\scripts\iniciarCCIRealLectura.js --confirmar=solo-lectura
} finally {
    Remove-Item Env:MONGODB_URI_CCI_REAL -ErrorAction SilentlyContinue
    Remove-Item Env:FIREBASE_REAL_ALLOWED_UIDS -ErrorAction SilentlyContinue
    Remove-Variable p,u,usuario,uid -ErrorAction SilentlyContinue
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    $secreto.Dispose()
}
```
Este proceso usa la configuración Firebase existente, no modifica .env, y se detiene si no es local, el rol no es exactamente read, falta una colección o índice o existe algún documento. El diagnóstico inicial hace solo consultas a Atlas. El servidor de pruebas puede seguir en el puerto 3000; no abrir el portal 3002.

Con el servidor real iniciado, abrir otra terminal y ejecutar:
```powershell
cd C:\Users\julio\levey-jennings-api
node .\scripts\pruebaHTTPCCIRealLectura.js
```
Después acceder directamente a http://127.0.0.1:3010/ e iniciar sesión en Firebase. Verificar el mensaje de solo lectura, la fecha real no editable y catálogos vacíos. Configuración conserva su diseño; las altas están deshabilitadas. No intentar cargar datos ficticios ni reales todavía. Cuando finalice, Ctrl+C en la terminal del servidor. La cuenta de lectura no puede escribir y el servidor bloquea todo método de modificación independientemente de MongoDB.
No compartir URI, contraseñas, tokens, .env ni credenciales de servicio. Si falla, enviar solamente mensaje y etapa de consola; no sustituir la URI por una cuenta global o readWrite.

## 4. Límite
Pruebas del parche: contratos simulados, no se ha conectado a Atlas ni Firebase reales desde el entorno de desarrollo. Quedan por validar el inicio de sesión y lectura reales en el equipo del laboratorio. Solo tras aprobar esta fase se preparará la captura de datos auténticos (3B), incluido bloqueo de rutas heredadas y simulaciones, validación de escrituras y conservación de índices y versiones; antes del uso operativo deben revisarse reglas y resultados con el responsable de calidad. Render y tableta siguen pendientes.
