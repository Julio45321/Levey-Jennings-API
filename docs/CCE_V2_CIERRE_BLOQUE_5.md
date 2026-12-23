# CCE V2 - Bloque 5.8: integracion local y pruebas finales

## Alcance

Parche acumulativo sobre 5.7 instalado en control-externo-v2. Conserva las
siete secciones y el estilo claro de la interfaz existente. Agrega navegacion
local CCI/CCE bajo el encabezado comun. CCI se abre en otra pestana
(http://127.0.0.1:3000/); CCE permanece en http://127.0.0.1:3001/cce-v2/.
No es un montaje de produccion ni una sesion compartida entre origenes.
No pasa tokens en URLs, no usa iframes ni modifica archivos de CCI.
Ajusta el cierre de modales de consulta a "Cerrar".

No cambia los modelos, indices, rutas de negocio, motor estadistico,
autorizaciones, datos, Firebase ni Render. Mantiene el alcance exploratorio
y la separacion de los servicios. La integracion en el menu real de CCI,
una URL de produccion y la autenticacion de WebView se trataran posteriormente
con autorizacion expresa y pruebas independientes.

## Instalacion local (PowerShell)

Desde C:\Users\julio\levey-jennings-cce-v2, extraer el ZIP sobre el
worktree de CCE, nunca sobre levey-jennings-api. Antes de extraer, asegurar
que se esta en control-externo-v2 y que 5.7 esta instalado.

1. node .\scripts\pruebaRegresionWebBloque5CCE_V2.js
   (7 grupos de pruebas cliente y 1 contrato simulado, sin red ni MongoDB).
2. node .\scripts\diagnosticoEstructuraBloque5CCE_V2.js
   (12 colecciones, 22 indices, recuentos actuales; admite documentos).
3. Reiniciar exclusivamente node serverCCE_V2.js en su terminal.
4. node .\scripts\pruebaHTTPFinalWebCCE_V2.js
   (7 grupos de publicacion y proteccion de rutas sin token, sin escrituras).
5. Entrar al CCE, revisar la nueva navegacion local y los registros guardados.
6. Ejecutar la prueba autenticada de consulta con una cuenta ya autorizada:

```powershell
$correo = Read-Host "Correo Firebase autorizado"
$clave = Read-Host "Contrasena Firebase" -AsSecureString
$cred = [PSCredential]::new($correo, $clave)
$codificacionAnterior = $OutputEncoding
try {
    $OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    @{ correo = $correo; clave = $cred.GetNetworkCredential().Password } |
        ConvertTo-Json -Compress |
        node .\scripts\pruebaLecturaFinalBloque5CCE_V2.js
} finally {
    $OutputEncoding = $codificacionAnterior
    $clave.Dispose()
    Remove-Variable correo,clave,cred,codificacionAnterior -ErrorAction SilentlyContinue
}
```

No pegar credenciales ni tokens en el chat. Firebase autentica en memoria.
No guardar datos de autenticacion en archivos. Ambas APIs se consultan
exclusivamente mediante GET en este diagnostico autenticado. La prueba se
limita a documentos ficticios ya existentes de diciembre de 2026; no
crea, edita ni borra registros. Comprueba estado, fuente y versiones
originales, incluida la ausencia de CV y de indicadores completos.
Si el escenario ficticio ha cambiado, se detendra para revisar la diferencia.
No ejecutar los ensayos anteriores que requieren una base vacia.

## Criterios de cierre

- Regresiones locales aprobadas en entorno de desarrollo.
- Estructura, HTTP y lectura autenticada por verificar en estacion local.
- Ronda ficticia cerrada, informe v1, evaluacion v1, parcial con sesgo 2 %
  y ETa ficticio 18 %, accion con plan v1 y seguimiento v2, sin eficacia
  independiente aun. El ETa del ensayo no constituye recomendacion clinica.
- Confirmar visualmente el enlace al CCI, acceso con Firebase y consultas
  desde el archivo. No se ha probado la navegacion en la estacion local
  del usuario desde este entorno de desarrollo.
- Pruebas positivas de autorizacion de estrategia y verificacion de eficacia
  con segundo usuario autorizado quedan pendientes en la interfaz local.
  El backend ya cuenta con pruebas sinteticas de esos flujos.
- Una vez aprobadas las pruebas actuales, revisar git diff y preparar commit
  del bloque 5 solo en control-externo-v2. No incluir .env, credenciales,
  informes reales, el script de limpieza residual no rastreado ni ZIPs.
- Antes de usar datos de laboratorio reales, validar profesionalmente la
  metodologia y permisos y completar la revision independiente.
