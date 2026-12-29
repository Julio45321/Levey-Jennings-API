'use strict';
// Ejecución opt-in: exclusivamente CCE integración. No modifica CCI y no consulta Firebase.
// La compatibilidad CCI se simula SOLO dentro del proceso de esta prueba; se ejercitan
// el servicio de producción, esquema, índices, transacción y auditoría reales de CCE.
const assert=require('node:assert/strict'),mongoose=require('mongoose'),{randomUUID}=require('node:crypto');
const {obtenerModeloETaCCE_V2}=require('../models/cceV2/especificacionETa');
const {obtenerModelosCCE_V2}=require('../models/cceV2'),db=require('../config/databaseCCE_V2');
const {cargarEntornoCCE_V2,BASE_CCE_V2}=require('../config/entornoCCE_V2'),S=require('../services/especificacionesETaCCE_V2.service');
const oid=()=>new mongoose.Types.ObjectId();
async function main(){
    assert.deepEqual(process.argv.slice(2),['--datos-ficticios'],'Se requiere --datos-ficticios');
    const clave=randomUUID(),usuario='prueba-eta-simple-'+clave;
    let M,E,pid,permitido=false,mod,anterior;
    try{
        cargarEntornoCCE_V2();
        const cn=await db.conectarDBCCE_V2();
        assert.equal(cn.name,'cce_v2_integracion_test');assert.equal(cn.name,BASE_CCE_V2);
        M=obtenerModelosCCE_V2();E=obtenerModeloETaCCE_V2();
        const existentes=await E.collection.indexes();
        for(const [key,opt] of E.schema.indexes())assert.ok(existentes.some(i=>JSON.stringify(i.key)===JSON.stringify(key)&&!!i.unique===!!opt.unique&&(!opt.name||i.name===opt.name)&&(!opt.partialFilterExpression||JSON.stringify(i.partialFilterExpression)===JSON.stringify(opt.partialFilterExpression))),'Índice ETa incompatible.');
        assert.equal(await M.ProcedimientoCCE_V2.countDocuments({creadoPor:usuario}),0);
        assert.equal(await E.countDocuments({creadoPor:usuario}),0);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({usuarioUid:usuario}),0);
        permitido=true;
        const p=await M.ProcedimientoCCE_V2.create({identidadCCI:{ubicacionId:oid(),departamentoId:oid(),equipoId:oid(),analitoId:oid(),versionConfiguracionCCI:1,laboratorio:'FICTICIO',departamento:'FICTICIO',equipo:'FICTICIO',analito:'FICTICIO',numeroSerie:clave,unidadCCI:'unidad ficticia'},familiaId:oid(),version:1,metodologia:'FICTICIA',matriz:'FICTICIA',tipoResultado:'cuantitativo',unidadMedida:'unidad ficticia',fechaInicioVigencia:new Date(),creadoPor:usuario});
        pid=String(p._id);
        mod=require.resolve('../services/procedimientosCCI_CCE_V2.service');require(mod);
        anterior=require.cache[mod].exports;
        require.cache[mod].exports={...anterior,procedimientos:{compatibilidad:async(id,auth)=>({compatible:id===pid&&auth==='FICTICIO'})}};
        const b={procedimientoId:pid,procedimientoVersion:1,vigenteId:null,ultimaId:null,porcentaje:9,fuente:{tipo:'otra',nombre:'FICTICIA',version:'prueba',referencia:'SOLO PRUEBA'},motivo:'Simulación de guardado, no uso clínico',confirmar:true};
        console.log('DESTINO CCE DE PRUEBAS CONFIRMADO; COMPATIBILIDAD CCI SIMULADA.');
        const v1=await S.guardarVersionSimple(b,usuario,'FICTICIO');
        assert.equal(v1.version,1);assert.equal(String((await S.vigente(pid))._id),String(v1._id));
        await new Promise(r=>setTimeout(r,20));
        const b2={...b,vigenteId:String(v1._id),ultimaId:String(v1._id),porcentaje:11};
        const v2=await S.guardarVersionSimple(b2,usuario,'FICTICIO');
        assert.equal(v2.version,2);assert.equal(String(v2.anteriorId),String(v1._id));
        assert.equal(String((await S.vigente(pid))._id),String(v2._id));
        const old=await S.consultar(String(v1._id));assert.equal(old.estado,'sustituida');assert.equal(old.tramos[0].porcentaje,9);
        assert.equal(old.fechaFinVigencia.getTime(),v2.fechaInicioVigencia.getTime());
        await assert.rejects(S.guardarVersionSimple(b2,usuario,'FICTICIO'),e=>e.esErrorCCE&&e.status===409);
        assert.equal((await S.listar({procedimientoId:pid})).total,2);
        assert.equal(await M.AuditoriaCCE_V2.countDocuments({usuarioUid:usuario}),3);
        console.log('CORRECTO: nueva versión autorizada, sustitución transaccional, índice único, revisión obsoleta y auditoría.');
    }finally{
        if(anterior&&mod)require.cache[mod].exports=anterior;
        try{
            if(permitido){
                await E.deleteMany({creadoPor:usuario});await M.ProcedimientoCCE_V2.deleteMany({creadoPor:usuario});await M.AuditoriaCCE_V2.deleteMany({usuarioUid:usuario});
                assert.equal(await E.countDocuments({creadoPor:usuario}),0);assert.equal(await M.ProcedimientoCCE_V2.countDocuments({creadoPor:usuario}),0);assert.equal(await M.AuditoriaCCE_V2.countDocuments({usuarioUid:usuario}),0);
                console.log('LIMPIEZA: exclusivamente documentos ficticios de esta ejecución.');
            }
        }finally{await db.cerrarDBCCE_V2();}
    }
    console.log('PRUEBA INTEGRACIÓN ETa SIMPLE 02B APROBADA. Solo CCE de pruebas.');
}
main().catch(e=>{console.error('PRUEBA DETENIDA:',e.name,e.esErrorCCE||e.name==='AssertionError'?e.message:'Consulta el código de prueba.');process.exitCode=1;});
