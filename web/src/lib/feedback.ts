// Community feedback (PRO150 req 5, t15/t16): any player, signed in or not, can send a report
// from any screen. It goes to the Firestore `feedback` collection (firestore.rules: anyone can
// create one, nobody but the site's owner can read them) with a snapshot of the player's run,
// so the owner can open the site exactly as they saw it (lib/sandbox.ts).
import { makeBackup, takeSnapshot, type KeyValueStore, type Snapshot } from './transfer'

export type FeedbackType = 'bad_pick' | 'wrong_data' | 'idea' | 'bug'

export const FEEDBACK_TYPES: { id: FeedbackType; label: string; hint: string }[] = [
  { id: 'bad_pick', label: 'Bad gift pick', hint: 'A recommendation that was wrong for your team or run.' },
  { id: 'wrong_data', label: 'Wrong game data', hint: 'A gift, pack, identity or event that doesn\'t match the game.' },
  { id: 'idea', label: 'Idea', hint: 'Something you\'d like the site to do.' },
  { id: 'bug', label: 'Something broke', hint: 'An error, a button that does nothing, a screen that looks wrong.' },
]

/** Limits, kept in step with validFeedback() in firestore.rules. */
export const LIMITS = { message: 1000, screen: 80, giftId: 120, context: 300, version: 60, snapshot: 300_000 }
/** One report per this many ms from the same browser, so a stuck key or a script can't flood it. */
export const COOLDOWN_MS = 30_000

export interface FeedbackDraft {
  type: FeedbackType
  message: string
  /** Attach the run snapshot (on by default; the player can turn it off). */
  attach: boolean
}

/** Where the report was sent from and what it's about (filled in by the screen). */
export interface FeedbackTarget {
  /** Tab id and its name, e.g. "gifts · Shop › Buy". */
  screen: string
  giftId?: string | null
  /** e.g. "Shop › Buy: ranked #3, Take". */
  context?: string | null
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s)

/** Why the draft can't be sent yet, or null. */
export function draftProblem(d: FeedbackDraft): string | null {
  const text = d.message.trim()
  if (!text) return 'Write a few words about what happened.'
  if (text.length > LIMITS.message) return `That's ${text.length} characters; the limit is ${LIMITS.message}.`
  return null
}

/**
 * The snapshot sent with a report: the same data as a backup file (team, lineups, run, gifts,
 * owned identities and E.G.O, settings), as backup-file JSON so it loads like one. Nothing
 * that identifies the player beyond what they chose to type; sign-in details aren't included.
 * Returns null when it's too big to send (the report goes without it).
 */
export function snapshotText(store: KeyValueStore, now = Date.now()): string | null {
  const text = JSON.stringify(makeBackup(takeSnapshot(store), now))
  return text.length <= LIMITS.snapshot ? text : null
}

export interface Versions {
  /** When this copy of the site was built. */
  app: string
  /** When the game data was scraped from the wiki (data/meta.json). */
  data: string
}

/** The document to store (without uid / createdAt / status, which cloud.addFeedback adds). */
export function buildReport(d: FeedbackDraft, target: FeedbackTarget, versions: Versions, snapshot: string | null) {
  return {
    type: d.type,
    message: clip(d.message.trim(), LIMITS.message),
    screen: clip(target.screen, LIMITS.screen),
    giftId: target.giftId ? clip(target.giftId, LIMITS.giftId) : null,
    context: target.context ? clip(target.context, LIMITS.context) : null,
    appVersion: clip(versions.app, LIMITS.version),
    dataVersion: clip(versions.data, LIMITS.version),
    snapshot: d.attach ? snapshot : null,
  }
}

// Outside the limbussite. prefix on purpose: it's not part of your saved data, synced or backed up.
const LAST_SENT = 'gesellschaftmd.feedbackSentAt'

/** ms until another report can be sent from this browser (0 = now). */
export function cooldownLeft(store: Pick<Storage, 'getItem'>, now = Date.now()): number {
  const raw = store.getItem(LAST_SENT)
  const last = raw === null ? NaN : Number(raw)
  return Number.isFinite(last) ? Math.max(0, Math.min(COOLDOWN_MS, last + COOLDOWN_MS - now)) : 0
}

export function markSent(store: Pick<Storage, 'setItem'>, now = Date.now()): void {
  store.setItem(LAST_SENT, String(now))
}

/** For the "What's attached" list: the snapshot's data, or {} when there's none. */
export function snapshotData(text: string | null): Snapshot {
  if (!text) return {}
  try {
    const data = (JSON.parse(text) as { data?: Snapshot }).data
    return data && typeof data === 'object' ? data : {}
  } catch {
    return {}
  }
}
