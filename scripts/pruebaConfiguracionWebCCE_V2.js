'use strict';
// Validacion del contrato de formularios, sin red ni MongoDB.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const c={URL,window:{CCEApi:{},CCEVistas:{el:()=>{}}},document:{getElementById:()=>({addEventListener(){}})}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../publicCCE_V2/configuracion.js'),'utf8'),c);
const {cuerpoCatalogo,cuerpoProcedimiento,cuerpoEta,construirTramos}=c.window.CCEConfiguracion.validar;
const plain=x=>JSON.parse(JSON.stringify(x));
const id='a'.repeat(24);
const p=cuerpoCatalogo('catalogos/proveedores',{codigo:'FICTICIO',nombre:'Proveedor de prueba',contacto:'',correo:'',sitioWeb:''},true);
assert.deepEqual(plain(p),{nombre:'Proveedor de prueba',codigo:'FICTICIO',contacto:null,correo:null,sitioWeb:null});
const edit=cuerpoCatalogo('catalogos/proveedores',{codigo:'NO-ENVIAR',nombre:'Edicion',contacto:'',correo:'',sitioWeb:''},false);
assert.ok(!Object.hasOwn(edit,'codigo'));
assert.throws(()=>cuerpoCatalogo('catalogos/proveedores',{codigo:'A',nombre:'B',sitioWeb:'javascript:alert(1)'},true));
assert.throws(()=>cuerpoCatalogo('catalogos/programas',{codigo:'A',nombre:'B',proveedorId:'no-id'},true));
const g=cuerpoCatalogo('catalogos/programas',{codigo:'A',nombre:'B',proveedorId:id,descripcion:''},true);
assert.equal(g.proveedorId,id);assert.equal(g.descripcion,null);
assert.ok(!Object.hasOwn(cuerpoCatalogo('catalogos/programas',{nombre:'B',proveedorId:id},false),'proveedorId'));
console.log('CORRECTO: altas y ediciones de catalogos, campos inmutables, proveedor valido y URL.');
const identidad={analitoId:id,unidadCCI:'U de prueba',metodoCCI:'Metodo de prueba'};
const datos={analitoId:id,matriz:'Matriz ficticia',tipoResultado:'cuantitativo',metodologia:'No se envia'};
const proc=cuerpoProcedimiento(identidad,datos);
assert.deepEqual(plain(proc),{analitoId:id,matriz:'Matriz ficticia',tipoResultado:'cuantitativo'});
assert.throws(()=>cuerpoProcedimiento({...identidad,analitoId:'b'.repeat(24)},datos));
assert.throws(()=>cuerpoProcedimiento({...identidad,unidadCCI:null},datos));
assert.throws(()=>cuerpoProcedimiento({...identidad,metodoCCI:null},{...datos,metodologia:''}));
assert.equal(cuerpoProcedimiento({...identidad,metodoCCI:null},{...datos,metodologia:'Manual ficticio'}).metodologia,'Manual ficticio');
assert.ok(!Object.hasOwn(cuerpoProcedimiento({...identidad,unidadCCI:null},{...datos,tipoResultado:'cualitativo'}),'unidadMedida'));
console.log('CORRECTO: identidad CCI, metodologia, unidad derivada y resultado cualitativo.');
const eta={procedimientoId:id,tipoFuente:'otra',nombreFuente:'FICTICIA',versionFuente:'PRUEBA',referencia:'Referencia ficticia',criterio:'Prueba',justificacion:'No uso clinico'};
const filas=[{tipo:'porcentual',minimoIncluido:'',maximoExcluido:'10',porcentaje:'5,5',valorAbsoluto:'999',seleccion:'mayor'},{tipo:'combinado',minimoIncluido:'10',maximoExcluido:'',porcentaje:'6',valorAbsoluto:'2.5',seleccion:'menor'}];
const e=cuerpoEta(eta,filas,true);
assert.equal(e.procedimientoId,id);assert.equal(e.tramos[0].minimoIncluido,null);assert.equal(e.tramos[0].porcentaje,5.5);
assert.equal(e.tramos[0].valorAbsoluto,null);assert.equal(e.tramos[0].seleccion,null);assert.equal(e.tramos[1].maximoExcluido,null);
assert.equal(e.tramos[1].seleccion,'menor');
assert.ok(!Object.hasOwn(cuerpoEta(eta,filas,false),'procedimientoId'));
for(const t of [
    [{tipo:'porcentual',porcentaje:'0'}],[{tipo:'porcentual',porcentaje:'-1'}],[{tipo:'porcentual',porcentaje:'Infinity'}],
    [{tipo:'absoluto',valorAbsoluto:'1e5'}],[{tipo:'combinado',porcentaje:'2',valorAbsoluto:'3'}],
    [{tipo:'porcentual',porcentaje:'5',minimoIncluido:'20',maximoExcluido:'10'}],
    [{tipo:'porcentual',porcentaje:'5',maximoExcluido:'20'},{tipo:'absoluto',valorAbsoluto:'2',minimoIncluido:'10'}],
    []
])assert.throws(()=>construirTramos(t));
assert.throws(()=>cuerpoEta({...eta,referencia:''},filas,true));
assert.throws(()=>cuerpoEta({...eta,tipoFuente:'inventada'},filas,true));
assert.throws(()=>cuerpoEta({...eta,justificacion:'\n'},filas,true));
assert.equal(construirTramos([{tipo:'absoluto',minimoIncluido:'0',maximoExcluido:'10',valorAbsoluto:'2'},{tipo:'porcentual',minimoIncluido:'20',porcentaje:'4'}]).length,2);
console.log('CORRECTO: ETa porcentual, absoluto, combinado, rangos, huecos, solapamientos, fuente y decimales.');
const html=fs.readFileSync(path.join(__dirname,'../publicCCE_V2/index.html'),'utf8');
assert.match(html,/src="configuracion.js"/);assert.match(html,/id="editor-configuracion"/);
const web=require('../web/interfazCCE_V2');assert.equal(web.archivos['configuracion.js'],'publicCCE_V2/configuracion.js');
console.log('PRUEBA CONFIGURACION WEB CCE V2 APROBADA. Sin red ni MongoDB.');
