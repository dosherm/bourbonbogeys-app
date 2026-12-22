// Sign-in, reading a trip and saving it. The only file that talks to Firebase.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js';
import {
  collection, deleteField, doc, getDoc, getDocs, getFirestore, query, runTransaction, where,
} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';
import { deleteObject, getDownloadURL, getStorage, ref, uploadBytes } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-storage.js';
import { fingerprint } from './tripPage.js?v=1';

// The Firebase web key is public by design; access is controlled by firestore.rules.
// Named, so signing in or out here leaves the web app and draft board on this
// browser signed in as they were.
const app = initializeApp({
  apiKey: 'AIzaSyCkj6gYcGJmZrDELoFV8o7OW3_5YSmY2z0',
  authDomain: 'golf-tournament-app-e2390.firebaseapp.com',
  projectId: 'golf-tournament-app-e2390',
  storageBucket: 'golf-tournament-app-e2390.firebasestorage.app',
}, 'manage');
const auth = getAuth(app);
const db = getFirestore(app);
const files = getStorage(app);
files.maxUploadRetryTime = 30000; // give up and say so, rather than hang for ten minutes

// The super admin, who runs every trip. Trip admins run the trips in tripAdmins/{uid}.
// Both only decide what this page shows; firestore.rules and storage.rules check.
const ADMIN_UID = 'GknZy04hB2V8xQdnMmKqy2x24Qu2';

/** The trips an account runs: 'all', or a list of ids ([] for none) */
async function tripsOf(user) {
  if (user.uid === ADMIN_UID) return 'all';
  return (await getDoc(doc(db, 'tripAdmins', user.uid))).data()?.trips || [];
}

/** cb(null) signed out, or cb({ email, trips }), or cb({ email, error }) if their trips couldn't be read */
export const watchUser = cb => onAuthStateChanged(auth, async u => {
  if (!u) return cb(null);
  let user;
  try { user = { email: u.email, trips: await tripsOf(u) }; } catch (error) { user = { email: u.email, error }; }
  if (auth.currentUser?.uid === u.uid) cb(user); // still them after the wait
});
export const signIn = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const leave = () => signOut(auth);

const rows = snap => snap.docs.map(d => ({ ...d.data(), id: d.id }));

/** The trips an account runs (watchUser's `trips`), newest first */
export async function listTrips(trips) {
  const start = t => String(t.startDate || t.date || '');
  const found = trips === 'all' ? rows(await getDocs(collection(db, 'tournaments')))
    : (await Promise.all(trips.map(id => getDoc(doc(db, 'tournaments', id))))).filter(s => s.exists()).map(s => ({ ...s.data(), id: s.id }));
  return found
    .map(t => ({ id: t.id, name: t.name || t.tournamentName || t.id, start: start(t).slice(0, 10) }))
    .sort((a, b) => b.start.localeCompare(a.start) || a.name.localeCompare(b.name));
}

/** Everything the page draws from */
export async function loadTrip(id) {
  const [snap, rounds, games] = await Promise.all([
    getDoc(doc(db, 'tournaments', id)),
    getDocs(collection(db, 'tournaments', id, 'rounds')),
    getDocs(query(collection(db, 'games'), where('tournamentId', '==', id))),
  ]);
  if (!snap.exists()) throw new Error('That trip no longer exists.');
  const trip = { ...snap.data(), id };
  const players = (await Promise.all((trip.players || []).map(p => getDoc(doc(db, 'players', p)))))
    .filter(p => p.exists()).map(p => ({ ...p.data(), id: p.id }));
  return { trip, rounds: rows(rounds), games: rows(games), players };
}

/**
 * Save the two editable parts. Refuses (code 'changed') if either was saved somewhere
 * else, such as the app's Trip Info screen, since `opened` was read.
 */
export async function saveTrip(id, { tripInfo, tripPage }, opened) {
  await runTransaction(db, async t => {
    const ref = doc(db, 'tournaments', id);
    const now = (await t.get(ref)).data();
    if (!now) throw new Error('That trip no longer exists.');
    if (fingerprint(now.tripInfo) !== fingerprint(opened.tripInfo) || fingerprint(now.tripPage) !== fingerprint(opened.tripPage)) {
      throw Object.assign(new Error('Changed somewhere else'), { code: 'changed' });
    }
    t.update(ref, {
      tripInfo: tripInfo ?? deleteField(),
      tripPage: tripPage ?? deleteField(),
      updatedAt: new Date().toISOString(),
    });
  });
}

/** Upload a picture for a trip's page. Every upload gets a new name. Returns its web address. */
export async function uploadPicture(tripId, name, blob) {
  const ending = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[blob.type];
  const file = ref(files, `tripPages/${tripId}/${name}-${crypto.randomUUID()}.${ending}`);
  await uploadBytes(file, blob, { contentType: blob.type, cacheControl: 'public, max-age=31536000, immutable' });
  return getDownloadURL(file);
}

/** Delete a picture that this trip uploaded. Any other address is left alone. */
export async function deletePicture(tripId, url) {
  if (!String(url).startsWith('https://firebasestorage.googleapis.com/')) return;
  const file = ref(files, url);
  if (file.bucket === files.app.options.storageBucket && file.fullPath.startsWith(`tripPages/${tripId}/`)) await deleteObject(file);
}
