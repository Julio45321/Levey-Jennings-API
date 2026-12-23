# CCI V2 — piloto real — paso 1: rama existente y base independiente

Rama solicitada: `control-interno-v2`; carpeta `C:\Users\julio\levey-jennings-api`.
Punto base verificado: `bfbd3aa`. No crear worktree ni modificar las ramas `demo-render` y `control-externo-v2`.

## Objetivo y límite
Crear únicamente la estructura vacía de `cci_v2_laboratorio_real`, en un clúster MongoDB autorizado, con los modelos originales del CCI. La base de pruebas `cci_v2_integracion_test` sigue intacta.

Este paquete contiene scripts de preparación y diagnóstico, no cambia el servidor, la interfaz, los modelos, la configuración de entorno ni la autenticación. Aún **no** está autorizado arrancar el CCI para registros reales: primero se debe adaptar el entorno, protegerlo contra simulación de fecha y acciones de prueba, verificar el funcionamiento, controlar el acceso y realizar la validación de laboratorio. No se ha hecho despliegue ni conexión MongoDB desde el entorno de desarrollo.

## Instalar y verificar sin red
Extraer en la carpeta CCI actual. No usar `git add .`; hay archivos de respaldo sin seguimiento. Verificar rama y publicar la referencia si procede:

```powershell
cd C:\Users\julio\levey-jennings-api
git branch --show-current
git log -1 --oneline
git push -u origin control-interno-v2
node .\scripts\pruebaEstructuraCCIReal.js
node .\scripts\prepararBaseCCIReal.js --plan
```

El plan usa el paquete Mongoose instalado en el repositorio; comprueba las huellas de los 16 archivos originales de modelos y enumera 15 colecciones (un archivo contiene solo subesquemas), así como sus índices declarados. Detener si falla alguna comprobación.

## Credenciales independientes
Si se utiliza Atlas, crear un nuevo usuario de base de datos con acceso readWrite limitado a `cci_v2_laboratorio_real` en el clúster autorizado, sin roles globales y sin acceso a las bases CCI/CCE de prueba. No modificar la configuración anterior. Mantener privada la URI. Si no se utiliza Atlas, ajustar el usuario en el servidor MongoDB correspondiente con la misma restricción.

La URI debe indicar expresamente `/cci_v2_laboratorio_real` y pasarse mediante la variable temporal MONGODB_URI_CCI_REAL. No utilizar la variable MONGODB_URI_CCI_V2 de pruebas. No pegar credenciales en el chat, archivos versionados o capturas.

## Comprobar y preparar
Con los resultados del plan aprobados, en PowerShell:

```powershell
$secreto = Read-Host "URI exclusiva de la base CCI real" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secreto)
try {
    $env:MONGODB_URI_CCI_REAL = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    node .\scripts\prepararBaseCCIReal.js --verificar
    if ($LASTEXITCODE -ne 0) { throw "Verificacion detenida" }
    node .\scripts\prepararBaseCCIReal.js --crear-estructura --confirmar=cci_v2_laboratorio_real
    if ($LASTEXITCODE -ne 0) { throw "Preparacion detenida" }
    node .\scripts\prepararBaseCCIReal.js --verificar
} finally {
    Remove-Item Env:MONGODB_URI_CCI_REAL -ErrorAction SilentlyContinue
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    $secreto.Dispose()
}
```

La preparación solo admite la base exacta indicada. Verifica que no haya documentos, colecciones inesperadas ni índices ajenos antes de crear la estructura. No inserta datos, no borra, no actualiza documentos ni elimina índices. Si una operación se interrumpe, puede repetirse cuando todas las colecciones sigan vacías y sean compatibles. El servidor CCI no debe estar conectado a esta nueva base mientras se prepara.

No compartir el contenido de variables de entorno. Enviar únicamente el resultado de la consola sin secretos. El siguiente paso será ajustar visualmente el CCI y preparar el modo real aislado, incluyendo la protección frente a funciones de ensayo, antes de conectar la aplicación.
