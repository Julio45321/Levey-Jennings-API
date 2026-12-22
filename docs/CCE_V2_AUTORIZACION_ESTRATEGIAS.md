# CCE V2 — 4.4 revision y autorizacion documental

Ambito DEMO: no autoriza un uso clinico, no modifica reglas de Westgard en CCI,
no modifica Firebase ni habilita un despliegue. Se mantiene la rama CCE y las
12 colecciones/22 indices ya existentes.

## Permisos locales

Los ocho usuarios actuales mantienen su acceso general. Las decisiones
documentales de devolver/autorizar quedan cerradas por defecto. La variable
opcional del .env exclusivo CCE `CCE_V2_ESTRATEGIA_AUTORIZADORES_UIDS` contiene
UIDs Firebase separados por coma, elegidos por el responsable de la prueba.
Debe ser un subconjunto de `FIREBASE_DEMO_ALLOWED_UIDS`. Si falta, ningun usuario
puede devolver ni autorizar. Una lista invalida tampoco otorga acceso.
No introducir correos ni contrasenas. El creador envia su propia propuesta a
revision; no puede autorizarla ni devolverla como revisor. No se implementan
roles definitivos, firmas digitales ni permisos por laboratorio en esta fase.

## API autenticada

- GET /api/cce/v2/estrategias/permisos: capacidad documental del UID actual.
- POST /api/cce/v2/estrategias/:id/enviar-revision
- POST /api/cce/v2/estrategias/:id/devolver
- POST /api/cce/v2/estrategias/:id/autorizar

Cuerpo de decision: confirmar:true, motivo no vacio, version, huellaPlanificacion.
Autorizar requiere adicionalmente sustituirId: null si no existe estrategia
autorizada, o el identificador exacto de la estrategia autorizada anterior.
Los usuarios y fechas nunca provienen del cuerpo. El cliente debe revisar la
evidencia y la estrategia a sustituir antes de confirmar.

Solo la ultima propuesta puede enviarse o autorizarse. Revalidar fuentes vigentes
y comparar la huella de la planificacion original en la misma transaccion.
Ante cambio de datos, se bloquea la autorizacion y se requiere nueva propuesta.
Para devolver no se exige evidencia vigente: el revisor puede devolver una
propuesta obsoleta. La auditoria conserva los metadatos del envio anterior.
No se permite cambiar reglas ni otros datos de la propuesta: crear una version
nueva. Una propuesta devuelta puede volver a enviarse si su evidencia sigue
vigente y es la ultima version. Las versiones antiguas no son borradas.

La sustitucion actualiza el estado anterior y la nueva autorizacion en una
misma transaccion, conserva UID, fecha, motivo e identificador de sucesora.
Se mantiene el indice unico parcial por procedimiento autorizado. Un conflicto
aborta toda la operacion. La autorizacion previa no expira automaticamente por
una nueva evaluacion: conserva su significado estrictamente documental. La UI
no debe interpretarla como permiso operativo. Las comprobaciones no vuelven
a consultar CCI ni reinterpretan las reglas clinicas.

## Pruebas

Integrar con scripts/integrarRevisionEstrategiasCCE_V2.js.
Ejecutar scripts/pruebaCriteriosRevisionEstrategiasCCE_V2.js y
scripts/pruebaRevisionEstrategiasCCE_V2.js --datos-ficticios.
El ensayo utiliza permisos ficticios inyectados exclusivamente en el servicio
de prueba y no cambia .env ni la lista Firebase real. Requiere base vacia.
Verifica sustitucion, concurrencia, no autoautorizacion, devolucion, cambios de
evidencia, auditoria y cuatro rutas sin token; elimina solo datos ficticios de
la prueba en una transaccion. Las pruebas autenticadas con Firebase real se
reservan para cierre del bloque. No configurar responsables reales sin que
el usuario confirme quienes deben tener ese permiso.
