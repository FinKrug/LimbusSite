/// <reference types="node" />
// Node-only test: reads the fixture screenshots (Finley's, 2026-11-15, cropped to the cards and halved) from disk.
import { describe, expect, it } from 'vitest'
import atlasMeta from '../data/identity_art.json'
import { gameData } from './data'
import {
  confidenceOf, confidenceWithSinner, findCardGrid, frameTier, tierFits, identitiesFound, readIdentityAtlas, readIdentityScreenshot, type IdentityAtlasMeta,
} from './idscreenshot'
import icons from '../data/sinner_icons.json'
import { iconRefs, type SinnerIcons } from './sinnericon'
import { readPng } from './__fixtures__/readpng'

const fixture = (name: string) => readPng(new URL(`./__fixtures__/${name}`, import.meta.url))
const refs = readIdentityAtlas(readPng(new URL('../data/identity_art.png', import.meta.url)), atlasMeta as IdentityAtlasMeta)

/** Sinners > Identities with Obtained ticked; the first 12 are the current team ("SELECTED", dimmed). */
const SELECTED = [
  'heishou-pack-wu-branch-adept-yi-sang', 'dawn-office-fixer-faust', 't-corp-class-3-collection-staff-don-quixote',
  'district-20-yurodivy-ryoshu', 'the-thumb-east-capo-iiii-meursault', 'district-20-yurodivy-hong-lu',
  'the-house-of-spiders-the-thumb-apprentice-heathcliff', 'zwei-assoc-west-section-3-ishmael',
  'the-house-of-spiders-the-thumb-nursefather-rodion', 'dawn-office-fixer-sinclair', 't-corp-class-3-vdcu-staff-outis',
  'dawn-office-rep-gregor', 'heishou-pack-wei-branch-don-quixote', 'heishou-pack-you-branch-adept-heathcliff',
  'heishou-pack-you-branch-sinclair', 'the-lord-of-hongyuan-hong-lu', 'family-hierarch-candidate-ishmael',
  'heishou-pack-mao-branch-adept-faust', 'heishou-pack-si-branch-rodion', 'heishou-pack-si-branch-gregor',
  'heishou-pack-mao-branch-ryoshu', 'heishou-pack-mao-branch-outis', 'cinq-assoc-west-section-3-meursault',
  'the-house-of-spiders-the-ring-apprentice-faust',
]
/** Scrolled down: low-level and new identities (base art), the top row hidden under the top bar. */
const SCROLLED = [
  's-corp-ch-unokkun-hong-lu', 'the-middle-big-brother-heathcliff', 'the-middle-little-brother-meursault',
  'multicrack-office-fixer-heathcliff', 'lcb-sinner-don-quixote', 'lcb-sinner-heathcliff', 'shi-assoc-south-section-5-ishmael',
  'wedge-office-fixer-don-quixote', 'wedge-office-fixer-sinclair', 'wedge-office-rep-outis',
  'haute-couture-le-noir-3f-public-address-room-hong-lu', 'haute-couture-the-crimson-god-of-le-rouge-sinclair',
  'haute-couture-le-noir-brand-manager-don-quixote', 'haute-couture-alteration-shop-rodion',
  'haute-couture-le-noir-footwear-hall-ryoshu', 'lcd-osir-team-ishmael', 'the-house-of-spiders-the-middle-nursefather-outis',
  'lobotomy-e-g-o-lamp-gregor',
]

describe('identity screenshot import', () => {
  it('has base art for every identity and Uptie III art for all but the base ones', () => {
    const ids = new Set(gameData.identities.map((i) => i.id))
    const base = new Set(refs.filter((r) => r.variant === 'base').map((r) => r.id))
    expect([...ids].filter((id) => !base.has(id))).toEqual([])
    expect(refs.every((r) => ids.has(r.id))).toBe(true)
  })

  it('finds the card grid even with the SELECTED banners across the team', () => {
    const grid = findCardGrid(fixture('identities-selected.png'))!
    expect(grid.lefts).toHaveLength(6)
    expect(grid.width).toBeGreaterThan(110)
    expect(grid.width).toBeLessThan(125)
    // rows are about a card height plus a small gutter apart
    expect(grid.pitch / grid.height).toBeGreaterThan(1.0)
    expect(grid.pitch / grid.height).toBeLessThan(1.1)
  })

  it('reads every card of the team screen, in order, including dimmed selected ones', () => {
    const matches = readIdentityScreenshot(fixture('identities-selected.png'), refs)
    expect(matches.map((m) => m.candidates[0].id)).toEqual(SELECTED)
    expect(matches.filter((m) => m.confidence === 'sure').length).toBeGreaterThanOrEqual(22)
    expect(identitiesFound(matches).sort()).toEqual([...SELECTED].sort())
  })

  it('reads base-art and brand-new identities and skips the row under the top bar', () => {
    const matches = readIdentityScreenshot(fixture('identities-scrolled.png'), refs)
    const kept = matches.filter((m) => m.confidence !== 'unsure')
    expect(kept.map((m) => m.candidates[0].id)).toEqual(SCROLLED)
    expect(kept.every((m) => m.confidence === 'sure')).toBe(true)
  })

  // The team screen (Teams › Identities), from Finley's screenshots of 2026-12-02 at 1600 px wide
  // (256 colours to keep the fixtures small): a sidebar on the left, a bar across the top that
  // cards scroll under, red and gold frames, dimmed SELECTED base cards.
  it('team screen: dimmed SELECTED base cards and gold cards', () => {
    const matches = readIdentityScreenshot(fixture('team-selected.png'), refs)
    const sinners = ['yi-sang', 'faust', 'don-quixote', 'ryoshu', 'meursault', 'hong-lu', 'heathcliff', 'ishmael', 'rodion', 'sinclair', 'outis', 'gregor']
    expect(matches.map((m) => m.candidates[0].id)).toEqual([
      ...sinners.map((s) => `lcb-sinner-${s}`),
      'dawn-office-fixer-faust', 'dawn-office-rep-gregor', 'the-house-of-spiders-the-thumb-apprentice-heathcliff',
      'the-house-of-spiders-the-thumb-nursefather-rodion', 'the-house-of-spiders-the-ring-apprentice-faust',
      'the-house-of-spiders-the-ring-nursefather-hong-lu', 'lce-e-g-o-aedd-gregor', 'heishou-pack-wei-branch-don-quixote',
      'heishou-pack-you-branch-adept-heathcliff', 'heishou-pack-wu-branch-adept-yi-sang', 'heishou-pack-you-branch-sinclair',
      'the-lord-of-hongyuan-hong-lu',
    ])
    expect(matches.every((m) => m.confidence === 'sure' && m.via === 'art')).toBe(true)
  })

  it('team screen: a row under the top bar is left to its name, a row cut off below is never "sure"', () => {
    const matches = readIdentityScreenshot(fixture('team-scrolled.png'), refs)
    const top = matches.slice(0, 6), whole = matches.slice(6, 24), bottom = matches.slice(24)
    expect(top.every((m) => m.nameShows && m.via === 'partial' && !m.candidates.length)).toBe(true)
    expect(whole.map((m) => m.candidates[0].id)).toEqual([
      't-corp-class-3-vdcu-staff-outis', 'lobotomy-e-g-o-in-the-name-of-love-and-hate-don-quixote',
      'lobotomy-e-g-o-the-sword-sharpened-with-tears-rodion', 'the-thumb-east-capo-iiii-meursault', 'family-hierarch-candidate-ishmael',
      'heishou-pack-mao-branch-adept-faust', 'heishou-pack-si-branch-rodion', 'heishou-pack-si-branch-gregor',
      'heishou-pack-mao-branch-ryoshu', 'heishou-pack-mao-branch-outis', 'cinq-assoc-west-section-3-meursault',
      'zwei-assoc-west-section-3-ishmael', 't-corp-class-3-collection-staff-don-quixote', 'district-20-yurodivy-hong-lu',
      'dawn-office-fixer-sinclair', 'lobotomy-e-g-o-faint-aroma-solitude-ryoshu', 'jeong-s-office-rep-ishmael',
      'the-thumb-east-soldato-ii-sinclair',
    ])
    expect(whole.every((m) => m.confidence === 'sure')).toBe(true)
    // Only the top fifth of the last row shows: kept for review, never picked on its own.
    expect(bottom).toHaveLength(6)
    expect(bottom.every((m) => m.via === 'partial' && m.confidence === 'unsure')).toBe(true)
  })

  it('team screen: red frames, a short last row (no empty slots reported), names under the top bar', () => {
    const matches = readIdentityScreenshot(fixture('team-cut-top.png'), refs)
    expect(matches).toHaveLength(20)
    expect(matches.slice(0, 6).every((m) => m.nameShows)).toBe(true)
    expect(identitiesFound(matches)).toEqual([
      'the-one-who-grips-faust', 'n-corp-gro-hammer-meursault', 'n-corp-mittelhammer-rodion', 'seven-assoc-south-section-6-yi-sang',
      'w-corp-l2-cleanup-agent-faust', 'lobotomy-corp-remnant-faust', 'seven-assoc-south-section-6-ryoshu',
      'w-corp-l2-cleanup-agent-meursault', 'tingtang-gang-gangleader-hong-lu', 'shi-assoc-south-section-5-heathcliff',
      'lccb-assistant-manager-rodion', 'zwei-assoc-south-section-6-sinclair', 'los-mariachis-jefe-sinclair', 'g-corp-head-manager-outis',
    ])
  })

  it("team screen: the sinner's icon names whose card it is, so a card cut off below can still be guessed", () => {
    const reader = { refs: iconRefs(icons as SinnerIcons), sinnerOf: new Map(gameData.identities.map((i) => [i.id, i.sinner as string])) }
    const plain = readIdentityScreenshot(fixture('team-scrolled.png'), refs)
    const matches = readIdentityScreenshot(fixture('team-scrolled.png'), refs, reader)
    // Whole cards: the same answers, and the icon agrees with each.
    expect(matches.slice(6, 24).map((m) => [m.candidates[0].id, m.confidence])).toEqual(plain.slice(6, 24).map((m) => [m.candidates[0].id, m.confidence]))
    expect(matches.slice(6, 24).every((m) => m.sinner === reader.sinnerOf.get(m.candidates[0].id))).toBe(true)
    // The last row (only its top shows): whose each card is, from the icons; guesses only among their identities, never "sure".
    const bottom = matches.slice(24)
    expect(bottom.map((m) => m.sinner)).toEqual(['Ryōshū', 'Outis', 'Heathcliff', 'Faust', 'Heathcliff', 'Yi Sang'])
    expect(bottom.every((m) => m.confidence !== 'sure' && m.candidates.every((c) => reader.sinnerOf.get(c.id) === m.sinner))).toBe(true)
    // The row under the top bar: no icon to read.
    expect(matches.slice(0, 6).every((m) => !m.sinner)).toBe(true)
  })

  it("the frame's colour tells 2-star (red) from 3-star (gold), and is never wrong", () => {
    const rarityOf = new Map(gameData.identities.flatMap((i) => (i.rarity == null ? [] : [[i.id, i.rarity] as const])))
    const counts = { red: 0, gold: 0, none: 0 }
    for (const name of ['team-selected.png', 'team-scrolled.png', 'team-cut-top.png', 'identities-selected.png', 'identities-scrolled.png']) {
      const img = fixture(name)
      for (const m of readIdentityScreenshot(img, refs)) {
        if (m.confidence !== 'sure') continue
        const tier = frameTier(img, m.box.x, m.box.w, m.frame.y, m.frame.h, m.seen)
        counts[tier ?? 'none']++
        expect(tierFits(tier, rarityOf.get(m.candidates[0].id))).toBe(true)
      }
    }
    expect(counts.red).toBeGreaterThan(10)
    expect(counts.gold).toBeGreaterThan(50)
    // The card under the cursor glows orange; the art still wins (Shi Assoc. is 2-star).
    const reader = { refs: iconRefs(icons as SinnerIcons), sinnerOf: new Map(gameData.identities.map((i) => [i.id, i.sinner as string])), rarityOf }
    expect(identitiesFound(readIdentityScreenshot(fixture('team-cut-top.png'), refs, reader))).toContain('shi-assoc-south-section-5-heathcliff')
  })

  it('knowing the sinner, part of a card can be enough', () => {
    expect(confidenceWithSinner([{ score: 0.93 }, { score: 0.6 }], 0.3)).toBe('sure')
    expect(confidenceWithSinner([{ score: 0.82 }, { score: 0.7 }], 0.15)).toBe('check')
    expect(confidenceWithSinner([{ score: 0.75 }, { score: 0.5 }], 0.3)).toBe('unsure')
    expect(confidenceWithSinner([{ score: 0.95 }, { score: 0.5 }], 0.05)).toBe('unsure')
  })

  it('team screen cropped to the cards: a column of red frames between gold ones is still found', () => {
    // Finley's screenshot of 2026-12-03 (256 colours): the fifth column (N Corp. Mittelhammer,
    // Seven Assoc. South Section 6 Ryōshū, LCCB Assistant Manager) used to be skipped.
    const matches = readIdentityScreenshot(fixture('team-no-bar.png'), refs)
    expect(matches.every((m) => m.confidence === 'sure')).toBe(true)
    expect(identitiesFound(matches)).toEqual([
      'r-b-chef-de-cuisine-ryoshu', 'seven-assoc-south-section-6-director-outis', 'the-one-who-grips-faust', 'n-corp-gro-hammer-meursault',
      'n-corp-mittelhammer-rodion', 'lcb-sinner-yi-sang', 'seven-assoc-south-section-6-yi-sang', 'lcb-sinner-faust',
      'w-corp-l2-cleanup-agent-faust', 'lobotomy-corp-remnant-faust', 'seven-assoc-south-section-6-ryoshu', 'w-corp-l2-cleanup-agent-meursault',
      'tingtang-gang-gangleader-hong-lu', 'shi-assoc-south-section-5-heathcliff', 'lcb-sinner-ishmael', 'lcb-sinner-rodion',
      'lccb-assistant-manager-rodion', 'lcb-sinner-sinclair', 'zwei-assoc-south-section-6-sinclair', 'los-mariachis-jefe-sinclair',
      'g-corp-head-manager-outis',
    ])
  })

  it('part of a card is never sure, and only "check" with most of it showing', () => {
    const c = [{ score: 0.95 }, { score: 0.6 }]
    expect(confidenceOf(c, 1)).toBe('sure')
    expect(confidenceOf(c, 0.8)).toBe('check')
    expect(confidenceOf(c, 0.5)).toBe('unsure')
    expect(confidenceOf([{ score: 0.82 }, { score: 0.64 }], 0.8)).toBe('unsure')
  })

  it('finds nothing in a picture without cards', () => {
    const blank = { data: new Uint8Array(400 * 300 * 3).fill(20), width: 400, height: 300, channels: 3 as const }
    expect(readIdentityScreenshot(blank, refs)).toEqual([])
  })
})
