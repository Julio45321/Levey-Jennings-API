const assert = require('node:assert/strict');
const { validarContinuidadMateriales: validar } = require('../utils/validarContinuidadMaterialesCCI_V2');
const base = {control:{lote:'C',referencia:'RC',fechaCaducidad:'2027-12-31',minimo:90,media:100,maximo:110},reactivo:{lote:'R',referencia:'RR',fechaCaducidad:'2027-12-31'},calibrador:{lote:'K',referencia:'RK',fechaCaducidad:'2027-12-31',valorAsignado:100}};
let total = 0;
function prueba(nombre, fn) { fn(); total++; console.log('Correcto: '+nombre); }
prueba('primera captura',()=>validar(base,null));
prueba('materiales sin cambios',()=>validar(base,base));
for(const material of ['control','reactivo','calibrador']) {
    const nuevo = structuredClone(base); nuevo[material].lote += '2';
    prueba('sustitucion '+material,()=>validar(nuevo,base,[{material}]));
    prueba('lote finalizado rechazado '+material,()=>assert.throws(()=>validar(base,base,[{material}]),{status:409}));
    prueba('cambio sin finalizacion '+material,()=>assert.throws(()=>validar(nuevo,base),{status:409}));
}
prueba('diana no modificable con mismo control',()=>{const n=structuredClone(base);n.control.media=101;assert.throws(()=>validar(n,base),{status:409});});
prueba('dos lotes finalizados',()=>{const n=structuredClone(base);n.reactivo.lote='R2';n.calibrador.lote='K2';validar(n,base,[{material:'reactivo'},{material:'calibrador'}]);});
prueba('sustitucion parcial rechazada',()=>{const n=structuredClone(base);n.reactivo.lote='R2';assert.throws(()=>validar(n,base,[{material:'reactivo'},{material:'calibrador'}]),{status:409});});
console.log(`${total}/${total} pruebas exitosas; sin conexion a mongodb`);
