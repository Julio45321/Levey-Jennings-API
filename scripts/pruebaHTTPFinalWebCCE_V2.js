'use strict';
// HTTP contra el servidor CCE ya iniciado, sin token ni datos.
const {spawnSync}=require('node:child_process'),path=require('node:path'),assert=require('node:assert/strict');
const pruebas=['pruebaInterfazCCE_V2.js','pruebaHTTPConfiguracionWebCCE_V2.js','pruebaHTTPRondasWebCCE_V2.js','pruebaHTTPFlujoPEECWebCCE_V2.js','pruebaHTTPDesempenoWebCCE_V2.js','pruebaHTTPPlanificacionWebCCE_V2.js','pruebaHTTPArchivoWebCCE_V2.js'];
async function main(){
 const r=await fetch('http://127.0.0.1:3001/cce-v2/',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});
 assert.equal(r.status,200);const html=await r.text();
 assert.match(html,/href="http:\/\/127\.0\.0\.1:3000\/" target="_blank" rel="noopener noreferrer"/);
 assert.match(html,/href="\/cce-v2\/" aria-current="page"/);
 for(const n of pruebas){const s=spawnSync(process.execPath,[path.join(__dirname,n)],{stdio:'inherit',cwd:path.join(__dirname,'..')});if(s.error||s.status!==0)throw new Error('Prueba bloqueada: '+n);}
 console.log('PRUEBA HTTP FINAL WEB BLOQUE 5 APROBADA: 7 grupos de pruebas de publicacion y proteccion. Sin escrituras.');
}
main().catch(e=>{console.error('PRUEBA HTTP FINAL WEB CCE V2 NO COMPLETADA:',e.name,e.message);process.exitCode=1;});
