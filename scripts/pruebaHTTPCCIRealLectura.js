"use strict";
// No usa credenciales, no admite URL externa, no intenta escribir datos.
const assert=require("node:assert/strict");
const base="http://127.0.0.1:3010";
(async()=>{
    const f=(ruta,op={})=>fetch(base+ruta,{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000),...op});
    const inicio=await f("/");
    assert.equal(inicio.status,200);
    assert.equal(inicio.headers.get("content-security-policy"),"frame-ancestors 'none'");
    const html=await inicio.text();
    assert.ok(html.includes('<meta name="qc-auth-mode" content="firebase" />'));
    assert.ok(html.includes('<meta name="cci-entorno" content="real-lectura" />'));
    for(const ruta of ["/app.js","/estilos.css","/autenticacion.js","/firebase-web.bundle.js"])assert.equal((await f(ruta)).status,200,ruta);
    for(const ruta of ["/api/sistema/estado","/api/ubicaciones","/api/departamentos","/api/equipos","/api/analitos","/api/reactivos","/api/control/jornadas/fecha-prueba","/api/control/jornadas"]){
        assert.equal((await f(ruta)).status,401,ruta);
    }
    assert.equal((await f("/api/control/jornadas/abrir",{method:"POST"})).status,401);
    assert.equal((await f("/api/ubicaciones",{method:"POST"})).status,401);
    assert.equal((await f("/.env")).status,401);
    console.log("PRUEBA HTTP CCI REAL LECTURA APROBADA. Identidad real, recursos, CSP y autenticacion. Sin credenciales ni escrituras.");
})().catch(e=>{console.error("PRUEBA HTTP DETENIDA:",e.name,e.message);process.exitCode=1;});
