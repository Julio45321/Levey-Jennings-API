# Bloque 3.4 — ETa histórico aplicable
Implementación de la política demostrativa CCE-V2-ET-SIGMA-1.0.0-DEMO. No contiene metas de calidad para analitos reales.

Interfaz pura: resolverETaPEEC(peecCalculado, especificaciones, criterioAplicabilidad, zonaHoraria).
El primer argumento se obtiene del motor 3.3 con documentos persistidos revisados, no del cliente. La historia de especificaciones será consultada por **identidad de procedimiento** desde la colección CCE V2 completa (orden y máximo de 500 versiones); no se usará el endpoint de ETa vigente actual ni se aceptará una versión elegida por el cliente. Si hay que superar ese límite técnico, ampliar la consulta de forma explícita; no paginar silenciosamente. No conectar a la base CCI.

Se selecciona una sola especificación con autorización anterior al comienzo del día local de procesamiento e intervalo de vigencia que cubra dicho instante. Inicio de autorización estrictamente anterior al corte; fin estrictamente posterior si existe. El estado histórico retirado o sustituido es compatible si la versión era aplicable en ese corte. La propuesta o descarte no autorizados no son aplicables. Dos candidatos, ausencia de candidatos o historia incompleta impiden la selección. Se conserva fuente, versión, justificación, autorización, fecha de vigencia, unidad y tramo utilizado. El futuro servicio autenticado verificará la historia completa y la evidencia persistida al guardar.

La concentración usada para seleccionar un tramo es el valor asignado original del PEEC, positiva y en unidad coincidente. Intervalo [mínimo incluido, máximo excluido), extremos nulos abiertos. Solapamientos se rechazan y huecos producen no evaluable; no interpolar. Criterio técnico obligatorio: documentar que la fuente y su regla de selección usan ese referente de concentración y que el modelo es pertinente. También se exige la confirmación de escala de razón del bloque 3.3. Una fuente no pertinente no se convierte automáticamente.

- Porcentual: conservar porcentaje; equivalente en unidades = concentración asignada * porcentaje / 100.
- Absoluto: conservar límite en unidades; equivalente porcentual = límite / concentración asignada * 100.
- Combinado: comparar el límite porcentual expresado en las mismas unidades y el límite absoluto; aplicar mayor o menor según la regla autorizada. En caso de igualdad conservar los dos como equivalentes.
- Usar Decimal.js con 50 dígitos de precisión de trabajo y sin redondeo visual previo. Exportar representaciones decimales junto a números finitos. No emitir cifras si se desbordan o subdesbordan.
- Los resultados cualitativos no usan el ETa numérico; no asignar cero.
- El estado eta_disponible significa únicamente que se identificó la especificación y se normalizó a esa concentración, no que un resultado cumpla la meta. El ET todavía no se calcula en este punto.

Pruebas con límites ficticios, integración pura de 3.3, sin red ni MongoDB.
