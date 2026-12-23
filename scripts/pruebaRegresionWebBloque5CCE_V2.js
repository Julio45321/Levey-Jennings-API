'use strict';
// Ejecuta exclusivamente pruebas locales sin flags de escritura ni credenciales.
const {spawnSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const pruebas=['pruebaClienteInterfazCCE_V2.js','pruebaConfiguracionWebCCE_V2.js','pruebaRondasWebCCE_V2.js','pruebaFlujoPEECWebCCE_V2.js','pruebaDesempenoWebCCE_V2.js','pruebaPlanificacionWebCCE_V2.js','pruebaArchivoWebCCE_V2.js','pruebaContratoLecturaFinalBloque5CCE_V2.js'];
for(const n of pruebas){
 const r=spawnSync(process.execPath,[path.join(__dirname,n)],{stdio:'inherit',cwd:root});
 if(r.error||r.status!==0){console.error('REGRESION WEB BLOQUEADA:',n);process.exit(1);}
 console.log('VERIFICADA:',n);
}
const html=fs.readFileSync(path.join(root,'publicCCE_V2','index.html'),'utf8');
assert.equal((html.match(/data-seccion=/g)||[]).length,7);
assert.match(html,/id="contenido" hidden/);
assert.match(html,/href="http:\/\/127\.0\.0\.1:3000\/" target="_blank" rel="noopener noreferrer"/);
assert.match(html,/href="\/cce-v2\/" aria-current="page"/);
assert.doesNotMatch(html,/<iframe\b/i);
const {archivos,csp}=require('../web/interfazCCE_V2');
for(const file of Object.values(archivos)){
 if(file==='public/firebase-web.bundle.js')continue; // bundle preexistente comprobado por prueba HTTP
 assert.ok(fs.statSync(path.join(root,file)).isFile(),'Falta '+file);
 if(file.endsWith('.js'))assert.equal(spawnSync(process.execPath,['--check',path.join(root,file)],{stdio:'inherit'}).status,0);
}
assert.match(csp,/frame-ancestors 'none'/);
console.log('CORRECTO: navegacion local, siete secciones, recursos publicados y sintaxis.');
console.log('REGRESION WEB BLOQUE 5 APROBADA: 7 pruebas cliente y 1 contrato simulado, sin red ni MongoDB.');
