'use strict';
// Simula la interfaz de autenticación. No usa SDK real, credenciales, Firebase, red ni MongoDB.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const leer=f=>fs.readFileSync(path.join(__dirname,'../publicCCE_V2',f),'utf8');
const html=leer('redisenio.html');
assert.doesNotMatch(html,/id="usuario"/);
assert.match(html,/id="salir"/);
const tick=async()=>{for(let i=0;i<10;i++)await new Promise(r=>setImmediate(r));};
async function ejecutar(conEtiqueta){
    const ids={};
    for(const id of ['entrar','login-form','login-mensaje','contenido','salir','login','clave','mostrar-clave','correo',...(conEtiqueta?['usuario']:[])]){
        ids[id]={hidden:id==='contenido'||id==='salir'||id==='usuario',disabled:false,ev:{},textContent:'',value:'',type:'password',
            classList:{toggle(){}},setAttribute(){},addEventListener(k,h){this.ev[k]=h;}};
    }
    const auth={currentUser:null};
    const u={uid:'UID-FICTICIO',displayName:'NOMBRE FICTICIO',email:'ficticio@example.invalid'};
    let observar,apertura=null,comprobados=[],iniciados=0,cerro=0,bloqueos=0,denegar=false;
    const sdk={initializeApp:()=>({}),getAuth:()=>auth,browserSessionPersistence:{},setPersistence:async()=>{},
        onAuthStateChanged(a,cb){assert.equal(a,auth);observar=cb;},
        async signInWithEmailAndPassword(a,email,pass){assert.equal(a,auth);assert.equal(email,'ficticio@example.invalid');assert.equal(pass,'FICTICIA');auth.currentUser=u;observar(u);},
        async signOut(a){assert.equal(a,auth);auth.currentUser=null;cerro++;observar(null);}};
    const api={cerrar(){apertura=null;},async comprobar(user,signal){assert.equal(signal.aborted,false);comprobados.push(user);if(denegar)throw Object.assign(Error('Ficticio'),{status:403});},abrir(user,cb){apertura=user;assert.equal(typeof cb,'function');}};
    const contexto={window:{ControlCalidadFirebase:sdk,CCEApi:api,CCEApp:{iniciar(){iniciados++;},bloquear(){bloqueos++;}}},
        document:{getElementById:id=>ids[id]??null},AbortController,fetch:async url=>{assert.equal(url,'firebase-config.json');return {ok:true,json:async()=>({projectId:'abarcausuarios',authDomain:'abarcausuarios.firebaseapp.com'})}}};
    vm.runInNewContext(leer('autenticacion.js'),contexto);
    await tick();assert.equal(typeof observar,'function');
    observar(null);await tick();assert.equal(ids.contenido.hidden,true);
    ids.correo.value='ficticio@example.invalid';ids.clave.value='FICTICIA';
    await ids['login-form'].ev.submit({preventDefault(){}});await tick();
    assert.equal(comprobados[0],u);assert.equal(apertura,u);assert.equal(iniciados,1);
    assert.equal(ids.login.hidden,true);assert.equal(ids.contenido.hidden,false);assert.equal(ids.salir.hidden,false);
    if(conEtiqueta)assert.equal(ids.usuario.textContent,u.displayName);
    else assert.equal(ids.usuario,undefined);
    // Denegar acceso debe seguir bloqueando incluso sin etiqueta de usuario.
    ids.salir.ev.click();await tick();assert.equal(apertura,null);assert.equal(ids.contenido.hidden,true);assert.equal(cerro,1);
    denegar=true;auth.currentUser=u;observar(u);await tick();
    assert.equal(apertura,null);assert.equal(ids.contenido.hidden,true);assert.equal(iniciados,1);assert.equal(cerro,2);assert.ok(bloqueos>=3);
    assert.match(ids['login-mensaje'].textContent,/no está autorizada/);
}
(async()=>{
    await ejecutar(false);await ejecutar(true);
    console.log('CORRECTO: encabezado CCE sin correo, nombre ni identificador; autenticación, autorización, inicio y cierre de sesión conservados.');
    console.log('PRUEBA CABECERA CCE V2 AJUSTE 03 APROBADA. DOM y SDK simulados, sin red ni bases de datos.');
})().catch(e=>{console.error(e);process.exitCode=1;});
