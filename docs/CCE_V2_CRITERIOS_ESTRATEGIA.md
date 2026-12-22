# CCE V2 - Criterios de estrategia (4.1)

Politica CCE-V2-PLANIFICACION-1.0.0-DEMO. Complementa, no modifica, la
politica de evaluacion estadistica del bloque 3.

## Fuentes y alcance

La tabla de interpretacion de Sigma y Delta EScrit se transcribe del
documento de trabajo externo.docx proporcionado por el usuario, secciones
"Interpretacion y seleccion de reglas de acuerdo a SM" y "Interpretacion
y seleccion de reglas de acuerdo a Delta EScrit". Los limites de
clasificacion son los de ese documento; no se presentan como criterios
universales ni como una norma externa validada. La tabla aplica a dos
mediciones, y no se extrapola a tres materiales. Los valores exactos se
comparan con decimales de trabajo archivados, no cifras redondeadas.

Referencia para orden y disponibilidad de cartas normalizadas (no se
copian curvas ni se calculan probabilidades con esta referencia):
https://www.westgard.com/lessons/basic-planning-for-quality/lesson56.html

El documento aportado advierte que parte de sus curvas son
reconstrucciones de referencia. No se usaran como curvas de potencia
verificadas. AQA de la carta a examinar no es Pde medida para el laboratorio;
Pfr, compatibilidad operacional y una regla final se dejan sin determinar.
Para examinar cartas AQA 50 se requiere justificacion expresa; eso no
equivale a aceptar un nivel de deteccion ni a autorizarlo.

## Evidencia

El motor puro recibe documentos cargados por servicios del servidor:
procedimiento activo, evaluaciones seleccionadas, sus resultados revisados
vigentes y la identidad/version de la ultima evaluacion de cada resultado.
Verifica la huella y reproduce cada evaluacion con los insumos conservados.
Las versiones y las identidades deben coincidir, y los valores originales,
dictamen y fechas del resultado no deben haber cambiado.

La solicitud declara metodo de planificacion, dos o tres niveles de
control, justificacion y, en su caso, consideracion justificada de AQA 50.
El numero de materiales se deriva de los niveles declarados y no de N.
N significa numero total de observaciones de control en el esquema
considerado. Aun no se adjudica N o una regla al procedimiento.

Por decision conservadora de la demo (no un requisito clinico universal),
para declarar evidencia completa de planificacion se exige al menos una
evaluacion cuantitativa evaluable por nivel de control declarado. Si falta
un nivel, se devuelve cobertura parcial y la necesidad de revision
adicional. Una medicion PEEC individual no se interpreta como estimacion
longitudinal de sesgo. No se promedian indicadores entre evaluaciones.
Especificaciones ETa diferentes, incumplimientos o discrepancias de
clasificacion entre tablas requieren revision adicional. Los cualitativos
no reciben clasificaciones o reglas numericas.

El estado "evidencia_para_revision_tecnica" NO es una estrategia aprobada;
no se autoriza uso clinico, no se calculan probabilidades de deteccion o
falso rechazo, no se elige una regla y no se escribe en CCI. En 4.3/4.4
se incorporaran propuesta, referencias verificables, revision y
autorizacion documental, sin cambio automatico del motor Westgard del CCI.
El servicio futuro debe consultar la ultima version del informe y de la
evaluacion (no aceptar los documentos ni esos identificadores de vigencia
del cliente) y revalidar la evidencia al autorizar.

## Prueba

node scripts/pruebaCriteriosEstrategiaCCE_V2.js

Usa datos ficticios y los motores del bloque 3. No conecta MongoDB ni red.
No modifica modelos, indices, serverCCE_V2.js, entorno ni CCI.
