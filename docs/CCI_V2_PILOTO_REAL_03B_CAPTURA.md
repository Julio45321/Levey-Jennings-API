# CCI V2 — 3B: captura real local autorizada

La fase 3A fue comprobada por el usuario mediante inicio de sesión y consulta de la interfaz de solo lectura del CCI real. La nueva fase permite trabajar en el entorno local (127.0.0.1:3010) con el código original del CCI, sin cambiar los estilos ni los 16 archivos de modelos. No habilita Render ni AppAbarcaLab. No genera catálogos, mediciones ni datos de demostración.

## Alcance
- Conserva modo previo de pruebas y modo real de solo lectura.
- Modo `real-captura` exige confirmación explícita, la misma base Atlas exacta `cci_v2_laboratorio_real`, TLS, rol de base exclusivo `readWrite` de esa base, UID Firebase real autorizado y conexión en 127.0.0.1:3010. No se admite emulador, Render, credenciales de alcance global, ni usar el usuario de lectura para escritura.
- Permite únicamente rutas de escritura CCI V2: catálogos (ubicaciones, departamentos, equipos, analitos, reactivos), apertura/recuperación de jornada, captura, cierre, finalización de material, alta/retiro de calibrador, registro de uso de calibrador, revisión y reemplazos documentados de Grubbs. No admite DELETE, rutas heredadas, GET de simulación, ni encabezado de fecha de prueba. El calendario de captura real sigue no editable y usa la fecha del servidor. Los reemplazos documentados conservan sus validaciones originales. Los usos *nuevos* de calibrador requieren fecha real actual y la misma jornada; la consulta histórica no se modifica.
- Verifica 15 colecciones y 46 índices declarados sin crear ni borrar nada. Acepta documentos existentes al reiniciar. El preparador de la base del paso 1 conserva su bloqueo ante cualquier dato existente; no volver a usarlo para crear estructura después de registrar datos reales.
- La interfaz solo permite captura cuando confirma estado operativo y destino correcto. No modifica algoritmos estadísticos ni reglas del laboratorio. La autorización de escritura técnica no constituye validación clínica. Comprobar el funcionamiento con el responsable de calidad antes de usar el resultado como criterio operativo.

## Instalación
Detener temporalmente el servidor real de lectura con Ctrl+C; si hay un servidor de pruebas, reiniciarlo después de instalar si debe usarse.
Descargar el ZIP, extraer fuera del repositorio y ejecutar:
```powershell
$destino = Join-Path $env:TEMP "CCI_REAL_03B"
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\CCI_V2_PILOTO_REAL_03B_CAPTURA.zip" -DestinationPath $destino -Force
cd C:\Users\julio\levey-jennings-api
node "$destino\instalarCCIReal03B.js" .
node .\scripts\pruebaCCIRealCaptura03B.js
node .\scripts\pruebaCCIRealLectura03A.js
node .\scripts\pruebaCambiosVisualesCCIReal02.js
node .\scripts\pruebaEstructuraCCIReal.js
```
El instalador no conecta a Atlas ni modifica .env. Si no coinciden las huellas, detenerse. No usar `git add .`.

## Inicio real de captura
Reutilizar la cuenta Atlas **readWrite exclusiva de la base real** creada en el paso 1, nunca cci_real_lectura ni un usuario global. El UID es el mismo que permitió ingresar al CCI real en 3A. No compartir contraseña, UID combinado con otra credencial, URI o token.
```powershell
$usuario = Read-Host "Usuario Atlas exclusivo de escritura"
$secreto = Read-Host "Contrasena Atlas" -AsSecureString
$uid = Read-Host "UID Firebase del administrador autorizado"
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secreto)
try {
    $u = [uri]::EscapeDataString($usuario)
    $p = [uri]::EscapeDataString([Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr))
    $env:MONGODB_URI_CCI_REAL = "mongodb+srv://${u}:${p}@clusterleveyjennings.qsjldwx.mongodb.net/cci_v2_laboratorio_real?retryWrites=true&w=majority"
    $env:FIREBASE_REAL_ALLOWED_UIDS = $uid
    node .\scripts\iniciarCCIRealCaptura.js --confirmar=cci_v2_laboratorio_real
} finally {
    Remove-Item Env:MONGODB_URI_CCI_REAL -ErrorAction SilentlyContinue
    Remove-Item Env:FIREBASE_REAL_ALLOWED_UIDS -ErrorAction SilentlyContinue
    Remove-Variable p,u,usuario,uid -ErrorAction SilentlyContinue
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    $secreto.Dispose()
}
```
Verificar mensajes de consola: rol exclusivo readWrite, 15 colecciones y 46 índices declarados, base cci_v2_laboratorio_real, CAPTURA AUTORIZADA, servidor 127.0.0.1:3010. Si falla no sustituir por otra base ni por un rol global.

En otra terminal:
```powershell
cd C:\Users\julio\levey-jennings-api
node .\scripts\pruebaHTTPCCIRealCaptura.js
```
Después abrir http://127.0.0.1:3010/ y Ctrl+F5. Iniciar sesión con Firebase. Confirmar el texto de conexión real y fecha bloqueada. En Configuración, ingresar primero una ubicación/departamento **verdaderos**, no ficticios. Comprobar su persistencia al actualizar. Configurar después equipos y analitos reales. Antes de mediciones operativas comprobar captura, recuperación y cálculo en ambiente de pruebas y revisión por responsable. Mantener el respaldo de datos reales y plan de reversión antes de uso operativo; no usar la base real para simulaciones.
El modo de lectura puede reiniciarse con `iniciarCCIRealLectura.js` y la cuenta read exclusiva; ahora acepta documentos ya existentes sin modificarlos. No ejecutar el preparador DDL sobre datos reales.

## Comprobaciones realizadas
Contratos simulados: separación de modos, destino de URI, roles exclusivos, listas UID, política de rutas y métodos, bloqueo de simulación y rutas heredadas, estructura conservada con documentos, preparador que sigue bloqueando datos, captura y fecha/calibrador en cliente y servidor. Regresión de fases 1, 2 y 3A. Sin conexión real, Firebase ni escrituras en Atlas desde el entorno de desarrollo. El diagnóstico HTTP del equipo y la alta real autorizada quedan pendientes. Render y tableta quedan para fases posteriores después de aprobar el piloto.
