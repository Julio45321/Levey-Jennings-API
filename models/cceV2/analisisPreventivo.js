'use strict';
const {Schema}=require('mongoose'),{obtenerConexionCCE_V2}=require('../../config/databaseCCE_V2');
const {MAX_BYTES,verificar,error}=require('../../utils/instantaneaPreventivaCCE_V2');
const COLECCION='cce_v2_analisis_preventivos';
const id=()=>({type:Schema.Types.ObjectId,required:true,immutable:true});
const texto=max=>({type:String,required:true,maxlength:max,immutable:true});
const hash=()=>({...texto(64),match:/^[a-f0-9]{64}$/});
const schema=new Schema({
    procedimientoId:id(),analitoId:id(),ubicacionId:id(),departamentoId:id(),equipoId:id(),creadoPor:texto(128),
    fechaGuardado:{type:Date,required:true,immutable:true},contenidoJSON:texto(MAX_BYTES),huellaContenido:hash(),huellaRegistro:hash()
},{collection:COLECCION,strict:'throw',autoCreate:false,autoIndex:false,bufferCommands:false,versionKey:false});
schema.index({huellaContenido:1},{unique:true,name:'analisis_preventivo_huella_unica'});
schema.index({ubicacionId:1,departamentoId:1,equipoId:1,analitoId:1,fechaGuardado:-1,_id:-1},{name:'analisis_preventivo_contexto_fecha'});
const inmutable=()=>error(409,'Análisis archivado inmutable. Registra un nuevo análisis.');
schema.pre('validate',function(){try{verificar(this.toObject());}catch(e){this.invalidate('contenidoJSON',e.message);}});
schema.pre('save',function(){if(!this.isNew)throw inmutable();verificar(this.toObject());});
schema.pre(['updateOne','updateMany','findOneAndUpdate','replaceOne','findOneAndReplace','deleteMany','findOneAndDelete'],function(){throw inmutable();});
schema.pre('deleteOne',{document:true,query:false},function(){throw inmutable();});
schema.pre('deleteOne',{document:false,query:true},function(){throw inmutable();});
schema.pre('insertMany',function(){throw inmutable();});
schema.pre('bulkWrite',function(){throw inmutable();});
function obtenerModeloAnalisisPreventivo(){
    const cn=obtenerConexionCCE_V2(),nombre='AnalisisPreventivoCCE_V2',m=cn.models[nombre];
    if(m&&m.schema!==schema)throw Error('Modelo de análisis preventivo incompatible.');
    return m||cn.model(nombre,schema);
}
async function estadoEstructura(cn,m){
    if(cn.name!=='cce_v2_integracion_test'||m.collection.name!==COLECCION)throw error(503,'Destino CCE de pruebas incompatible.');
    const defs=m.schema.indexes(),cs=await cn.db.listCollections({name:COLECCION}).toArray();
    if(!cs.length)return {existe:false,listo:false,faltan:defs.map(([,o])=>o.name)};
    if(cs.length!==1||cs[0].type!=='collection'||cs[0].options?.capped||cs[0].options?.validator||cs[0].options?.timeseries)throw error(503,'Colección de análisis incompatible.');
    const actuales=await m.collection.indexes();
    for(const i of actuales){
        if(i.name==='_id_'){if(JSON.stringify(i.key)!==JSON.stringify({_id:1}))throw error(503,'Índice _id incompatible.');continue;}
        const def=defs.find(([,o])=>o.name===i.name);
        if(!def||JSON.stringify(def[0])!==JSON.stringify(i.key)||!!def[1].unique!==!!i.unique||i.partialFilterExpression||i.sparse||i.expireAfterSeconds!==undefined||i.collation||i.hidden)
            throw error(503,'Índice de análisis incompatible. No se modifica.');
    }
    const faltan=defs.filter(([,o])=>!actuales.some(i=>i.name===o.name)).map(([,o])=>o.name);
    return {existe:true,listo:!faltan.length,faltan};
}
async function exigirEstructura(cn,m){
    if(!(await estadoEstructura(cn,m)).listo)throw error(503,'Inicializa la colección de análisis en CCE de pruebas antes de guardar o consultar.');
}
module.exports={schema,COLECCION,obtenerModeloAnalisisPreventivo,estadoEstructura,exigirEstructura};
