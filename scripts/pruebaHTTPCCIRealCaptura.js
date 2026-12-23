"use strict";
// Comprueba el arranque real y proteccion sin iniciar sesion ni modificar datos.
const assert=require("node:assert/strict");
const base="http://127.0.0.1:3010";
(async()=>{
    const f=(ruta,op={})=>fetch(base+ruta,{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000),...op});
    const inicio=await f("/");
    assert.equal(inicio.status,200);assert.equal(inicio.headers.get("content-security-policy"),"frame-ancestors 'none'");
    const html=await inicio.text();
    assert.match(html,/<meta name="qc-auth-mode" content="firebase" \/>/);
    assert.match(html,/<meta name="cci-entorno" content="real-captura" \/>/);
    assert.match(html,/app\.js\?v=b250p3b/);
    for(const ruta of ["/app.js","/estilos.css","/autenticacion.js","/firebase-web.bundle.js"])assert.equal((await f(ruta)).status,200,ruta);
    for(const ruta of ["/api/sistema/estado","/api/ubicaciones","/api/departamentos","/api/equipos","/api/analitos","/api/control/jornadas/fecha-prueba","/.env"])assert.equal((await f(ruta)).status,401,ruta);
    for(const [method,ruta] of [["POST","/api/ubicaciones"],["POST","/api/control/jornadas/abrir"],["POST","/api/control/jornadas/"+"a".repeat(24)+"/capturar"],["DELETE","/api/analitos/"+"a".repeat(24)],["PATCH","/api/control/jornadas/calibradores/"+"a".repeat(24)+"/estado"]]){
        assert.equal((await f(ruta,{method})).status,401,ruta);
    }
    console.log("PRUEBA HTTP CCI REAL CAPTURA APROBADA. Identidad del modo real y rutas protegidas sin credenciales ni escrituras.");
})().catch(e=>{console.error("PRUEBA HTTP DETENIDA:",e.name,e.message);process.exitCode=1;});
