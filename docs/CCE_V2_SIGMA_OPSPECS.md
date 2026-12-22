# Bloque 3.6 — Sigma, ΔEScrit y coordenadas OPSpecs
Política de demostración CCE-V2-ET-SIGMA-1.0.0-DEMO. Las siguientes fórmulas implementan los criterios definidos en 3.1; no son por sí solas una validación de desempeño clínico.

Entrada interna: calcularSigmaCCE(et), donde et es la salida del motor 3.5 obtenida en el servidor con evidencia compatible. No aceptar esta estructura ni las métricas como entrada de una petición web. Se verifica la política, procedencia, coherencia decimal de ET, componente de imprecisión, factor fijo, comparación y denominadores.

- Sigma = (ETa equivalente (%) - magnitud de diferencia PEEC (%)) / CV observado (%).
- ΔEScrit = Sigma - factor de error total (1.65).
- X OPSpecs (%) = 100 * CV observado (%) / ETa equivalente (%).
- Y OPSpecs (%) = 100 * magnitud de diferencia PEEC (%) / ETa equivalente (%).

Los cálculos usan Decimal.js a 50 dígitos de trabajo, mantienen representaciones decimales y no redondean para la lógica antes de mostrar. Se preservan cero, valores negativos de Sigma y ΔEScrit y coordenadas mayores al 100 %. El cumplimiento matemático ET <= ETa sigue siendo su propio resultado. No se deriva un nuevo dictamen de proveedor.
Se requieren una diferencia relativa disponible, CV > 0 y ETa > 0 con trazabilidad. Si ET no es evaluable, falta ETa, las cifras no son representables o es un resultado cualitativo, no se publican indicadores completos. Los insumos y motivos quedan disponibles en sus propios resultados anteriores.
En este punto no se generan curvas de potencia, límites OPSpecs ni recomendaciones o cambios automáticos de reglas Westgard. Las coordenadas son solamente un insumo de visualización futura. No se escribe en ninguna base.

Ejemplo ficticio: diferencia porcentual 2 %, CV 2 %, ETa 6 %. Sigma=2, ΔEScrit=0.35, X=Y=33.333... %. Otro caso ficticio: diferencia 2.61 %, CV 4.50 %, ETa 25 %; Sigma 4.975555... y ΔEScrit 3.325555... . No adoptar estos ejemplos como metas reales.
