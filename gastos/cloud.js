// Sincronización con Firebase (proyecto gastos-fijos-95693)
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut,
         signInWithEmailAndPassword, createUserWithEmailAndPassword,
         setPersistence, indexedDBLocalPersistence } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getMessaging, getToken, isSupported } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js';
import { initializeFirestore, persistentLocalCache, doc, setDoc, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const app = initializeApp({
  apiKey: "AIzaSyD0l9RoerJW3r4Np0WL4uoUxH83GtiGfZg",
  authDomain: "gastos-fijos-95693.firebaseapp.com",
  projectId: "gastos-fijos-95693",
  storageBucket: "gastos-fijos-95693.firebasestorage.app",
  messagingSenderId: "188623672985",
  appId: "1:188623672985:web:6a6268d2ceb7cb6afbca08"
});
const auth = getAuth(app);
setPersistence(auth, indexedDBLocalPersistence).catch(()=>{});
let db;
try { db = initializeFirestore(app, { localCache: persistentLocalCache() }); }
catch(e){ db = initializeFirestore(app, {}); }

let ref = null, unsub = null;

window.cloudGoogle   = () => signInWithPopup(auth, new GoogleAuthProvider());
window.cloudEmailIn  = (e,p) => signInWithEmailAndPassword(auth, e, p);
window.cloudEmailUp  = (e,p) => createUserWithEmailAndPassword(auth, e, p);
window.cloudSignOut  = () => signOut(auth);
window.cloudIdToken  = () => auth.currentUser ? auth.currentUser.getIdToken() : Promise.resolve(null);

window.cloudPush = () => {
  if(!ref) return;
  const S = window.getState();
  S.syncedUid = auth.currentUser.uid;
  setDoc(ref, { data: JSON.stringify(S), updatedAt: S.updatedAt || Date.now() })
    .catch(e => console.error('sync', e));
};

onAuthStateChanged(auth, user => {
  window.cloudUser = user || null;
  if(unsub){ unsub(); unsub = null; }
  ref = user ? doc(db, 'users', user.uid) : null;
  window.renderAcct();
  if(!user) return;

  // el dispositivo tiene datos de OTRA cuenta: se borran antes de traer los propios
  const S0 = window.getState();
  if (S0.syncedUid && S0.syncedUid !== user.uid) window.resetLocal();

  let first = true;
  unsub = onSnapshot(ref, snap => {
    if(snap.metadata.hasPendingWrites) return;         // es un cambio propio
    const S = window.getState();
    if(!snap.exists()){                                 // primera vez: subo lo que hay en el teléfono
      if(first){ first = false; window.cloudPush(); }
      return;
    }
    const remote = snap.data();
    const localTs = S.updatedAt || 0;
    if(first){
      first = false;
      const neverSynced = S.syncedUid !== user.uid;
      if(neverSynced && localTs > remote.updatedAt){
        // este dispositivo tiene cambios nunca subidos y la nube ya tiene datos
        if(confirm('Ya hay datos en la nube.\n\nAceptar: usar los de la nube (recomendado)\nCancelar: reemplazarlos con los de este dispositivo')){
          window.applyRemote(JSON.parse(remote.data));
        } else window.cloudPush();
        return;
      }
      if(!neverSynced && localTs > remote.updatedAt){ window.cloudPush(); return; } // cambios hechos sin conexión
    }
    if(remote.updatedAt > localTs) window.applyRemote(JSON.parse(remote.data));
  }, e => console.error('snapshot', e));
});

// ---------- notificaciones push ----------
const VAPID = 'BKNhNNi7LLk0IQ1zPqv4Z7ts1D6ygO0JZ58foA3BUzrws_CduiZAHMi2Zp8Pngf7GT4IpQLJJJx8fMmQw0x0Wcc';
// Se llama DESPUÉS de que el usuario aceptó el permiso (eso se pide en el click, en index.html).
window.cloudPushToken = async () => {
  if (!(await isSupported())) throw new Error('no-support');
  const reg = await navigator.serviceWorker.register('firebase-messaging-sw.js');
  await navigator.serviceWorker.ready;
  return getToken(getMessaging(app), { vapidKey: VAPID, serviceWorkerRegistration: reg });
};
