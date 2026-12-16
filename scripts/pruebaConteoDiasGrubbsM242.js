const assert = require('node:assert/strict');
const { contarDiasGrubbs } = require('../utils/conteoDiasGrubbsCCI_V2');
const generar = (dias, cantidad) => Array.from({length:dias}, (_,i) => Array.from({length:cantidad}, (_,j) => ({fecha:new Date(Date.UTC(2026,0,i+1,12)), corridaId:String(i), numeroMedicion:j+1, valor:100+j, estado:'valida', tipoMedicion:'inicial'}))).flat();
let total = 0;
function prueba(nombre, fn) { fn(); total++; console.log('CORRECTO: '+nombre); }
prueba('19 dias con una medicion',()=>assert.equal(contarDiasGrubbs(generar(19,1),1).conjuntoCompleto,false));
prueba('20 dias con una medicion',()=>assert.equal(contarDiasGrubbs(generar(20,1),1).totalSeleccionadas,20));
prueba('10 dias con dos mediciones',()=>assert.equal(contarDiasGrubbs(generar(10,2),2).conjuntoCompleto,false));
prueba('19 dias con dos mediciones',()=>assert.equal(contarDiasGrubbs(generar(19,2),2).diasFaltantes,1));
prueba('20 dias con dos mediciones',()=>{const r=contarDiasGrubbs(generar(20,2),2);assert.equal(r.conjuntoCompleto,true);assert.equal(r.totalSeleccionadas,40);});
prueba('dia parcial no cuenta',()=>assert.equal(contarDiasGrubbs(generar(20,2).slice(0,-1),2).diasCompletos,19));
prueba('excluida no cuenta',()=>{const m=generar(20,1);m[0].estado='excluida';assert.equal(contarDiasGrubbs(m,1).diasCompletos,19);});
prueba('seguimiento no cuenta',()=>{const m=generar(20,1);m[0].tipoMedicion='seguimiento';assert.equal(contarDiasGrubbs(m,1).diasCompletos,19);});
prueba('duplicado no completa dia',()=>{const m=generar(20,2);m[1].numeroMedicion=1;assert.equal(contarDiasGrubbs(m,2).diasCompletos,19);});
prueba('corridas distintas no completan dia',()=>{const m=generar(20,2);m[1].corridaId='otra';assert.equal(contarDiasGrubbs(m,2).diasCompletos,19);});
prueba('seleccion cronologica de primeros 20 dias',()=>assert.equal(contarDiasGrubbs(generar(21,2).reverse(),2).mediciones.at(-1).corridaId,'19'));
prueba('cantidad invalida',()=>assert.throws(()=>contarDiasGrubbs([],3)));
console.log({totalPruebas:total,pruebasExitosas:total,pruebasFallidas:0,persistenciaRealizada:false});
