# CCE V2 — Rediseño, bloque 01 (28/12/2026)

Base: CCE 38a38de8acef85916cefb24c7afbb3c42ae7b6e4; CCI leído como referencia 5236453294fbe010a1741813b2f9c0e7c9fc0372.
Instalar únicamente en el worktree de control-externo-v2. Se conserva la interfaz previa en /cce-v2/.
Nuevo acceso local: http://127.0.0.1:3001/cce-v2/redisenio.html. Requiere CCE V2 y CCI V2 de pruebas
(CCI 127.0.0.1:3000, base cci_v2_integracion_test). No usar la instancia real ni Render.
No se alteran modelos, colecciones, credenciales, bundle, autenticación, reglas CCI ni .env.

## Funcionalidad del bloque
- Selectores en cascada de catálogos por identidad y versión; equipo explícito para evitar mezclar métodos.
- Niveles exactos configurados, sin crear niveles ni datos ficticios.
- CV y media observada por el lector CCI existente, con sus criterios de elegibilidad (no se relajan).
- Objetivo DIANA histórico del lote en evidencia: se muestra, no se toma automáticamente como referencia independiente.
- Referencia independiente y ETa de trabajo introducidos por usuario; requiere confirmación y no se guardan.
- Sesgo firmado = 100*(media observada-referencia independiente)/referencia independiente.
- Sigma exploratorio = (ETa - |sesgo|)/CV; ΔEScrit = Sigma - 1.65 DE (modelo unilateral, normalidad, 5%).
- Coordenadas normalizadas x=100*CV/ETa, y=100*|sesgo|/ETa y líneas de isosigma. NO son curvas de decisión OPSpecs basadas en potencia.
- Datos: resumen por analito/nivel del equipo seleccionado (memoria de sesión).
- PACAL e Historial: consulta los procedimientos CCE anteriores, incluyendo versiones inactivas; no modifica registros.
- El Z previo existente nunca se convierte en PIV; las métricas antiguas calculadas después del informe no son predicciones.
- No se infieren dictámenes del proveedor; si falta evidencia los campos permanecen pendientes.

## Fuentes metodológicas (consulta 28/12/2026)
Westgard, Normalized OPSpecs Charts: https://www.westgard.com/lessons/quality-management/lesson9.html
Westgard, Quality Planning Models - The Math: https://www.westgard.com/lessons/quality-management/lesson72.html
Las curvas de decisión y probabilidades dependen de reglas y número de controles. El plano de este bloque es solo exploratorio.

## Pruebas
node scripts/pruebaRedisenioCCE_V2_01.js
node scripts/pruebaClienteRedisenioCCE_V2_01.js
node scripts/pruebaClienteInterfazCCE_V2.js

Con servidor CCE de pruebas ya iniciado:
node scripts/pruebaHTTPRedisenioCCE_V2_01.js

Las tres primeras pruebas usan simulación sin red, Firebase o MongoDB. No verifican una autenticación real o una distribución visual física. Comprobar
en navegador local los cuatro apartados, campos por nivel, selección de departamento y sesión.
El siguiente bloque agrega ETa documentado/autorizar, instantánea previa a PACAL persistente, carga oficial PACAL separada (PIV firmado, grupo, consenso, dictamen)
y comparación por analito sin sobrescribir evidencia anterior. Aún no publicar ni usar para decisiones clínicas.

## Compatibilidad 01B
Conserva el recurso logo-abarca.webp y utiliza la identidad visual local del bloque 6.2. No copia el logo ni modifica index.html o estilos.css. Requiere la versión local del publicador con el logo ya registrado.
