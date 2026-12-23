'use strict';
// Unicamente DDL de una base nueva; no contiene operaciones sobre documentos.
const BASE='cci_v2_laboratorio_real';
const ARCHIVOS=Object.freeze(['analisis','analito','catalogoCalibrador','cicloEstadistico','corridaControl','departamento','equipo','eventoMaterial','medicion','parametroControl','parametroDiana','reactivo','registroDiario','ubicacion','usoCalibrador']);
const OPCIONES=new Set(['name','unique','sparse','partialFilterExpression','collation','background']);
const error=m=>Object.assign(new Error(m),{seguro:true});
const exigir=(v,m)=>{if(!v)throw error(m);};
function validarURI(uri){
    exigir(typeof uri==='string'&&uri.length<=8192&&/^mongodb(?:\+srv)?:\/\/[^/?#\s]+\/cci_v2_laboratorio_real(?:\?[^#\s]*)?$/.test(uri),
        'MONGODB_URI_CCI_REAL debe indicar explicitamente la base nueva. No use la URI de pruebas.');
    exigir(!/[?&](?:dbname|readpreference)=/i.test(uri),'No se permiten destinos ni preferencias de lectura alternativos en la URI.');
    return uri;
}
function ordenar(v){if(Array.isArray(v))return v.map(ordenar);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordenar(v[k])]));return v;}
function iguales(a,b){return JSON.stringify(ordenar(a??null))===JSON.stringify(ordenar(b??null));}
function indiceDeclarado(key,options={}){
    exigir(key&&typeof key==='object'&&!Array.isArray(key)&&Object.keys(key).length>0&&Object.values(key).every(x=>x===1||x===-1),'Indice de modelo no contemplado.');
    exigir(Object.keys(options).every(x=>OPCIONES.has(x)),'Opcion de indice de modelo no contemplada.');
    const nombre=options.name||Object.entries(key).map(([k,v])=>k+'_'+v).join('_');
    exigir(typeof nombre==='string'&&nombre!=='_id_','Nombre de indice no permitido.');
    // background es una opcion historica que no modifica las restricciones del indice.
    const {background,...opc}=options;
    return {nombre,key:{...key},options:{...opc,name:nombre}};
}
function crearPlan(modelos){
    exigir(Array.isArray(modelos)&&modelos.length===ARCHIVOS.length,'Cantidad inesperada de modelos CCI.');
    const nombres=new Set();
    return modelos.map(m=>{
        const nombre=m.collection?.name;
        exigir(typeof nombre==='string'&&/^[A-Za-z][A-Za-z0-9]*$/.test(nombre)&&!nombres.has(nombre),'Coleccion de modelo incompatible o duplicada.');
        nombres.add(nombre);
        const indices=m.schema.indexes().map(([key,options])=>indiceDeclarado(key,options));
        exigir(new Set(indices.map(i=>i.nombre)).size===indices.length,'Indices duplicados en modelo '+nombre+'.');
        return {nombre,indices};
    });
}
function verificarIndice(actual,esperado){
    const op=esperado.options;
    exigir(JSON.stringify(Object.entries(actual.key||{}))===JSON.stringify(Object.entries(esperado.key)),'Claves de indice incompatibles: '+esperado.nombre);
    for(const k of ['unique','sparse'])exigir(Boolean(actual[k])===Boolean(op[k]),'Restriccion de indice incompatible: '+esperado.nombre);
    exigir(iguales(actual.partialFilterExpression,op.partialFilterExpression),'Filtro parcial incompatible: '+esperado.nombre);
    if(op.collation){
        const defaults={caseLevel:false,caseFirst:'off',numericOrdering:false,alternate:'non-ignorable',maxVariable:'punct',normalization:false,backwards:false};
        for(const [k,v] of Object.entries({...defaults,...op.collation})){
            exigir(iguales(actual.collation?.[k]??defaults[k],v),'Collation incompatible: '+esperado.nombre);
        }
    }else exigir(!actual.collation||actual.collation.locale==='simple','Collation no declarada: '+esperado.nombre);
    exigir(actual.expireAfterSeconds===undefined&&actual.hidden!==true&&actual.wildcardProjection===undefined&&actual.weights===undefined,'Indice con propiedades no permitidas: '+esperado.nombre);
}
async function inspeccionar(db,plan,exigirVacia){
    exigir(db?.databaseName===BASE,'Destino de base distinto al autorizado.');
    const colecciones=await db.listCollections({}, {nameOnly:false}).toArray();
    const nombres=new Set(plan.map(p=>p.nombre));
    exigir(colecciones.every(c=>nombres.has(c.name)&&c.type==='collection'&&Object.keys(c.options||{}).length===0),
        'La base contiene colecciones u opciones ajenas al plan. No se modificara.');
    const porNombre=new Map(colecciones.map(c=>[c.name,c]));
    const resultado=[];
    // Todas las colecciones se comprueban ANTES de permitir cualquier DDL.
    for(const p of plan){
        if(!porNombre.has(p.nombre)){resultado.push({nombre:p.nombre,crear:true,faltantes:p.indices});continue;}
        const c=db.collection(p.nombre);
        if(exigirVacia)exigir(await c.countDocuments({}, {limit:1})===0,'La base contiene documentos. No se ejecutara ninguna operacion DDL.');
        const reales=await c.listIndexes().toArray();
        const id=reales.find(i=>i.name==='_id_');
        exigir(id&&iguales(id.key,{_id:1}), 'Indice _id inesperado o ausente.');
        const porIndice=new Map(p.indices.map(i=>[i.nombre,i]));
        for(const actual of reales.filter(i=>i.name!=='_id_')){
            exigir(porIndice.has(actual.name),'Indice no contemplado en '+p.nombre+'. No se eliminara.');
            verificarIndice(actual,porIndice.get(actual.name));
        }
        resultado.push({nombre:p.nombre,crear:false,faltantes:p.indices.filter(i=>!reales.some(r=>r.name===i.nombre))});
    }
    return resultado;
}
// El procedimiento de preparacion conserva SIEMPRE el requisito de base vacia.
// El arranque de la aplicacion solo inspecciona estructura, aun con datos reales.
async function diagnosticar(db,plan){ return inspeccionar(db,plan,true); }
async function inspeccionarEstructuraReal(db,plan){ return inspeccionar(db,plan,false); }
async function preparar(db,plan,{crear=false}={}){
    const estado=await diagnosticar(db,plan);
    if(!crear)return {completo:estado.every(x=>!x.crear&&!x.faltantes.length),estado};
    for(const p of estado){
        exigir(db.databaseName===BASE,'Destino de base incompatible.');
        if(p.crear)await db.createCollection(p.nombre);
        const c=db.collection(p.nombre);
        exigir(await c.countDocuments({}, {limit:1})===0,'Se detectaron documentos durante la preparacion. Operacion detenida.');
        for(const i of p.faltantes)await c.createIndex(i.key,i.options);
    }
    const final=await diagnosticar(db,plan);
    exigir(final.every(x=>!x.crear&&!x.faltantes.length),'Estructura incompleta; detener el servidor.');
    return {completo:true,estado:final};
}
module.exports={BASE,ARCHIVOS,validarURI,crearPlan,diagnosticar,preparar,inspeccionarEstructuraReal};
