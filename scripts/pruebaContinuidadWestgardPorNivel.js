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
let total=0;
function prueba(nombre,fn){fn();total++;console.log('CORRECTO:',nombre);}
prueba('ambos niveles compatibles',()=>assert.equal(evaluar(corrida(),corrida(),nombres).combinada,true));
prueba('cambio de lote solo interrumpe un nivel',()=>{const r=evaluar(corrida(true),corrida(),nombres);assert.deepEqual(r.niveles.map(n=>n.compatible),[false,true]);assert.equal(r.combinada,false);});
prueba('corrida mixta conserva seguimiento individual',()=>{const h=corrida();h.tipoCorrida='mixta';h.niveles[0].tipoMedicion='inicial';const r=evaluar(corrida(),h,nombres);assert.deepEqual(r.niveles.map(n=>n.compatible),[false,true]);assert.equal(r.combinada,false);});
prueba('esquema anterior interrumpe',()=>{const h=corrida();delete h.controles;assert.equal(evaluar(corrida(),h,nombres).niveles[0].motivo,'esquema_anterior');});
prueba('equipo ajeno rechazado',()=>{const h=corrida();h.equipoId='d'.repeat(24);assert.throws(()=>evaluar(corrida(),h,nombres));});
prueba('clave alterada rechazada',()=>{const h=corrida();h.controles[0].claveEstadistica=h.controles[1].claveEstadistica;assert.throws(()=>evaluar(corrida(),h,nombres));});
prueba('nivel ausente no se mezcla',()=>{const h=corrida();h.niveles.pop();h.controles.pop();const r=evaluar(corrida(),h,nombres);assert.equal(r.niveles[1].motivo,'nivel_no_registrado');assert.equal(r.combinada,false);});
console.log({totalPruebas:total,pruebasExitosas:total,persistenciaRealizada:false});
