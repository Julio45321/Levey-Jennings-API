const { evaluarWestgardInicialDiana } = require('./westgardInicialDiana');

// normalizar evidencia historica y actual sin inferir referencias ausentes
function prepararWestgardInicialDiana({ actuales, historicas, adicionales = [], inicioCombinado = null, corridaId, calcularZ = (v,m,d)=>(v-m)/d }) {
    const iniciales = actuales.filter(m=>m.tipoMedicion==='inicial');
    if (!iniciales.length) return null;
    const puntos=[], sinReferencia=[];
    for (const actual of iniciales) {
        const d=actual.evaluacionDiana;
        if (!d || !Number.isFinite(d.desviacionEstandarDiana) || d.desviacionEstandarDiana<=0) {
            sinReferencia.push(String(actual._id));
            continue;
        }
        const grupo=historicas.filter(h=>String(h.cicloEstadisticoId)===String(actual.cicloEstadisticoId)&&h.nivelControl===actual.nivelControl);
        if (iniciales.find(m=>String(m.cicloEstadisticoId)===String(actual.cicloEstadisticoId)&&m.nivelControl===actual.nivelControl)!==actual) continue;
        const presentes=iniciales.filter(m=>String(m.cicloEstadisticoId)===String(actual.cicloEstadisticoId)&&m.nivelControl===actual.nivelControl);
        let ventana=[];
        for (const m of [...grupo,...presentes]) {
            const r=m.evaluacionDiana;
            if (!r || r.media!==d.media || r.desviacionEstandarDiana!==d.desviacionEstandarDiana || String(r.parametroDianaId)!==String(d.parametroDianaId) || r.version!==d.version) {
                if (presentes.includes(m)) throw new Error('Referencia inicial incompatible.');
                ventana=[];
                inicioCombinado=Math.max(inicioCombinado??0,new Date(m.fecha).getTime()+1);
                continue;
            }
            ventana.push({medicionId:String(m._id),corridaId:String(m.corridaId),cicloEstadisticoId:String(m.cicloEstadisticoId),nivelControl:m.nivelControl,tipoMedicion:'inicial',zScore:calcularZ(m.valor,r.media,r.desviacionEstandarDiana),media:r.media,desviacionEstandarDiana:r.desviacionEstandarDiana,parametroDianaId:String(r.parametroDianaId),version:r.version,fecha:m.fecha,ordenAnalitico:m.ordenAnalitico});
        }
        puntos.push(...ventana);
    }
    // incorporar solo la cola compatible de niveles no capturados
    const gruposAdicionales=new Map();
    for(const m of adicionales) {
        const clave=JSON.stringify([String(m.cicloEstadisticoId),m.nivelControl]);
        if(!gruposAdicionales.has(clave)) gruposAdicionales.set(clave,[]);
        gruposAdicionales.get(clave).push(m);
    }
    for(const grupo of gruposAdicionales.values()) {
        const d=grupo.at(-1).evaluacionDiana;
        if(!d || !Number.isFinite(d.media) || !Number.isFinite(d.desviacionEstandarDiana) || d.desviacionEstandarDiana<=0) continue;
        let ventana=[];
        for(const m of grupo) {
            const r=m.evaluacionDiana;
            if(m.tipoMedicion!=='inicial' || !r || r.media!==d.media || r.desviacionEstandarDiana!==d.desviacionEstandarDiana || String(r.parametroDianaId)!==String(d.parametroDianaId) || r.version!==d.version) {ventana=[];inicioCombinado=Math.max(inicioCombinado??0,new Date(m.fecha).getTime()+1);continue;}
            ventana.push({medicionId:String(m._id),corridaId:String(m.corridaId),cicloEstadisticoId:String(m.cicloEstadisticoId),nivelControl:m.nivelControl,tipoMedicion:'inicial',zScore:calcularZ(m.valor,r.media,r.desviacionEstandarDiana),fecha:m.fecha,ordenAnalitico:m.ordenAnalitico});
        }
        puntos.push(...ventana);
    }
    const evaluacion=puntos.some(p=>p.corridaId===corridaId)?evaluarWestgardInicialDiana({mediciones:puntos,corridaId,combinarHistoricas:sinReferencia.length===0,inicioCombinado}):{referencia:'diana',estado:'no_evaluada',alertas:[],evaluacionPorNivel:[]};
    return {...evaluacion,sinReferencia,medicionesEvaluadas:puntos.filter(p=>p.corridaId===corridaId),fechaEvaluacion:new Date(),versionEvaluacion:1};
}
module.exports={prepararWestgardInicialDiana};
