import { firebaseConfig } from './config.js';

const KEY = 'kashmir-trip';
export const synced = Boolean(firebaseConfig.apiKey);

export const defaults = {
  start: '2027-01-07', end: '2027-01-15', budget: 150000,
  cats: { Travel: 55000, Stay: 40000, Food: 20000, Activities: 20000, Shopping: 10000, Other: 5000 },
};

function readLocal() {
  try { return JSON.parse(localStorage.getItem(KEY)) || { trip: null, items: {} }; }
  catch { return { trip: null, items: {} }; }
}

function localStore(onChange) {
  const data = readLocal();
  const push = () => onChange({
    user: { name: '' }, trip: data.trip || defaults,
    items: Object.entries(data.items).map(([id, v]) => ({ ...v, id })),
  });
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(data)); }
    catch { onChange({ error: 'This browser is blocking storage, so entries will be lost when you close the page.' }); }
    push();
  };
  push();
  return {
    put(id, v) { data.items[id] = v; save(); },
    remove(id) { delete data.items[id]; save(); },
    saveTrip(t) { data.trip = t; save(); },
  };
}

async function cloudStore(onChange) {
  const fb = await import('./vendor/firebase.js');
  const app = fb.initializeApp(firebaseConfig);
  const auth = fb.getAuth(app);
  const db = fb.initializeFirestore(app, {
    localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() }),
  });
  if (firebaseConfig.emulator) { // local testing only
    fb.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    fb.connectFirestoreEmulator(db, '127.0.0.1', 8080);
    window.__fb = { ...fb, auth };
  }
  const tripRef = fb.doc(db, 'trips', 'kashmir');
  const itemsRef = fb.collection(tripRef, 'items');
  let stops = [];
  const fail = (e) => onChange({
    error: e.code === 'permission-denied'
      ? 'This Google account isn’t on the trip. Tap the sync button to sign out and use the other one, or add this email to the Firestore rules.'
      : `Couldn’t save or load: ${e.message}`,
  });
  // Writes apply on this phone at once and reach the server when there is signal,
  // so they are never awaited.
  const api = {
    put: (id, v) => { fb.setDoc(fb.doc(itemsRef, id), v).catch(fail); },
    remove: (id) => { fb.deleteDoc(fb.doc(itemsRef, id)).catch(fail); },
    saveTrip: (t) => { fb.setDoc(tripRef, t).catch(fail); },
    signIn: () => fb.signInWithPopup(auth, new fb.GoogleAuthProvider()),
    signOut: () => fb.signOut(auth),
  };
  // Entries made before sync was switched on move into the shared trip once.
  function moveLocalIn(remoteTripExists) {
    const old = readLocal();
    if (!old.trip && !Object.keys(old.items).length) return;
    for (const [id, v] of Object.entries(old.items)) api.put(id, v);
    if (old.trip && !remoteTripExists) api.saveTrip(old.trip);
    try {
      localStorage.setItem(KEY + '-moved', JSON.stringify(old));
      localStorage.removeItem(KEY);
    } catch { /* storage blocked: nothing to move */ }
  }
  fb.onAuthStateChanged(auth, (u) => {
    stops.forEach((s) => s());
    stops = [];
    if (!u) return onChange({ user: null, trip: defaults, items: [], error: '' });
    onChange({ user: { name: (u.displayName || u.email || '').split(/[ @]/)[0], email: u.email }, error: '' });
    let moved = false;
    stops = [
      fb.onSnapshot(tripRef, { includeMetadataChanges: true }, (s) => {
        onChange({ trip: s.exists() ? { ...defaults, ...s.data() } : defaults });
        if (!moved && !s.metadata.fromCache) { moved = true; moveLocalIn(s.exists()); }
      }, fail),
      fb.onSnapshot(itemsRef, { includeMetadataChanges: true }, (s) => onChange({
        items: s.docs.map((d) => ({ ...d.data(), id: d.id })),
        waiting: s.metadata.hasPendingWrites || s.metadata.fromCache,
      }), fail),
    ];
  });
  return api;
}

export const openStore = async (onChange) => (synced ? cloudStore(onChange) : localStore(onChange));
