# CCE V2: evaluacion versionada (3.7)

La coleccion existente `cce_v2_evaluaciones` se reutiliza. No se crea otra.
El esquema provisional del bloque 1 se sustituye solo en la rama y carpeta CCE.
Se conservan sus dos indices y se agrega uno unico (resultadoId,version).
La inicializacion del indice exige la base de pruebas, el usuario restringido
y la coleccion existente; si falta el indice, requiere que no haya documentos.
El diagnostico sin argumentos solo consulta. No migra ni borra documentos.

La instantanea canonica conserva:

- Identidad del procedimiento y sus versiones, de la ronda y de la muestra.
- Resultado original y fila revisada del informe PEEC, con su version.
- Precision CCI elegible, mediciones, periodo, criterio y exclusiones, o causas de ausencia.
- Historia de las especificaciones ETa, vigencia, fuente y confirmaciones.
- Salidas de los cuatro motores (PEEC, ETa, ET, Sigma) y politica de calculo.
- Estado, motivos, autor Firebase, fecha y motivo de calculo.
- Version consecutiva y referencia a la evaluacion anterior.

La huella SHA-256 detecta alteraciones accidentales; no es una firma digital
ni garantiza proteccion frente a un administrador con acceso directo a MongoDB.
La verificacion vuelve a calcular desde los insumos archivados, sin volver a
consultar CCI ni los datos actuales. Una politica futura requerira conservar
los motores anteriores y seleccionar su version para reproducir evidencia.

Las evaluaciones completas se almacenan con metricas numericas de consulta.
Si faltan datos, el resumen queda nulo y los calculos parciales y motivos
se conservan en la instantanea. El cualitativo no recibe metricas numericas.
No se cambian dictamenes del proveedor ni reglas del CCI. Es politica
exploratoria de demostracion; no constituye validacion clinica.

Un cierre documental no impide evaluar analiticamente un informe revisado;
no se permite evaluar una ronda cancelada ni una muestra anulada. La
vigencia del procedimiento se coteja por dia local de procesamiento.
El esquema impide cambios o eliminaciones mediante sus operaciones Mongoose;
una operacion directa de la coleccion puede eludir dichas protecciones.
La base debe tener controles de acceso y auditoria adicionales antes de produccion.

En 3.8 se implementaran lectura y escritura autenticadas. El servicio debera
cargar el informe vigente, la historia completa de ETa y las evidencias CCI
por GET; no aceptara resultados de motores enviados desde el cliente.
Debera asignar versiones consecutivas dentro de una transaccion con auditoria,
verificar el predecesor y manejar colisiones del indice unico. Todavia no hay
rutas para escribir evaluaciones y este paquete no inserta documentos.
