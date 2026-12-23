(() => {
'use strict';
const api=window.CCEApi,V=window.CCEVistas,F=window.CCEFormularios,{el,estado,construirTabla}=V;
const {campo,boton,nota,fecha,validarId,valor,todo,nombreProc}=F;
const col=(nombre,leer)=>({nombre,leer:typeof leer==='function'?leer:r=>r[leer]});
const metodos={sigma:'Sigma métrico',delta_escrit:'Error sistemático crítico',opspecs:'OPSpecs',revision_tecnica:'Revisión técnica'};
const eficacia={eficaz:'Eficaz',no_eficaz:'No eficaz',pendiente:'Pendiente'};
const activo=x=>estado(x.activo?'Activo':'Inactivo');
const base=[
    {id:'rondas',grupo:'Flujo PEEC',titulo:'Rondas, muestras, resultados e informes',ruta:'rondas',estados:['abierta','cerrada','cancelada'],columnas:[col('Ronda','codigo'),col('Periodo','periodo'),col('Laboratorio','nombreLaboratorio'),col('Proveedor','nombreProveedor'),col('Programa','nombrePrograma'),col('Fecha límite',x=>fecha(x.fechaLimiteEnvio)),col('Estado',x=>estado(x.estado))]},
    {id:'evaluaciones',grupo:'Evaluación técnica',titulo:'Evaluaciones analíticas',ruta:'evaluaciones',procedimiento:true,estados:['evaluada','no_evaluable','no_aplica_cualitativo'],columnas:[col('Procedimiento','_archivoProc'),col('Ronda','_archivoRonda'),col('Muestra','_archivoMuestra'),col('Cálculo',x=>fecha(x.fechaCalculo)),col('Versión','version'),col('Estado',x=>estado(x.estado))]},
    {id:'estrategias',grupo:'Evaluación técnica',titulo:'Estrategias de control',ruta:'estrategias',procedimiento:true,estados:['propuesta','en_revision','autorizada','sustituida'],columnas:[col('Procedimiento','_archivoProc'),col('Versión','version'),col('Método',x=>metodos[x.metodoSeleccion]||x.metodoSeleccion),col('Reglas',x=>x.reglasPropuestas?.join(', ')),col('Estado',x=>estado(x.estado))]},
    {id:'acciones',grupo:'Evaluación técnica',titulo:'Acciones correctivas',ruta:'acciones-correctivas',procedimiento:true,estados:['abierta','en_seguimiento','cerrada'],columnas:[col('Procedimiento','_archivoProc'),col('Muestra','_archivoMuestra'),col('Apertura',x=>fecha(x.fechaApertura)),col('Seguimiento',x=>fecha(x.fechaSeguimiento)),col('Estado',x=>estado(x.estado)),col('Eficacia',x=>eficacia[x.eficacia]||x.eficacia)]},
    {id:'procedimientos',grupo:'Configuración histórica',titulo:'Procedimientos analíticos',ruta:'cci/procedimientos',catalogo:true,estados:[],columnas:[col('Laboratorio',x=>x.identidadCCI?.laboratorio),col('Analito',x=>x.identidadCCI?.analito),col('Equipo',x=>x.identidadCCI?.equipo),col('Matriz','matriz'),col('Versión','version'),col('Estado',activo)]},
    {id:'eta',grupo:'Configuración histórica',titulo:'Especificaciones ETa',ruta:'especificaciones-eta',procedimiento:true,estados:['propuesta','autorizada','sustituida','retirada','descartada'],columnas:[col('Procedimiento','_archivoProc'),col('Fuente',x=>x.fuente?.nombre),col('Unidad','unidadMedida'),col('Versión','version'),col('Vigencia',x=>fecha(x.fechaInicioVigencia)),col('Estado',x=>estado(x.estado))]},
    {id:'proveedores',grupo:'Configuración histórica',titulo:'Proveedores PEEC',ruta:'catalogos/proveedores',catalogo:true,estados:[],columnas:[col('Código','codigo'),col('Proveedor','nombre'),col('Estado',activo)]},
    {id:'programas',grupo:'Configuración histórica',titulo:'Programas PEEC',ruta:'catalogos/programas',catalogo:true,estados:[],columnas:[col('Código','codigo'),col('Programa','nombre'),col('Proveedor','_uiRelacionado'),col('Estado',activo)]}
];
const definicion=id=>{const d=base.find(x=>x.id===id);if(!d)throw new Error('Tipo de registro inválido.');return d;};
const limite=15;
let guardado={tipo:'rondas',estado:'',periodo:'',proc:'',catalogo:'todos',pagina:1};
const limpiar=()=>{guardado={tipo:'rondas',estado:'',periodo:'',proc:'',catalogo:'todos',pagina:1};};
function filtro(d,x){
    if(!Number.isSafeInteger(x.pagina)||x.pagina<1||x.pagina>10000)throw new Error('Página inválida.');
    const q={pagina:x.pagina,limite};
    if(x.estado){if(!d.estados.includes(x.estado))throw new Error('Estado no disponible para esta consulta.');q.estado=x.estado;}
    if(d.id==='rondas'&&x.periodo?.trim())q.periodo=valor(x.periodo,100);
    if(d.procedimiento&&x.proc)q.procedimientoId=validarId(x.proc);
    if(d.catalogo){if(!['todos','activos'].includes(x.catalogo))throw new Error('Filtro de catálogo inválido.');q.incluirInactivos=x.catalogo==='todos'?'true':'false';}
    return q;
}
function validarPagina(d,q){
    if(!d||!Array.isArray(d.registros)||!Number.isSafeInteger(d.total)||d.total<0||d.registros.length>q.limite||d.registros.length>d.total||d.pagina!==q.pagina||d.limite!==q.limite)throw new Error('Respuesta de archivo inesperada.');
    const ids=d.registros.map(r=>validarId(r._id));if(new Set(ids).size!==ids.length)throw new Error('Registros duplicados en la consulta.');
    return d;
}
function seleccionarTipo(parent,v){
    const l=el('label','Tipo de registro','archivo-tipo'),s=el('select');
    for(const g of [...new Set(base.map(x=>x.grupo))]){const o=el('optgroup');o.label=g;for(const x of base.filter(z=>z.grupo===g)){const op=el('option',x.titulo);op.value=x.id;o.append(op);}s.append(o);}
    s.value=v;l.append(s);parent.append(l);return s;
}
async function enriquecer(d,registros,signal){
    // Nombres asociados obtenidos exclusivamente de documentos CCE archivados, nunca de catálogos vivos CCI.
    const cache=new Map();
    function leer(ruta,id){
        const path=ruta+'/'+validarId(id);
        if(!cache.has(path))cache.set(path,api.get(path,{},signal).then(x=>{if(x?._id!==id)throw new Error('Relación incompatible.');return x;}).catch(e=>{if(signal.aborted||e.name==='AbortError'||e.status===401||e.status===403)throw e;return null;}));
        return cache.get(path);
    }
    const fallo=id=>'No disponible · '+id;
    return Promise.all(registros.map(async r=>{
        const out={...r};
        if(d.procedimiento){const p=await leer('cci/procedimientos',r.procedimientoId);out._archivoProc=p?nombreProc(p):fallo(r.procedimientoId);}
        if(d.id==='evaluaciones'){const [a,m]=await Promise.all([leer('rondas',r.rondaId),leer('muestras',r.muestraId)]);out._archivoRonda=a?.codigo??fallo(r.rondaId);out._archivoMuestra=m?.codigo??fallo(r.muestraId);}
        if(d.id==='acciones'){const res=await leer('resultados',r.resultadoId);const m=res?await leer('muestras',res.muestraId):null;out._archivoMuestra=m?.codigo??fallo(res?.muestraId??r.resultadoId);}
        if(d.id==='programas'){const p=await leer('catalogos/proveedores',r.proveedorId);out._uiRelacionado=p?p.codigo+' · '+p.nombre:fallo(r.proveedorId);}
        return out;
    }));
}
function accion(ctx,d,r){
    const rc={...ctx,ruta:d.ruta,soloLectura:true};
    if(d.id==='rondas')return window.CCERondas.acciones(rc,r);
    if(d.id==='evaluaciones')return boton('Ver evaluación',()=>void window.CCEDesempeno.verEvaluacion(rc,r._id));
    if(d.id==='estrategias')return boton('Ver estrategia',()=>void window.CCEPlanificacion.verEstrategia(rc,{estrategiaId:r._id,version:r.version,evidenciaVigente:null},{estrategias:[]},false));
    if(d.id==='acciones')return boton('Ver caso',()=>void window.CCEPlanificacion.verAccion(rc,{accionId:r._id},false));
    return boton('Ver registro',()=>void window.CCEConfiguracion.ver(rc,r));
}
async function montar(ctx,parent){
    const controles=el('div',undefined,'archivo-controles'),extras=el('div',undefined,'archivo-controles'),zona=el('div',undefined,'archivo-zona');
    const tipo=seleccionarTipo(controles,guardado.tipo);parent.append(controles,extras,zona);
    let estadoFiltro=null,periodo=null,proc=null,catalogo=null,rev=0,control=null,listaProc=null;
    function invalidar(){
        rev++;control?.abort();control=null;F.cerrar();window.CCERondas.limpiar();
    }
    async function preparar(){
        invalidar();const actual=rev;extras.replaceChildren();zona.replaceChildren(nota('Preparando filtros…'));
        const d=definicion(tipo.value);estadoFiltro=null;periodo=null;proc=null;catalogo=null;
        if(d.estados.length){estadoFiltro=campo('Estado',{opciones:[['','Todos'],...d.estados.map(e=>[e,estado(e).textContent])],v:guardado.estado});extras.append(estadoFiltro.l);}
        if(d.id==='rondas'){periodo=campo('Periodo exacto (opcional)',{v:guardado.periodo,max:100});periodo.i.placeholder='Ej. Diciembre 2026';extras.append(periodo.l);}
        if(d.catalogo){catalogo=campo('Incluir registros',{opciones:[['todos','Activos e históricos'],['activos','Solo activos']],v:guardado.catalogo});extras.append(catalogo.l);}
        if(d.procedimiento){
            try{
                if(!listaProc)listaProc=await todo({leer:(r,q)=>api.get(r,q,ctx.signal)},'cci/procedimientos',{incluirInactivos:'true'});
                if(!ctx.vigente()||rev!==actual)return;
                proc=campo('Procedimiento (opcional)',{opciones:[['','Todos los procedimientos'],...listaProc.map(x=>[validarId(x._id),nombreProc(x)+(x.activo?'':' · Retirado')])],v:guardado.proc});extras.append(proc.l);
            }catch(e){
                if(!ctx.vigente()||rev!==actual)return;
                if(e.status===401||e.status===403)throw e;
                extras.append(nota('No se pudo cargar el filtro por procedimiento. Puedes consultar todos los registros.'));
            }
        }
        const buscar=boton('Consultar',()=>{guardado.pagina=1;void consultar();},'primario');
        extras.append(buscar);
        await consultar();
    }
    async function consultar(){
        invalidar();const actual=rev,c=new AbortController();control=c;
        const signal=AbortSignal.any([ctx.signal,c.signal]),vivo=()=>ctx.vigente()&&actual===rev&&!signal.aborted;
        const rc={...ctx,soloLectura:true,soloSeguimiento:false,signal,vigente:vivo};
        zona.replaceChildren(nota('Consultando registros guardados…'));
        try{
            const d=definicion(tipo.value);guardado={tipo:d.id,pagina:guardado.pagina,estado:estadoFiltro?.i.value||'',periodo:periodo?.i.value||'',proc:proc?.i.value||'',catalogo:catalogo?.i.value||'todos'};
            const q=filtro(d,guardado),datos=validarPagina(await api.get(d.ruta,q,signal),q);
            if(!vivo())return;
            if(q.pagina>1&&datos.total<=(q.pagina-1)*limite){guardado.pagina=Math.max(1,Math.ceil(datos.total/limite));await consultar();return;}
            datos.registros=await enriquecer(d,datos.registros,signal);if(!vivo())return;
            zona.replaceChildren();
            const resumen=el('div',undefined,'resumen'),card=el('div',undefined,'tarjeta');card.append(el('span',d.titulo+' · Total de la consulta'),el('strong',datos.total,'numero'));resumen.append(card);zona.append(resumen);
            if(d.id==='rondas')zona.append(nota('Abre una ronda para consultar sus muestras, resultados, envíos, informes versionados y auditoría. No hay opciones de edición en este apartado.'));
            if(d.id==='evaluaciones')zona.append(nota('Se muestran todas las versiones guardadas, no solo la última.'));
            if(d.id==='estrategias')zona.append(nota('La consulta muestra el estado documental almacenado; no revalida la evidencia ni activa reglas de CCI.'));
            zona.append(construirTabla(d,datos,r=>accion(rc,d,r)));
            const nav=el('div',undefined,'paginacion'),n=Math.max(1,Math.ceil(datos.total/limite)),a=boton('Anterior',()=>{guardado.pagina--;void consultar();}),b=boton('Siguiente',()=>{guardado.pagina++;void consultar();});a.disabled=q.pagina<=1;b.disabled=q.pagina>=n||q.pagina>=10000;nav.append(a,el('span','Página '+q.pagina+' de '+n),b);zona.append(nav);
            if(d.id==='rondas')window.CCERondas.montar(rc,zona);
        }catch(e){if(vivo())zona.replaceChildren(nota(e.message,'mensaje error'));}
    }
    tipo.addEventListener('change',()=>{guardado={tipo:tipo.value,estado:'',periodo:'',proc:'',catalogo:'todos',pagina:1};void preparar().catch(e=>{if(ctx.vigente())zona.replaceChildren(nota(e.message,'mensaje error'));});});
    await preparar();
}
window.CCEArchivo=Object.freeze({montar,limpiar,validar:Object.freeze({definicion,filtro,validarPagina})});
})();
