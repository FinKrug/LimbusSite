// Checks firestore.rules for the feedback collection against the Firebase emulator.
// In the repo root: firebase emulators:start --only auth,firestore --project demo-limbussite
// then in web/: node scripts/check-rules.mjs   (every line should say PASS)
import { createRequire } from 'module'
import { readFileSync } from 'fs'
const req = createRequire(import.meta.url)
// The owner's user id, read from isAdmin() in firestore.rules so the two can't drift apart.
const OWNER_UID = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8').match(/request\.auth\.uid in \['([^']+)'/)[1]
const { initializeApp, deleteApp } = req('firebase/app')
const A = req('firebase/auth')
const F = req('firebase/firestore')
const results = []
async function as(name, who, fn) {
  const app = initializeApp({ apiKey: 'fake', projectId: 'demo-limbussite', appId: '1:1:web:1', authDomain: 'x' }, name)
  const auth = A.getAuth(app); A.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  const db = F.getFirestore(app); F.connectFirestoreEmulator(db, '127.0.0.1', 8080)
  if (who?.uid) {
    // The emulator's admin API makes an account with an exact user id (Google sign-in picks its own).
    await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-limbussite/accounts', {
      method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ localId: who.uid, email: who.email, password: 'emulator-only', emailVerified: true }),
    })
    await A.signInWithEmailAndPassword(auth, who.email, 'emulator-only')
  } else if (who) await A.signInWithCredential(auth, A.GoogleAuthProvider.credential(JSON.stringify({ sub: who.sub, email: who.email, email_verified: true })))
  await fn(db, auth)
  await deleteApp(app)
}
async function expect(label, want, p) {
  try { await p; results.push([label, want === 'ok' ? 'PASS' : 'FAIL (allowed)']) }
  catch (e) { results.push([label, want === 'denied' && e.code === 'permission-denied' ? 'PASS' : `FAIL (${e.code})`]) }
}
const base = () => ({ uid: null, type: 'idea', message: 'hello', screen: 'gifts (shop)', giftId: null, context: null, appVersion: 'x', dataVersion: 'y', snapshot: null, createdAt: F.serverTimestamp(), status: 'new' })
let id
await as('anon', null, async (db) => {
  const col = F.collection(db, 'feedback')
  await expect('signed out: valid report', 'ok', F.addDoc(col, base()).then((r) => { id = r.id }))
  await expect('signed out: with a 250k snapshot', 'ok', F.addDoc(col, { ...base(), snapshot: 'x'.repeat(250000) }))
  await expect('signed out: unknown type', 'denied', F.addDoc(col, { ...base(), type: 'spam' }))
  await expect('signed out: empty message', 'denied', F.addDoc(col, { ...base(), message: '' }))
  await expect('signed out: 1001-char message', 'denied', F.addDoc(col, { ...base(), message: 'x'.repeat(1001) }))
  await expect('signed out: pretends to be a user', 'denied', F.addDoc(col, { ...base(), uid: 'someone' }))
  await expect('signed out: own timestamp', 'denied', F.addDoc(col, { ...base(), createdAt: new Date() }))
  await expect('signed out: status fixed', 'denied', F.addDoc(col, { ...base(), status: 'fixed' }))
  await expect('signed out: extra field', 'denied', F.addDoc(col, { ...base(), email: 'a@b.c' }))
  await expect('signed out: snapshot over 300k', 'denied', F.addDoc(col, { ...base(), snapshot: 'x'.repeat(300001) }))
  await expect('signed out: read reports', 'denied', F.getDocs(col))
  await expect('signed out: read one report', 'denied', F.getDoc(F.doc(db, 'feedback', id)))
})
await as('player', { sub: 'player1', email: 'player@example.com' }, async (db, auth) => {
  const col = F.collection(db, 'feedback')
  await expect('signed in: report with own uid', 'ok', F.addDoc(col, { ...base(), uid: auth.currentUser.uid }))
  await expect('signed in: report with someone else\'s uid', 'denied', F.addDoc(col, { ...base(), uid: 'other' }))
  await expect('signed in player: read reports', 'denied', F.getDocs(col))
  await expect('signed in player: mark fixed', 'denied', F.updateDoc(F.doc(db, 'feedback', id), { status: 'fixed' }))
})
await as('owner', { uid: OWNER_UID, email: 'owner@example.com' }, async (db) => {
  const col = F.collection(db, 'feedback')
  await expect('owner: read reports', 'ok', F.getDocs(F.query(col, F.orderBy('createdAt', 'desc'))))
  await expect('owner: mark reviewed', 'ok', F.updateDoc(F.doc(db, 'feedback', id), { status: 'reviewed' }))
  await expect('owner: bad status', 'denied', F.updateDoc(F.doc(db, 'feedback', id), { status: 'deleted' }))
  await expect('owner: edit the message', 'denied', F.updateDoc(F.doc(db, 'feedback', id), { message: 'changed' }))
})
for (const [l, r] of results) console.log(r.padEnd(22), l)
process.exit(results.every(([, r]) => r === 'PASS') ? 0 : 1)
