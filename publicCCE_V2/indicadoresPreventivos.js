(function(root,factory){
    'use strict';
    const api=factory();
    if(typeof module==='object'&&module.exports)module.exports=api;
    else root.CCEPreventivo=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
    'use strict';
    const positivo=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
    function calcular({media,cv,referencia,eta,confirmada=false}={}){
        const salida={sesgo:null,sigma:null,esc:null,x:null,y:null,estado:'pendiente'};
        if(confirmada!==true||!positivo(media)||!positivo(referencia))return salida;
        const sesgo=(media-referencia)/referencia*100;
        if(!Number.isFinite(sesgo))return salida;
        salida.sesgo=sesgo;
        if(!positivo(cv)||!positivo(eta))return salida;
        const sigma=(eta-Math.abs(sesgo))/cv,esc=sigma-1.65,x=cv/eta*100,y=Math.abs(sesgo)/eta*100;
        if(![sigma,esc,x,y].every(Number.isFinite))return salida;
        return {...salida,sigma,esc,x,y,estado:'estimacion_exploratoria'};
    }
    return Object.freeze({calcular});
});
