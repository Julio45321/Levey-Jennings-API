# CCE V2 — Bloque 03: archivo preventivo del método
Requiere rediseño 02B instalado, rama control-externo-v2, commit 38a38de. Solo CCE local de pruebas.

## Alcance
* Añade Guardar análisis en Análisis del método. Se conserva el aspecto, el ETa por procedimiento
  y las cuatro pestañas existentes.
* Cada nivel permite documentar la referencia independiente. Copiar DIANA no acredita independencia.
  El usuario declara documentalmente la referencia; el software no certifica su origen.
* Guarda al menos un nivel completo y registra los demás como pendientes, nunca como cero.
* La fecha de procesamiento prevista sigue siendo un campo del análisis. El servidor asigna la fecha
  real del archivo y el UID autenticado. No es posible afirmar que una estimación se hizo antes
  del informe externo salvo la declaración del usuario, que no es una verificación independiente.
* La referencia de evaluación/muestra es opcional y documental. No vincula todavía el informe PACAL.
* Persistencia en colección NUEVA cce_v2_analisis_preventivos, sin alterar colecciones anteriores,
  CCI, usuarios, Firebase, Render o .env. La inicialización explícita solo crea esta colección
  y dos índices; no inserta documentos. No se ejecuta al iniciar el servidor.
* El cliente remite únicamente IDs de procedimiento/ETa, periodo, huellas de evidencia,
  referencia documentada y confirmaciones. El servidor relee evidencia CCI exclusivamente vía GET,
  verifica huellas y versión de ETa, calcula los indicadores y almacena captura reproducible.
* El documento incluye identidad y configuración CCI, matriz/método/procedimiento, ETa completo
  vigente al momento de consulta, periodo y criterio, evidencia CCI subyacente, mediciones,
  motivos/exclusiones, estadísticas, referencia, sesgo, Sigma, coordenadas X/Y y ΔEScrit.
* La transacción usa el bloqueo de procedimiento existente para impedir sustitución concurrente de ETa.
  Las consultas a CCI ocurren fuera de la transacción y representan el momento de lectura; no hay
  garantía transaccional entre ambas bases. Se comprueba la configuración final y se rechaza
  evidencia distinta de la consultada en pantalla.
* La huella de contenido evita duplicar el mismo análisis. Un nuevo contenido obtiene otro ID; no
  se sobreescribe el anterior. UID y fecha real están incluidos en la huella del registro. Protección
  de inmutabilidad en modelo y ausencia de rutas de edición/eliminación; no es una firma externa.
* Historial: consulta por laboratorio/departamento/equipo/analito, orden de archivo, paginación,
  detalle de evidencia archivada. No se calcula retrospectivamente con ETa nuevo.
* La comparación con PACAL sigue separada, sin asociación automática. Es el próximo bloque.
* CV, sesgo, Sigma y coordenadas son exploratorios; la gráfica es plano isosigma, no carta OPSpecs
  validada. No se dictamina acreditación ni se modifican reglas CCI.

## Pruebas
Las pruebas puras de servicio y DOM, regresiones de rediseño y ETa se ejecutaron localmente sin
bases de datos. La biblioteca Mongoose y la conexión del laboratorio no están disponibles en
el entorno de preparación; esquema, índices y transacción deben comprobarse en el CCE de pruebas.
Usar el orden de LEEME.txt. La prueba de integración crea exclusivamente fixtures con identificador
único y elimina sus propios documentos; lector CCI y autenticación simulados.
No registrar valores clínicos reales, no publicar GitHub ni Render hasta validar.
