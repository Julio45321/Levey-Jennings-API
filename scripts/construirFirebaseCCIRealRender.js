"use strict";
// Genera unicamente el bundle publico a partir de la version fijada en package-lock.json.
const path = require("node:path");
const fs = require("node:fs");
const raiz = path.resolve(__dirname,"..");
(async()=>{
    const p = require(path.join(raiz,"package-lock.json"));
    if (p.packages?.["node_modules/firebase"]?.version !== "11.8.1") throw Error("Version Firebase no aprobada.");
    const r = await require("esbuild").build({
        stdin:{
            contents:`export { initializeApp } from "firebase/app";
export { getAuth, setPersistence, browserSessionPersistence, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "firebase/auth";`,
            resolveDir:raiz, sourcefile:"firebase-cci-web.js", loader:"js"
        },
        bundle:true, platform:"browser", format:"iife", globalName:"ControlCalidadFirebase",
        minify:true, legalComments:"inline", write:false, target:["es2020"]
    });
    if (r.outputFiles.length !== 1 || !r.outputFiles[0].text.includes("ControlCalidadFirebase")) throw Error("Bundle incompatible.");
    const destino=path.join(raiz,"public","firebase-web.bundle.js");
    const temporal=destino+".build-"+process.pid;
    try { fs.writeFileSync(temporal,r.outputFiles[0].contents,{flag:"wx"});fs.renameSync(temporal,destino); }
    finally { if(fs.existsSync(temporal))fs.unlinkSync(temporal); }
    console.log("BUNDLE FIREBASE WEB CCI APROBADO. SDK 11.8.1, sin credenciales privadas.");
})().catch(e=>{console.error("BUILD FIREBASE DETENIDO:",e.name);process.exitCode=1;});
