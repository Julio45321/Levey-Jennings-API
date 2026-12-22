# CCE V2 — 4.3 propuestas documentales

Alcance de demostracion. La propuesta es una seleccion humana, no una regla clinica
validada ni una recomendacion automatica. Las evaluaciones seleccionadas por el
usuario constituyen un subconjunto explicito de la evidencia, no una certificacion
de que se reviso todo el historial. No se consulta ni escribe en CCI.

## API autenticada

- POST /api/cce/v2/estrategias/procedimiento/:id/previsualizar
  recibe evaluacionesIds y planificacion (misma solicitud 4.1).
  Devuelve plan, opcionesComunes, versionActual, huellaPlan. No guarda documentos.
- POST /api/cce/v2/estrategias/procedimiento/:id
  mismos campos, mas confirmar:true, huellaPlan, versionAnterior, seleccion:
  reglas, numeroMediciones, referencia, justificacion. Para OPSpecs solo,
  aqaObjetivo y confirmarCartaConsultada:true. La referencia y confirmacion son
  declaraciones del usuario: el software no comprueba la carta ni sus probabilidades.
- GET /api/cce/v2/estrategias?procedimientoId=...&pagina=1&limite=50
- GET /api/cce/v2/estrategias/:id

Las opciones documentales Sigma/Delta se restringen a una opcion comun a todas
las evaluaciones elegidas. No se promedian indicadores ni se extrapolan tablas.
OPSpecs y revision tecnica requieren seleccion humana documentada; solo se
admiten las reglas presentes en las tablas de trabajo 4.1. No se simula una
probabilidad de deteccion ni se verifica compatibilidad con el motor CCI.
Evidencia insuficiente/adversa/discrepante, cualitativa, ETa diferentes o
informe/evaluacion obsoletos bloquean el guardado. La propuesta no sustituye
la investigacion ni la validacion de la estrategia.

La escritura usa transaccion en CCE, bloqueos de ronda/procedimiento,
relectura de evidencia vigente y huella de la previsualizacion. Cada propuesta
conserva una instantanea JSON y SHA-256, anteriorId y version correlativa.
La huella detecta inconsistencias; no es firma digital ni protege contra
un administrador de base de datos que puede modificar todos los campos.
No existe ruta de autorizacion, modificacion o eliminacion en este bloque.
Los campos de evidencia nuevos son opcionales en el esquema por compatibilidad
con pruebas de modelos previas, pero obligatorios para todo registro por esta API.
Los registros sin instantanea no son admitidos por el servicio de detalle
o como antecedente versionado. No se agregan colecciones ni indices.

4.4 implementara transiciones y autorizacion explicita, incluyendo revalidacion
de evidencia y restricciones de permisos. No se configura produccion ni se
aprueba un uso clinico. Se conserva la politica exploratoria del bloque 4.1.

## Pruebas

Integrar con scripts/integrarPropuestasEstrategiaCCE_V2.js (idempotente,
verifica anclas y autenticacion). Ejecutar pruebaPropuestasEstrategiaCCE_V2.js
sin red, y pruebaServicioPropuestasCCE_V2.js --datos-ficticios en el entorno
CCE separado, base vacia. Prueba de Mongo inserta datos ficticios exclusivos
y los elimina en transaccion si no existen datos ajenos. Verifica cuatro
rutas sin token. No autentica con un usuario Firebase real (prueba final bloque 4).
