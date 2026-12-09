// Service worker para recibir notificaciones push (Firebase Cloud Messaging).
// No intercepta pedidos de red: solo muestra las notificaciones que manda el script.
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyD0l9RoerJW3r4Np0WL4uoUxH83GtiGfZg",
  authDomain: "gastos-fijos-95693.firebaseapp.com",
  projectId: "gastos-fijos-95693",
  storageBucket: "gastos-fijos-95693.firebasestorage.app",
  messagingSenderId: "188623672985",
  appId: "1:188623672985:web:6a6268d2ceb7cb6afbca08"
});

// Los mensajes traen "notification", así que Firebase los muestra solo.
firebase.messaging();
