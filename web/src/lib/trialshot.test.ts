/// <reference types="node" />
// The boss reward screen (lib/trialshot.ts), with the real text reader (tesseract.js in node, the
// English data from node_modules) on Finley's screenshot (2026-12-18, 1920 x 1080, 4 cards).
import { describe, expect, it, afterAll } from 'vitest'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { createWorker, PSM } from 'tesseract.js'
import { gameData } from './data'
import { parseTrial } from './trials'
import { readTrialScreen, type ReadLines } from './trialshot'
import { shrink } from './egoscreenshot'
import { readPng } from './__fixtures__/readpng'
import { writePng } from './__fixtures__/writepng'

const require = createRequire(import.meta.url)
const langPath = join(dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int')
const worker = createWorker('eng', 1, { langPath, gzip: true, cacheMethod: 'none' })
afterAll(async () => (await worker).terminate())
const read: ReadLines = async (crop, mode) => {
  const w = await worker
  await w.setParameters({ tessedit_pageseg_mode: mode === 'line' ? PSM.SINGLE_LINE : PSM.SPARSE_TEXT })
  const r = await w.recognize(writePng(crop), {}, { blocks: true })
  return (r.data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => ({ text: l.text, ...l.bbox }))))
}

const EXPECTED = [
  { gift: "Hellterfly's Dream", effect: { off: 1, hp: 5 }, level: 1 },
  { gift: 'Sharp Needle & Thread', effect: { hp: 10 }, level: 2 },
  { gift: 'Green Spirit', effect: { off: 2 }, level: 1 },
  { gift: 'Tango Marinade', effect: { off: 1, def: 1, hp: 2.5 }, level: 2 },
]
const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'")

describe('boss reward screen', () => {
  const shot = readPng(new URL('./__fixtures__/boss-trials.png', import.meta.url))
  for (const width of [1920, 1280]) {
    it(`reads all 4 gifts, their trials and Enemy Level Up (${width} px wide)`, async () => {
      const cards = await readTrialScreen(width === shot.width ? shot : shrink(shot, width), gameData.gifts, read)
      expect(cards.map((c) => norm(c.gift?.name ?? ''))).toEqual(EXPECTED.map((e) => norm(e.gift)))
      cards.forEach((c, k) => {
        expect(parseTrial(c.effect ?? '')).toMatchObject(EXPECTED[k].effect)
        expect(c.level).toBe(EXPECTED[k].level)
      })
      expect(cards.map((c) => c.trial)).toEqual(['Keen I', 'Growth II', 'Offense Level Up II', 'Body Up I'])
    }, 120_000)
  }
})
