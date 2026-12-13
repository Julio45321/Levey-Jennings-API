const Medicion=require('../models/medicion');
const Ciclo=require('../models/cicloEstadistico');
const { ESQUEMA_POR_NIVEL }=require('../utils/identidadEstadisticaCCI_V2');
const { construirConsultaEstadistica }=require('../utils/consultasEstadisticasCCI_V2');
const { calcularZScoreDecimal }=require('../utils/precisionEstadistica');
const { prepararWestgardInicialDiana }=require('../utils/prepararWestgardInicialDiana');

// recuperar exclusivamente mediciones iniciales anteriores dentro de la transaccion
async function evaluarCapturaWestgardInicial({corrida,mediciones,diana,session}) {
    if (!session?.inTransaction()) throw new Error('Se requiere una transaccion activa.');
    const actuales=mediciones.filter(m=>m.tipoMedicion==='inicial').map(m=>({...m,evaluacionDiana:diana.evaluaciones.find(e=>e.medicionId===String(m._id))?.evaluacionDiana}));
    const historicas=[], vistos=new Set();
    for (const m of actuales) {
        const clave=JSON.stringify([String(m.cicloEstadisticoId),m.nivelControl]);
        if (vistos.has(clave)) continue;
        vistos.add(clave);
        const anteriores=await Medicion.find({...construirConsultaEstadistica(m),tipoMedicion:'inicial',estado:'valida',corridaId:{$ne:null},fecha:{$lt:m.fecha}}).sort({fecha:1,ordenAnalitico:1,_id:1}).session(session).lean();
        historicas.push(...anteriores);
    }
    const adicionales=[];
    let inicioCombinado=null;
    if (actuales.length) {
        const m=actuales[0];
        const ciclos=await Ciclo.find({departamentoId:m.departamentoId,analitoId:m.analitoId,equipoId:m.equipoId,versionConfiguracion:m.versionConfiguracion,esquema:ESQUEMA_POR_NIVEL,activo:true}).session(session).lean();
        for (const c of ciclos) {
            const clave=JSON.stringify([String(c._id),c.nivelControl]);
            if (vistos.has(clave)) {
                if(c.cicloAnteriorId) inicioCombinado=Math.max(inicioCombinado??0,new Date(historicas.find(h=>String(h.cicloEstadisticoId)===String(c._id))?.fecha??m.fecha).getTime());
                continue;
            }
            if(mediciones.some(x=>x.nivelControl===c.nivelControl)) continue;
            const anteriores=await Medicion.find({cicloEstadisticoId:c._id,claveEstadistica:c.claveEstadistica,departamentoId:c.departamentoId,analitoId:c.analitoId,equipoId:c.equipoId,versionConfiguracion:c.versionConfiguracion,nivelControl:c.nivelControl,estado:'valida',corridaId:{$ne:null},fecha:{$lt:m.fecha}}).sort({fecha:1,ordenAnalitico:1,_id:1}).session(session).lean();
            if(!anteriores.length || anteriores.some(x=>x.tipoMedicion!=='inicial')) continue;
            adicionales.push(...anteriores);
            if(c.cicloAnteriorId) inicioCombinado=Math.max(inicioCombinado??0,new Date(anteriores[0].fecha).getTime());
        }
    }
    return prepararWestgardInicialDiana({actuales,historicas,adicionales,inicioCombinado,corridaId:String(corrida._id),calcularZ:(v,m,d)=>calcularZScoreDecimal(v,m,d).toNumber()});
}
module.exports={evaluarCapturaWestgardInicial};
