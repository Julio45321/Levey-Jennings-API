'use strict';
// Reutiliza exclusivamente los documentos ficticios capturados por el usuario. No siembra, limpia ni escribe.
// Credenciales Firebase por stdin (JSON) sin imprimir ni guardar secretos. Solo GET en ambas APIs.
const assert=require('node:assert/strict');
const {configuracionPublica}=require('../web/interfazCCE_V2');
const origen='http://127.0.0.1:3001',pref='/api/cce/v2/';
const rondaCodigo='FICTICIO-UI-20261223-R',muestraCodigo='FICTICIO-UI-20261223-M1',informeCodigo='FICTICIO-UI-INFORME-01';
const oid=v=>typeof v==='string'&&/^[a-f0-9]{24}$/.test(v);
const id=v=>{assert.ok(oid(v),'Identificador incompatible.');return v;};
async function credenciales(){
 if(process.stdin.isTTY)throw new Error('Usa la entrada protegida desde PowerShell.');
 const partes=[];let n=0;for await(const b of process.stdin){n+=b.length;if(n>8192)throw new Error('Entrada invalida.');partes.push(b);}
 const c=JSON.parse(Buffer.concat(partes).toString('utf8').replace(/^\uFEFF/,''));
 assert.ok(typeof c.correo==='string'&&c.correo.trim()&&typeof c.clave==='string'&&c.clave,'Credenciales incompletas.');
 return c;
}
async function todas(get,ruta,q={}){
 const list=[];let esperado=null;
 for(let pagina=1;pagina<=10;pagina++){
  const x=await get(ruta,{...q,pagina,limite:100});
  assert.ok(Array.isArray(x.registros)&&Number.isSafeInteger(x.total)&&x.total>=0&&x.total<=1000&&x.pagina===pagina&&x.limite===100,'Paginacion inesperada.');
  if(esperado===null)esperado=x.total;assert.equal(x.total,esperado,'Consulta cambiante.');
  list.push(...x.registros);if(list.length>=esperado){assert.equal(list.length,esperado);return list;}assert.ok(x.registros.length>0);
 }
 throw new Error('Consulta demasiado amplia; no se efectuaron cambios.');
}
function unico(xs,p,n){const a=xs.filter(p);assert.equal(a.length,1,'Se esperaba un unico '+n+' ficticio.');return a[0];}
async function diagnostico(get){
 const s=await get('sistema/estado');assert.equal(s.base,'cce_v2_integracion_test');assert.equal(s.conectado,true);
 const c=await get('cci/estado');assert.equal(c.base,'cci_v2_integracion_test');assert.equal(c.soloLectura,true);
 const permisos=await get('estrategias/permisos');assert.equal(permisos.autorizaUsoClinico,false);assert.equal(permisos.aplicaReglasCCI,false);
 console.log('CORRECTO: Firebase autorizado, bases de pruebas independientes y consulta CCI de solo lectura.');
 const rondas=await todas(get,'rondas',{periodo:'Diciembre 2026'}),r=unico(rondas,x=>x.codigo===rondaCodigo,'ronda');assert.equal(r.estado,'cerrada');const rid=id(r._id);
 const ms=await todas(get,'muestras/ronda/'+rid),m=unico(ms,x=>x.codigo===muestraCodigo,'muestra');assert.equal(m.rondaId,rid);assert.equal(m.estado,'activa');
 const progreso=await get('resultados/muestra/'+id(m._id));assert.equal(progreso.muestraId,m._id);assert.ok(Array.isArray(progreso.registros));
 const fila=unico(progreso.registros,x=>x.analito==='GLUCOSA'&&x.resultado,'resultado GLUCOSA'),result=await get('resultados/'+id(fila.resultado._id));
 assert.equal(result.muestraId,m._id);assert.equal(result.estado,'revisado');assert.equal(Number(result.valorReportadoOriginal??result.valorReportado),102);
 const p=await get('cci/procedimientos/'+id(result.procedimientoId));assert.equal(p.identidadCCI.analito,'GLUCOSA');assert.equal(p.identidadCCI.equipo,'ILAB TAURUS');assert.equal(p.version,result.procedimientoVersion);
 const programa=await get('catalogos/programas/'+id(r.programaId));const proveedor=await get('catalogos/proveedores/'+id(programa.proveedorId));assert.equal(programa.proveedorId,proveedor._id);assert.equal(r.nombrePrograma,programa.nombre);assert.equal(r.nombreProveedor,proveedor.nombre);
 const inf=await todas(get,'informes/ronda/'+rid);const i=unico(inf,x=>x._id===result.informeId&&x.codigo===informeCodigo&&x.version===result.informeVersion,'informe vigente');
 const informe=await get('informes/'+id(i._id));assert.equal(informe.rondaId,rid);const f=unico(informe.filas,x=>x.resultadoId===result._id,'fila del informe');
 assert.equal(Number(f.valorAsignadoOriginal??f.valorAsignado),100);assert.equal(Number(f.desviacionEstandarPEECOriginal??f.desviacionEstandarPEEC),5);assert.equal(Number(f.puntajeZProveedorOriginal??f.puntajeZProveedor),0.4);
 const seguimiento=await get('seguimiento/ronda/'+rid);assert.equal(seguimiento.ronda.estado,'cerrada');assert.ok(seguimiento.estados.revisado>=1);assert.equal(seguimiento.inconsistencias.length,0);
 const envios=await get('envios/ronda/'+rid);assert.ok(Array.isArray(envios.registros)&&envios.total>=1);
 const audit=await todas(get,'seguimiento/ronda/'+rid+'/auditoria');assert.ok(audit.length>0);
 console.log('CORRECTO: ronda cerrada, muestra, procedimiento CCI archivado, proveedor, programa, resultado, informe, envio y auditoria recuperados.');
 const evs=await todas(get,'evaluaciones',{resultadoId:result._id});assert.ok(evs.length>=1);const e0=unico(evs,x=>x.version===1,'evaluacion v1');
 const e=await get('evaluaciones/'+id(e0._id));assert.equal(e.resultadoId,result._id);assert.equal(e.informeId,informe._id);assert.equal(e.estado,'no_evaluable');assert.equal(e.metricas,null);assert.equal(e.evidencia.autorizaUsoClinico,false);assert.equal(e.evidencia.aplicaReglasCCI,false);
 assert.match(e.huellaEvidencia,/^[a-f0-9]{64}$/);
 const peec=e.evidencia.motores.peec,eta=e.evidencia.motores.eta;
 assert.equal(Number(peec.metricas.diferenciaPorcentualFirmada),2);assert.equal(Number(eta.etaPorcentualDecimal??eta.etaPorcentual),18);
 const esps=await todas(get,'especificaciones-eta',{procedimientoId:p._id});assert.ok(esps.length>=1);assert.ok(esps.some(x=>x.version===1));
 const graf=await get('graficas/evaluacion/'+id(e._id));assert.equal(graf.evaluables,0);assert.equal(graf.total,1);assert.equal(graf.autorizaUsoClinico,false);
 console.log('CORRECTO: evaluacion v1 archivada, sesgo 2%, ETa ficticio 18%, ausencia de indicadores completos y graficas sin valores inventados.');
 const acciones=await todas(get,'acciones-correctivas',{resultadoId:result._id});assert.ok(acciones.length>=1);
 const a0=unico(acciones,x=>x.estado==='en_seguimiento','accion en seguimiento'),a=await get('acciones-correctivas/'+id(a0._id));
 assert.equal(a.resultadoId,result._id);assert.equal(a.procedimientoId,p._id);assert.equal(a.versionPlan,1);assert.equal(a.versionSeguimiento,2);assert.equal(a.eficacia,'pendiente');assert.equal(a.seguimiento.estadoDocumental.ejecucion.contenido.referenciaEvidencia,'FICTICIO-EVIDENCIA-01');assert.equal(a.autorizaUsoClinico,false);assert.equal(a.aplicaReglasCCI,false);
 const estrategias=await todas(get,'estrategias',{procedimientoId:p._id});
 console.log('CORRECTO: accion correctiva con plan v1, seguimiento v2, ejecucion registrada y eficacia pendiente.');
 console.log('Estrategias guardadas para el procedimiento:',estrategias.length,'| permiso documental de la cuenta:',permisos.puedeAutorizarDocumental?'si':'no');
 // Volver a consultar los documentos concretos, sin modificar marcadores ni registros.
 for(const [ruta,antes] of [['rondas/'+rid,r],['muestras/'+m._id,m],['resultados/'+result._id,result],['informes/'+informe._id,informe],['evaluaciones/'+e._id,e],['acciones-correctivas/'+a._id,a]]){
  const despues=await get(ruta);
  for(const k of ['_id','estado','version','versionPlan','versionSeguimiento','updatedAt','huellaEvidencia','huellaOrigen','huellaPlan','huellaSeguimiento'])assert.deepEqual(despues[k],antes[k],'Cambio concurrente en registro consultado: '+k);
 }
 console.log('CORRECTO: registros de origen y versiones conservados al repetir las consultas.');
}
async function main(){
 const {initializeApp,deleteApp}=require('firebase/app');
 const {getAuth,signInWithEmailAndPassword,signOut,setPersistence,inMemoryPersistence}=require('firebase/auth');
 assert.equal(process.argv.length,2,'No se admiten flags de escritura.');
 let app,auth;
 try{
  const c=await credenciales();app=initializeApp(configuracionPublica(),'lectura-final-b5');auth=getAuth(app);await setPersistence(auth,inMemoryPersistence);
  let user;try{user=(await signInWithEmailAndPassword(auth,c.correo.trim(),c.clave)).user;}finally{c.correo='';c.clave='';}
  async function get(ruta,q={}){
   assert.match(ruta,/^[a-z0-9/-]+$/i);assert.ok(!ruta.includes('..'));
   const url=new URL(pref+ruta,origen);assert.equal(url.origin,origen);assert.ok(url.pathname.startsWith(pref));
   for(const [k,v] of Object.entries(q))url.searchParams.set(k,String(v));
   const r=await fetch(url,{method:'GET',headers:{Authorization:'Bearer '+await user.getIdToken()},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(240000)});
   assert.equal(r.status,200,'GET '+ruta.replace(/[a-f0-9]{24}/gi,'[id]')+' HTTP '+r.status);return r.json();
  }
  await diagnostico(get);
  console.log('PRUEBA DE LECTURA FINAL BLOQUE 5 APROBADA. Sin escrituras ni validacion clinica. Revision independiente pendiente.');
 }finally{if(auth)await signOut(auth).catch(()=>{});if(app)await deleteApp(app).catch(()=>{});}
}
module.exports={diagnostico,todas};
if(require.main===module)main().catch(e=>{console.error('PRUEBA DE LECTURA FINAL B5 NO COMPLETADA:',e.name,e.name==='AssertionError'?e.message:e.code||'Error controlado');process.exitCode=1;});
