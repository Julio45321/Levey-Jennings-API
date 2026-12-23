(() => {
'use strict';
const estados={abierta:'Abierta',cerrada:'Cerrada',cancelada:'Cancelada',evaluada:'Evaluada',sin_evaluacion:'Sin evaluación',no_revisado:'Pendiente de revisión',evaluacion_desactualizada:'Evidencia desactualizada',no_evaluable:'No evaluable',no_aplica_cualitativo:'Cualitativa',activa:'Activa',anulada:'Anulada',capturado:'Capturado',enviado:'Enviado',informe_recibido:'Informe recibido',revisado:'Revisado',pendiente:'Pendiente',propuesta:'Propuesta',en_revision:'En revisión',autorizada:'Autorizada',sustituida:'Sustituida',en_seguimiento:'En seguimiento',vigente:'Vigente',retirada:'Retirada',descartada:'Descartada',borrador:'Borrador'};
const el=(tag,txt,cl)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=String(txt);if(cl)n.className=cl;return n;};
const fecha=v=>{const m=typeof v==='string'&&/^(\d{4})-(\d{2})-(\d{2})/.exec(v);return m?m[3]+'/'+m[2]+'/'+m[1]:'—';};
const estado=v=>{const texto=estados[v]||v||'—';return el('span',texto,'estado '+(['cerrada','autorizada','evaluada'].includes(v)?'positiva':['en_revision','en_seguimiento','no_evaluable','abierta'].includes(v)?'neutra':''));};
const activo=v=>estado(v===true?'Activo':v===false?'Inactivo':'—');
const col=(nombre,leer)=>({nombre,leer:typeof leer==='function'?leer:r=>r[leer]});
const procedimientos={titulo:'Procedimientos analíticos',ruta:'cci/procedimientos',columnas:[col('Laboratorio',r=>r.identidadCCI?.laboratorio),col('Analito',r=>r.identidadCCI?.analito),col('Equipo',r=>r.identidadCCI?.equipo),col('Matriz','matriz'),col('Versión','version'),col('Estado',r=>activo(r.activo))]};
const proveedores={titulo:'Proveedores PEEC',ruta:'catalogos/proveedores',columnas:[col('Código','codigo'),col('Proveedor','nombre'),col('Estado',r=>activo(r.activo))]};
const programas={titulo:'Programas PEEC',ruta:'catalogos/programas',columnas:[col('Código','codigo'),col('Programa','nombre'),col('Proveedor',r=>r._uiRelacionado||'—'),col('Estado',r=>activo(r.activo))]};
const eta={titulo:'Especificaciones ETa',ruta:'especificaciones-eta',columnas:[col('Procedimiento',r=>r._uiRelacionado||'—'),col('Fuente',r=>r.fuente?.nombre),col('Unidad','unidadMedida'),col('Versión','version'),col('Vigencia',r=>fecha(r.fechaInicioVigencia)),col('Estado',r=>estado(r.estado))]};
const rondas={titulo:'Rondas PEEC',ruta:'rondas',columnas:[col('Ronda','codigo'),col('Periodo','periodo'),col('Laboratorio','nombreLaboratorio'),col('Proveedor','nombreProveedor'),col('Programa','nombrePrograma'),col('Fecha límite',r=>fecha(r.fechaLimiteEnvio)),col('Estado',r=>estado(r.estado))]};
const evaluaciones={titulo:'Evaluaciones registradas',ruta:'evaluaciones',columnas:[col('Fecha de cálculo',r=>fecha(r.fechaCalculo)),col('Resultado','resultadoId'),col('Versión','version'),col('Estado',r=>estado(r.estado))]};
const estrategias={titulo:'Estrategias de control',ruta:'estrategias',columnas:[col('Procedimiento','procedimientoId'),col('Versión','version'),col('Método','metodoSeleccion'),col('Estado',r=>estado(r.estado))]};
const acciones={titulo:'Acciones correctivas',ruta:'acciones-correctivas',columnas:[col('Resultado','resultadoId'),col('Apertura',r=>fecha(r.fechaApertura)),col('Seguimiento',r=>fecha(r.fechaSeguimiento)),col('Estado',r=>estado(r.estado)),col('Eficacia','eficacia')]};
const secciones={
    rondas:{titulo:'Rondas PEEC',descripcion:'Abre una ronda, registra muestras, captura resultados y documenta el envío y los informes PEEC.',tablas:[rondas],estadoRonda:true},
    historial:{titulo:'Historial y revisión',descripcion:'Consulta rondas, informes, revisiones y auditoría. El cierre es documental, no clínico.',tablas:[rondas],estadoRonda:true},
    desempeno:{titulo:'Desempeño analítico',descripcion:'Consulta el desempeño por procedimiento y periodo PEEC, genera evaluaciones exploratorias y consulta sus gráficas.',tablas:[evaluaciones]},
    estrategias:{titulo:'Planificación del control interno',descripcion:'Propuestas y estrategias documentales del CCE. No activa reglas de CCI.',tablas:[estrategias]},
    acciones:{titulo:'Acciones correctivas',descripcion:'Documenta investigación, plan, ejecución, verificación independiente y cierre de las acciones correctivas.',tablas:[acciones]},
    archivo:{titulo:'Registros guardados',descripcion:'Consulta los registros y versiones guardados en CCE de pruebas, sin modificarlos.',tablas:[rondas,evaluaciones,estrategias,acciones,procedimientos,proveedores,programas,eta]},
    configuracion:{titulo:'Configuración',descripcion:'Administra proveedores, programas, procedimientos analíticos vinculados al CCI y especificaciones versionadas de ETa.',tablas:[proveedores,programas,procedimientos,eta]}
};
function construirTabla(tabla,d,accionesFila=null){
    const cont=el('div'),scroll=el('div',undefined,'tabla-scroll'),t=el('table'),h=el('thead'),hr=el('tr'),b=el('tbody');
    t.setAttribute('aria-label',tabla.titulo);scroll.setAttribute('tabindex','0');scroll.setAttribute('role','region');scroll.setAttribute('aria-label','Tabla de '+tabla.titulo);
    for(const c of tabla.columnas){const th=el('th',c.nombre);th.scope='col';hr.append(th);}
    if(accionesFila){const th=el('th','Acciones');th.scope='col';hr.append(th);}h.append(hr);t.append(h,b);
    if(!d.registros.length){const tr=el('tr'),td=el('td','No hay registros para esta consulta.','vacio');td.colSpan=tabla.columnas.length+(accionesFila?1:0);tr.append(td);b.append(tr);}
    for(const r of d.registros){
        const tr=el('tr');
        for(const c of tabla.columnas){const td=el('td'),v=c.leer(r);if(v instanceof Node)td.append(v);else td.textContent=v==null||v===''?'—':String(v);tr.append(td);}
        if(accionesFila){const td=el('td');td.append(accionesFila(r));tr.append(td);}
        b.append(tr);
    }
    scroll.append(t);cont.append(scroll);return cont;
}
window.CCEVistas=Object.freeze({secciones,construirTabla,el,estado});
})();
