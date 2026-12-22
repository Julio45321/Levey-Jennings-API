'use strict';
// Reejecuta los ensayos puros ya aprobados, sin argumentos de persistencia.
const {spawnSync}=require('node:child_process'),path=require('node:path');
const pruebas=[
    'pruebaCriteriosEvaluacionCCE_V2.js','pruebaPrecisionCCI_CCE_V2.js','pruebaMetricasPEEC_CCE_V2.js',
    'pruebaSeleccionETaCCE_V2.js','pruebaErrorTotalCCE_V2.js','pruebaSigmaCCE_V2.js',
    'pruebaModelosComplementariosCCE_V2.js','pruebaEvaluacionVersionadaCCE_V2.js','pruebaServiciosEvaluacionesCCE_V2.js'
];
for(const nombre of pruebas){
    const r=spawnSync(process.execPath,[path.join(__dirname,nombre)],{stdio:'inherit',cwd:path.join(__dirname,'..')});
    if(r.error||r.status!==0){console.error('REGRESION BLOQUEADA:',nombre);process.exit(1);}
    console.log('VERIFICADA:',nombre);
}
console.log('REGRESION BLOQUE 3 APROBADA: 9 pruebas. Sin MongoDB ni red real.');
