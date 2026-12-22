# CCE V2 — criterios del motor de evaluación (borrador técnico de demostración)
Versión: CCE-V2-ET-SIGMA-1.0.0-DEMO. Fecha: 2026-12-22.
Basado en el documento Control externo de la calidad (externo.docx) del laboratorio.
No certifica conformidad normativa, competencia, liberación de pacientes ni adecuación de una regla Westgard.
Requiere validación por los responsables de calidad y técnicos antes del uso real.

## Cálculos que se implementarán por separado
- Diferencia firmada = informado - asignado. En las unidades originales.
- Diferencia porcentual firmada = 100 * (informado - asignado) / asignado, para asignado > 0 en escala relativa apropiada.
  El documento la denomina %sesgo. Un resultado aislado de PEEC es una estimación exploratoria de diferencia, no demuestra sesgo sistemático persistente. No ocultar el signo.
- Z de PEEC calculado = (informado - asignado) / DE de evaluación PEEC, únicamente si es la DE usada por el organizador y es positiva. Mantener separado del Z recibido; no recalcular la clasificación del organizador.
- Para imprecisión: media de las mediciones elegibles; DE muestral (denominador n-1); CV% = 100 * DE / media, media positiva y escala de razón técnicamente pertinente.
- ET estimado (%) = abs(diferencia porcentual) + 1.65 * CV%. Factor 1.65 según el procedimiento del laboratorio; NO es Z de PEEC. Es estimación del modelo bajo sus supuestos, no el estudio formal de error analítico total descrito por CLSI EP21.
- Sigma = (ETa equivalente % - abs(diferencia porcentual)) / CV%.
- ΔEScrit = Sigma - 1.65. Conservar valores negativos; no recortarlos a cero. Se registrará como indicador auxiliar para planificación futura.
- Coordenadas OPSpecs (solo numéricas en este bloque): X = 100 * CV% / ETa%; Y = 100 * abs(diferencia porcentual) / ETa%. NO generar curvas de potencia ni recomendar reglas automáticamente en este bloque.
- Comparación ET estimado <= ETa equivalente: se refiere únicamente al cumplimiento de la especificación seleccionada con esos insumos. No sustituye el dictamen PEEC ni determina competencia por sí sola.

## Origen y selección de los datos
PEEC: resultado documentalmente revisado, informe actual versionado, valores originales y unidad de la misma fila de informe. No editar registros enviados. No calcular métrica porcentual con valor asignado cero/negativo. Las métricas cualitativas son otra evaluación (no forzar equivalencias numéricas); no asumir que textos diferentes son sinónimos.
CCI: consultar exclusivamente por API GET a CCI de pruebas, autenticada, sin conexión Mongo CCI en el proceso CCE. El servidor reconstruye identidad, ciclo, nivel, lote, versión de configuración y de parámetro propio validado. La media/DE/CV se recalculan de observaciones elegibles del intervalo; no usar límites DIANA ni el parámetro objetivo como sustituto del CV observado.
Seleccionar un solo nivel, ciclo y versión por evaluación. Verificar identidad exacta del procedimiento; no mezclar niveles, lotes, equipos, cambios de configuración, condiciones analíticas incompatibles ni observaciones excluidas. Solo seguimiento válido de corrida aceptada y con evidencia suficiente; una advertencia requiere revisión técnica antes de decidir si la serie es representativa. No excluir por valor extremo, signo o distancia para mejorar CV. Registrar IDs y motivo de toda exclusión por estado de origen; no excluir por conveniencia.
El sistema no afirma estabilidad solo porque se cumpla el recuento. El usuario debe confirmar y documentar comparabilidad del nivel de CCI con la concentración PEEC, escala de razón, mínimos de observaciones/jornadas y pertinencia del período. Verificar lotes de reactivo/calibrador y cambios de calibración donde el origen permita establecerlos; si falta evidencia de identidad o estado, no evaluable. En esta primera versión no combinar tramos con condiciones analíticas diferentes.
Decisión conservadora de demo (NO umbral normativo): al menos 20 mediciones elegibles y 10 jornadas distintas, ambos mínimos configurables solo hacia arriba con justificación técnica. Máximo técnico 2000 mediciones y 366 días por evaluación. Si el laboratorio valida otros mínimos, crear nueva política/version antes de uso real. No confundir estos mínimos de estabilidad/representatividad con Grubbs inicial.
Período termina antes de la fecha de procesamiento del resultado PEEC (sin hora en el dato PEEC; evita usar resultados posteriores en el mismo día). Si el criterio exige ampliar/retrospectiva, diseñar otra política documentada. No utilizar datos futuros. Si no existen suficientes registros históricos, devolver no_evaluable.

## ETa
Elegir exclusivamente la especificación versionada autorizada para el mismo procedimiento y unidad, que estaba vigente antes del comienzo del día de procesamiento PEEC según zona del laboratorio; no seleccionar retrospectivamente para favorecer un resultado. La fecha de vigencia se conserva con la fuente. Si varias versiones o ninguna son aplicables, bloquear.
Tramo: [mínimo incluido, máximo excluido), usando concentración asignada PEEC. Si no se conoce qué concentración exige la fuente, revisión técnica antes de autorizar el catálogo; no aplicar automáticamente reglas con otro referente de concentración. Si existe hueco o hay solapamiento, no evaluable.
Una especificación porcentual conserva su valor. Para límite absoluto, el porcentaje equivalente es 100 * límite absoluto / asignado positivo. En combinado, calcular el límite porcentual absoluto en la concentración asignada y aplicar mayor/menor exclusivamente según la selección autorizada; convertir finalmente a porcentaje equivalente. Esto es una normalización del modelo porcentual a esa concentración, no una conversión de unidades ni validación de representatividad del CV. La fuente debe justificar la aplicación. Bloquear unidades incompatibles; no convertir mg/dL a mmol/L automáticamente.
No introducir valores reales de ETa de manera automática. No se adopta una tabla de CLIA, variación biológica o fabricante en esta fase.

## Guardado y protección (fases posteriores del bloque)
Servidor calcula; no permitir enviar CV/sesgo/ET/Sigma calculados por cliente. Instantáneas de insumos con ids, fechas, versión del informe, regla de ETa, origen CCI, política del cálculo, razón técnica y UID. Evaluaciones sucesivas no sustituyen históricas. Guardar motivo(s) no evaluable y métricas completas nulas si el conjunto no es suficiente; no interpretar null como cero ni inventar DE o asignado. Comparaciones a precisión completa antes de redondear visualmente. Separar estimación analítica de revisión documental y autorización de estrategia. Sin escrituras CCI; nunca activar reglas de control automáticamente.
Si CV = 0, media <= 0, asignado <= 0, unidad discordante, evidencia insuficiente, datos inválidos o datos no finitos, no emitir ET/Sigma/estado de cumplimiento completo. Conservar diferencia PEEC descriptiva si existe, sin reinterpretar como dictamen.

## Casos de referencia ficticios para las pruebas numéricas posteriores
- Informado 102, asignado 100, CV 2%, ETa 6%: diferencia +2, diferencia relativa +2%, ET 5.30%, Sigma 2, ΔEScrit 0.35, comparación ET <= ETa verdadera.
- Informado 98, asignado 100: diferencia relativa -2%, mismo ET si CV y ETa iguales.
- ETa 25%, diferencia relativa 2.61%, CV 4.50%: Sigma 4.975555..., ΔEScrit 3.325555...; 4.98 y 3.33 solamente para mostrar.
- Informado 105, asignado 100, DE evaluación PEEC 5: Z = 1.0 (si la DE es la correcta). El factor ET sigue siendo 1.65.
- ETa agotado por diferencia: Sigma negativo válido, no recortarlo.
- Igualdad ET = ETa cumple la comparación matemática. No usar valores redondeados.
Casos son exclusivamente técnicos, no límites de aceptación para analitos reales.

## Referencias consultadas
- Procedimiento interno compartido, externo.docx, apartados de evaluación PEEC, ET, ETa, Sigma y ΔEScrit.
- Westgard S et al., Analytical Sigma metrics, Biochem Med (Zagreb) 2018;28(2):020502, https://doi.org/10.11613/BM.2018.020502 (ecuación Sigma, unidades y magnitud del sesgo).
- Westgard QC, Critical-Error Graphs, https://www.westgard.com/lessons/quality-management/lesson5.html (modelo y factor 1.65; ΔEScrit).
- NIST Dataplot, Coefficient of Variation, https://www.itl.nist.gov/div898/software/dataplot/refman2/auxillar/coefvari.htm (CV muestral y pertinencia de la escala).
- Eurachem, Performance assessment in proficiency testing, https://eurachem.org/images/stories/leaflets/pt/pt_perf_assmnt/PT_Understand_Evaluation_V1_EN.pdf (diferencia relativa y Z basado en DE de evaluación).
- CLSI EP21 Plus, https://clsi.org/shop/standards/ep21-plus/ (estudio formal diferente del modelo exploratorio y especificación previa; consultar EP46 para establecimiento de límites).

## Pendientes de validación
Confirmar con los responsables técnicos umbrales de datos suficientes, criterio ETa y escala por procedimiento, representatividad CCI/PEEC, forma de tratar rugosidad de cambios de materiales y estabilidad de la serie. Verificar datos de origen mediante pruebas GET en CCI; si las rutas no proporcionan evidencia suficiente, no calcular y acordar un adaptador de lectura aislado sin alterar la rama del CCI desplegado. Comparar resultados con cálculo independiente y datos reales supervisados antes de habilitar uso real. Revisar seguridad, roles, dependencias y carga. El presente archivo no cambia los parámetros ni las reglas CCI.
