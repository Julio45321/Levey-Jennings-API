'use strict';
// Recibe credenciales solo por stdin desde Read-Host -AsSecureString. Nunca imprime correo, clave o token.
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const { initializeApp, deleteApp } = require('firebase/app');
const { getAuth, signInWithEmailAndPassword, signOut, setPersistence, inMemoryPersistence } = require('firebase/auth');
const { cargarEntornoCCE_V2 } = require('../config/entornoCCE_V2');
const {crearConsultaCCI}=require('../services/consultaCCI_CCE_V2.service');
const {crearLectorPrecisionCCI}=require('../services/precisionCCI_CCE_V2.service');
async function leerCredenciales() {
    if (process.stdin.isTTY) throw new Error('Se requiere entrada protegida por PowerShell.');
    const partes = []; let longitud = 0;
    for await (const trozo of process.stdin) {
        longitud += trozo.length; if (longitud > 8192) throw new Error('Entrada invalida.');
        partes.push(trozo);
    }
    const c = JSON.parse(Buffer.concat(partes).toString('utf8').replace(/^\uFEFF/, ''));
    if (typeof c.correo !== 'string' || typeof c.clave !== 'string' || !c.correo || !c.clave) throw new Error('Credenciales incompletas.');
    return c;
}
function fechaLocal(){
    const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:process.env.ZONA_HORARIA_LABORATORIO||'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
    return p.year+'-'+p.month+'-'+p.day;
}
function restarDias(d,n){return new Date(Date.parse(d+'T00:00:00.000Z')-n*86400000).toISOString().slice(0,10);}
async function main(){
    let app,auth,etapa='configuracion local';
    try{
        cargarEntornoCCE_V2();
        const js=fs.readFileSync(path.join(__dirname,'..','public','autenticacion.js'),'utf8');
        const config={};
        for(const k of ['apiKey','authDomain','projectId','appId']){
            const m=new RegExp('\\b'+k+"\\s*:\\s*['\"]([^'\"]+)['\"]").exec(js);
            if(!m)throw new Error('Configuracion web no encontrada.');
            config[k]=m[1];
        }
        assert.equal(config.projectId,'abarcausuarios');assert.equal(config.authDomain,'abarcausuarios.firebaseapp.com');
        const cred=await leerCredenciales();
        etapa='inicio Firebase';
        app=initializeApp(config,'diagnostico-precision-cce');auth=getAuth(app);
        await setPersistence(auth,inMemoryPersistence);
        let sesion;
        try{sesion=await signInWithEmailAndPassword(auth,cred.correo.trim(),cred.clave);}
        finally{cred.clave='';cred.correo='';}
        assert.ok(process.env.FIREBASE_DEMO_ALLOWED_UIDS.split(',').map(x=>x.trim()).includes(sesion.user.uid));
        const token='Bearer '+await sesion.user.getIdToken();
        const catalogo=crearConsultaCCI(),lector=crearLectorPrecisionCCI();
        etapa='verificar CCI de pruebas';
        assert.equal((await catalogo.verificar(token)).base,'cci_v2_integracion_test');
        console.log('CORRECTO: Firebase autorizado y API CCI de pruebas de solo lectura');
        etapa='catalogos y evidencia historica CCI';
        const hoy=fechaLocal(),periodo={inicio:restarDias(hoy,45),fin:restarDias(hoy,1),fechaProcesamientoPEEC:hoy};
        const criterio={minMediciones:20,minJornadas:10,justificacion:'Diagnostico ficticio de conectividad; NO valida comparabilidad clinica.',escalaRazonConfirmada:true,comparabilidadConfirmada:true};
        let consultas=0,conHistorial=false;
        // Fecha PEEC y confirmaciones son simuladas, no se registra ni autoriza una evaluacion.
        busqueda: for(const u of (await catalogo.ubicaciones(token)).slice(0,10)){
            for(const d of (await catalogo.departamentos(u._id,token)).slice(0,10)){
                for(const e of (await catalogo.equipos(d._id,token)).slice(0,10)){
                    const analitos=await catalogo.analitos(e._id,token);
                    analitos.sort((a,b)=>Number(/glucosa/i.test(b.nombre))-Number(/glucosa/i.test(a.nombre)));
                    for(const a of analitos){
                        const id=await catalogo.identidad(a._id,token);
                        const proc={identidadCCI:id,tipoResultado:'cuantitativo',unidadMedida:id.unidadCCI};
                        const r=await lector.consultar(proc,{nivelControl:'Nivel 1',periodo,criterio},token);
                        consultas++;
                        console.log('Consulta',consultas,'| corridas:',r.corridasConsultadas??0,'| mediciones elegibles:',r.mediciones.length,'| estado:',r.estado);
                        console.log('Corridas con numeracion incompleta:',r.corridasConNumeracionIncompleta??0);
                        if(r.motivos.length)console.log('Motivos:',r.motivos.join(', '));
                        if(r.corridasConsultadas>0){conHistorial=true;break busqueda;}
                        if(consultas>=3)break busqueda;
                    }
                }
            }
        }
        assert.ok(consultas>0,'No se encontraron analitos activos.');
        if(!conHistorial)console.log('AVISO: no hubo historial del nivel en las consultas acotadas. No se comprobo un recorrido con mediciones reales.');
        console.log('DIAGNOSTICO DE LECTURA CCI COMPLETADO. Sin escrituras en CCI ni CCE. Sin dictamen clinico.');
    }catch(e){
        console.error('DIAGNOSTICO NO COMPLETADO. Etapa:',etapa,'HTTP:',e.status||'no disponible','Codigo:',e.codigo||e.code||e.name);
        if(e.esErrorCCE===true)console.error('Detalle controlado:',e.message);
        process.exitCode=1;
    }finally{
        if(auth)await signOut(auth).catch(()=>{});
        if(app)await deleteApp(app).catch(()=>{});
    }
}
main();
