# Cierre del bloque 3 CCE V2

1. Ejecutar pruebaRegresionBloque3CCE_V2.js, sin red real ni MongoDB.
2. Ejecutar pruebaFinalBloque3CCE_V2.js sin argumentos; solo lectura de
   cce_v2_integracion_test. Exige 12 modelos y 22 indices declarados.
3. Confirmar que el CCI de pruebas original sigue en 127.0.0.1:3000.
4. Ejecutar pruebaFinalBloque3CCE_V2.js --datos-ficticios con credenciales
   Firebase por stdin, sin imprimirlas ni ponerlas en el repositorio.
   Usa HTTP CCE efimero local y consulta CCI exclusivamente GET.
   No iniciar si hay documentos en la base CCE.

El ensayo registra catalogos, procedimiento, muestra, resultado, informe,
ETa ficticio y evaluaciones de prueba. El ETa autorizado el mismo dia
del procesamiento no debe utilizarse bajo el criterio historico del bloque 3.
Incluye un resultado cuantitativo con recuperacion de evidencia CCI real
de pruebas (puede resultar no evaluable), dos versiones, y un cualitativo.
El caso numerico completo con CV y ETa elegibles ya se ensaya con datos
ficticios en pruebaServiciosEvaluacionesCCE_V2.js --datos-ficticios.
No se fuerza un ETa retroactivo ni se imputan mediciones faltantes.

Comprobar permisos, lectura, historial, UID auditado, bloqueo de solicitudes
manuales/obsoletas y limpieza de los registros propios. La eliminacion de
evaluaciones de prueba usa el controlador de coleccion exclusivamente dentro
del limpiador por marca, UID e identidades verificadas; no es una ruta de negocio.
Si se interrumpe la conexion o no coincide toda la base con el arbol del
ensayo, no borrar manualmente. Ejecutar el diagnostico y conservar la marca.

El cierre de bloque no significa autorizacion de uso clinico, validacion
estadistica en condiciones reales, implementacion de estrategias de control,
acciones correctivas, interfaz final, roles de produccion o despliegue.
No tocar la rama CCI ni origin/demo-render. Revisar y confirmar los archivos
CCE del bloque 3 antes del commit explicito y push a control-externo-v2.
