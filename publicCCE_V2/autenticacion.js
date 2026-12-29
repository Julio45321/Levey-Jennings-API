(() => {
'use strict';
const $=id=>document.getElementById(id),sdk=window.ControlCalidadFirebase,api=window.CCEApi;
let auth=null,epoca=0,control=null,saliendo=false,cargando=false,bloqueo='';
function ocupado(v){cargando=v;$('entrar').disabled=v||!auth;$('login-form').setAttribute('aria-busy',String(v));$('entrar').textContent=v?'Verificando…':'Iniciar sesión';}
function mensaje(t,error=false){$('login-mensaje').textContent=t;$('login-mensaje').classList.toggle('error',error);}
function bloquear(t,error=false){api.cerrar();window.CCEApp.bloquear();$('contenido').hidden=true;$('salir').hidden=true;const etiqueta=$('usuario');if(etiqueta){etiqueta.hidden=true;etiqueta.textContent='';}$('login').hidden=false;mensaje(t,error);}
function cancelar(){epoca++;control?.abort();control=null;}
function mostrar(v){$('clave').type=v?'text':'password';$('mostrar-clave').textContent=v?'Ocultar':'Mostrar';$('mostrar-clave').setAttribute('aria-pressed',String(v));}
async function salir(t='Sesión cerrada.'){
    if(saliendo)return;
    saliendo=true;cancelar();bloqueo=t;bloquear('Cerrando sesión…');ocupado(true);
    try{await sdk.signOut(auth);bloquear(t);ocupado(false);}
    catch{bloquear('No fue posible cerrar sesión. Recarga la página para reintentar.',true);ocupado(true);}
    finally{saliendo=false;}
}
$('mostrar-clave').addEventListener('click',()=>mostrar($('clave').type==='password'));
$('salir').addEventListener('click',()=>void salir());
$('login-form').addEventListener('submit',async e=>{
    e.preventDefault();if(!auth||cargando)return;
    bloqueo='';ocupado(true);mensaje('Verificando credenciales…');
    try{await sdk.signInWithEmailAndPassword(auth,$('correo').value.trim(),$('clave').value);}
    catch{mensaje('No se pudo iniciar sesión. Verifica las credenciales o la conexión.',true);ocupado(false);}
    finally{$('clave').value='';mostrar(false);}
});
async function observar(usuario){
    cancelar();const actual=epoca;
    if(saliendo)return;
    if(!usuario){bloquear(bloqueo||'Ingresa con tu cuenta autorizada.',Boolean(bloqueo&&!bloqueo.startsWith('Sesión cerrada')));ocupado(false);return;}
    bloquear('Verificando autorización CCE…');ocupado(true);control=new AbortController();
    try{
        await api.comprobar(usuario,control.signal);
        if(epoca!==actual||auth.currentUser!==usuario||saliendo)return;
        api.abrir(usuario,()=>void salir('Sesión vencida. Vuelve a iniciar sesión.'));
        const etiqueta=$('usuario');if(etiqueta){etiqueta.textContent=usuario.displayName||usuario.email||'Usuario autorizado';etiqueta.hidden=false;}
        $('login').hidden=true;$('contenido').hidden=false;$('salir').hidden=false;ocupado(false);
        window.CCEApp.iniciar();
    }catch(e){
        if(epoca!==actual||saliendo)return;
        await salir(e.status===403?'Tu cuenta no está autorizada para acceder al CCE.':'No se pudo verificar el acceso al CCE de pruebas.');
    }
}
(async()=>{
    try{
        if(!sdk)throw new Error('SDK ausente');
        const r=await fetch('firebase-config.json',{cache:'no-store',credentials:'omit',redirect:'error'});
        if(!r.ok)throw new Error('Configuración no disponible');
        const c=await r.json();
        if(c.projectId!=='abarcausuarios'||c.authDomain!=='abarcausuarios.firebaseapp.com')throw new Error('Proyecto incompatible');
        auth=sdk.getAuth(sdk.initializeApp(c,'abarca-cce-v2'));
        await sdk.setPersistence(auth,sdk.browserSessionPersistence);
        sdk.onAuthStateChanged(auth,u=>void observar(u),()=>{cancelar();bloquear('No se pudo comprobar la sesión. Recarga la página.',true);ocupado(true);});
    }catch{auth=null;bloquear('No se pudo inicializar Firebase. Comprueba el servicio local y recarga la página.',true);ocupado(false);}
})();
})();
