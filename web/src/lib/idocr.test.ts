/// <reference types="node" />
// Reading identity names (lib/idocr.ts). The last test runs the real text reader (tesseract.js,
// in node, with the English data from node_modules) on Finley's team-screen screenshots.
import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { createWorker, PSM } from 'tesseract.js'
import atlasMeta from '../data/identity_art.json'
import { gameData } from './data'
import { cleanOcr, fitDistance, matchTitle, normalise, readNames, settleShared, titleIndex, withName } from './idocr'
import { readIdentityAtlas, readIdentityScreenshot, type CardMatch, type IdentityAtlasMeta } from './idscreenshot'
import { readPng } from './__fixtures__/readpng'
import { writePng } from './__fixtures__/writepng'

const index = titleIndex(gameData.identities)
const card = (over: Partial<CardMatch> = {}): CardMatch => ({
  box: { x: 0, y: 0, w: 100, h: 154 }, seen: [0, 154], candidates: [], confidence: 'unsure', via: 'partial', nameShows: true,
  frame: { y: 0, h: 145 }, ...over,
})

describe('identity names', () => {
  it('normalises text and drops the level line', () => {
    expect(normalise('N Corp. Großhammer')).toBe('ncorpgrosshammer')
    expect(normalise('Ryōshū')).toBe('ryoshu')
    expect(normalise(cleanOcr('Lv 65\nHeishou Pack -\nWu Branch'))).toBe('heishoupackwubranch')
  })

  it('fits a title inside text with stray marks around it', () => {
    expect(fitDistance('lordofhongyuan', 'xxthelordofhongyuanyy')).toBe(0)
    expect(fitDistance('lceegoaedd', 'lceegdonredd')).toBeLessThanOrEqual(3)
  })

  it('finds titles despite misread letters, and lists every sinner who has a shared title', () => {
    expect(matchTitle('The Lord\naf Hongyuan', index)[0]).toMatchObject({ title: 'The Lord of Hongyuan', ids: ['the-lord-of-hongyuan-hong-lu'] })
    expect(matchTitle('Seven fissoc.\nSouth Section\n6 Director', index)[0].title).toBe('Seven Assoc. South Section 6 Director')
    expect(matchTitle('Rosespanner\nWorkshop\nFixer', index)[0].ids.sort()).toEqual(['rosespanner-workshop-fixer-gregor', 'rosespanner-workshop-fixer-meursault'])
    expect(matchTitle('xq', index)).toEqual([])
  })

  it('a unique title read clearly is sure; a shared one is left for you to pick', () => {
    const lord = withName(card(), 'The Lord\nof Hongyuan', index)
    expect(lord).toMatchObject({ via: 'name', confidence: 'sure' })
    expect(lord.candidates[0].id).toBe('the-lord-of-hongyuan-hong-lu')
    const shared = withName(card(), 'N Corp.\nMittelhammer', index)
    expect(shared.confidence).toBe('unsure')
    expect(shared.candidates.slice(0, 2).map((c) => c.id).sort()).toEqual(['n-corp-mittelhammer-don-quixote', 'n-corp-mittelhammer-rodion'])
    // Nothing readable: the card stays as it was.
    expect(withName(card(), '', index)).toMatchObject({ via: 'partial', candidates: [] })
  })

  it("a shared title is settled by the sinner's icon when it shows", () => {
    const sinnerOf = new Map(gameData.identities.map((i) => [i.id, i.sinner as string]))
    const named = withName(card({ sinner: 'Rodion' }), 'N Corp.\nMittelhammer', index, sinnerOf)
    expect(named.confidence).toBe('sure')
    expect(named.candidates.every((c) => sinnerOf.get(c.id) === 'Rodion')).toBe(true)
    expect(named.candidates[0].id).toBe('n-corp-mittelhammer-rodion')
  })

  it('a misread name still offers the titles it nearly read', () => {
    // Only "Edgar Family" came out: the heir reads closest, but the butler is offered too.
    const m = withName(card(), 'Edgar Family', index)
    expect(m.candidates.map((c) => c.id)).toEqual(expect.arrayContaining(['edgar-family-heir-gregor', 'edgar-family-butler-ishmael']))
    expect(m.confidence).not.toBe('sure')
  })

  it("the frame's colour rules out the other rarity", () => {
    const rarityOf = new Map(gameData.identities.flatMap((i) => (i.rarity == null ? [] : [[i.id, i.rarity] as const])))
    // A red frame: 2-star, so the butler (2) and not the heir (3).
    const red = withName(card({ tier: 'red' }), 'Edgar Family', index, undefined, rarityOf)
    expect(red.candidates[0].id).toBe('edgar-family-butler-ishmael')
    expect(red.candidates.every((c) => rarityOf.get(c.id)! <= 2)).toBe(true)
    const gold = withName(card({ tier: 'gold' }), 'Edgar Family', index, undefined, rarityOf)
    expect(gold.candidates.some((c) => c.id === 'edgar-family-butler-ishmael')).toBe(false)
  })

  it('a shared title is settled by the other cards in the screenshot', () => {
    const rodion = card({ via: 'art', confidence: 'sure', candidates: [{ id: 'n-corp-mittelhammer-rodion', score: 0.95 }] })
    const named = withName(card(), 'N Corp.\nMittelhammer', index)
    const settled = settleShared([named, rodion])[0]
    expect(settled.confidence).toBe('sure')
    expect(settled.candidates[0].id).toBe('n-corp-mittelhammer-don-quixote')
    // Two cards, two sinners: both are owned, whichever is which.
    const a = withName(card(), 'Rosespanner\nWorkshop\nFixer', index), b = withName(card(), 'Rosespanner\nWorkshop\nFixer', index)
    const [x, y] = settleShared([a, b])
    expect([x.confidence, y.confidence]).toEqual(['sure', 'sure'])
    expect([x.candidates[0].id, y.candidates[0].id].sort()).toEqual(['rosespanner-workshop-fixer-gregor', 'rosespanner-workshop-fixer-meursault'])
  })

  it('reads the names of cards under the top bar on the team screen (real text reader)', async () => {
    const refs = readIdentityAtlas(readPng(new URL('../data/identity_art.png', import.meta.url)), atlasMeta as IdentityAtlasMeta)
    const langPath = createRequire(import.meta.url).resolve('@tesseract.js-data/eng/package.json').replace('package.json', '4.0.0_best_int')
    const worker = await createWorker('eng', 1, { langPath, gzip: true, cacheMethod: 'none' })
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK })
    const recognize = async (crop: Parameters<typeof writePng>[0]) => (await worker.recognize(writePng(crop))).data.text
    try {
      const read = async (name: string) => {
        const img = readPng(new URL(`./__fixtures__/${name}`, import.meta.url))
        return (await readNames(img, readIdentityScreenshot(img, refs), gameData.identities, recognize)).slice(0, 6)
      }
      const scrolled = await read('team-scrolled.png')
      expect(scrolled.every((m) => m.via === 'name')).toBe(true)
      expect(scrolled.map((m) => m.candidates[0].id)).toEqual([
        'lce-e-g-o-aedd-gregor', 'heishou-pack-wei-branch-don-quixote', 'heishou-pack-you-branch-adept-heathcliff',
        'heishou-pack-wu-branch-adept-yi-sang', 'heishou-pack-you-branch-sinclair', 'the-lord-of-hongyuan-hong-lu',
      ])
      const cut = await read('team-cut-top.png')
      expect(cut.map((m) => m.candidates[0].id)).toEqual([
        'lobotomy-e-g-o-sloshing-ishmael', expect.stringMatching(/^rosespanner-workshop-fixer-/), expect.stringMatching(/^rosespanner-workshop-fixer-/),
        'n-corp-mittelhammer-don-quixote', 'r-b-chef-de-cuisine-ryoshu', 'seven-assoc-south-section-6-director-outis',
      ])
      expect(new Set([cut[1].candidates[0].id, cut[2].candidates[0].id]).size).toBe(2)
      expect([...scrolled, ...cut].every((m) => m.confidence !== 'unsure')).toBe(true)
      // Two Rosespanner cards, two sinners with it: both owned, whichever is which.
      expect([cut[1].confidence, cut[2].confidence]).toEqual(['sure', 'sure'])
    } finally {
      await worker.terminate()
    }
  }, 120000)
})
