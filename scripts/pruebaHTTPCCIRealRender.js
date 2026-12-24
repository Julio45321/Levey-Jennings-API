"use strict";
// No usa credenciales ni cuerpo de escritura. Solo el servicio HTTPS Render indicado.
const assert=require("node:assert/strict");
(async()=>{
    if(![4,5].includes(process.argv.length) || !["lectura","captura"].includes(process.argv[3]) || (process.argv.length===5 && (process.argv[3]!=="captura" || process.argv[4]!=="tableta")))throw Error("Uso: node scripts/pruebaHTTPCCIRealRender.js https://NOMBRE.onrender.com lectura|captura [tableta]");
    const u=new URL(process.argv[2]);
    if(u.protocol!=="https:" || !/^[a-z0-9][a-z0-9-]*\.onrender\.com$/.test(u.hostname) || u.port || u.username || u.password || u.pathname!=="/" || u.search || u.hash)throw Error("URL de servicio Render incompatible.");
    const f=(ruta,op={})=>fetch(u.origin+ruta,{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(45000),...op});
    let r=await f("/salud-cci-real");assert.equal(r.status,200);assert.equal(await r.text(),"OK");
    const tableta=process.argv[4]==="tableta";
    r=await f("/");assert.equal(r.status,200);assert.equal(r.headers.get("content-security-policy"),tableta?"frame-ancestors https://localhost":"frame-ancestors 'none'");
    assert.match(r.headers.get("cache-control"),/no-store/);
    const h=await r.text();assert.ok(h.includes('<meta name="qc-auth-mode" content="firebase" />'));
    assert.ok(h.includes('<meta name="cci-entorno" content="real-'+process.argv[3]+'" />'));
    assert.equal(h.includes('<meta name="cci-tableta-origen" content="https://localhost" />'),tableta);
    if(tableta){
        const doc=await f("/index.html");assert.equal(doc.headers.get("content-security-policy"),"frame-ancestors https://localhost");
        const api=await f("/api/sistema/estado");assert.equal(api.status,401);assert.equal(api.headers.get("content-security-policy"),"frame-ancestors 'none'");
    }
    for(const p of ["/app.js","/estilos.css","/autenticacion.js","/firebase-web.bundle.js"])assert.equal((await f(p)).status,200,p);
    for(const p of ["/api/sistema/estado","/api/ubicaciones","/api/departamentos","/api/equipos","/api/analitos","/.env","/etc/secrets/cci-firebase-admin.json"])assert.equal((await f(p)).status,401,p);
    for(const [method,p] of [["POST","/api/control/jornadas/abrir"],["POST","/api/ubicaciones"],["DELETE","/api/analitos/"+"a".repeat(24)]])assert.equal((await f(p,{method})).status,401,p);
    console.log("PRUEBA HTTP CCI REAL RENDER APROBADA. Salud, modo, recursos y proteccion sin credenciales ni escrituras.");
})().catch(e=>{console.error("PRUEBA HTTP DETENIDA:",e.name,e.message);process.exitCode=1;});
