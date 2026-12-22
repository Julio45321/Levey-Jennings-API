'use strict';
const {Schema}=require('mongoose');
const {verificarDocumentoEvaluacionCCE,MAX_BYTES}=require('../../utils/instantaneaEvaluacionCCE_V2');
const {POLITICA_CCE_V2:p}=require('../../config/criteriosEvaluacionCCE_V2');
const id=()=>({type:Schema.Types.ObjectId,required:true,immutable:true});
const v=()=>({type:Number,required:true,min:1,validate:Number.isSafeInteger,immutable:true});
const t=max=>({type:String,required:true,maxlength:max,immutable:true});
const n=(min)=>({type:Number,required:true,...(min===undefined?{}:{min}),validate:Number.isFinite});
const resumen=new Schema({
    sesgoPorcentual:n(),magnitudSesgoPorcentual:n(0),cvPorcentual:n(Number.MIN_VALUE),
    etaPorcentual:n(Number.MIN_VALUE),factorErrorTotal:{...n(),validate:v=>v===p.factorErrorTotal},
    errorTotalEstimadoPorcentual:n(0),cumpleEta:{type:Boolean,required:true},
    sigmaMetrico:n(),deltaEScrit:n(),opspecsXPorcentual:n(0),opspecsYPorcentual:n(0)
},{_id:false,strict:'throw'});
const schema=new Schema({
    procedimientoId:id(),familiaProcedimientoId:id(),procedimientoVersion:v(),
    rondaId:id(),muestraId:id(),resultadoId:id(),informeId:id(),informeVersion:v(),
    tipoResultado:{...t(20),enum:['cuantitativo','cualitativo']},
    unidadMedida:{type:String,maxlength:80,default:null,immutable:true},
    version:v(),anteriorId:{type:Schema.Types.ObjectId,default:null,immutable:true},
    creadoPor:t(128),motivo:t(1000),fechaCalculo:{type:Date,required:true,immutable:true},
    versionCalculo:{...t(100),enum:[p.version]},
    estado:{...t(30),enum:['evaluada','no_evaluable','no_aplica_cualitativo']},
    motivoNoEvaluable:{type:String,maxlength:4000,default:null,immutable:true},
    motivos:{type:[String],required:true,default:undefined,immutable:true},
    metricas:{type:resumen,default:null,immutable:true},
    evidenciaJSON:{...t(MAX_BYTES)},
    huellaEvidencia:{...t(64),match:/^[a-f0-9]{64}$/}
},{collection:'cce_v2_evaluaciones',timestamps:true,strict:'throw',autoCreate:false,autoIndex:false,bufferCommands:false});
schema.pre('validate',function(){
    try{
        if(this.anteriorId&&this._id.equals(this.anteriorId))throw new Error('version_autorreferenciada');
        verificarDocumentoEvaluacionCCE(this.toObject({depopulate:true,versionKey:false}));
    }catch(e){this.invalidate('evidenciaJSON',e.codigo||'Instantanea de evaluacion invalida.');}
});
function inmutable(){return Object.assign(new Error('Evaluacion historica inmutable. Cree una nueva version.'),{codigo:'EVALUACION_CCE_INMUTABLE',status:409,esErrorCCE:true});}
schema.pre('save',function(){
    if(!this.isNew)throw inmutable();
    // Comprobar incluso si alguien llama save con validateBeforeSave:false.
    if(this.anteriorId&&this._id.equals(this.anteriorId))throw inmutable();
    verificarDocumentoEvaluacionCCE(this.toObject({depopulate:true,versionKey:false}));
});
schema.pre(['updateOne','updateMany','findOneAndUpdate','replaceOne','findOneAndReplace','deleteMany','findOneAndDelete'],function(){throw inmutable();});
schema.pre('deleteOne',{document:true,query:false},function(){throw inmutable();});
schema.pre('deleteOne',{document:false,query:true},function(){throw inmutable();});
schema.pre('insertMany',function(){throw inmutable();});
schema.pre('bulkWrite',function(){throw inmutable();});
// Preservar los dos indices anteriores y crear uno nuevo para unicidad por resultado/version.
schema.index({procedimientoId:1,createdAt:-1});
schema.index({resultadoId:1,createdAt:-1});
schema.index({resultadoId:1,version:1},{unique:true,name:'evaluacion_resultado_version_unica'});
module.exports={schema};
