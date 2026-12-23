'use strict';
// Contratos y protecciones locales, sin red ni escrituras.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),leer=f=>fs.readFileSync(path.join(root,'publicCCE_V2',f),'utf8');
const c={URL,Intl,window:{CCEApi:{},CCEVistas:{el:()=>{}}},document:{getElementById:()=>({addEventListener(){}})}};
vm.runInNewContext(leer('configuracion.js'),c);vm.runInNewContext(leer('archivo.js'),c);
const {definicion,filtro,validarPagina}=c.window.CCEArchivo.validar;
const id='a'.repeat(24),plain=v=>JSON.parse(JSON.stringify(v)),p={pagina:1,estado:'',periodo:'',proc:'',catalogo:'todos'};
assert.deepEqual(plain(filtro(definicion('rondas'),{...p,estado:'cerrada',periodo:'Diciembre 2026'})),{pagina:1,limite:15,estado:'cerrada',periodo:'Diciembre 2026'});
for(const x of ['evaluaciones','estrategias','acciones','eta'])assert.deepEqual(plain(filtro(definicion(x),{...p,proc:id})),{pagina:1,limite:15,procedimientoId:id});
for(const x of ['procedimientos','proveedores','programas']){
 assert.equal(filtro(definicion(x),p).incluirInactivos,'true');assert.equal(filtro(definicion(x),{...p,catalogo:'activos'}).incluirInactivos,'false');
}
assert.throws(()=>definicion('inventado'));assert.throws(()=>filtro(definicion('rondas'),{...p,estado:'evaluada'}));assert.throws(()=>filtro(definicion('eta'),{...p,proc:'invalido'}));assert.throws(()=>filtro(definicion('rondas'),{...p,pagina:0}));
const ok={registros:[{_id:id}],total:1,pagina:1,limite:15};assert.equal(validarPagina(ok,{pagina:1,limite:15}),ok);
for(const bad of [{...ok,pagina:2},{...ok,total:0},{...ok,registros:[{_id:id},{_id:id}],total:2},{...ok,registros:[{_id:'invalido'}]}])assert.throws(()=>validarPagina(bad,{pagina:1,limite:15}));
console.log('CORRECTO: ocho tipos de registro, filtros de servidor, versiones, inactivos y paginacion.');
assert.throws(()=>c.window.CCEFormularios.abrir({soloLectura:true},'No permitido','', 'Guardar'),/solo consultas/);
assert.match(leer('configuracion.js'),/async enviar\(ruta,method,body\)\{if\(ctx\.soloLectura\)throw/);
assert.match(leer('rondas.js'),/r\.estado==='abierta'&&!ctx\.soloSeguimiento&&!ctx\.soloLectura/);
assert.match(leer('rondas.js'),/editable=!ctx\.soloLectura/);
assert.match(leer('flujoPEEC.js'),/const escritura=!ctx\.soloLectura/);
assert.match(leer('planificacion.js'),/rs=ctx\.soloLectura\?\[\]:permitidas/);
assert.match(leer('planificacion.js'),/if\(!ctx\.soloLectura&&!own&&permisos/);
assert.match(leer('archivo.js'),/soloLectura:true/);
assert.doesNotMatch(leer('archivo.js'),/\.solicitar\(|\.enviar\(|\.submit\(/);
assert.equal(require('../web/interfazCCE_V2').archivos['archivo.js'],'publicCCE_V2/archivo.js');
assert.match(leer('index.html'),/src="archivo.js"[\s\S]+src="app.js"/);
assert.match(leer('app.js'),/CCEArchivo\.montar/);
console.log('CORRECTO: archivo solo lectura, formularios de escritura bloqueados y recursos publicados.');
console.log('PRUEBAS DE ARCHIVO WEB CCE V2 APROBADAS. Sin red ni MongoDB.');
