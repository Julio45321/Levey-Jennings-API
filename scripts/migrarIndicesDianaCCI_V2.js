require('dotenv').config();
const mongoose = require('mongoose');
const {validarEntornoCCI_V2} = require('../config/entornoCCI_V2');
const ParametroDiana = require('../models/parametroDiana');
async function main(){
    const base=validarEntornoCCI_V2();
    const confirmar=process.argv.includes('--confirmar-diana');
    if(process.argv.slice(2).some(x=>x!=='--confirmar-diana')) throw new Error('Argumento invalido.');
    if(!process.env.MONGODB_URI_CCI_V2) throw new Error('URI CCI V2 no configurada.');
    try{
        await mongoose.connect(process.env.MONGODB_URI_CCI_V2,{dbName:base,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000});
        if(mongoose.connection.name!==base) throw new Error('Base incorrecta.');
        const db=mongoose.connection.db;
        const nombre=ParametroDiana.collection.name;
        const existe=(await db.listCollections({name:nombre},{nameOnly:true}).toArray()).length===1;
        const coleccion=db.collection(nombre);
        const documentos=existe?await coleccion.countDocuments({}):0;
        const actuales=existe?await coleccion.indexes():[];
        const esperados=ParametroDiana.schema.indexes();
        const diferencias=existe?await ParametroDiana.diffIndexes({indexOptionsToCreate:true}):null;
        console.log({base,nombre,existe,documentos,actuales,esperados,diferencias,confirmar});
        if(!confirmar) return;
        if(documentos!==0) throw new Error('Coleccion no vacia; migracion detenida.');
        if(diferencias?.toDrop.length) throw new Error('Indices incompatibles; no se eliminara ninguno.');
        if(!existe) await ParametroDiana.createCollection();
        await ParametroDiana.createIndexes();
        const final=await ParametroDiana.diffIndexes({indexOptionsToCreate:true});
        console.log({indicesFinales:await coleccion.indexes(),diferenciasFinales:final});
        if(final.toDrop.length||final.toCreate.length) throw new Error('Migracion incompleta.');
    }finally{await mongoose.disconnect();}
}
main().catch(e=>{console.error('Migracion DIANA detenida:',e.name);process.exitCode=1;});
