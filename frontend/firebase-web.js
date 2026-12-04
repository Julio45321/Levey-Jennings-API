import { initializeApp } from "firebase/app";

import {
  getAuth,
  setPersistence,
  browserSessionPersistence,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "firebase/auth";

// exportar las funciones necesarias para la autenticacion web
window.ControlCalidadFirebase = Object.freeze({
  initializeApp,
  getAuth,
  setPersistence,
  browserSessionPersistence,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
});