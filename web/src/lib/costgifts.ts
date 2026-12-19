/**
 * How much Cost a Cost gift is likely to earn or save over the rest of a run (Finley, 2026-12-19:
 * "you do not make room for any cost improving egos. Is that something the user should know about at
 * the start of the run?"). A Cost gift pays on every floor after you get it, so it's worth the most
 * at the start (from the pre-run Gift Search, where it costs Starlight, not Cost).
 *
 * The game doesn't publish Cost per fight, and fights per floor depend on the theme pack and the
 * encounters you pick (Finley: "the amount of enemies each floor is entirely dependent on the theme
 * pack as well as which encounters they select"). So these are rough, cautious estimates, in one
 * place to tune: COST_EST. The gift's text gives its own numbers (+20%, 3 per enemy, 80 + 5 each).
 *
 * Gifts are matched by their effect text, not their names, so a new gift with the same wording is
 * counted too. A Cost gift with wording not matched here (Wealth) keeps the old flat bonus in scoring.ts.
 */
import type { Gift } from './types'

export const COST_EST = {
  /** Combat encounters won per floor (the boss included). */
  fightsPerFloor: 3,
  /** Cost from winning one combat encounter, before gift bonuses. */
  costPerFight: 100,
  /** Enemies defeated per combat encounter. */
  enemiesPerFight: 4,
  /** Cost you still hold when a floor ends (what "Multiply Cost owned" multiplies). */
  heldAtFloorEnd: 300,
  /** Cost spent per floor in the shop, by kind (what a discount or refund is taken off). */
  spend: { gift: 400, enhance: 150, swap: 60, refresh: 100, regularRefresh: 60 },
  /** A 15-floor run: Cost earned after this floor counts less (spend most of it by floor 10, costsave.ts). */
  extremeSpendBy: 10,
  /** What Cost earned after the spend-by floor is worth, next to Cost earned before it. */
  lateWeight: 0.5,
  /** Identities in a fight when the deployed count isn't known. */
  participants: 7,
  /** The amounts above are for Extreme. Hard and Normal give less Cost and have less to spend it
   *  on, so fight Cost, Cost held and shop spending are scaled by this (the gift's own numbers, like
   *  Milepost's 80 + 5 each, are not). */
  difficulty: { normal: 0.5, hard: 0.75, extreme: 1 } as Record<string, number>,
}

type SpendKind = keyof typeof COST_EST.spend

/** What one floor of this gift is worth in Cost, and when it pays (the floor's fights and shop, or
 *  after its boss, which only helps on the next floor). */
interface Rule {
  /** Cost per floor. */
  perFloor: number
  /** 'floor': this floor's fights and shop. 'clear': after the boss, so only for the floors after. */
  when: 'floor' | 'clear'
  /** Short how, for the reason text. */
  how: string
}

function rules(g: Gift, participants: number, scale: number): Rule[] {
  const e = COST_EST
  const text = g.effect
  const out: Rule[] = []
  let m: RegExpMatchArray | null
  if ((m = text.match(/Gain \+(\d+)% Cost after winning a combat Encounter/i))) {
    const per = e.costPerFight * scale * Number(m[1]) / 100
    out.push({ perFloor: per * e.fightsPerFloor, when: 'floor', how: `about ${Math.round(per)} more Cost a fight` })
  }
  if ((m = text.match(/gain (\d+) Cost for each enemy defeated/i))) {
    const per = Number(m[1]) * e.enemiesPerFight
    out.push({ perFloor: per * e.fightsPerFloor, when: 'floor', how: `about ${per} more Cost a fight` })
  }
  if ((m = text.match(/clearing Floor Boss: gain \((\d+) \+ # of Identities[^)]*?x (\d+)\)/i))) {
    const per = Number(m[1]) + participants * Number(m[2])
    out.push({ perFloor: per, when: 'clear', how: `${per} Cost after each floor boss` })
  }
  if ((m = text.match(/Multiply Cost owned by ([\d.]+) upon clearing a Floor/i))) {
    const held = Math.round(e.heldAtFloorEnd * scale)
    const per = Math.round(held * (Number(m[1]) - 1))
    out.push({ perFloor: per, when: 'clear', how: `about ${per} Cost a floor if you hold ${held} at the end of it` })
  }
  const refund = /(\d+)% chance to get the Cost refunded when (Refreshing|Enhancing)/gi
  for (const r of text.matchAll(refund)) {
    const kind: SpendKind = /refresh/i.test(r[2]) ? 'refresh' : 'enhance'
    const per = e.spend[kind] * scale * Number(r[1]) / 100
    out.push({ perFloor: per, when: 'floor', how: `about ${Math.round(per)} Cost back a floor on ${kind === 'refresh' ? 'refreshes' : 'enhancing'}` })
  }
  const discount = /Shop (Regular Refresh|E\.G\.O Gift Purchase|E\.G\.O Gift Enhance|Skill Replacement) Cost -(\d+)%/gi
  for (const d of text.matchAll(discount)) {
    const kind: SpendKind = /Refresh/i.test(d[1]) ? 'regularRefresh' : /Purchase/i.test(d[1]) ? 'gift' : /Enhance/i.test(d[1]) ? 'enhance' : 'swap'
    const per = e.spend[kind] * scale * Number(d[2]) / 100
    const on = { gift: 'gifts', enhance: 'enhancing', swap: 'skill swaps', regularRefresh: 'refreshes', refresh: 'refreshes' }[kind]
    out.push({ perFloor: per, when: 'floor', how: `saves about ${Math.round(per)} Cost a floor on ${on}` })
  }
  return out
}

export interface CostIncome {
  /** Cost it's likely to earn or save over the rest of the run (late floors counted at lateWeight). */
  total: number
  /** Cost per floor, at full weight. */
  perFloor: number
  /** Floors it still pays on. */
  floors: number
  how: string
}

/**
 * The Cost a gift earns or saves from the floor you get it on (null run.floor = before the run: from
 * floor 1). Null for gifts whose wording isn't matched. The last floor's boss Cost buys nothing.
 */
export function costIncome(g: Gift, run: { floors: number; floor: number | null; difficulty?: string },
  participants = COST_EST.participants): CostIncome | null {
  const list = rules(g, participants, COST_EST.difficulty[run.difficulty ?? 'extreme'] ?? 1)
  if (!list.length) return null
  const from = Math.max(1, run.floor ?? 1)
  const spendBy = run.floors >= 15 ? Math.min(COST_EST.extremeSpendBy, run.floors) : run.floors
  const weight = (f: number) => (f <= spendBy ? 1 : COST_EST.lateWeight)
  let total = 0
  let floors = 0
  for (const r of list) {
    // 'clear' Cost from floor f is spent on floor f + 1.
    let n = 0
    for (let f = from; f <= run.floors; f++) {
      const use = r.when === 'clear' ? f + 1 : f
      if (use > run.floors) continue
      total += r.perFloor * weight(use)
      n++
    }
    floors = Math.max(floors, n)
  }
  return {
    total: Math.round(total),
    perFloor: Math.round(list.reduce((a, r) => a + r.perFloor, 0)),
    floors,
    how: list.map((r) => r.how).join('; '),
  }
}
