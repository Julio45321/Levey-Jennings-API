'use strict';
// Politica exploratoria, no norma clinica. Tablas del documento entregado por el
// usuario, externo.docx, "Interpretacion y seleccion de reglas", dos mediciones.
function congelar(x){
    if(x&&typeof x==='object'&&!Object.isFrozen(x)){for(const v of Object.values(x))congelar(v);Object.freeze(x);}
    return x;
}
const POLITICA_ESTRATEGIA_CCE_V2=congelar({
    version:'CCE-V2-PLANIFICACION-1.0.0-DEMO',
    versionEvaluacion:'CCE-V2-ET-SIGMA-1.0.0-DEMO',
    alcance:'planificacion_exploratoria_sujeta_a_revision',
    fuenteTabla:{titulo:'externo.docx (documento de trabajo proporcionado)',seccion:'Interpretacion y seleccion de reglas de acuerdo a SM y Delta EScrit',
        version:'documento de trabajo, sin version formal',alcance:'dos mediciones de control'},
    referenciaOPSpecs:'https://www.westgard.com/lessons/basic-planning-for-quality/lesson56.html',
    metodos:['opspecs','sigma','delta_escrit','revision_tecnica'],
    niveles:['Nivel 1','Nivel 2','Nivel 3'],
    materiales:[2,3],
    maxEvaluaciones:100,
    // Se usa la precision decimal archivada, no el redondeo visible.
    tablas:{
        sigma:[
            {minimo:'6',desempeno:'excelente',opciones:[['1-3.5s'],['1-3s']]},
            {minimo:'5',desempeno:'bueno',opciones:[['1-3s'],['1-2.5s']]},
            {minimo:'4',desempeno:'marginal',opciones:[['1-2.5s'],['1-3s','2-2s','R-4s']]},
            {minimo:null,desempeno:'pobre',opciones:[['1-3s','2-2s','R-4s','4-1s']]}
        ],
        delta_escrit:[
            {minimo:'4',desempeno:'excelente',opciones:[['1-3.5s'],['1-3s']]},
            {minimo:'3',desempeno:'bueno',opciones:[['1-3s'],['1-2.5s']]},
            {minimo:'2',desempeno:'marginal',opciones:[['1-2.5s'],['1-3s','2-2s','R-4s']]},
            {minimo:null,desempeno:'pobre',opciones:[['1-3s','2-2s','R-4s','4-1s']]}
        ]
    },
    cobertura:'evidencia_evaluable_por_nivel_declarado_sin_promediar',
    requiereInformeVigente:true,
    requiereUltimaEvaluacion:true,
    requiereProcedimientoActivo:true,
    autorizaUsoClinico:false,
    autorizaEstrategia:false,
    aplicaReglasCCI:false,
    calculaProbabilidades:false
});
module.exports={POLITICA_ESTRATEGIA_CCE_V2};
