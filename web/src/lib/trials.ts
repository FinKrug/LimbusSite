/**
 * Mounting Trials: on Hard, the boss reward is a choice of E.G.O gifts, each with a trial that
 * buffs enemies for the rest of the run (and raises their level by 1 or 2). You can take up to two
 * cards, but refusing doesn't skip the trials: "You will gain random Trials equal to the number of
 * your remaining choices" (the game's warning, Finley's screenshot, 2026-12-18; the wiki says they're
 * drawn from the offered ones). So a card is worth taking when it beats a random trial from the offer:
 * its gift's value plus how much milder its trial is than the offer's average (`beatsRefusing`).
 * (Finley, 2026-12-18.)
 *
 * "If you can't clash a skill, the only way you would win without dying would be being faster and
 * doing enough damage to stagger, so clash is typically the best thing to preserve for yourself with
 * exceptions." And: "if it is a gift that is general and you can find it anywhere, getting a
 * challenge for having it is probably not worth it."
 *
 * So each card is worth the gift's value for your team (less for a General gift any shop or reward
 * can give) minus the trial's harm. Harm per unit follows a community guide's order, least harmful
 * first: Defense Level, Max HP, Offense Level, Clash Power, Final Power, Base Power, Headstrong
 * (Damage Dealt / Taken), Coin Power. Anything that touches clashing (Clash, Final, Base, Coin
 * Power) weighs most, more so for a team that already struggles in clashes and less for one that
 * clashes well. For a Burn or Bleed team (fixed damage), enemy Defense Level matters less and Max
 * HP more. Enemy Level Up adds that much Offense and Defense Level.
 *
 * Trial effects: wiki, Mirror Dungeon › Mounting Trials (2026-12-18; floors 5–14 added 2026-12-19,
 * when Body Up V was missing). Every floor 1–14 is listed, each trial on the floor it's offered.
 * The wiki names floor 12's Defense-heavy trial "Keen XIV" a second time; it's Resilient XIV here
 * (screenshots match trials by effect, so the name doesn't matter there). Any trial not listed can
 * still be typed in as shown in the game.
 */
import { readTeam } from './adversity'
import { giftOfferValue } from './events'
import type { RunContext } from './scoring'
import type { Gift } from './types'

export interface Trial { id: string; name: string; effect: string; floors: [number, number] }

const T = (name: string, effect: string, floors: [number, number]): Trial =>
  ({ id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, effect, floors })

export const TRIALS: Trial[] = [
  T('Offense Level Up I', 'Offense Level +1', [1, 1]),
  T('Defense Level Up', 'Defense Level +2', [1, 1]),
  T('Resilient I', 'Defense Level +1, Max HP +2.5%', [1, 1]),
  T('Growth I', 'Max HP +5%', [1, 1]),
  T('Defense Skill Up', 'Defense Skill Final Power +1', [1, 1]),
  T('Take Less Damage', 'Damage Taken -5%', [1, 1]),
  T('Offense Level Up II', 'Offense Level +2', [2, 2]),
  T('Body Up I', 'Offense Level +1, Defense Level +1, Max HP +2.5%', [2, 2]),
  T('Keen I', 'Offense Level +1, Max HP +5%', [2, 2]),
  T('Resilient II', 'Defense Level +1, Max HP +7.5%', [2, 2]),
  T('Resilient III', 'Defense Level +2, Max HP +5%', [2, 2]),
  T('Growth II', 'Max HP +10%', [2, 2]),
  T('Headstrong I', 'Damage Taken -7.5%, Damage Dealt +7.5%', [2, 2]),
  T('Keen II', 'Offense Level +2, Max HP +7.5%', [3, 3]),
  T('Keen III', 'Offense Level +3, Max HP +5%', [3, 3]),
  T('Resilient IV', 'Defense Level +3, Max HP +7.5%', [3, 3]),
  T('Resilient V', 'Defense Level +4, Max HP +5%', [3, 3]),
  T('Growth III', 'Max HP +15%', [3, 3]),
  T('Clash Power Boost', 'Clash Power +1, Max HP +7.5%', [3, 3]),
  T('Final Power Boost', 'Final Power +1, Max HP +5%', [3, 3]),
  T('Base Power Boost', 'Base Power +1, Max HP +2.5%', [3, 3]),
  T('Keen IV', 'Offense Level +3, Max HP +15%', [4, 4]),
  T('Body Up II', 'Offense Level +2, Defense Level +3, Max HP +10%', [4, 4]),
  T('Body Up III', 'Offense Level +3, Defense Level +2, Max HP +10%', [4, 4]),
  T('Growth IV', 'Max HP +30%', [4, 4]),
  T('Clash Power Spurt', 'Clash Power +1, Max HP +15%', [4, 4]),
  T('Final Power Spurt', 'Final Power +1, Max HP +12.5%', [4, 4]),
  T('Base Power Spurt', 'Base Power +1, Max HP +10%', [4, 4]),
  T('Brutality', 'Plus Coin Power +1, Minus Coin Power -1', [4, 4]),
  T('Headstrong II', 'Damage Taken -25%, Damage Dealt +25%', [4, 4]),
  T('Keen V', 'Offense Level +4, Max HP +10%, Damage Dealt +5%', [5, 5]),
  T('Body Up IV', 'Offense Level +3, Defense Level +3, Max HP +7.5%, Damage Dealt +5%', [5, 5]),
  T('Body Up V', 'Offense Level +4, Defense Level +2, Max HP +5%, Damage Dealt +5%', [5, 5]),
  T('Growth V', 'Offense Level +1, Max HP +25%, Damage Dealt +5%', [5, 5]),
  T('Clash Power Up II', 'Clash Power +1, Offense Level +1, Max HP +10%, Damage Dealt +5%', [5, 5]),
  T('Final Power Up II', 'Final Power +1, Offense Level +1, Max HP +7.5%, Damage Dealt +5%', [5, 5]),
  T('Base Power Up II', 'Base Power +1, Offense Level +1, Max HP +5%, Damage Dealt +5%', [5, 5]),
  T('Brutality II', 'Plus Coin Power +1, Minus Coin Power -1, Damage Dealt +5%', [5, 5]),
  T('Keen VI', 'Offense Level +5, Max HP +10%, Damage Dealt +5%', [6, 6]),
  T('Resilient VI', 'Offense Level +2, Defense Level +6, Max HP +10%, Damage Dealt +5%', [6, 6]),
  T('Body Up VI', 'Offense Level +5, Defense Level +2, Max HP +5%, Damage Dealt +5%', [6, 6]),
  T('Growth VI', 'Offense Level +2, Max HP +25%, Damage Dealt +5%', [6, 6]),
  T('Clash Power Up III', 'Clash Power +1, Offense Level +2, Max HP +10%, Damage Dealt +5%', [6, 6]),
  T('Final Power Up III', 'Final Power +1, Offense Level +2, Max HP +7.5%, Damage Dealt +5%', [6, 6]),
  T('Base Power Up III', 'Base Power +1, Offense Level +2, Max HP +5%, Damage Dealt +5%', [6, 6]),
  T('Brutality III', 'Plus Coin Power +1, Minus Coin Power -1, Damage Dealt +5%', [6, 6]),
  T('Keen VII', 'Offense Level +5, Max HP +20%, Damage Dealt +7.5%', [7, 7]),
  T('Resilient VII', 'Offense Level +2, Defense Level +6, Max HP +20%, Damage Dealt +7.5%', [7, 7]),
  T('Body Up VII', 'Offense Level +5, Defense Level +2, Max HP +15%, Damage Dealt +7.5%', [7, 7]),
  T('Growth VII', 'Offense Level +2, Max HP +35%, Damage Dealt +7.5%', [7, 7]),
  T('Clash Power Up IV', 'Clash Power +1, Offense Level +2, Max HP +20%, Damage Dealt +7.5%', [7, 7]),
  T('Final Power Up IV', 'Final Power +1, Offense Level +2, Max HP +17.5%, Damage Dealt +7.5%', [7, 7]),
  T('Base Power Up IV', 'Base Power +1, Offense Level +2, Max HP +15%, Damage Dealt +7.5%', [7, 7]),
  T('Brutality IV', 'Plus Coin Power +1, Minus Coin Power -1, Damage Dealt +7.5%', [7, 7]),
  T('Keen VIII', 'Offense Level +6, Max HP +30%, Damage Dealt +7.5%', [8, 8]),
  T('Resilient VIII', 'Offense Level +3, Defense Level +6, Max HP +30%, Damage Dealt +7.5%', [8, 8]),
  T('Body Up VIII', 'Offense Level +5, Defense Level +4, Max HP +22.5%, Damage Dealt +7.5%', [8, 8]),
  T('Growth VIII', 'Offense Level +3, Max HP +45%, Damage Dealt +7.5%', [8, 8]),
  T('Clash Power Up V', 'Clash Power +2, Offense Level +1, Max HP +25%, Damage Dealt +7.5%', [8, 8]),
  T('Final Power Up V', 'Final Power +2, Offense Level +1, Max HP +20%, Damage Dealt +7.5%', [8, 8]),
  T('Base Power Up V', 'Base Power +2, Offense Level +1, Max HP +15%, Damage Dealt +7.5%', [8, 8]),
  T('Brutality V', 'Plus Coin Power +2, Minus Coin Power -2, Damage Dealt +7.5%', [8, 8]),
  T('Keen IX', 'Offense Level +8, Max HP +40%, Damage Dealt +10%', [9, 9]),
  T('Resilient IX', 'Offense Level +3, Defense Level +9, Max HP +40%, Damage Dealt +10%', [9, 9]),
  T('Body Up IX', 'Offense Level +6, Defense Level +5, Max HP +32.5%, Damage Dealt +10%', [9, 9]),
  T('Growth IX', 'Offense Level +3, Max HP +72.5%, Damage Dealt +10%', [9, 9]),
  T('Clash Power Up VI', 'Clash Power +2, Offense Level +2, Max HP +40%, Damage Dealt +10%', [9, 9]),
  T('Final Power Up VI', 'Final Power +2, Offense Level +2, Max HP +35%, Damage Dealt +10%', [9, 9]),
  T('Base Power Up VI', 'Base Power +2, Offense Level +2, Max HP +30%, Damage Dealt +10%', [9, 9]),
  T('Brutality VI', 'Plus Coin Power +2, Minus Coin Power -2, Damage Dealt +10%', [9, 9]),
  T('Keen XII', 'Clash Power +1, Offense Level +8, Defense Level +3, Max HP +40%, Damage Dealt +10%, Boss Max HP +30%', [10, 10]),
  T('Resilient XII', 'Clash Power +1, Offense Level +4, Defense Level +11, Max HP +40%, Damage Dealt +10%, Boss Max HP +30%', [10, 10]),
  T('Body Up XII', 'Clash Power +1, Offense Level +6, Defense Level +7, Max HP +35%, Damage Dealt +10%, Boss Max HP +30%', [10, 10]),
  T('Growth XII', 'Clash Power +1, Offense Level +3, Defense Level +3, Max HP +72.5%, Damage Dealt +10%, Boss Max HP +30%', [10, 10]),
  T('Clash Power Up VII', 'Clash Power +3, Offense Level +2, Defense Level +2, Max HP +42.5%, Damage Dealt +10%, Boss Max HP +30%', [10, 10]),
  T('Final Power Up VII', 'Clash Power +1, Final Power +2, Offense Level +2, Defense Level +2, Max HP +37.5%, Damage Dealt +10%, Boss Max HP +30%', [10, 10]),
  T('Base Power Up VII', 'Clash Power +1, Base Power +2, Offense Level +2, Defense Level +2, Max HP +32.5%, Damage Dealt +10%, Boss Max HP +30%', [10, 10]),
  T('Keen XIII', 'Plus Coin Power +1, Minus Coin Power -1, Offense Level +8, Defense Level +5, Max HP +40%, Damage Dealt +12.5%, Boss Max HP +30%', [11, 11]),
  T('Resilient XIII', 'Plus Coin Power +1, Minus Coin Power -1, Offense Level +5, Defense Level +12, Max HP +42.5%, Damage Dealt +10%, Boss Max HP +30%', [11, 11]),
  T('Body Up XIII', 'Plus Coin Power +1, Minus Coin Power -1, Offense Level +7, Defense Level +7, Max HP +40%, Damage Dealt +10%, Boss Max HP +30%', [11, 11]),
  T('Growth XIII', 'Plus Coin Power +1, Minus Coin Power -1, Offense Level +3, Defense Level +3, Max HP +80%, Damage Dealt +10%, Boss Max HP +30%', [11, 11]),
  T('Clash Power Up VIII', 'Plus Coin Power +1, Minus Coin Power -1, Clash Power +2, Offense Level +3, Defense Level +3, Max HP +45%, Damage Dealt +12.5%, Boss Max HP +30%', [11, 11]),
  T('Final Power Up VIII', 'Plus Coin Power +1, Minus Coin Power -1, Final Power +2, Offense Level +2, Defense Level +2, Max HP +40%, Damage Dealt +12.5%, Boss Max HP +30%', [11, 11]),
  T('Base Power Up VIII', 'Plus Coin Power +1, Minus Coin Power -1, Base Power +2, Offense Level +2, Defense Level +2, Max HP +35%, Damage Dealt +12.5%, Boss Max HP +30%', [11, 11]),
  T('Keen XIV', 'Offense Level +10, Defense Level +5, Max HP +40%, Damage Dealt +15%, Boss Max HP +30%', [12, 12]),
  T('Resilient XIV', 'Offense Level +5, Defense Level +15, Max HP +45%, Damage Dealt +10%, Boss Max HP +30%', [12, 12]),
  T('Body Up XIV', 'Offense Level +8, Defense Level +8, Max HP +45%, Damage Dealt +10%, Boss Max HP +30%', [12, 12]),
  T('Growth XIV', 'Offense Level +3, Defense Level +3, Max HP +90%, Damage Dealt +10%, Boss Max HP +30%', [12, 12]),
  T('Clash Power Up IX', 'Clash Power +2, Offense Level +4, Defense Level +4, Max HP +45%, Damage Dealt +15%, Boss Max HP +30%', [12, 12]),
  T('Final Power Up IX', 'Final Power +2, Offense Level +3, Defense Level +3, Max HP +40%, Damage Dealt +15%, Boss Max HP +30%', [12, 12]),
  T('Base Power Up IX', 'Base Power +2, Offense Level +3, Defense Level +3, Max HP +35%, Damage Dealt +15%, Boss Max HP +30%', [12, 12]),
  T('Keen XV', 'Offense Level +10, Defense Level +5, Max HP +40%, Damage Dealt +15%, Boss Max HP +40%', [13, 13]),
  T('Resilient XV', 'Offense Level +5, Defense Level +15, Max HP +45%, Damage Dealt +10%, Boss Max HP +40%', [13, 13]),
  T('Body Up XV', 'Offense Level +8, Defense Level +8, Max HP +45%, Damage Dealt +10%, Boss Max HP +40%', [13, 13]),
  T('Growth XV', 'Offense Level +3, Defense Level +3, Max HP +90%, Damage Dealt +10%, Boss Max HP +40%', [13, 13]),
  T('Clash Power Up X', 'Clash Power +2, Offense Level +4, Defense Level +4, Max HP +45%, Damage Dealt +15%, Boss Max HP +40%', [13, 13]),
  T('Final Power Up X', 'Final Power +2, Offense Level +3, Defense Level +3, Max HP +40%, Damage Dealt +15%, Boss Max HP +40%', [13, 13]),
  T('Base Power Up X', 'Base Power +2, Offense Level +3, Defense Level +3, Max HP +35%, Damage Dealt +15%, Boss Max HP +40%', [13, 13]),
  T('Keen XVI', 'Offense Level +10, Defense Level +5, Max HP +40%, Damage Dealt +15%, Boss Max HP +50%', [14, 14]),
  T('Resilient XVI', 'Offense Level +5, Defense Level +15, Max HP +45%, Damage Dealt +10%, Boss Max HP +50%', [14, 14]),
  T('Body Up XVI', 'Offense Level +8, Defense Level +8, Max HP +45%, Damage Dealt +10%, Boss Max HP +50%', [14, 14]),
  T('Growth XVI', 'Offense Level +3, Defense Level +3, Max HP +90%, Damage Dealt +10%, Boss Max HP +50%', [14, 14]),
  T('Clash Power Up XI', 'Clash Power +2, Offense Level +4, Defense Level +4, Max HP +45%, Damage Dealt +15%, Boss Max HP +50%', [14, 14]),
  T('Final Power Up XI', 'Final Power +2, Offense Level +3, Defense Level +3, Max HP +40%, Damage Dealt +15%, Boss Max HP +50%', [14, 14]),
  T('Base Power Up XI', 'Base Power +2, Offense Level +3, Defense Level +3, Max HP +35%, Damage Dealt +15%, Boss Max HP +50%', [14, 14]),
]

/** What a trial does to enemies. Percentages as numbers (Max HP +10% → hp 10). */
export interface TrialEffect {
  off: number; def: number; hp: number; bossHp: number
  clash: number; final: number; base: number; coinPlus: number; coinMinus: number; defSkill: number
  /** Damage enemies deal (+) and take (− is less). */
  dealt: number; taken: number
}

const ZERO: TrialEffect = { off: 0, def: 0, hp: 0, bossHp: 0, clash: 0, final: 0, base: 0, coinPlus: 0, coinMinus: 0, defSkill: 0, dealt: 0, taken: 0 }

/** Reads "Offense Level +1, Max HP +5%" (as the game and wiki write it) into numbers. Longer names first. */
const PARTS: [keyof TrialEffect, RegExp][] = [
  ['bossHp', /Boss Max HP\s*([+-]?[\d.]+)\s*%/i],
  ['defSkill', /Defense Skill Final Power\s*([+-]?\d+)/i],
  ['coinPlus', /Plus Coin Power\s*([+-]?\d+)/i],
  ['coinMinus', /Minus Coin Power\s*([+-]?\d+)/i],
  ['off', /Offense Level\s*([+-]?\d+)/i],
  ['def', /Defense Level\s*([+-]?\d+)/i],
  ['hp', /Max HP\s*([+-]?[\d.]+)\s*%/i],
  ['clash', /Clash Power\s*([+-]?\d+)/i],
  ['final', /Final Power\s*([+-]?\d+)/i],
  ['base', /Base Power\s*([+-]?\d+)/i],
  ['dealt', /Damage Dealt\s*([+-]?[\d.]+)\s*%/i],
  ['taken', /Damage Taken\s*([+-]?[\d.]+)\s*%/i],
]

export function parseTrial(text: string): TrialEffect {
  const out = { ...ZERO }
  let rest = text
  for (const [key, re] of PARTS) {
    for (let m = re.exec(rest); m; m = re.exec(rest)) {
      out[key] += Number(m[1])
      rest = rest.slice(0, m.index) + rest.slice(m.index + m[0].length)
    }
  }
  return out
}

/** True when the text had something to read. */
export const readable = (e: TrialEffect) => Object.values(e).some((v) => v !== 0)

export const TRIAL_WEIGHTS = {
  /** Harm per unit (per % for hp, dealt, taken, bossHp), least harmful first (the guide's order).
   *  Max HP and Defense Level weigh little next to Offense Level (Finley, 2026-12-19: "offense level is
   *  the worse thing to build"; Growth IV at Enemy Level Up +2 beats Keen IV and Body Up III at +1). */
  def: 0.6, hp: 0.15, off: 1.75, clash: 8, final: 9, base: 10, dealt: 0.5, taken: 0.35,
  coinPlus: 18, coinMinus: 4, defSkill: 3, bossHp: 0.1,
  /** Clash, Final, Base and Coin Power, for a team that struggles in clashes / one that clashes well. */
  clashWeak: 1.35, clashStrong: 0.75, struggling: 1.25,
  /** Burn or Bleed on this share of the team: their fixed damage ignores Defense Level; more HP to burn through. */
  fixedShare: 0.4, fixedDef: 0.5, fixedHp: 1.25,
  /** Harm in the gifts' value units (a gift's score for your team). */
  toValue: 0.6,
  /** A gift's value by how easy it is to get some other way: General main-pool (shops and rewards
   *  anywhere), main-pool with a keyword, exclusive to theme packs. */
  general: 0.4, mainKeyword: 0.75, exclusive: 1,
}

export interface TrialHarm {
  harm: number
  /** The biggest parts, worst first, in plain words. */
  parts: { text: string; harm: number }[]
  /** It makes enemies stronger in clashes. */
  clashy: boolean
}

export function trialHarm(effect: TrialEffect, enemyLevel: number, ctx: RunContext): TrialHarm {
  const W = TRIAL_WEIGHTS
  const t = readTeam(ctx)
  const clashMult = (t.clash <= 0.42 ? W.clashWeak : t.clash >= 0.62 ? W.clashStrong : 1) * (t.struggling ? W.struggling : 1)
  const size = ctx.profile.size || 1
  const fixed = Math.max(ctx.profile.keywordCounts.Burn ?? 0, ctx.profile.keywordCounts.Bleed ?? 0) / size >= W.fixedShare
  const e = { ...effect, off: effect.off + enemyLevel, def: effect.def + enemyLevel }
  const parts: { text: string; harm: number }[] = []
  const add = (n: number, w: number, text: string) => { if (n) parts.push({ text, harm: Math.abs(n) * w }) }
  const lvl = enemyLevel ? ` (${enemyLevel} from Enemy Level Up)` : ''
  add(e.clash, W.clash * clashMult, `Clash Power +${e.clash}`)
  add(e.final, W.final * clashMult, `Final Power +${e.final}`)
  add(e.base, W.base * clashMult, `Base Power +${e.base}`)
  add(e.coinPlus, W.coinPlus * clashMult, `Plus Coin Power +${e.coinPlus}`)
  add(e.coinMinus, W.coinMinus * clashMult, `Minus Coin Power ${e.coinMinus}`)
  add(e.defSkill, W.defSkill * clashMult, `Defense Skill Final Power +${e.defSkill}`)
  add(e.off, W.off, `Offense Level +${e.off}${lvl}`)
  add(e.def, W.def * (fixed ? W.fixedDef : 1), `Defense Level +${e.def}${lvl}`)
  add(e.hp, W.hp * (fixed ? W.fixedHp : 1), `Max HP +${e.hp}%`)
  add(e.dealt, W.dealt, `Damage Dealt +${e.dealt}%`)
  add(e.taken, W.taken, `Damage Taken ${e.taken}%`)
  add(e.bossHp, W.bossHp, `Boss Max HP +${e.bossHp}%`)
  parts.sort((a, b) => b.harm - a.harm)
  const clashy = e.clash + e.final + e.base + e.coinPlus > 0
  return { harm: parts.reduce((a, p) => a + p.harm, 0) * W.toValue, parts, clashy }
}

export type Findable = 'general' | 'mainKeyword' | 'exclusive'
/** How easy the gift is to get another way. */
export function findable(g: Gift): Findable {
  if (!g.pools.includes('main')) return 'exclusive'
  return !g.keyword || g.keyword === 'None' ? 'general' : 'mainKeyword'
}

export interface TrialCard {
  gift: Gift
  /** The trial's effect text (from TRIALS or typed in), and the card's Enemy Level Up. */
  effect: string | null
  level: number
}

export interface JudgedCard {
  card: TrialCard
  /** The gift's value for your team, before and after how easy it is to get. */
  giftValue: number
  value: number
  findable: Findable
  harm: TrialHarm | null
  /** value − harm (or just value while the trial isn't entered). */
  net: number
  why: string[]
}

export function judgeCards(cards: TrialCard[], ctx: RunContext): JudgedCard[] {
  const W = TRIAL_WEIGHTS
  return cards.map((card): JudgedCard => {
    const offer = giftOfferValue(card.gift.id, ctx)
    const giftValue = offer?.value ?? 0
    const f = findable(card.gift)
    // A gift you'd get as a Vestige is fusion fuel whatever it is.
    const value = giftValue * (offer?.kind === 'fits' ? W[f] : 1)
    const effect = card.effect ? parseTrial(card.effect) : null
    // No trial picked yet (or text that can't be read): no harm counted, and the card says so.
    const harm = effect && readable(effect) ? trialHarm(effect, card.level, ctx) : null
    const why: string[] = []
    if (offer) why.push(offer.why)
    if (offer?.kind === 'fits' && f === 'general') why.push('A General gift shops and rewards can give anywhere: not worth a hard trial')
    if (offer?.kind === 'fits' && f === 'exclusive') why.push('Only from theme packs: harder to get another way')
    if (harm?.clashy) why.push('Its trial makes enemies stronger in clashes: the hardest to make up for, since a skill you can\'t clash only wins by being faster and staggering first')
    return { card, giftValue, value, findable: f, harm, net: value - (harm?.harm ?? 0), why }
  }).sort((a, b) => b.net - a.net)
}

/**
 * What refusing a choice costs on average: a random trial from the offer (the mean harm of the
 * offered trials). Null until every card's trial is in.
 */
export function refuseCost(judged: JudgedCard[]): number | null {
  if (!judged.length || judged.some((j) => !j.harm)) return null
  return judged.reduce((a, j) => a + j.harm!.harm, 0) / judged.length
}

/** How much better taking this card is than refusing (a random trial instead, and no gift). */
export function beatsRefusing(j: JudgedCard, refuse: number): number {
  return j.net + refuse
}
