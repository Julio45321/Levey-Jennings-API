'use strict';
const assert=require('node:assert/strict');
const {BASE,ARCHIVOS,validarURI,crearPlan,preparar}=require('./estructuraCCIReal');
const indice={key:{departamentoId:1,activo:1},options:{name:'indice_unico',unique:true,partialFilterExpression:{activo:true},collation:{locale:'es',strength:2}}};
const modelos=ARCHIVOS.map((a,i)=>({collection:{name:a},schema:{indexes:()=>[[indice.key,indice.options],[{codigo:1},{background:true}]]}}));
const plan=crearPlan(modelos);
const id={name:'_id_',key:{_id:1}};
function simular(nombre=BASE){
    const mapa=new Map(),escrituras=[];
    const db={databaseName:nombre,mapa,escrituras,
        listCollections(){return {toArray:async()=>[...mapa.keys()].map(name=>({name,type:'collection',options:{}}))};},
        async createCollection(n){assert.ok(!mapa.has(n));escrituras.push(['coleccion',n]);mapa.set(n,{docs:0,indices:[id]});},
        collection(n){return {countDocuments:async()=>mapa.get(n).docs,listIndexes:()=>({toArray:async()=>mapa.get(n).indices}),
            async createIndex(key,op){escrituras.push(['indice',n,op.name]);mapa.get(n).indices.push({key,...op});return op.name;}};}
    };
    return db;
}
(async()=>{
    assert.equal(validarURI('mongodb+srv://ficticio:clave@cluster.invalid/'+BASE+'?retryWrites=true'),'mongodb+srv://ficticio:clave@cluster.invalid/'+BASE+'?retryWrites=true');
    for(const uri of ['mongodb+srv://ficticio:clave@cluster.invalid/cci_v2_integracion_test','mongodb://localhost:27017/','mongodb://localhost:27017/'+BASE+'?dbName=admin','mongodb://localhost:27017/'+BASE+'/','http://localhost/'+BASE])assert.throws(()=>validarURI(uri));
    assert.throws(()=>crearPlan(modelos.slice(1)));
    assert.throws(()=>crearPlan(modelos.map((m,i)=>i===1?modelos[0]:m)));
    const otro=simular('cci_v2_integracion_test');await assert.rejects(preparar(otro,plan,{crear:true}));assert.equal(otro.escrituras.length,0);
    const base=simular();
    assert.equal((await preparar(base,plan)).completo,false);assert.equal(base.escrituras.length,0);
    assert.equal((await preparar(base,plan,{crear:true})).completo,true);
    assert.equal(base.mapa.size,15);assert.equal(base.escrituras.length,45);
    assert.ok([...base.mapa.values()].every(c=>c.docs===0&&c.indices.length===3));
    const n=base.escrituras.length;
    assert.equal((await preparar(base,plan)).completo,true);
    assert.equal((await preparar(base,plan,{crear:true})).completo,true);assert.equal(base.escrituras.length,n);
    console.log('CORRECTO: URI y destino exclusivos, plan, verificacion sin escrituras, creacion de estructura vacia y repeticion idempotente.');
    const documento=simular();documento.mapa.set(ARCHIVOS.at(-1),{docs:1,indices:[id]});
    await assert.rejects(preparar(documento,plan,{crear:true}),/documentos/);assert.equal(documento.escrituras.length,0);
    const ajena=simular();ajena.mapa.set('ajena',{docs:0,indices:[id]});
    await assert.rejects(preparar(ajena,plan,{crear:true}),/ajenas/);assert.equal(ajena.escrituras.length,0);
    const indices=simular();indices.mapa.set(ARCHIVOS[0],{docs:0,indices:[id,{name:'ajeno',key:{x:1}}]});
    await assert.rejects(preparar(indices,plan,{crear:true}),/no contemplado/);assert.equal(indices.escrituras.length,0);
    const incompatible=simular();incompatible.mapa.set(ARCHIVOS[0],{docs:0,indices:[id,{name:'indice_unico',key:indice.key,...indice.options,unique:false}]});
    await assert.rejects(preparar(incompatible,plan,{crear:true}),/Restriccion/);assert.equal(incompatible.escrituras.length,0);
    console.log('CORRECTO: bloqueo antes de escrituras ante documento existente, coleccion ajena, indice ajeno o restriccion alterada.');
    console.log('PRUEBA ESTRUCTURA CCI REAL APROBADA. Simulacion; sin MongoDB ni escrituras reales.');
})().catch(e=>{console.error('PRUEBA NO APROBADA:',e.message);process.exitCode=1;});
