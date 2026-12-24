import { firebaseConfig } from './config.js';
import { splitBudget } from './money.js';

const KEY = 'trips-v2', OLD_KEY = 'kashmir-trip', SEEN = 'trips-seen';
export const synced = Boolean(firebaseConfig.apiKey);

// States marked as visited by hand sit beside the trips, under an id no trip uses.
export const VISITS = '_visits';

const kashmir = { name: 'Kashmir', start: '2027-01-07', end: '2027-01-15', budget: 150000, cats: splitBudget(150000), states: ['JK'] };
// Trips saved before the app had several trips carry no name.
const fill = (id, t) => {
  const trip = { ...(id === 'kashmir' ? kashmir : { name: 'Trip', cats: splitBudget(t?.budget || 0), states: [] }), buffer: 0, ...t };
  // Firestore returns map keys sorted, so the chosen order is stored beside them.
  const order = (t?.order || Object.keys(splitBudget(0))).filter((c) => c in trip.cats);
  trip.cats = Object.fromEntries([...new Set([...order, ...Object.keys(trip.cats)])].map((c) => [c, trip.cats[c]]));
  return trip;
};

const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const parse = (k) => { try { return JSON.parse(get(k)); } catch { return null; } };

function readLocal() {
  const now = parse(KEY);
  if (now) return now;
  const old = parse(OLD_KEY);
  return old ? { trips: { kashmir: fill('kashmir', old.trip) }, items: { kashmir: old.items || {} } } : null;
}
const list = (items) => Object.entries(items || {}).map(([id, v]) => ({ ...v, id }));

function localStore(onChange) {
  const data = readLocal() || { trips: { kashmir }, items: {} };
  const push = () => onChange({
    user: { name: '' }, trips: Object.fromEntries(Object.entries(data.trips).map(([t, v]) => [t, fill(t, v)])),
    itemsBy: Object.fromEntries([...Object.keys(data.trips), VISITS].map((t) => [t, list(data.items[t])])),
  });
  const save = () => {
    if (!set(KEY, JSON.stringify(data))) onChange({ error: 'This browser is blocking storage, so entries will be lost when you close the page.' });
    push();
  };
  push();
  return {
    put(t, id, v) { (data.items[t] ||= {})[id] = v; save(); },
    remove(t, id) { delete data.items[t]?.[id]; save(); },
    saveTrip(t, v) { data.trips[t] = v; save(); },
    removeTrip(t) { delete data.trips[t]; delete data.items[t]; save(); },
  };
}

async function cloudStore(onChange) {
  const fb = await import('./vendor/firebase.js');
  const app = fb.initializeApp(firebaseConfig);
  const auth = fb.getAuth(app);
  const db = fb.initializeFirestore(app, {
    localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() }),
  });
  const tripsRef = fb.collection(db, 'trips');
  const tripRef = (t) => fb.doc(db, 'trips', t);
  const itemRef = (t, id) => fb.doc(db, 'trips', t, 'items', id);
  const opts = { includeMetadataChanges: true };

  let stops = {}, itemsBy = {}, pending = {};
  const stopAll = () => { Object.values(stops).forEach((s) => s()); stops = {}; itemsBy = {}; pending = {}; };
  const mark = (k, s) => { pending[k] = s.metadata.hasPendingWrites || s.metadata.fromCache; return Object.values(pending).some(Boolean); };
  const fail = (e) => onChange({
    error: e.code === 'permission-denied'
      ? 'This Google account isn’t allowed in. Tap the sync button to sign out and use the other one, or check the Firestore rules.'
      : `Couldn’t save or load: ${e.message}`,
  });
  // Writes apply on this phone at once and reach the server when there is signal,
  // so they are never awaited.
  const api = {
    put: (t, id, v) => { fb.setDoc(itemRef(t, id), v).catch(fail); },
    remove: (t, id) => { fb.deleteDoc(itemRef(t, id)).catch(fail); },
    saveTrip: (t, v) => { fb.setDoc(tripRef(t), v).catch(fail); },
    removeTrip(t) {
      for (const i of itemsBy[t] || []) api.remove(t, i.id);
      fb.deleteDoc(tripRef(t)).catch(fail);
    },
    signIn: () => fb.signInWithPopup(auth, new fb.GoogleAuthProvider()),
    signOut: () => fb.signOut(auth),
  };

  // Every trip's entries are watched, so all of them open without signal.
  function watchItems(ids) {
    for (const t of ids) {
      stops[t] ||= fb.onSnapshot(fb.collection(db, 'trips', t, 'items'), opts, (s) => {
        itemsBy = { ...itemsBy, [t]: s.docs.map((d) => ({ ...d.data(), id: d.id })) };
        onChange({ itemsBy, waiting: mark(t, s) });
      }, fail);
    }
    for (const t of Object.keys(stops)) {
      if (t === '/trips' || ids.includes(t)) continue;
      stops[t](); delete stops[t]; delete pending[t];
      const { [t]: _, ...rest } = itemsBy; itemsBy = rest;
    }
  }
  // Runs once the server's list of trips is known.
  function firstSync(remote) {
    const old = readLocal();
    if (old) {
      for (const [t, v] of Object.entries(old.trips)) {
        if (!remote.includes(t)) api.saveTrip(t, v);
      }
      for (const [t, items] of Object.entries(old.items)) {
        if (t !== VISITS && !old.trips[t]) continue;
        for (const [id, item] of Object.entries(items)) api.put(t, id, item);
      }
      if (set('trips-moved', JSON.stringify(old))) { localStorage.removeItem(KEY); localStorage.removeItem(OLD_KEY); }
    } else if (!remote.length && !get(SEEN)) api.saveTrip('kashmir', kashmir);
    set(SEEN, '1');
  }
  // Rules from the one-trip version only open trips/kashmir. Keep that trip working.
  function onlyKashmir() {
    stops['/trips'] = fb.onSnapshot(tripRef('kashmir'), opts, (s) => {
      onChange({ trips: { kashmir: fill('kashmir', s.data()) }, limited: true, waiting: mark('/trips', s) });
      watchItems(['kashmir']);
    }, fail);
  }

  fb.onAuthStateChanged(auth, (u) => {
    stopAll();
    if (!u) return onChange({ user: null, trips: null, itemsBy: {}, error: '', limited: false });
    onChange({ user: { name: (u.displayName || u.email || '').split(/[ @]/)[0], email: u.email }, error: '' });
    let first = true;
    stops['/trips'] = fb.onSnapshot(tripsRef, opts, (s) => {
      const ids = s.docs.map((d) => d.id);
      const waiting = mark('/trips', s);
      // An empty saved copy means "not loaded yet", not "no trips".
      if (ids.length || !s.metadata.fromCache) onChange({ trips: Object.fromEntries(s.docs.map((d) => [d.id, fill(d.id, d.data())])), waiting });
      watchItems([...ids, VISITS]);
      if (first && !s.metadata.fromCache) { first = false; firstSync(ids); }
    }, (e) => (e.code === 'permission-denied' ? onlyKashmir() : fail(e)));
  });
  return api;
}

export const openStore = async (onChange) => (synced ? cloudStore(onChange) : localStore(onChange));
