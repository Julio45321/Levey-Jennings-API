const assert = require('node:assert/strict');
const { generarIdentidadEstadistica, ESQUEMA_POR_NIVEL } = require('../utils/identidadEstadisticaCCI_V2');
const { evaluarCompatibilidadCorridaPorNivel: evaluar } = require('../utils/continuidadWestgardPorNivel');
const comun = { departamentoId:'a'.repeat(24), analitoId:'b'.repeat(24), equipoId:'c'.repeat(24), versionConfiguracion:1 };
const nombres = ['Nivel 1','Nivel 2'];
function corrida(cambio=false) {
    return {...comun,tipoCorrida:'seguimiento',niveles:nombres.map(nombre=>({nombre,tipoMedicion:'seguimiento'})),controles:nombres.map((nivelControl,i)=>{
        const {claveEstadistica,cicloEstadisticoId,loteControl}=generarIdentidadEstadistica({...comun,esquema:ESQUEMA_POR_NIVEL,nivelControl,loteControl:`CTRL-${cambio&&i===0?3:i+1}`,cicloEstadisticoId:String(cambio&&i===0?3:i+1).repeat(24)});
        return {nivelControl,claveEstadistica,cicloEstadisticoId,loteControl};
    })};
}
const { recuperarCronologiaPorNivel } = require('../utils/recuperacionWestgardPorNivel');
const actual={...corrida(true),fechaCorrida:'2026-12-10'};
const session={inTransaction:()=>true};
let filtro, limite, sesion;
function modelo(filas){return {find(f){filtro=f;return {sort(){return this;},limit(n){limite=n;return this;},session(s){sesion=s;return this;},lean:async()=>filas};}};}
(async()=>{
 const h={...corrida(),fechaCorrida:'2026-12-09'};
 const r=await recuperarCronologiaPorNivel({corrida:actual,nivelesSeguimiento:nombres,session,modeloCorrida:modelo([h])});
 assert.deepEqual(r[0].niveles.map(n=>n.compatible),[false,true]); console.log('CORRECTO: interrupcion independiente');
 assert.equal(filtro.analitoId,actual.analitoId);assert.equal(filtro.equipoId,actual.equipoId);assert.equal(filtro.fechaCorrida.$lt.toISOString(),'2026-12-10T00:00:00.000Z');assert.equal(filtro.claveEstadistica,undefined);assert.equal(limite,11);assert.equal(sesion,session);console.log('CORRECTO: consulta cronologica sin ocultar interrupciones');
 await assert.rejects(()=>recuperarCronologiaPorNivel({corrida:actual,nivelesSeguimiento:nombres,session,modeloCorrida:modelo([h,h])}),/indeterminada/);console.log('CORRECTO: fechas duplicadas rechazadas');
 await assert.rejects(()=>recuperarCronologiaPorNivel({corrida:actual,nivelesSeguimiento:nombres,modeloCorrida:modelo([])}),/transaccion/);console.log('CORRECTO: transaccion obligatoria');
 assert.deepEqual(await recuperarCronologiaPorNivel({corrida:actual,nivelesSeguimiento:[]}),[]);console.log('CORRECTO: sin seguimiento no consulta');
 console.log({totalPruebas:5,pruebasExitosas:5,persistenciaRealizada:false});
})().catch(e=>{console.error(e);process.exitCode=1;});
