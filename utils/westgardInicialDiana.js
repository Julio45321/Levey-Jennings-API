// evaluar ventanas iniciales normalizadas sin mezclar ciclos ni etapas
function evaluarWestgardInicialDiana({ mediciones, corridaId, combinarHistoricas = false, inicioCombinado = null }) {
    if (!Array.isArray(mediciones) || !mediciones.length || typeof corridaId !== 'string' || !corridaId) throw new Error('Corrida inicial invalida.');
    const ids = new Set();
    const grupos = new Map();
    for (const m of mediciones) {
        if (!m || m.tipoMedicion !== 'inicial' || typeof m.medicionId !== 'string' || !m.medicionId || ids.has(m.medicionId) || typeof m.corridaId !== 'string' || !m.corridaId || typeof m.cicloEstadisticoId !== 'string' || !m.cicloEstadisticoId || !['Nivel 1','Nivel 2','Nivel 3'].includes(m.nivelControl) || !Number.isFinite(m.zScore)) throw new Error('Medicion inicial invalida.');
        ids.add(m.medicionId);
        const clave = JSON.stringify([m.cicloEstadisticoId, m.nivelControl]);
        if (!grupos.has(clave)) grupos.set(clave, []);
        grupos.get(clave).push(m);
    }
    const actuales = mediciones.filter(m => m.corridaId === corridaId);
    if (!actuales.length) throw new Error('No existen mediciones actuales.');
    const alertas = [];
    const agregar = (regla, tipo, puntos) => alertas.push({ regla, tipo, mediciones: puntos.map(m => ({medicionId:m.medicionId, corridaId:m.corridaId, cicloEstadisticoId:m.cicloEstadisticoId, nivelControl:m.nivelControl, zScore:m.zScore})) });
    const mismoLado = (p, limite) => p.every(m => m.zScore >= limite) || p.every(m => m.zScore <= -limite);
    const desplazamiento = p => p.every(m => m.zScore > 0) || p.every(m => m.zScore < 0);
    const tendencia = p => p.slice(1).every((m,i)=>m.zScore > p[i].zScore) || p.slice(1).every((m,i)=>m.zScore < p[i].zScore);
    for (const m of actuales) {
        if (Math.abs(m.zScore) >= 2) agregar('1-2s','advertencia',[m]);
        if (Math.abs(m.zScore) >= 3) agregar('1-3s','rechazo',[m]);
    }
    for (let i=0;i<actuales.length;i++) for (let j=i+1;j<actuales.length;j++) {
        const p=[actuales[i],actuales[j]];
        if (p.some(m=>m.zScore>=2) && p.some(m=>m.zScore<=-2)) agregar('R-4s','rechazo',p);
        if (p[0].nivelControl !== p[1].nivelControl && mismoLado(p,2)) agregar('2-2s','rechazo',p);
    }
    const reglas = [['2-2s',2,p=>mismoLado(p,2)],['4-1s',4,p=>mismoLado(p,1)],['7T',7,tendencia],['8x',8,desplazamiento],['10x',10,desplazamiento]];
    const evaluacionPorNivel=[];
    for (const grupo of grupos.values()) {
        if (!grupo.some(m=>m.corridaId===corridaId)) continue;
        const evaluadas=['1-2s','1-3s'], pendientes=[];
        for (const [regla,n,condicion] of reglas) {
            let disponible=false;
            for (let i=n-1;i<grupo.length;i++) {
                if (grupo[i].corridaId!==corridaId) continue;
                disponible=true;
                const p=grupo.slice(i-n+1,i+1);
                if (condicion(p)) agregar(regla,'rechazo',p);
            }
            (disponible?evaluadas:pendientes).push(regla);
        }
        evaluacionPorNivel.push({nivelControl:grupo[0].nivelControl,cicloEstadisticoId:grupo[0].cicloEstadisticoId,evaluadas,pendientes});
    }
    // combinar ciclos compatibles recuperados por el servicio
    const evaluacionCombinada = { evaluadas: [], pendientes: [] };
    const gruposActuales = [...grupos.values()];
    const niveles = new Set(gruposActuales.map(g=>g[0].nivelControl));
    const fecha = m => m.fecha == null ? NaN : new Date(m.fecha).getTime();
    const combinables = combinarHistoricas && niveles.size > 1 && niveles.size === gruposActuales.length && gruposActuales.every(g=>g.every(m=>Number.isFinite(fecha(m))));
    const inicio = combinables ? (inicioCombinado===null?Math.min(...gruposActuales.flat().map(fecha)):inicioCombinado) : Infinity;
    const combinadas = combinables ? gruposActuales.flat().filter(m=>fecha(m)>=inicio).sort((a,b)=>fecha(a)-fecha(b)||a.corridaId.localeCompare(b.corridaId)||a.nivelControl.localeCompare(b.nivelControl)||(a.ordenAnalitico??0)-(b.ordenAnalitico??0)||a.medicionId.localeCompare(b.medicionId)) : [];
    for (const [regla,n,condicion] of reglas.filter(r=>r[0]!=='7T')) {
        let disponible=false;
        for(let i=n-1;i<combinadas.length;i++) {
            const p=combinadas.slice(i-n+1,i+1);
            if(p[n-1].corridaId!==corridaId || new Set(p.map(m=>m.nivelControl)).size<2) continue;
            disponible=true;
            if(condicion(p) && !alertas.some(a=>a.regla===regla && a.mediciones.length===n && p.every(m=>a.mediciones.some(x=>x.medicionId===m.medicionId)))) agregar(regla,'rechazo',p);
        }
        (disponible?evaluacionCombinada.evaluadas:evaluacionCombinada.pendientes).push(regla);
    }
    return { referencia:'diana', alertas, evaluacionPorNivel, evaluacionCombinada, estado:alertas.some(a=>a.tipo==='rechazo')?'rechazo':alertas.length?'advertencia':'sin_alertas', reglasIntracorridaPendientes:actuales.length<2?['R-4s']:[] };
}
module.exports={evaluarWestgardInicialDiana};
