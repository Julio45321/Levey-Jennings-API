# Bloque 3.5 — error total estimado
Implementa el modelo exploratorio de la política CCE-V2-ET-SIGMA-1.0.0-DEMO, no un estudio formal de error total ni una autorización de uso clínico.

ET estimado (%) = magnitud de diferencia porcentual PEEC + 1.65 * CV observado (%).
El factor 1.65 es una constante de la política aprobada en 3.1. No confundirla con el Z-score PEEC.
Se conserva el signo de la diferencia; para el ET se utiliza su magnitud. Si hay ETa aplicable, se compara ET <= ETa con los decimales de trabajo de 50 dígitos, antes de redondear visualmente; la igualdad satisface la comparación matemática. No es un dictamen del proveedor ni un criterio de liberación de resultados.

La función calcularErrorTotalCCE({procedimiento, peec, precisionCCI, eta}) recibe exclusivamente objetos producidos por servicios del servidor. Comprueba la procedencia de procedimiento, unidad, identidad CCI, fecha de corte, evidencia de mediciones y recuentos; recalcula la media, DE muestral y CV desde las mediciones recuperadas y verifica que coincidan con la evidencia. Contrasta la diferencia relativa con los valores originales PEEC y vincula el ETa al mismo informe y resultado. No acepta CV, ET o factor proporcionados por un cliente.
Se amplía el lector CCI del punto 3.2 con la identificación de procedimiento/version y las representaciones decimales de los estadísticos, sin cambiar la selección de registros. La lectura diagnóstica puede realizarse sin un procedimiento guardado; esas lecturas no se aceptan como insumo de una evaluación completa.

Si no se dispone de diferencia relativa o CV observado positivo, no hay ET ni cumplimiento. Si se dispone de ambos pero no de ETa, se conserva el ET descriptivo y el cumplimiento queda nulo. El Z del proveedor no sustituye ningún insumo. Los resultados cualitativos no generan métricas numéricas. No se generan reglas CCI ni se cambia el catálogo.
La validación de persistencia, el servicio autenticado y la consulta integrada seguirán en puntos 3.7 y 3.8.
