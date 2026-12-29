'use strict';
const {Schema}=require('mongoose'),{obtenerConexionCCE_V2}=require('../../config/databaseCCE_V2');
const U=require('../../utils/registroPACALCCE_V2'),COLECCION='cce_v2_registros_pacal';
const id=()=>({type:Schema.Types.ObjectId,required:true,immutable:true});
const texto=max=>({type:String,required:true,maxlength:max,immutable:true});
const hash=()=>({...texto(64),match:/^[a-f0-9]{64}$/});
const schema=new Schema({
    ubicacionId:id(),departamentoId:id(),equipoId:id(),analitoId:id(),
    tipo:{...texto(10),enum:['envio','informe']},version:{type:Number,required:true,min:1,max:30,immutable:true,validate:Number.isSafeInteger},claveCaso:hash(),
    creadoPor:texto(128),fechaGuardado:{type:Date,required:true,immutable:true},contenidoJSON:texto(U.MAX_BYTES),huellaContenido:hash(),huellaRegistro:hash()
},{collection:COLECCION,strict:'throw',autoCreate:false,autoIndex:false,bufferCommands:false,versionKey:false});
schema.index({claveCaso:1,tipo:1,version:1},{unique:true,name:'pacal_caso_tipo_version_unico'});
schema.index({ubicacionId:1,departamentoId:1,equipoId:1,analitoId:1,tipo:1,fechaGuardado:-1,_id:-1},{name:'pacal_contexto_fecha'});
const inmutable=()=>U.error(409,'Registro PACAL inmutable. Archiva una versión de informe nueva.');
schema.pre('validate',function(){try{U.verificar(this.toObject());}catch(e){this.invalidate('contenidoJSON',e.message);}});
schema.pre('save',function(){if(!this.isNew)throw inmutable();U.verificar(this.toObject());});
schema.pre(['updateOne','updateMany','findOneAndUpdate','replaceOne','findOneAndReplace','deleteMany','findOneAndDelete'],function(){throw inmutable();});
schema.pre('deleteOne',{document:true,query:false},function(){throw inmutable();});
schema.pre('deleteOne',{document:false,query:true},function(){throw inmutable();});
schema.pre('insertMany',function(){throw inmutable();});schema.pre('bulkWrite',function(){throw inmutable();});
function obtenerModeloRegistroPACAL(){const cn=obtenerConexionCCE_V2(),n='RegistroPACALCCE_V2',m=cn.models[n];if(m&&m.schema!==schema)throw Error('Modelo PACAL incompatible.');return m||cn.model(n,schema);}
async function estadoEstructura(cn,m){
    if(cn.name!=='cce_v2_integracion_test'||m.collection.name!==COLECCION)throw U.error(503,'Destino exclusivo CCE de pruebas requerido.');
    const defs=m.schema.indexes(),cs=await cn.db.listCollections({name:COLECCION}).toArray();
    if(!cs.length)return {existe:false,listo:false,faltan:defs.map(([,o])=>o.name)};
    if(cs.length!==1||cs[0].type!=='collection'||cs[0].options?.capped||cs[0].options?.validator||cs[0].options?.timeseries)throw U.error(503,'Colección PACAL incompatible.');
    const actuales=await m.collection.indexes();
    for(const i of actuales){
        if(i.name==='_id_'){if(JSON.stringify(i.key)!==JSON.stringify({_id:1}))throw U.error(503,'Índice _id incompatible.');continue;}
        const def=defs.find(([,o])=>o.name===i.name);
        if(!def||JSON.stringify(def[0])!==JSON.stringify(i.key)||!!def[1].unique!==!!i.unique||i.partialFilterExpression||i.sparse||i.expireAfterSeconds!==undefined||i.collation||i.hidden)throw U.error(503,'Índice PACAL incompatible.');
    }
    const faltan=defs.filter(([,o])=>!actuales.some(i=>i.name===o.name)).map(([,o])=>o.name);return {existe:true,listo:!faltan.length,faltan};
}
async function exigirEstructura(cn,m){if(!(await estadoEstructura(cn,m)).listo)throw U.error(503,'Inicializa la colección PACAL de pruebas antes de registrar o consultar.');}
module.exports={COLECCION,schema,obtenerModeloRegistroPACAL,estadoEstructura,exigirEstructura};
