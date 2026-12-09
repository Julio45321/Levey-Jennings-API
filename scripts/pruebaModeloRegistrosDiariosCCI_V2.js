const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Registro = require('../models/registroDiario');
const id = () => new mongoose.Types.ObjectId();
process.env.CCI_V2_ENABLED = 'true';
const { generarIdentidadEstadistica } = require('../utils/identidadEstadisticaCCI_V2');
const fila = () => ({ analitoId:id(), equipoId:id(), nombre:'Glucosa', codigo:'GLU', unidadMedida:'mg/dL', equipo:{nombre:'Analizador',codigo:'EQ1',numeroSerie:'SN1',modelo:'M1',marca:'Demo',ubicacion:'Area 1'}, nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'}], medicionesPorNivel:2, versionConfiguracion:1 });
const registrada = () => { const f = ({...fila(),estado:'registrado',corridaId:id(),registradoPor:'uid-demo',fechaCaptura:'2026-12-08T16:00:00Z',loteControl:'CONTROL-1',reactivos:[{reactivoId:id(),nombre:'Reactivo demo',codigoReactivo:'R1',fechaCaducidad:'2027-06-30'}]}); const cicloEstadisticoId=id(); const identidad=generarIdentidadEstadistica({departamentoId:String(departamentoId),analitoId:String(f.analitoId),equipoId:String(f.equipoId),loteControl:f.loteControl,versionConfiguracion:1,cicloEstadisticoId:String(cicloEstadisticoId)}); return {...f,cicloEstadisticoId,claveEstadistica:identidad.claveEstadistica}; };
const departamentoId = id();
const base = () => ({departamentoId,nombreDepartamento:'Quimica Clinica',fechaRegistro:'2026-12-08',creadoPor:'uid-demo',analitos:[fila()]});
let totalPruebas=0, pruebasExitosas=0, pruebasFallidas=0;
async function prueba(nombre,fn){totalPruebas++;try{await fn();pruebasExitosas++;console.log('Correcto:',nombre);}catch(e){pruebasFallidas++;console.error('Error:',nombre,e.message);}}
async function invalido(cambios){await assert.rejects(new Registro({...base(),...cambios}).validate(),{name:'ValidationError'});}
async function main(){
    await prueba('registro abierto valido',()=>new Registro(base()).validate());
    await prueba('estado pendiente por defecto',()=>assert.equal(new Registro(base()).analitos[0].estado,'pendiente'));
    await prueba('totales derivados',async()=>{const d=new Registro({...base(),analitos:[fila(),registrada()],totalAnalitos:99,totalRegistrados:99});await d.validate();assert.equal(d.totalAnalitos,2);assert.equal(d.totalRegistrados,1);});
    for(const campo of ['departamentoId','nombreDepartamento','fechaRegistro','creadoPor','analitos']) await prueba(campo+' obligatorio',()=>invalido({[campo]:undefined}));
    await prueba('fecha invalida',()=>invalido({fechaRegistro:'incorrecta'}));
    await prueba('fecha no normalizada',()=>invalido({fechaRegistro:'2026-12-08T12:00:00Z'}));
    await prueba('sin filas',()=>invalido({analitos:[]}));
    await prueba('analito duplicado',()=>{const f=fila();return invalido({analitos:[f,f]});});
    await prueba('equipo obligatorio',()=>invalido({analitos:[{...fila(),equipo:undefined}]}));
    await prueba('niveles duplicados',()=>invalido({analitos:[{...fila(),nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'},{nivelControl:'Nivel 1',tipoNivel:'alto'}]}]}));
    await prueba('numero de mediciones invalido',()=>invalido({analitos:[{...fila(),medicionesPorNivel:3}]}));
    await prueba('fila registrada valida',()=>new Registro({...base(),analitos:[registrada()]}).validate());
    await prueba('fila registrada incompleta',()=>invalido({analitos:[{...fila(),estado:'registrado'}]}));
    await prueba('pendiente con corrida',()=>invalido({analitos:[{...fila(),corridaId:id()}]}));
    await prueba('corrida duplicada',()=>{const a=registrada(),b=registrada();b.corridaId=a.corridaId;return invalido({analitos:[a,b]});});
    await prueba('reactivo duplicado',()=>{const a=registrada();a.reactivos.push(a.reactivos[0]);return invalido({analitos:[a]});});
    await prueba('cierre parcial valido',()=>new Registro({...base(),analitos:[fila(),registrada()],estado:'cerrado',cerradoPor:'uid-demo',fechaCierre:'2026-12-08T17:00:00Z'}).validate());
    await prueba('cierre sin corridas',()=>invalido({estado:'cerrado',cerradoPor:'uid-demo',fechaCierre:'2026-12-08T17:00:00Z'}));
    await prueba('cierre sin responsable',()=>invalido({analitos:[registrada()],estado:'cerrado',fechaCierre:'2026-12-08T17:00:00Z'}));
    await prueba('cierre anterior a captura',()=>invalido({analitos:[registrada()],estado:'cerrado',cerradoPor:'uid-demo',fechaCierre:'2026-12-08T15:00:00Z'}));
    await prueba('abierto con fecha de cierre',()=>invalido({fechaCierre:'2026-12-08T17:00:00Z'}));
    await prueba('campo desconocido',()=>assert.throws(()=>new Registro({...base(),extra:true}),{name:'StrictModeError'}));
    await prueba('indice unico declarado',()=>assert.ok(Registro.schema.indexes().some(([k,o])=>k.departamentoId===1&&k.fechaRegistro===1&&o.unique===true)));
    await prueba('coleccion correcta',()=>assert.equal(Registro.collection.name,'registrosDiarios'));
    await prueba('sin conexion',()=>assert.equal(mongoose.connection.readyState,0));
    console.log('RESUMEN FINAL MODELO REGISTROS DIARIOS CCI V2');console.log({totalPruebas,pruebasExitosas,pruebasFallidas});if(pruebasFallidas)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1;});