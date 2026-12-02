import { describe, expect, it } from 'vitest'
import {
  COOLDOWN_MS, FEEDBACK_TYPES, LIMITS, buildReport, cooldownLeft, draftProblem, markSent, snapshotData, snapshotText,
  type FeedbackDraft,
} from './feedback'
import { fillStore, screenTab } from './sandbox'
import { MemoryStorage } from './sandboxstart'
import { parseBackup } from './transfer'

const draft = (over: Partial<FeedbackDraft> = {}): FeedbackDraft => ({ type: 'bad_pick', message: 'Said Take but it does nothing for Rupture.', attach: true, ...over })
const versions = { app: '2026-12-02T10:00Z', data: '2026-12-02T07:00:00Z' }

function storeWith(entries: Record<string, string>) {
  const s = new MemoryStorage()
  for (const [k, v] of Object.entries(entries)) s.setItem(k, v)
  return s
}

describe('feedback reports (t15)', () => {
  it('the four kinds the rules allow', () => {
    expect(FEEDBACK_TYPES.map((t) => t.id)).toEqual(['bad_pick', 'wrong_data', 'idea', 'bug'])
  })

  it('needs a message, within the limit', () => {
    expect(draftProblem(draft({ message: '   ' }))).toMatch(/Write a few words/)
    expect(draftProblem(draft({ message: 'x'.repeat(LIMITS.message + 1) }))).toMatch(/limit/)
    expect(draftProblem(draft())).toBeNull()
  })

  it('builds a report the rules accept: trimmed, clipped, snapshot only when attached', () => {
    const target = { screen: 'gifts (shop)', giftId: 'lunar-memory', context: 'Ranked #3 of 40, Take it' }
    const r = buildReport(draft({ message: '  hi  ' }), target, versions, '{"app":"GesellschaftMD"}')
    expect(r).toEqual({
      type: 'bad_pick', message: 'hi', screen: 'gifts (shop)', giftId: 'lunar-memory', context: 'Ranked #3 of 40, Take it',
      appVersion: versions.app, dataVersion: versions.data, snapshot: '{"app":"GesellschaftMD"}',
    })
    expect(buildReport(draft({ attach: false }), target, versions, 'x').snapshot).toBeNull()
    const long = buildReport(draft(), { screen: 's'.repeat(200), context: 'c'.repeat(500) }, versions, null)
    expect(long.screen).toHaveLength(LIMITS.screen)
    expect(long.context).toHaveLength(LIMITS.context)
    expect(long.giftId).toBeNull()
  })

  it('one report per 30 s from the same browser', () => {
    const s = new MemoryStorage()
    expect(cooldownLeft(s, 1000)).toBe(0)
    markSent(s, 1000)
    expect(cooldownLeft(s, 1000 + 10_000)).toBe(COOLDOWN_MS - 10_000)
    expect(cooldownLeft(s, 1000 + COOLDOWN_MS)).toBe(0)
    // Not part of the saved data that syncs or goes in backups.
    expect(s.key(0)!.startsWith('limbussite.')).toBe(false)
  })
})

describe('run snapshots (t16)', () => {
  const saved = {
    'limbussite.team.v1': '{"Yi Sang":"lcb-sinner-yi-sang"}',
    'limbussite.owned.v1': '["lunar-memory"]',
    'limbussite.run.v1': '{"difficulty":"hard","floors":10,"floor":3,"pack":null}',
    'limbussite.tab.v1': '"gifts"',
    'limbussite.sync.uid': '"abc"',
    'other.app.key': 'x',
  }

  it('is the saved data as a backup file: no tab, no sign-in details, nothing from other sites', () => {
    const text = snapshotText(storeWith(saved), 5)!
    const b = parseBackup(text)
    if ('error' in b) throw new Error(b.error)
    expect(Object.keys(b.data).sort()).toEqual(['limbussite.owned.v1', 'limbussite.run.v1', 'limbussite.team.v1'])
    expect(b.savedAt).toBe(5)
    expect(snapshotData(text)['limbussite.owned.v1']).toBe('["lunar-memory"]')
    expect(snapshotData(null)).toEqual({})
    expect(snapshotData('not json')).toEqual({})
  })

  it('too big to send: none (the report goes without it)', () => {
    expect(snapshotText(storeWith({ 'limbussite.notes.v1': JSON.stringify('x'.repeat(LIMITS.snapshot)) }))).toBeNull()
  })

  it('opens in a test tab on the screen it was sent from, without the welcome or setup screens', () => {
    const tab = new MemoryStorage()
    fillStore(tab, { 'limbussite.owned.v1': '["lunar-memory"]' }, 'gifts (shop)')
    expect(tab.getItem('limbussite.owned.v1')).toBe('["lunar-memory"]')
    expect(tab.getItem('limbussite.tab.v1')).toBe('"gifts"')
    expect(tab.getItem('limbussite.welcomed.v1')).toBe('true')
    expect(tab.getItem('limbussite.setup.v1')).toBe('"done"')
    expect(screenTab('rank-gifts (rankings)')).toBe('rank-gifts')
    expect(screenTab('<script>')).toBeNull()
  })
})
