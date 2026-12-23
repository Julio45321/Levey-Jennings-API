'use strict';
// No carga .env, ni server.js, ni config/database.js. Sin conexiones en --plan.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {BASE,ARCHIVOS,validarURI,crearPlan,preparar}=require('./estructuraCCIReal');
const huellas=require('./huellasModelosCCIReal.json');
const raiz=path.resolve(__dirname,'..');
const falla=m=>Object.assign(new Error(m),{seguro:true});
function revisarFuentes(){
    for(const [archivo,hash] of Object.entries(huellas)){
        const fuente=fs.readFileSync(path.join(raiz,'models',archivo),'utf8').replace(/\r\n/g,'\n');
        if(crypto.createHash('sha256').update(fuente).digest('hex')!==hash)throw falla('El modelo '+archivo+' no coincide con la version verificada. Detener.');
    }
}
(async()=>{
    const args=process.argv.slice(2),modo=args[0];
    if(process.env.RENDER!==undefined||!['--plan','--verificar','--crear-estructura'].includes(modo)||
        (modo==='--crear-estructura'?(args.length!==2||args[1]!=='--confirmar='+BASE):args.length!==1))throw falla('Uso local: --plan | --verificar | --crear-estructura --confirmar='+BASE);
    revisarFuentes();
    const mongoose=require('mongoose');
    mongoose.set('autoCreate',false);mongoose.set('autoIndex',false);mongoose.set('bufferCommands',false);
    if(mongoose.connection.readyState!==0)throw falla('No debe existir una conexion Mongoose activa.');
    const modelos=ARCHIVOS.map(nombre=>require(path.join(raiz,'models',nombre)));
    const plan=crearPlan(modelos);
    console.log('BASE EXCLUSIVA:',BASE);
    for(const p of plan)console.log('MODELO:',p.nombre,'| indices declarados:',p.indices.length);
    console.log('PLAN:',plan.length,'colecciones,',plan.reduce((n,p)=>n+p.indices.length,0),'indices declarados (sin contar _id).');
    if(modo==='--plan'){
        console.log('PLAN CCI REAL APROBADO. Sin conexiones, datos ni escrituras.');
        return;
    }
    // URI exclusiva proporcionada por el usuario fuera del repositorio y del chat.
    const uri=validarURI(process.env.MONGODB_URI_CCI_REAL);
    const client=new mongoose.mongo.MongoClient(uri,{serverSelectionTimeoutMS:15000,readPreference:'primary',writeConcern:{w:'majority'},appName:'Abarca-CCI-Real-Estructura'});
    try{
        await client.connect();
        const db=client.db(BASE);
        const r=await preparar(db,plan,{crear:modo==='--crear-estructura'});
        for(const p of r.estado)console.log('VERIFICADA:',p.nombre,'| faltan coleccion:',p.crear?'si':'no','| faltan indices:',p.faltantes.length,'| registros: 0');
        if(!r.completo)console.log('BASE VACIA, ESTRUCTURA PENDIENTE. No se realizaron escrituras.');
        else console.log('ESTRUCTURA CCI REAL APROBADA. Base vacia; ningun documento insertado, actualizado ni eliminado.');
    }finally{await client.close();}
})().catch(e=>{
    // Nunca mostrar errores del driver con URI, credenciales ni datos.
    console.error('PREPARACION CCI REAL DETENIDA:',e.seguro?e.message:'Error de archivos, dependencia o conexion. No compartir URI ni credenciales.');
    process.exitCode=1;
});
