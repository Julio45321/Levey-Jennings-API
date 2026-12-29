'use strict';
// Sin dependencias externas, Firebase, red o MongoDB.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {calcular}=require('../publicCCE_V2/indicadoresPreventivos');
const {crearConsultaCCI}=require('../services/consultaCCI_CCE_V2.service');
const {crearPreventivo}=require('../services/preventivoCCE_V2.service');
const {archivos,csp}=require('../web/interfazCCE_V2');
(async()=>{
    const x=calcular({media:102,referencia:100,cv:2,eta:10,confirmada:true});
    assert.deepEqual(x,{sesgo:2,sigma:4,esc:2.35,x:20,y:20,estado:'estimacion_exploratoria'});
    assert.equal(calcular({media:98,referencia:100,cv:2,eta:10,confirmada:true}).sesgo,-2);
    assert.equal(calcular({media:120,referencia:100,cv:2,eta:10,confirmada:true}).sigma,-5);
    for(const cambio of [{confirmada:false},{referencia:0},{eta:0},{cv:0},{cv:Infinity},{eta:'10'}]){
        const r=calcular({media:102,referencia:100,cv:2,eta:10,confirmada:true,...cambio});assert.equal(r.sigma,null);assert.equal(r.x,null);
    }
    console.log('CORRECTO: sesgo firmado, Sigma, error critico, coordenadas normalizadas, faltantes sin imputacion.');
    const u='1'.repeat(24),d='2'.repeat(24),e='3'.repeat(24),a='4'.repeat(24),auth='Bearer a.b.c';
    const ubicacion={_id:u,nombre:'Lab ficticio',activo:true},departamento={_id:d,nombre:'Quimica',activo:true,ubicacionId:u,codigo:'Q'},
        equipo={_id:e,nombre:'Equipo',activo:true,departamentoId:d,codigo:'E',numeroSerie:'S',modelo:'M',marca:'B'},
        analito={_id:a,nombre:'Glucosa',activo:true,departamentoId:d,equipoId:e,codigo:'G',unidadMedida:'mg/dL',metodo:'Enzimatico',versionConfiguracion:1,nivelesControl:[{nivelControl:'Nivel 1',tipoNivel:'bajo'},{nivelControl:'Nivel 3',tipoNivel:'alto'}],medicionesPorNivel:2};
    const fuentes={ubicaciones:ubicacion,departamentos:departamento,equipos:equipo,analitos:analito};let modo=true;
    const catalogo=crearConsultaCCI(async(url,opt)=>{
        assert.equal(opt.method,'GET');assert.equal(opt.headers.Authorization,auth);assert.equal(new URL(url).origin,'http://127.0.0.1:3000');
        const p=new URL(url).pathname.split('/').filter(Boolean);
        const nombres={ubicaciones:'ubicacion',departamentos:'departamento',equipos:'equipo',analitos:'analito'};
        const res=p[1]==='sistema'?{estado:'operativo',modoPruebas:modo,mongoDBConectado:true,baseDatos:'cci_v2_integracion_test'}:{[nombres[p[1]]]:fuentes[p[1]]};
        return new Response(JSON.stringify(res),{headers:{'content-type':'application/json'}});
    });
    const cfg=await catalogo.configuracion(a,auth);assert.deepEqual(cfg.nivelesControl,analito.nivelesControl);
    modo=false;await assert.rejects(catalogo.configuracion(a,auth),e=>e.status===503);modo=true;
    let llamada=0,disponible=true;
    const lector={consultar:async(p,s,t)=>{llamada++;assert.equal(p.identidadCCI.analitoId,a);assert.equal(s.nivelControl,'Nivel 3');assert.equal(t,auth);
        assert.equal(s.criterio.minMediciones,20);assert.equal(s.criterio.minJornadas,10);
        return {estado:disponible?'precision_observada_disponible':'no_evaluable_cci',motivos:disponible?[]:['sin_datos_del_nivel'],
            estadisticos:disponible?{media:102,cvPorcentual:2,n:20}:null,grupos:disponible?[{jornadas:10,loteControl:'L',materiales:{control:{media:100,referencia:'R'}}}]:[]};}};
    const svc=crearPreventivo(catalogo,lector);
    const q={nivelControl:'Nivel 3',desde:'2026-11-01',hasta:'2026-11-30',fechaCorte:'2026-12-01',escala:'true',comparabilidad:'true',justificacion:'Condiciones ficticias comparables'};
    const r=await svc.consultar(a,q,auth);assert.equal(r.estado,'disponible');assert.equal(r.referenciaControl.independenciaVerificada,false);assert.equal(r.referenciaControl.origen,'objetivo_control_Diana');assert.equal(r.autorizaUsoClinico,false);
    const antes=llamada;for(const cambio of [{nivelControl:'Nivel 2'},{escala:'false'},{hasta:'2026-12-01'},{extra:'x'},{justificacion:''},{desde:['2026-11-01']}])
        await assert.rejects(svc.consultar(a,{...q,...cambio},auth),e=>e.status===400);
    assert.equal(llamada,antes);
    disponible=false;const p=await svc.consultar(a,q,auth);assert.equal(p.estadisticos,null);assert.equal(p.referenciaControl,null);assert.equal(p.estado,'pendiente');
    let n=0;const cambiante=crearPreventivo({configuracion:async()=>++n===1?cfg:{...cfg,medicionesPorNivel:1}},lector);
    await assert.rejects(cambiante.consultar(a,q,auth),e=>e.status===409);
    console.log('CORRECTO: catalogos y niveles reales, CCI de pruebas exclusivo, consulta GET, confirmaciones, referencia DIANA no independiente, cambio de configuracion.');
    const html=fs.readFileSync(path.join(__dirname,'../publicCCE_V2/redisenio.html'),'utf8');
    assert.equal((html.match(/data-tab=/g)||[]).length,4);assert.match(html,/id="contenido" hidden/);
    for(const f of ['redisenio.html','redisenio.css','redisenio.js','indicadoresPreventivos.js','etaRedisenio.js','archivarPreventivo.js'])assert.ok(fs.existsSync(path.join(__dirname,'..',archivos[f])));
    assert.equal(archivos['logo-abarca.webp'],'publicCCE_V2/logo-abarca.webp');
    assert.ok(fs.existsSync(path.join(__dirname,'..',archivos['logo-abarca.webp'])));
    assert.match(html,/src="logo-abarca\.webp"/);assert.match(html,/id="red-analisis-guardar"/);
    assert.match(csp,/frame-ancestors 'none'/);assert.match(csp,/script-src 'self'/);
    const js=fs.readFileSync(path.join(__dirname,'../publicCCE_V2/redisenio.js'),'utf8');
    assert.doesNotMatch(js,/api\.(solicitar|post|patch)|localStorage|sessionStorage|innerHTML/);const arch=fs.readFileSync(path.join(__dirname,'../publicCCE_V2/archivarPreventivo.js'),'utf8');assert.doesNotMatch(arch,/localStorage|sessionStorage|innerHTML/);
    const viejo=fs.readFileSync(path.join(__dirname,'../publicCCE_V2/index.html'),'utf8');assert.equal((viejo.match(/data-seccion=/g)||[]).length,7);
    console.log('CORRECTO: interfaz paralela de 4 pestanas, acceso original conservado, sin escritura directa desde el modulo de analisis; ETa separado.');
    console.log('PRUEBA REDISENO CCE V2 BLOQUE 01 APROBADA. Simulacion sin red ni bases de datos.');
})().catch(e=>{console.error(e);process.exitCode=1;});
