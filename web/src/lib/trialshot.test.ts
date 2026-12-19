/// <reference types="node" />
// The boss reward screen (lib/trialshot.ts), with the real text reader (tesseract.js in node, the
// English data from node_modules) on Finley's screenshot (2026-12-18, 1920 x 1080, 4 cards).
import { describe, expect, it, afterAll } from 'vitest'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { createWorker, PSM } from 'tesseract.js'
import { gameData } from './data'
import { parseTrial } from './trials'
import { fixEffect, readTrialScreen, trialFamily, trialForEffect, type ReadLines } from './trialshot'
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

// Finley's floor 5 and floor 9 screens (2026-12-19): title lines that start with the card's frame bars
// ("| | | Imitative Generator"), a name on two lines (Microprecision Time Accelerator), "Pius Coin
// Power", and effect panels that cut off their last number ("Max HP +40%, Damage Dealt").
const LATER = [
  { file: 'boss-trials-floor5.png', floor: 5, cards: [
    ['Imitative Generator', 'Body Up V', 2], ['Entangled Fate', 'Growth V', 2],
    ['Oscillating Bracelet', 'Brutality II', 2], ['Smokes and Wires', 'Keen V', 2]] },
  { file: 'boss-trials-floor9.png', floor: 9, cards: [
    ['Melted Eyeball', 'Resilient IX', 2], ['Microprecision Time Accelerator', 'Body Up IX', 2],
    ['Green Spirit', 'Brutality VI', 1], ['Charge-type Gloves', 'Base Power Up VI', 2]] },
  // Floor 10: the panel cuts off Damage Dealt and Boss Max HP; the names read "Growth xn", "Body up xu".
  { file: 'boss-trials-floor10.png', floor: 10, cards: [
    ['Endorphin Kit', 'Growth XII', 2], ['Pink Petals', 'Clash Power Up VII', 1],
    ['Bell of Truth', 'Keen XII', 2], ['Reverberation', 'Body Up XII', 1]] },
] as const

describe('boss reward screen, later floors (Finley, 2026-12-19)', () => {
  for (const s of LATER) {
    it(`reads every gift, trial and Enemy Level Up on floor ${s.floor}`, async () => {
      const cards = await readTrialScreen(readPng(new URL(`./__fixtures__/${s.file}`, import.meta.url)), gameData.gifts, read, { floor: s.floor })
      expect(cards.map((c) => [c.gift?.name ?? null, c.trial, c.level])).toEqual(s.cards.map((c) => [...c]))
    }, 120_000)
  }

  it('takes the trial whose numbers match when the panel cuts off the last one', () => {
    expect(trialForEffect('Offense Level +3, Defense Level +9, Max HP +40%, Damage Dealt')?.name).toBe('Resilient IX')
    // Brutality II and III read the same: the floor tells them apart.
    expect(trialForEffect('Plus Coin Power +1, Minus Coin Power -1, Damage Dealt +5%', { floor: 6 })?.name).toBe('Brutality III')
    expect(fixEffect('Pius Coin Power +1, Minus')).toBe('Plus Coin Power +1, Minus')
    // Floor 10+: two parts cut off; the family from the name (its numeral misread) settles it.
    expect(trialForEffect('Clash Power +1, Offense Level +3, Defense Level +3, Max HP +72.5%,', { nameText: '& Growth xn', floor: 10 })?.name).toBe('Growth XII')
    expect(trialFamily('S# Body up xu')).toBe('Body Up')
  })
})

