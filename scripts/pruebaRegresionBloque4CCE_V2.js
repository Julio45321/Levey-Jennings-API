'use strict';
// No se pasan argumentos de persistencia ni credenciales.
const {spawnSync}=require('node:child_process'),path=require('node:path');
const pruebas=[
    'pruebaRegresionBloque3CCE_V2.js',
    'pruebaCriteriosEstrategiaCCE_V2.js','pruebaGraficasDesempenoCCE_V2.js',
    'pruebaMargenesGraficasCCE_V2.js','pruebaPropuestasEstrategiaCCE_V2.js',
    'pruebaCriteriosRevisionEstrategiasCCE_V2.js','pruebaCriteriosAccionesCorrectivasCCE_V2.js',
    'pruebaCriteriosSeguimientoAccionesCCE_V2.js','pruebaCriteriosResumenDesempenoCCE_V2.js'
];
for(const nombre of pruebas){
    const r=spawnSync(process.execPath,[path.join(__dirname,nombre)],{stdio:'inherit',cwd:path.join(__dirname,'..')});
    if(r.error||r.status!==0){console.error('REGRESION BLOQUEADA:',nombre);process.exit(1);}
    console.log('VERIFICADA:',nombre);
}
console.log('REGRESION BLOQUE 4 APROBADA: 9 pruebas del bloque 3 y 8 del bloque 4. Sin MongoDB ni red real.');
