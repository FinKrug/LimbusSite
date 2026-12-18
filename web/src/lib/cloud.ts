// The cloud copy of your saved data: Google sign-in (Firebase Auth) and one
// Firestore document per account, users/{uid}. Firebase is loaded only when it's
// needed (you press Sign in, or you signed in before), so the site stays light
// for everyone else. lib/sync.ts decides what to send and when.
import type { Snapshot } from './transfer'
import { PREFIX } from './storage'
import { sandboxId } from './sandboxstart'

/**
 * Our own domain (Cloudflare Workers; www redirects here). There, sign-in goes through the site
 * itself: worker/index.js passes /__/auth/* through to Firebase, so the sign-in popup is
 * same-site and works in browsers that block third-party storage (Firefox, Safari).
 */
export const OWN_DOMAINS = ['gesellschaftmd.com']

/** Where the sign-in popup runs: our own domain when on it, else the Firebase project's. */
export function authDomainFor(hostname: string | null, fallback: string | undefined): string | undefined {
  return hostname && OWN_DOMAINS.includes(hostname) ? hostname : fallback
}

/** The web app's Firebase settings (web/.env: VITE_FIREBASE_*). These are public by design. */
const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: authDomainFor(typeof location === 'undefined' ? null : location.hostname,
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined),
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
}

export type CloudUnavailable = 'not-set-up' | 'file' | 'snapshot'

/** Why cloud sync can't work on this copy of the site, or null if it can. */
export function cloudUnavailable(): CloudUnavailable | null {
  if (typeof location !== 'undefined' && location.protocol === 'file:') return 'file'
  if (cloudConfigMissing()) return 'not-set-up'
  // A tab showing a player's feedback snapshot (lib/sandbox.ts): never sync it to an account.
  return sandboxId ? 'snapshot' : null
}

/** No Firebase settings in this build (web/.env). */
export function cloudConfigMissing(): boolean {
  return !(config.apiKey && config.projectId && config.authDomain)
}

export interface CloudUser {
  uid: string
  name: string | null
  email: string | null
}

export interface CloudCopy {
  data: Snapshot
  /** ms since epoch; 0 if unknown */
  updatedAt: number
  /** Which computer saved it last ("Windows · Chrome"). */
  device: string | null
  deviceId: string | null
}

/** Firestore field names can't hold every character, and dots read as paths: "presets.active.v1" -> "presets_active_v1". */
export function encodeKey(key: string): string {
  return key.slice(PREFIX.length).replace(/_/g, '__').replace(/\./g, '_')
}
export function decodeKey(field: string): string {
  return PREFIX + field.replace(/__|_/g, (m) => (m === '__' ? '_' : '.'))
}

type Firebase = Awaited<ReturnType<typeof load>>
let loading: Promise<Firebase> | null = null

/**
 * App Check: proves requests come from this site, so the feedback collection, which anyone
 * can write to, can't be spammed from a script. Needs a reCAPTCHA v3 site key in
 * VITE_FIREBASE_APPCHECK_KEY (Firebase console > App Check); without one it's simply off.
 */
const appCheckKey = import.meta.env.VITE_FIREBASE_APPCHECK_KEY as string | undefined

async function load() {
  const [{ initializeApp }, auth, store] = await Promise.all([
    import('firebase/app'), import('firebase/auth'), import('firebase/firestore'),
  ])
  const app = initializeApp(config as Required<typeof config>)
  if (appCheckKey && !import.meta.env.VITE_FIREBASE_EMULATOR) {
    const check = await import('firebase/app-check')
    check.initializeAppCheck(app, { provider: new check.ReCaptchaV3Provider(appCheckKey), isTokenAutoRefreshEnabled: true })
  }
  const authObj = auth.getAuth(app)
  const db = store.getFirestore(app)
  // Local testing against the Firebase emulators (`firebase emulators:start`, VITE_FIREBASE_EMULATOR=1).
  if (import.meta.env.VITE_FIREBASE_EMULATOR) {
    auth.connectAuthEmulator(authObj, 'http://127.0.0.1:9099', { disableWarnings: true })
    store.connectFirestoreEmulator(db, '127.0.0.1', 8080)
  }
  return { auth, store, authObj, db }
}

function firebase(): Promise<Firebase> {
  loading ??= load().catch((e) => { loading = null; throw e })
  return loading
}

const toUser = (u: { uid: string; displayName: string | null; email: string | null }): CloudUser =>
  ({ uid: u.uid, name: u.displayName, email: u.email })

/** Calls back with the signed-in user (or null) now and whenever it changes. */
export async function watchUser(cb: (u: CloudUser | null) => void): Promise<() => void> {
  const fb = await firebase()
  return fb.auth.onAuthStateChanged(fb.authObj, (u) => cb(u ? toUser(u) : null))
}

function googleProvider(fb: Firebase) {
  const provider = new fb.auth.GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  return provider
}

/**
 * Sign in with Google in a popup. A blocked popup throws auth/popup-blocked, so the
 * player sees why and can allow pop-ups or use signInOnGooglePage.
 */
export async function signIn(): Promise<void> {
  const fb = await firebase()
  try {
    await fb.auth.signInWithPopup(fb.authObj, googleProvider(fb))
  } catch (e) {
    // Popups can't work here at all (some in-app browsers): go to Google's page and come back.
    if ((e as { code?: string }).code === 'auth/operation-not-supported-in-this-environment') {
      await fb.auth.signInWithRedirect(fb.authObj, googleProvider(fb))
      return
    }
    throw e
  }
}

/** Sign in on Google's own page instead of a popup; the site reloads signed in. */
export async function signInOnGooglePage(): Promise<void> {
  const fb = await firebase()
  await fb.auth.signInWithRedirect(fb.authObj, googleProvider(fb))
}

/** After coming back from Google's page: the error, if that sign-in failed (else null). */
export async function redirectError(): Promise<unknown> {
  const fb = await firebase()
  try {
    await fb.auth.getRedirectResult(fb.authObj)
    return null
  } catch (e) {
    return e
  }
}

export async function signOut(): Promise<void> {
  const fb = await firebase()
  await fb.auth.signOut(fb.authObj)
}

function fromDoc(d: Record<string, unknown> | undefined): CloudCopy | null {
  if (!d) return null
  const data: Snapshot = {}
  for (const [field, v] of Object.entries((d.data ?? {}) as Record<string, unknown>)) {
    if (typeof v === 'string') data[decodeKey(field)] = v
  }
  const ts = d.updatedAt as { toMillis?: () => number } | null | undefined
  return {
    data,
    updatedAt: typeof ts?.toMillis === 'function' ? ts.toMillis() : 0,
    device: typeof d.device === 'string' ? d.device : null,
    deviceId: typeof d.deviceId === 'string' ? d.deviceId : null,
  }
}

export async function readCloud(uid: string): Promise<CloudCopy | null> {
  const fb = await firebase()
  const snap = await fb.store.getDoc(fb.store.doc(fb.db, 'users', uid))
  return snap.exists() ? fromDoc(snap.data()) : null
}

/**
 * Calls back with the cloud copy whenever it changes on the server (another
 * computer saved). This computer's own saves are skipped.
 */
export async function watchCloud(uid: string, cb: (c: CloudCopy | null) => void, onError: (e: unknown) => void): Promise<() => void> {
  const fb = await firebase()
  return fb.store.onSnapshot(fb.store.doc(fb.db, 'users', uid), (snap) => {
    if (snap.metadata.hasPendingWrites) return
    cb(snap.exists() ? fromDoc(snap.data()) : null)
  }, onError)
}

/**
 * Save these keys to the cloud copy (null removes one). `replace` writes the whole
 * copy instead, dropping keys that aren't in `changes`.
 */
export async function writeCloud(uid: string, changes: Record<string, string | null>, who: { device: string; deviceId: string }, replace = false): Promise<void> {
  const fb = await firebase()
  const data: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(changes)) {
    if (v !== null) data[encodeKey(k)] = v
    else if (!replace) data[encodeKey(k)] = fb.store.deleteField()
  }
  const body = { data, updatedAt: fb.store.serverTimestamp(), device: who.device, deviceId: who.deviceId, app: 1 }
  const ref = fb.store.doc(fb.db, 'users', uid)
  if (replace) await fb.store.setDoc(ref, body)
  else await fb.store.setDoc(ref, body, { merge: true })
}

// ---------- feedback ----------

/**
 * Who can read feedback and open its snapshots: the site's owner, by Firebase user id
 * (Firebase console > Authentication > Users > User UID), so no email address is in the code.
 * Keep in step with isAdmin() in firestore.rules, which is what actually enforces it.
 */
export const ADMIN_UIDS = ['1SPvc54cK1V7QAD96AtDCJhXNx03']

export function isAdminUser(user: { uid: string } | null | undefined): boolean {
  return !!user && ADMIN_UIDS.includes(user.uid)
}

/** What a player sends (lib/feedback.ts builds it); createdAt and status are added here. */
export interface FeedbackDoc {
  uid: string | null
  type: string
  message: string
  screen: string
  giftId: string | null
  context: string | null
  appVersion: string
  dataVersion: string
  snapshot: string | null
}

export interface FeedbackItem extends FeedbackDoc {
  id: string
  createdAt: number
  status: 'new' | 'reviewed' | 'fixed'
}

/** The signed-in user right now (waits for Firebase to know), or null. */
export async function currentUser(): Promise<CloudUser | null> {
  const fb = await firebase()
  await fb.authObj.authStateReady()
  return fb.authObj.currentUser ? toUser(fb.authObj.currentUser) : null
}

/** Store a report in the feedback collection. Works signed out (firestore.rules: create-only). */
export async function addFeedback(doc: Omit<FeedbackDoc, 'uid'>): Promise<string> {
  const fb = await firebase()
  await fb.authObj.authStateReady()
  const uid = fb.authObj.currentUser?.uid ?? null
  const ref = await fb.store.addDoc(fb.store.collection(fb.db, 'feedback'), {
    ...doc, uid, createdAt: fb.store.serverTimestamp(), status: 'new',
  })
  return ref.id
}

function toFeedback(id: string, d: Record<string, unknown>): FeedbackItem {
  const ts = d.createdAt as { toMillis?: () => number } | undefined
  const str = (v: unknown) => (typeof v === 'string' ? v : null)
  return {
    id,
    uid: str(d.uid),
    type: str(d.type) ?? 'idea',
    message: str(d.message) ?? '',
    screen: str(d.screen) ?? '',
    giftId: str(d.giftId),
    context: str(d.context),
    appVersion: str(d.appVersion) ?? '',
    dataVersion: str(d.dataVersion) ?? '',
    snapshot: str(d.snapshot),
    createdAt: ts?.toMillis?.() ?? 0,
    status: d.status === 'reviewed' || d.status === 'fixed' ? d.status : 'new',
  }
}

/** The newest reports first (admin only). */
export async function listFeedback(max = 200): Promise<FeedbackItem[]> {
  const fb = await firebase()
  await fb.authObj.authStateReady()
  const q = fb.store.query(fb.store.collection(fb.db, 'feedback'), fb.store.orderBy('createdAt', 'desc'), fb.store.limit(max))
  const snap = await fb.store.getDocs(q)
  return snap.docs.map((d) => toFeedback(d.id, d.data()))
}

/** One report (admin only), or null if it doesn't exist. */
export async function readFeedback(id: string): Promise<FeedbackItem | null> {
  const fb = await firebase()
  await fb.authObj.authStateReady()
  const snap = await fb.store.getDoc(fb.store.doc(fb.db, 'feedback', id))
  return snap.exists() ? toFeedback(snap.id, snap.data()) : null
}

export async function setFeedbackStatus(id: string, status: FeedbackItem['status']): Promise<void> {
  const fb = await firebase()
  await fb.store.updateDoc(fb.store.doc(fb.db, 'feedback', id), { status })
}

/** "Windows · Chrome" — shown as where the cloud copy was last saved from. */
export function deviceLabel(ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''): string {
  const os = /Windows/.test(ua) ? 'Windows' : /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android'
    : /Mac OS X/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : 'Unknown'
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'browser'
  return `${os} · ${browser}`
}
