import { describe, expect, it } from 'vitest'
import { gameData } from './data'
import { DEFAULT_RUN, defaultFloors, makeContext } from './scoring'
import { TRIALS, beatsRefusing, judgeCards, parseTrial, refuseCost, trialHarm } from './trials'

const byId = (id: string) => gameData.identities.find((x) => x.id === id)!
const heishou = ['the-lord-of-hongyuan-hong-lu', 'heishou-pack-mao-branch-adept-faust', 'heishou-pack-mao-branch-ryoshu',
  'heishou-pack-mao-branch-outis', 'family-hierarch-candidate-ishmael', 'heishou-pack-si-branch-rodion',
  'heishou-pack-si-branch-gregor'].map(byId)
const ctx = makeContext(gameData, heishou, [], { run: { ...DEFAULT_RUN, difficulty: 'hard', floors: defaultFloors('hard'), floor: 2 } })
const trial = (name: string) => TRIALS.find((t) => t.name === name)!.effect
const harm = (name: string, level = 0) => trialHarm(parseTrial(trial(name)), level, ctx).harm

describe('Mounting Trials (Finley, 2026-12-18)', () => {
  it("reads the game's effect text, as on Finley's screenshot", () => {
    expect(parseTrial('Offense Level +1, Max HP +5%')).toMatchObject({ off: 1, hp: 5, def: 0 })
    expect(parseTrial('Offense Level +1, Defense Level +1, Max HP +2.5%')).toMatchObject({ off: 1, def: 1, hp: 2.5 })
    expect(parseTrial('Plus Coin Power +1, Minus Coin Power -1')).toMatchObject({ coinPlus: 1, coinMinus: -1 })
    // Longer names aren't read as shorter ones.
    expect(parseTrial('Defense Skill Final Power +1')).toMatchObject({ defSkill: 1, def: 0, final: 0 })
    expect(parseTrial('Max HP +40%, Boss Max HP +30%')).toMatchObject({ hp: 40, bossHp: 30 })
  })

  it("rates trials in the guide's order: Defense Level, Max HP, Offense Level, then clash power, worst Coin Power", () => {
    const order = ['Defense Level Up', 'Growth II', 'Offense Level Up II', 'Clash Power Boost', 'Final Power Boost', 'Base Power Boost']
    for (let k = 1; k < order.length; k++) expect(harm(order[k]), order[k]).toBeGreaterThan(harm(order[k - 1]))
    // Coin Power is the worst of the clash trials (Heishou clashes well, so they all weigh a bit less: the exception).
    expect(harm('Brutality')).toBeGreaterThan(harm('Base Power Boost'))
    // Anything that touches clashing outweighs even a big Max HP boost.
    expect(harm('Clash Power Boost')).toBeGreaterThan(harm('Growth IV'))
  })

  it("rates Growth IV at +2 milder than Keen IV or Body Up III at +1, and Base Power Spurt worst (Finley's boss screen, 2026-12-19)", () => {
    const order = [harm('Growth IV', 2), harm('Keen IV', 1), harm('Body Up III', 1), harm('Base Power Spurt', 2)]
    for (let k = 1; k < order.length; k++) expect(order[k]).toBeGreaterThan(order[k - 1])
  })

  it("lists every floor's trials, with Body Up V as on Finley's floor 5 screen (2026-12-19)", () => {
    expect(new Set(TRIALS.map((t) => t.id)).size).toBe(TRIALS.length)
    for (let f = 1; f <= 14; f++) expect(TRIALS.filter((t) => f >= t.floors[0] && f <= t.floors[1]).length, `floor ${f}`).toBeGreaterThanOrEqual(6)
    const five = TRIALS.filter((t) => t.floors[0] <= 5 && t.floors[1] >= 5).map((t) => t.name)
    expect(five).toEqual(expect.arrayContaining(['Body Up V', 'Growth V', 'Brutality II', 'Keen V']))
    expect(parseTrial(trial('Body Up V'))).toMatchObject({ off: 4, def: 2, hp: 5, dealt: 5 })
    // Each trial on its own floor: floor 6's are not offered on floor 5.
    expect(five).not.toContain('Keen VI')
  })

  it('counts Enemy Level Up as Offense and Defense Level', () => {
    expect(harm('Growth II', 2)).toBeGreaterThan(harm('Growth II', 1))
    expect(trialHarm(parseTrial(trial('Growth II')), 2, ctx).parts.some((p) => /Enemy Level Up/.test(p.text))).toBe(true)
  })

  it('puts a theme-pack gift with a mild trial ahead of a General gift any shop sells with a clash trial', () => {
    const exclusive = gameData.gifts.find((g) => g.id === 'strange-glyph-inscriptions')!
    const general = gameData.gifts.find((g) => g.pools.includes('main') && (!g.keyword || g.keyword === 'None') && (g.tier ?? 0) <= 3)!
    const [first, second] = judgeCards([
      { gift: general, effect: trial('Clash Power Boost'), level: 1 },
      { gift: exclusive, effect: trial('Growth II'), level: 2 },
    ], ctx)
    expect(first.card.gift.id).toBe(exclusive.id)
    expect(second.harm!.clashy).toBe(true)
    expect(second.why.join(' ')).toMatch(/General gift/)
  })

  it('compares each card with refusing, which gives a random trial from the offer instead (the game\'s warning)', () => {
    // Gifts that do nothing for Heishou, so it comes down to the trials.
    const junk = gameData.gifts.filter((g) => g.pools.includes('main') && (!g.keyword || g.keyword === 'None') && (g.tier ?? 0) === 1).slice(0, 3)
    const judged = judgeCards([
      { gift: junk[0], effect: trial('Defense Level Up'), level: 1 },
      { gift: junk[1], effect: trial('Growth II'), level: 1 },
      { gift: junk[2], effect: trial('Brutality'), level: 2 },
    ], ctx)
    const refuse = refuseCost(judged)!
    const mild = judged.find((j) => j.card.effect === trial('Defense Level Up'))!
    const harsh = judged.find((j) => j.card.effect === trial('Brutality'))!
    // The mildest trial beats a random one; the clash trial on a gift you don't need doesn't.
    expect(beatsRefusing(mild, refuse)).toBeGreaterThan(0)
    expect(beatsRefusing(harsh, refuse)).toBeLessThan(0)
    expect(refuseCost([{ ...mild, harm: null }])).toBeNull()
  })

  it('waits for the trial before counting harm', () => {
    const g = gameData.gifts.find((x) => x.id === 'strange-glyph-inscriptions')!
    expect(judgeCards([{ gift: g, effect: null, level: 1 }], ctx)[0].harm).toBeNull()
  })
})
