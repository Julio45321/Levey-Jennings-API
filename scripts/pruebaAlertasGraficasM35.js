const assert = require('node:assert/strict');
const { alertaCorrespondeAMedicion: coincide } = require('../utils/alertasGraficasCCI_V2');
const fecha='2026-12-17';
const id=n=>n.toString(16).padStart(24,'0');
const m={_id:id(1),corridaId:id(8),nivelControl:'Nivel 1',valor:105,fecha:new Date(fecha+'T12:00:00Z')};
const v={medicionId:m._id,esCorridaActual:true,zScore:2.5};
const alerta=(evidencia,origen='intracorrida',tipo='rechazo')=>({tipo,origen,evidencia});
const punto={nivelControl:m.nivelControl,valor:m.valor,zScore:v.zScore};
let total=0,exitos=0;
function prueba(nombre,fn){
   total++;
   try{fn();exitos++;console.log('CORRECTO:',nombre);}
   catch(e){console.error('ERROR:',nombre,e.message);process.exitCode=1;}
}
prueba('alerta individual sin id coincide por nivel y valor',()=>assert.equal(coincide(alerta({...punto,fecha}),m,v),true));
prueba('no transferir alerta a otro nivel',()=>assert.equal(coincide(alerta({...punto,nivelControl:'Nivel 3'}),m,v),false));
prueba('no transferir alerta al segundo resultado del mismo nivel',()=>assert.equal(coincide(alerta({...punto,valor:99}),m,v),false));
prueba('identidad explicita prevalece sobre igualdad de valores',()=>assert.equal(coincide(alerta({...punto,medicionId:id(2)}),m,v),false));
prueba('coincidencia exacta de id',()=>assert.equal(coincide(alerta({medicionId:m._id}),m,v),true));
prueba('no coincidir id si el nivel contradice la evidencia',()=>assert.equal(coincide(alerta({medicionId:m._id,nivelControl:'Nivel 2'}),m,v),false));
prueba('no coincidir corrida anterior',()=>assert.equal(coincide(alerta({...punto,corridaId:id(9)}),m,v),false));
prueba('no coincidir fecha anterior',()=>assert.equal(coincide(alerta({...punto,fecha:'2026-12-16'}),m,v),false));
prueba('no coincidir z diferente',()=>assert.equal(coincide(alerta({...punto,zScore:3}),m,v),false));
prueba('r-4s con evidencias de dos puntos reales',()=>assert.equal(coincide(alerta({mediciones:[punto,{...punto,valor:95,zScore:-2.5}]}),m,v),true));
prueba('r-4s no arrastrar puntos no participantes',()=>assert.equal(coincide(alerta({mediciones:[{...punto,valor:99},{...punto,nivelControl:'Nivel 3'}]}),m,v),false));
prueba('ventana historica usa mediciones actuales por id',()=>assert.equal(coincide(alerta({mediciones:[{medicionId:id(9),esCorridaActual:false},{medicionId:m._id,esCorridaActual:true}]},'historico_por_nivel'),m,v),true));
prueba('ventana combinada no destaca un punto historico',()=>assert.equal(coincide(alerta({mediciones:[{medicionId:m._id,esCorridaActual:false}]},'combinado'),m,v),false));
prueba('ventana historica sin identidad no inventa coincidencias',()=>assert.equal(coincide(alerta({mediciones:[punto]},'historico_por_nivel'),m,v),false));
prueba('sin evidencia no inventa alertas',()=>assert.equal(coincide({tipo:'rechazo'},m,v),false));
prueba('sin evidencia actual no colorea',()=>assert.equal(coincide(alerta(punto),m,{...v,esCorridaActual:false}),false));
prueba('advertencia se asocia al punto sin modificar evidencia',()=>{
    const a=alerta({...punto},'intracorrida','advertencia'),antes=structuredClone(a);
    assert.equal(coincide(a,m,v),true);assert.deepEqual(a,antes);
});
console.log({totalPruebas:total,pruebasExitosas:exitos,pruebasFallidas:total-exitos,persistenciaRealizada:false});
