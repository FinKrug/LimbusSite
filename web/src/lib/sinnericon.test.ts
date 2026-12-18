/// <reference types="node" />
// The sinner icon on identity cards (lib/sinnericon.ts).
import { describe, expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import atlasMeta from '../data/identity_art.json'
import icons from '../data/sinner_icons.json'
import { gameData } from './data'
import { readIdentityAtlas, readIdentityScreenshot, type IdentityAtlasMeta } from './idscreenshot'
import { ICON, iconRefs, readSinnerIcon, sampleIcon, type SinnerIcons } from './sinnericon'
import { readPng } from './__fixtures__/readpng'

const sinnerOf = new Map(gameData.identities.map((i) => [i.id, i.sinner as string]))
const loadRefs = () => readIdentityAtlas(readPng(new URL('../data/identity_art.png', import.meta.url)), atlasMeta as IdentityAtlasMeta)
const fixture = (name: string) => readPng(new URL(`./__fixtures__/${name}`, import.meta.url))

describe('sinner icons', () => {
  // MAKE_SINNER_ICONS="a.png b.png ..." npx vitest run src/lib/sinnericon.test.ts: averages the icon
  // of every card whose art is a sure match, per sinner, into src/data/sinner_icons.json.
  it.runIf(!!process.env.MAKE_SINNER_ICONS)('makes the references', () => {
    const refs = loadRefs()
    const sums = new Map<string, { s: Float64Array; n: number }>()
    for (const file of process.env.MAKE_SINNER_ICONS!.split(/\s+/).filter(Boolean)) {
      const img = readPng(file)
      for (const m of readIdentityScreenshot(img, refs)) {
        if (m.confidence !== 'sure' || m.via !== 'art') continue
        const f = sampleIcon(img, m.box.x, m.box.w, m.frame.y)
        const sinner = sinnerOf.get(m.candidates[0].id)
        if (!f || !sinner) continue
        const e = sums.get(sinner) ?? { s: new Float64Array(f.length), n: 0 }
        f.forEach((x, k) => { e.s[k] += x })
        e.n++
        sums.set(sinner, e)
      }
    }
    const sinners = Object.fromEntries([...sums].sort().map(([k, { s, n }]) => [k, [...s].map((x) => Math.round(x / n))]))
    const out: SinnerIcons = { icon: ICON, sinners }
    writeFileSync(new URL('../data/sinner_icons.json', import.meta.url), JSON.stringify(out) + '\n')
    expect(Object.keys(sinners)).toHaveLength(12)
  })

  it('the references match the reader', () => {
    expect((icons as SinnerIcons).icon).toEqual(ICON)
    expect(Object.keys(icons.sinners)).toHaveLength(12)
  })

  it('reads whose card it is from the icon, on both screens', () => {
    const refs = loadRefs(), irefs = iconRefs(icons as SinnerIcons)
    let n = 0, unsure = 0
    for (const name of ['team-selected.png', 'team-scrolled.png', 'team-cut-top.png', 'identities-selected.png', 'identities-scrolled.png']) {
      const img = fixture(name)
      for (const m of readIdentityScreenshot(img, refs)) {
        if (m.confidence !== 'sure') continue
        const r = readSinnerIcon(img, m.box.x, m.box.w, m.frame.y, m.seen, irefs)
        if (!r) continue
        // Never wrong; not sure of a few (Outis's icon is the faintest).
        if (r.sure) { expect(r.sinner).toBe(sinnerOf.get(m.candidates[0].id)); n++ } else unsure++
      }
    }
    expect(n).toBeGreaterThan(80)
    expect(unsure).toBeLessThanOrEqual(2)
  })
})
