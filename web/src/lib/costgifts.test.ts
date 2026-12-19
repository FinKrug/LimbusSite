import { describe, expect, it } from 'vitest'
import { gameData } from './data'
import { COST_EST, costIncome } from './costgifts'

const g = (name: string) => gameData.gifts.find((x) => x.name === name)!
const extreme = (floor: number | null) => ({ floors: 15, floor, difficulty: 'extreme' })

describe('costIncome', () => {
  it('reads each Cost gift from its text', () => {
    for (const n of ['Golden Urn', 'Milepost of Survival', 'New Release Pamphlet', 'Rebate Token', 'Voracious Hammer',
      'Pre-order Discount', 'Prestige Card', 'Renewed Merch', 'Trial Plan Guide', 'Bongy Plush']) {
      expect(costIncome(g(n), extreme(null)), n).not.toBeNull()
    }
    // Wealth fixes prices to 1: not a per-floor income, scoring.ts keeps a flat bonus for it.
    expect(costIncome(g('Wealth'), extreme(null))).toBeNull()
  })

  it('counts Milepost from its own numbers, after each boss but the last', () => {
    const m = costIncome(g('Milepost of Survival'), extreme(null), 7)!
    expect(m.perFloor).toBe(115)
    expect(m.floors).toBe(14) // floor 15's boss Cost buys nothing
    // Floors 2-10 full, 11-15 at half.
    expect(m.total).toBe(Math.round(115 * (9 + 5 * COST_EST.lateWeight)))
  })

  it('pays less the later you get it, and nothing past the run', () => {
    const at = (floor: number | null) => costIncome(g('Golden Urn'), extreme(floor))!.total
    expect(at(null)).toBe(at(1))
    expect(at(1)).toBeGreaterThan(at(8))
    expect(at(8)).toBeGreaterThan(at(14))
    expect(costIncome(g('Milepost of Survival'), extreme(15))!.floors).toBe(0)
  })

  it('expects less Cost to earn and spend on easier difficulties, but keeps a gift\'s own numbers', () => {
    const on = (name: string, difficulty: string) => costIncome(g(name), { floors: 10, floor: 1, difficulty })!.perFloor
    expect(on('Prestige Card', 'normal')).toBeLessThan(on('Prestige Card', 'hard'))
    expect(on('Prestige Card', 'hard')).toBeLessThan(on('Prestige Card', 'extreme'))
    expect(on('Milepost of Survival', 'normal')).toBe(on('Milepost of Survival', 'extreme'))
  })
})
