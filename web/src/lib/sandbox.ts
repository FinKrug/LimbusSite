// "Load this snapshot" (t16), part 2: fetch the report (only the site's owner may read it,
// firestore.rules) and fill this tab's in-memory storage (lib/sandboxstart.ts) with the
// player's saved data, opened on the screen they sent it from.
import * as cloud from './cloud'
import { PREFIX } from './storage'
import { parseBackup, type KeyValueStore, type Snapshot } from './transfer'

export interface SandboxInfo {
  id: string
  type: string
  message: string
  screen: string
  context: string | null
  giftId: string | null
  createdAt: number
  appVersion: string
  dataVersion: string
  signedIn: boolean
}

type Writable = KeyValueStore & Pick<Storage, 'setItem'>

/** The tab id a report's screen names ("gifts (shop)" → "gifts"). */
export function screenTab(screen: string): string | null {
  const tab = screen.trim().split(/\s/)[0]
  return tab && /^[a-z-]+$/.test(tab) ? tab : null
}

/** Put a snapshot's data into the store, opened where the player was, without the welcome or setup screens. */
export function fillStore(store: Writable, data: Snapshot, screen: string): void {
  for (const [k, v] of Object.entries(data)) store.setItem(k, v)
  store.setItem(`${PREFIX}welcomed.v1`, 'true')
  if (!(`${PREFIX}setup.v1` in data)) store.setItem(`${PREFIX}setup.v1`, '"done"')
  const tab = screenTab(screen)
  if (tab) store.setItem(`${PREFIX}tab.v1`, JSON.stringify(tab))
}

/** Load report `id` into this tab's storage. */
export async function loadSandbox(id: string, store: Writable = localStorage): Promise<SandboxInfo | { error: string }> {
  if (cloud.cloudConfigMissing()) return { error: 'Cloud sync isn\'t set up on this copy of the site, so reports can\'t be read here.' }
  try {
    const user = await cloud.currentUser()
    if (!user || !cloud.isAdminEmail(user.email)) {
      return { error: 'Only the site\'s owner can open feedback snapshots. Sign in as the owner in another tab, then reload this one.' }
    }
    const report = await cloud.readFeedback(id)
    if (!report) return { error: `There's no feedback report with the id ${id}.` }
    if (!report.snapshot) return { error: 'This report was sent without a snapshot (the player turned it off).' }
    const backup = parseBackup(report.snapshot)
    if ('error' in backup) return { error: `The snapshot couldn't be read: ${backup.error}` }
    fillStore(store, backup.data, report.screen)
    return {
      id, type: report.type, message: report.message, screen: report.screen, context: report.context, giftId: report.giftId,
      createdAt: report.createdAt, appVersion: report.appVersion, dataVersion: report.dataVersion, signedIn: !!report.uid,
    }
  } catch (e) {
    const code = (e as { code?: string }).code
    if (code === 'permission-denied') return { error: 'Only the site\'s owner can open feedback snapshots.' }
    return { error: `Couldn't load the report: ${(e as { message?: string }).message ?? String(e)}` }
  }
}
